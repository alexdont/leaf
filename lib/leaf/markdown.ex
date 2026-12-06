defmodule Leaf.Markdown do
  @moduledoc """
  Markdown to html, the way the editor draws it.

  For a host that renders what a Leaf editor stored and wants the page to
  show what the writer saw. `to_html/2` is MDEx with the extensions Leaf
  writes (`extensions/0`: strikethrough and tables) and three things plain
  markdown does not give you:

    * **empty lines** — a line the writer left empty with Enter is stored as
      one more newline than the blank line between two blocks, and drawn
      here as an empty paragraph; another renderer shows no gap for it;
    * a single tilde stays a tilde (the strikethrough extension alone would
      strike `~this~`);
    * a table is drawn only if no text is lost by it.

  For example:

  ```elixir
  {:ok, html} =
    Leaf.Markdown.to_html(markdown,
      render: [unsafe: true],
      sanitize: Leaf.Sanitizer.options()
    )
  ```

  Everything else in this module is the editor's own.
  """

  # Markdown to the editor's HTML: MDEx with the sanitizer, the extensions
  # Leaf adds on top (callouts, task lists, spoilers), hashtags and wiki links.

  import Leaf.PreservedTags,
    only: [escape_attr: 1, escape_text: 1, extract_preserved_tags: 2, restore_preserved_tags: 3]

  # Empty content still emits a `<p><br></p>` paragraph so the
  # contenteditable starts with the right block wrapper on first paint —
  # without it, the user can click in and start typing before the JS
  # hook's `mounted()` callback runs the same fixup, and their first
  # characters end up as bare text inside the editor div (no `<p>`).
  # That breaks the hybrid auto-format helpers (`_maybeAutoFormatHeading`
  # & co.) which require the current block to be a `<p>`.
  # 2-arity variant: when `preserve_tags` is non-empty, custom/unknown tags
  # (e.g. <Hero/>, <CTA/>) are pulled out of the markdown BEFORE MDEx
  # (which would otherwise mangle their form), rendered as atomic,
  # non-editable placeholder blocks, and restored verbatim. The client
  # serializes those placeholders straight back to their original source,
  # so custom XML round-trips byte-for-byte through visual/hybrid mode.
  @doc false
  def markdown_to_html(markdown, opts) when is_binary(markdown) and is_map(opts) do
    preserve = Map.get(opts, :preserve_tags, [])

    html =
      if preserve == [] do
        markdown_to_html(markdown)
      else
        {protected, store} = extract_preserved_tags(markdown, preserve)

        protected
        |> markdown_to_html()
        |> restore_preserved_tags(store, opts)
      end

    html = if Map.get(opts, :hashtags, false), do: decorate_hashtags(html), else: html
    html = if Map.get(opts, :wiki_links, false), do: decorate_wiki_links(html), else: html
    # Mentions last: their label is text, and the hashtag pass would tag a
    # `#Q3` inside a chip. The token itself is safe from the passes before
    # (`#[` is no tag, `[type:…|…]` no wiki link).
    html = if Map.get(opts, :mentions, false), do: decorate_mentions(html), else: html

    # Last, and from the text as it was given: what goes into the attribute
    # is source, not something for the passes above to decorate.
    keep_table_sources(html, markdown)
  end

  # Each table carries the lines it was written as (`data-leaf-src`), so the
  # editor can write an unchanged table back the same way. Without it every
  # table came back in the editor's own spelling (`|---|` as `| --- |`), and
  # with live editing the document changed the moment it was opened
  # (Leaf #35). Only when the tables found in the text are the tables drawn,
  # one for one; a document where they are not (a table inside a quote, one
  # written as html) is left as it was.
  @doc false
  def keep_table_sources(html, markdown) when is_binary(html) and is_binary(markdown) do
    with true <- String.contains?(html, "<table>"),
         sources = table_sources(markdown),
         true <- sources != [],
         parts = String.split(html, "<table>"),
         true <- length(parts) == length(sources) + 1 do
      [first | rest] = parts

      rest
      |> Enum.zip(sources)
      |> Enum.reduce(first, fn {part, source}, acc ->
        acc <> ~s(<table data-leaf-src=") <> escape_source(source) <> ~s(">) <> part
      end)
    else
      _ -> html
    end
  end

  defp escape_source(source) do
    source
    |> String.replace("&", "&amp;")
    |> String.replace("<", "&lt;")
    |> String.replace(">", "&gt;")
    |> String.replace("\"", "&quot;")
    |> String.replace("\n", "&#10;")
  end

  @table_delimiter ~r/^\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/

  # The tables of a document, each as its lines: a row with a pipe, a
  # delimiter row under it, and the rows that follow up to a blank line.
  # Not inside a fenced code block, and only ones that start at the margin
  # after a blank line, which is all the editor writes.
  defp table_sources(markdown) do
    markdown
    |> String.split("\n")
    |> find_tables([], nil, true)
    |> Enum.reverse()
  end

  # acc: tables found (reversed); fence: the open fence's marker or nil;
  # fresh?: whether the previous line was blank (or this is the first).
  defp find_tables([], acc, _fence, _fresh?), do: acc

  defp find_tables([line | rest], acc, fence, fresh?) do
    cond do
      fence != nil ->
        find_tables(rest, acc, if(closes_fence?(line, fence), do: nil, else: fence), false)

      opens_fence(line) != nil ->
        find_tables(rest, acc, opens_fence(line), false)

      fresh? and table_head?(line, rest) ->
        {rows, after_table} = Enum.split_while(rest, &(String.trim(&1) != ""))
        find_tables(after_table, [Enum.join([line | rows], "\n") | acc], nil, false)

      true ->
        find_tables(rest, acc, nil, String.trim(line) == "")
    end
  end

  defp table_head?(line, [delimiter | _]) do
    String.contains?(line, "|") and not String.starts_with?(line, [" ", "\t"]) and
      String.contains?(delimiter, "-") and
      (String.contains?(delimiter, "|") or String.contains?(line, "|")) and
      Regex.match?(@table_delimiter, delimiter)
  end

  defp table_head?(_line, []), do: false

  @doc """
  The markdown extensions the server renders with: the two block and inline
  forms the editor's own toolbar writes and its serializer reads back, beyond
  plain CommonMark.

  Without them the server drew `~~struck~~` as literal tildes and a table as
  a paragraph of pipes. The editor then held text the document did not: its
  serializer escaped the tildes, and the next thing that sent the editor's
  text stored that for good (Leaf #17). With live editing a peer saw pipes
  where the author saw a table, so the two counted characters differently.

  Autolinks stay off: a bare URL would come back from the serializer as
  `[url](url)`, changing stored text.

  Use `to_html/2` rather than passing these to MDEx yourself: it also keeps
  a single tilde a tilde, and declines to draw a table that would lose text.
  """
  @spec extensions() :: keyword()
  def extensions, do: [strikethrough: true, table: true]

  # The strikethrough extension also strikes text between SINGLE tildes
  # (`~like this~`), which the editor neither writes nor reads: it would
  # come back from the serializer as `~~like this~~`. So a lone tilde is
  # swapped for a stand-in the renderer has no opinion about, and swapped
  # back in the html. Everywhere, with no attempt to tell prose from code
  # or a URL: escaping it instead (`\~`) is only undone where markdown
  # reads escapes, and left a backslash in every other place a tilde can
  # stand — a link's address, raw html, an indented code block.
  @tilde_stand_in "\u{E000}\u{E001}"
  # As a link address carries it.
  @tilde_stand_in_encoded "%EE%80%80%EE%80%81"
  @lone_tilde_re ~r/(?<![~\\])~(?!~)/

  @doc false
  def hide_lone_tildes(markdown) when is_binary(markdown) do
    if String.contains?(markdown, "~"),
      do: String.replace(markdown, @lone_tilde_re, @tilde_stand_in),
      else: markdown
  end

  @doc false
  def show_lone_tildes(html) when is_binary(html) do
    if String.contains?(html, "\u{E000}") or String.contains?(html, "%EE%80%80") do
      html
      |> String.replace(@tilde_stand_in, "~")
      |> String.replace(@tilde_stand_in_encoded, "~")
    else
      html
    end
  end

  @doc """
  Markdown to html with Leaf's extensions (`extensions/0`), for `opts` as
  `MDEx.to_html/2` takes them (`render:`, `sanitize:`).

  On top of the extensions:

    * an empty line of the document (each blank line beyond the one that
      separates two blocks) is drawn as an empty paragraph, `<p><br></p>`.
      Blank lines inside a code block are left to the code; those above the
      first line of the document are not kept;
    * a single tilde stays a tilde;
    * a table is drawn only if nothing is lost by it. GFM drops the cells a
      row has beyond its header's, and splits a cell at a pipe inside
      inline code; text the writer can see as a paragraph of pipes would
      vanish from the editor and, on the next save, from the document. Such
      a document is rendered without tables, as it always was.
  """
  @spec to_html(String.t(), keyword()) :: {:ok, String.t()} | {:error, term()}
  def to_html(markdown, opts) when is_binary(markdown) and is_list(opts) do
    hidden = markdown |> mark_empty_lines() |> hide_lone_tildes()

    with {:ok, html} <- MDEx.to_html(hidden, [extension: extensions()] ++ opts) do
      html =
        if String.contains?(html, "<table"), do: lossless_tables(hidden, html, opts), else: html

      {:ok, html |> show_lone_tildes() |> show_empty_lines()}
    end
  end

  # An empty line is part of the document: each blank line beyond the one
  # that separates two blocks anyway is an empty paragraph, as the editor
  # writes it (`A`, two empty lines, `B` is "A\n\n\n\nB"; one below the
  # last line is "A\n\n\n"). Markdown itself reads any number of blank
  # lines as one, so each extra one is given a paragraph to stand in, and
  # that paragraph is emptied again in the html.
  #
  # Not inside a fenced code block, where blank lines are the code's own,
  # nor between two lines of an indented one. Blank lines above the first
  # line of the document are not kept, as the editor does not write them.
  @empty_line "\u{E002}\u{E003}"

  @doc false
  def mark_empty_lines(markdown) when is_binary(markdown) do
    if String.contains?(markdown, "\n\n\n") do
      markdown
      |> String.split("\n")
      |> mark_lines([], nil, :start)
      |> Enum.reverse()
      |> Enum.join("\n")
    else
      markdown
    end
  end

  # acc: lines so far (reversed); fence: the open fence's marker or nil;
  # run: the blank lines waiting to be placed, or :start before any text.
  defp mark_lines([], acc, _fence, run), do: flush_blank(acc, run, nil, :end)

  defp mark_lines([line | rest], acc, fence, run) do
    blank? = String.trim(line) == ""

    cond do
      fence != nil ->
        mark_lines(rest, [line | acc], if(closes_fence?(line, fence), do: nil, else: fence), 0)

      blank? and run == :start ->
        mark_lines(rest, [line | acc], fence, :start)

      blank? ->
        mark_lines(rest, acc, fence, run + 1)

      true ->
        acc = flush_blank(acc, run, line, :between)
        mark_lines(rest, [line | acc], opens_fence(line), 0)
    end
  end

  defp flush_blank(acc, :start, _next, _where), do: acc
  defp flush_blank(acc, 0, _next, _where), do: acc

  # Between two lines, `n` blank lines: one separates them, the rest are
  # empty lines of the document. Below the last line the split leaves `n`
  # entries for `n` newlines, the first two of which only end the last
  # block.
  defp flush_blank(acc, n, next, where) do
    empties = if where == :between, do: n - 1, else: n - 2
    plain = fn -> Enum.reduce(1..n//1, acc, fn _, a -> ["" | a] end) end

    cond do
      empties < 1 -> plain.()
      where == :between and code_line?(hd(acc)) and code_line?(next) -> plain.()
      true -> Enum.reduce(1..empties//1, ["" | acc], fn _, a -> ["", @empty_line | a] end)
    end
  end

  defp code_line?(nil), do: false
  defp code_line?(line), do: String.starts_with?(line, ["    ", "\t"])

  defp opens_fence(line) do
    case Regex.run(~r/^ {0,3}(`{3,}|~{3,})/, line) do
      [_, marker] -> marker
      _ -> nil
    end
  end

  defp closes_fence?(line, marker) do
    case Regex.run(~r/^ {0,3}(`{3,}|~{3,})\s*$/, line) do
      [_, closer] ->
        String.first(closer) == String.first(marker) and
          String.length(closer) >= String.length(marker)

      _ ->
        false
    end
  end

  @doc false
  def show_empty_lines(html) when is_binary(html) do
    if String.contains?(html, "\u{E002}") do
      html
      |> String.replace("<p>" <> @empty_line <> "</p>", "<p><br></p>")
      |> String.replace(@empty_line, "")
    else
      html
    end
  end

  defp lossless_tables(hidden, html, opts) do
    case MDEx.to_html(hidden, [extension: [strikethrough: true]] ++ opts) do
      {:ok, plain} -> if text_weight(html) >= text_weight(plain), do: html, else: plain
      _ -> html
    end
  end

  # How much text an html fragment shows, not counting what a table's own
  # syntax is made of (pipes, the dashes and colons of its delimiter row),
  # nor inline markers, which one rendering may consume and the other show
  # (a code span cut in two by a cell boundary keeps its backticks as text).
  defp text_weight(html) do
    html
    |> String.replace(~r/<[^>]*>/, "")
    |> String.replace(~r/[\s|:\\`*_~-]/, "")
    |> String.length()
  end

  @doc false
  def markdown_to_html(nil), do: "<p><br></p>"
  def markdown_to_html(""), do: "<p><br></p>"

  def markdown_to_html(markdown) do
    # Footnotes and reference-style links have no HTML of their own to come
    # back from; they are carried through as their source (Leaf #13, #16).
    {protected, refs} = Leaf.References.protect(markdown)

    case to_html(protected,
           render: [hardbreaks: true, unsafe: true],
           sanitize: Leaf.Sanitizer.options()
         ) do
      {:ok, html} ->
        html |> clean_html() |> Leaf.References.restore(refs)

      {:error, _} ->
        "<p>" <> Phoenix.HTML.safe_to_string(Phoenix.HTML.html_escape(markdown)) <> "</p>"
    end
  end

  # MDEx/comrak occasionally adds newlines inside inline elements; collapse
  # those so HTML mode shows clean single-line tags.
  defp clean_html(html) do
    html
    |> String.replace(~r/<(h[1-6]|p|li|blockquote|a)([^>]*)>\n/, "<\\1\\2>")
    |> String.replace(~r/\s*<\/(h[1-6]|p|li|blockquote|a)>/, "</\\1>")
    |> unwrap_loose_list_items()
    |> apply_task_lists()
    |> apply_callouts()
    |> apply_spoiler_syntax()
    |> fill_empty_quotes()
    |> String.trim()
  end

  # A quote with nothing in it yet (`>` alone, what the toolbar's Quote and
  # Callout buttons write before anything is typed) renders as an empty
  # element with no height: its writer saw a box to type in, everyone else
  # a thin line (Leaf #35). It gets the empty line the writer's has.
  defp fill_empty_quotes(html) do
    if String.contains?(html, "<blockquote") do
      html
      |> String.replace(~r/(<blockquote[^>]*>)\s*(<\/blockquote>)/, "\\1<p><br></p>\\2")
      |> String.replace(~r/<p>\s*<\/p>(\s*<\/blockquote>)/, "<p><br></p>\\1")
    else
      html
    end
  end

  # GFM callouts: `> [!NOTE]` etc. MDEx/comrak leaves `[!NOTE]` as literal text
  # at the start of the blockquote's first paragraph. Promote the blockquote
  # to a styled callout with a derived (non-editable) title label; the client
  # serializes it back to `> [!NOTE]`.
  defp apply_callouts(html) do
    Regex.replace(
      ~r/<blockquote>\s*<p>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(?:<br\s*\/?>)?\s*/i,
      html,
      fn _full, type ->
        lower = String.downcase(type)
        title = String.capitalize(lower)

        ~s(<blockquote class="leaf-callout leaf-callout-#{lower}" data-callout="#{lower}"><p class="leaf-callout-title" contenteditable="false">#{title}</p><p>)
      end
    )
  end

  # GFM task lists: MDEx/comrak leaves `[ ] text` / `[x] text` as literal text
  # inside `<li>`. Promote those to a clickable checkbox item that the
  # client serializes back to `- [ ] ` / `- [x] `.
  defp apply_task_lists(html) do
    html
    |> unwrap_loose_task_items()
    |> convert_task_checkboxes()
  end

  # A *loose* list (any blank line between items) wraps each item's content
  # in a `<p>`: `<li><p>text</p></li>`. The hybrid editor expects inline
  # content directly inside the `<li>` — a `<p>` inside traps the cursor
  # (the current block resolves to the inner `<p>`, so Enter inserts a
  # nested paragraph instead of a new list item and the bullet gets stuck).
  # Unwrap the single-paragraph case back to `<li>text</li>`. The negative
  # lookahead keeps the match to ONE paragraph so genuinely multi-block
  # items (`<li><p>a</p><p>b</p></li>`, `<li><p>a</p><ul>…</ul></li>`) are
  # left untouched. Runs before `apply_task_lists` so loose checklists are
  # unwrapped here and still get their checkbox.
  defp unwrap_loose_list_items(html) do
    Regex.replace(
      ~r/<li([^>]*)>\s*<p>((?:(?!<\/p>)[\s\S])*?)<\/p>\s*<\/li>/,
      html,
      "<li\\1>\\2</li>"
    )
  end

  # A *loose* list (any blank line between items) wraps each item's content
  # in a `<p>`: `<li><p>[ ] x</p></li>`. Unwrap task items back to
  # `<li>[ ] x</li>` so the checkbox match still fires — otherwise loose
  # checklists round-trip as literal "[ ] x" text.
  defp unwrap_loose_task_items(html) do
    Regex.replace(
      ~r/<li>\s*<p>\s*(\[[ xX]\][\s\S]*?)<\/p>\s*<\/li>/,
      html,
      "<li>\\1</li>"
    )
  end

  defp convert_task_checkboxes(html) do
    Regex.replace(~r/<li>\s*\[([ xX])\]\s?/, html, fn _full, mark ->
      checked = if mark in ["x", "X"], do: "true", else: "false"

      ~s(<li class="leaf-task" data-checked="#{checked}"><span class="leaf-task-box" contenteditable="false"></span>)
    end)
  end

  # Convert `||text||` (Discord-style spoiler) to <span class="leaf-spoiler">.
  # Skip anything inside <code>…</code> or <pre>…</pre> so literal pipes in
  # code samples stay literal.
  defp apply_spoiler_syntax(html) do
    html
    |> String.split(~r/(<(?:pre|code)\b[^>]*>.*?<\/(?:pre|code)>)/is, include_captures: true)
    |> Enum.map_join("", fn chunk ->
      if String.match?(chunk, ~r/^<(?:pre|code)\b/i) do
        chunk
      else
        String.replace(chunk, ~r/\|\|(.+?)\|\|/s, "<span class=\"leaf-spoiler\">\\1</span>")
      end
    end)
  end

  @doc false
  def sanitize_html(html, deny) when is_binary(html) and is_list(deny) do
    html
    |> maybe_strip_html_links(deny)
    |> maybe_strip_html_images(deny)
  end

  @doc false
  def sanitize_markdown(markdown, deny) when is_binary(markdown) and is_list(deny) do
    markdown
    |> maybe_strip_markdown_images(deny)
    |> maybe_strip_markdown_links(deny)
  end

  defp maybe_strip_html_links(html, deny) do
    if :links in deny do
      String.replace(html, ~r/<a\b[^>]*>(.*?)<\/a>/is, "\\1")
    else
      html
    end
  end

  defp maybe_strip_html_images(html, deny) do
    if :images in deny do
      String.replace(html, ~r/<img\b[^>]*\/?\s*>/is, "")
    else
      html
    end
  end

  defp maybe_strip_markdown_images(markdown, deny) do
    if :images in deny do
      String.replace(markdown, ~r/!\[(.*?)\]\((.*?)\)/, "")
    else
      markdown
    end
  end

  defp maybe_strip_markdown_links(markdown, deny) do
    if :links in deny do
      String.replace(markdown, ~r/(?<!!)\[(.*?)\]\((.*?)\)/, "\\1")
    else
      markdown
    end
  end

  # Wrap `#tag` occurrences in a decoration span so hashtags read as tags
  # rather than prose. Two things keep this safe:
  #
  # - `<span>` serializes back as its own text (see `convertNode`), so the
  #   markdown stays `#tag` and nothing about the round trip changes.
  # - Substitution only happens in text runs — never inside a tag, and
  #   never inside `<pre>` / `<code>` / `<a>`, where a `#` is a literal or
  #   a URL fragment rather than a tag.
  #
  # The leading-boundary group mirrors the `:word_start` suggestion
  # boundary, so `/page#section` is left alone for the same reason the
  # popup doesn't open there.
  @hashtag_re ~r/(^|[\s(\[>])#(\p{L}[\p{L}\p{N}_-]*)/u
  @hashtag_skip_re ~r{(<(?:pre|code|a)\b[^>]*>.*?</(?:pre|code|a)>)}is

  @doc false
  def decorate_hashtags(html) do
    # A document without a `#` has no tags to find. This runs for every
    # remote keystroke on every peer; splitting the html and trying the
    # pattern on each piece of text was most of that cost (Leaf #26).
    if String.contains?(html, "#") do
      html
      |> String.split(@hashtag_skip_re, include_captures: true)
      |> Enum.map_join("", &decorate_hashtags_chunk/1)
    else
      html
    end
  end

  defp decorate_hashtags_chunk(chunk) do
    if not String.contains?(chunk, "#") or Regex.match?(~r/^<(?:pre|code|a)\b/i, chunk) do
      chunk
    else
      chunk
      |> String.split(~r/(<[^>]*>)/, include_captures: true)
      |> Enum.map_join("", &decorate_hashtags_text/1)
    end
  end

  defp decorate_hashtags_text("<" <> _ = tag), do: tag

  defp decorate_hashtags_text(text) do
    if String.contains?(text, "#"), do: tag_hashtags(text), else: text
  end

  defp tag_hashtags(text) do
    Regex.replace(@hashtag_re, text, ~s(\\1<span class="leaf-hashtag">#\\2</span>))
  end

  # Wrap `[[Target]]` in a decoration span so wiki links read as links rather
  # than literal brackets. Deliberately a `<span>`, never an `<a>`: `convertNode`
  # serializes an unknown span as its own text, so the markdown stays `[[Target]]`
  # and the round trip is unchanged — whereas an `<a>` would serialize as
  # `[label](href)` and rewrite the document into ordinary markdown links.
  #
  # Three shapes, matching Obsidian: `[[Target]]`, `[[Target|Alias]]` and
  # `[[Target#Heading]]`. The visible text is the alias where one is given, the
  # target otherwise; the target and heading ride along as data attributes so
  # the client can ask the host to resolve them.
  #
  # Skips `<pre>`, `<code>` and `<a>` for the same reason hashtags do: inside
  # them the brackets are literal, or already part of a link.
  @wiki_link_re ~r/\[\[([^\[\]|#]+?)(?:#([^\[\]|]+?))?(?:\|([^\[\]]+?))?\]\]/
  @wiki_link_skip_re ~r{(<(?:pre|code|a)\b[^>]*>.*?</(?:pre|code|a)>)}is

  @doc false
  def decorate_wiki_links(html) do
    if String.contains?(html, "[[") do
      html
      |> String.split(@wiki_link_skip_re, include_captures: true)
      |> Enum.map_join("", &decorate_wiki_links_chunk/1)
    else
      html
    end
  end

  defp decorate_wiki_links_chunk(chunk) do
    if not String.contains?(chunk, "[[") or Regex.match?(~r/^<(?:pre|code|a)\b/i, chunk) do
      chunk
    else
      chunk
      |> String.split(~r/(<[^>]*>)/, include_captures: true)
      |> Enum.map_join("", &decorate_wiki_links_text/1)
    end
  end

  defp decorate_wiki_links_text("<" <> _ = tag), do: tag

  defp decorate_wiki_links_text(text) do
    if String.contains?(text, "[["), do: link_wiki_text(text), else: text
  end

  defp link_wiki_text(text) do
    Regex.replace(@wiki_link_re, text, fn _whole, target, heading, alias_text ->
      wiki_link_span(String.trim(target), String.trim(heading), String.trim(alias_text))
    end)
  end

  defp wiki_link_span(target, heading, alias_text) do
    label = if alias_text == "", do: display_target(target, heading), else: alias_text

    # The raw source is carried verbatim so the client can rebuild the exact
    # `[[…]]` text without re-deriving it from the parts.
    raw = "[[" <> target <> heading_suffix(heading) <> alias_suffix(alias_text) <> "]]"

    ~s(<span class="leaf-wikilink" data-leaf-wikilink="#{escape_attr(target)}") <>
      heading_attr(heading) <>
      ~s( data-leaf-wikilink-raw="#{escape_attr(raw)}">) <>
      escape_text(label) <> "</span>"
  end

  defp display_target(target, ""), do: target
  defp display_target(target, heading), do: target <> " › " <> heading

  defp heading_suffix(""), do: ""
  defp heading_suffix(heading), do: "#" <> heading

  defp alias_suffix(""), do: ""
  defp alias_suffix(alias_text), do: "|" <> alias_text

  # `@[type:id|Label]` / `#[type:id|Label]` → the chip the client builds
  # (`_mentionChip`): not editable from inside, its whole source in
  # `data-leaf-mention-raw`, which the serializer writes back verbatim.
  # Skips `<pre>`, `<code>` and `<a>` like the other decorations, and a
  # token escaped with a backslash (`\@[…]`), which MDEx leaves as text.
  @mention_re ~r/(?<!\\)([@#])\[([a-z][a-z0-9_]*):([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\|([^\]\n|]+)\]/

  @doc false
  def decorate_mentions(html) do
    html
    |> String.split(@wiki_link_skip_re, include_captures: true)
    |> Enum.map_join("", fn chunk ->
      if Regex.match?(~r/^<(?:pre|code|a)\b/i, chunk) do
        chunk
      else
        chunk
        |> String.split(~r/(<[^>]*>)/, include_captures: true)
        |> Enum.map_join("", &decorate_mentions_text/1)
      end
    end)
  end

  defp decorate_mentions_text("<" <> _ = tag), do: tag

  # The text here is HTML: an `&amp;` in a label is decoded for the raw
  # source and re-escaped for both the attribute and the visible text.
  defp decorate_mentions_text(text) do
    Regex.replace(@mention_re, text, fn whole, trigger, type, uuid, label ->
      raw = unescape_html(whole)

      ~s(<span class="leaf-mention" contenteditable="false" data-leaf-mention-raw="#{escape_attr(raw)}" data-leaf-mention-type="#{escape_attr(type)}" data-leaf-mention-id="#{escape_attr(uuid)}">) <>
        escape_text(trigger <> unescape_html(label)) <> "</span>"
    end)
  end

  defp unescape_html(text) do
    text
    |> String.replace("&lt;", "<")
    |> String.replace("&gt;", ">")
    |> String.replace("&quot;", "\"")
    |> String.replace("&#39;", "'")
    |> String.replace("&amp;", "&")
  end

  defp heading_attr(""), do: ""
  defp heading_attr(heading), do: ~s( data-leaf-wikilink-heading="#{escape_attr(heading)}")
end
