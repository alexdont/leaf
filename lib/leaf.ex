defmodule Leaf do
  @moduledoc """
  Dual-mode content editor LiveComponent with visual (WYSIWYG) and markdown modes.

  Visual mode uses a contenteditable div with vanilla JS (no npm dependencies).
  Markdown mode uses a plain textarea with toolbar support.
  Content syncs between modes using MDEx (markdown→HTML) and client-side
  HTML→markdown conversion.

  ## Usage

      import Leaf, only: [leaf_editor: 1]

      <.leaf_editor
        id="my-editor"
        content={@content}
        mode={:visual}
        preset={:advanced}
        toolbar={[:image, :video]}
        placeholder="Write something..."
        readonly={false}
        height="480px"
        debounce={400}
      />

  ## Presets

  - `:advanced` (default) — Full toolbar with all formatting options
  - `:simple` — Compact toolbar for comments/lightweight editing:
    undo/redo, bold, italic, strikethrough, inline code, lists, link, emoji, clear formatting

  ## Messages Sent to Parent

  To the LiveView by default; with `notify: {module, id}`, to that LiveComponent
  instead, as `send_update(module, id: id, leaf: message)`.

  - `{:leaf_changed, %{editor_id, markdown, html}}` — Content updated
  - `{:leaf_flushed, %{editor_id, ref, markdown, html}}` — Reply to an
    explicit `action: :flush` that carried a `ref` (see "Flushing" below)
  - `{:leaf_insert_request, %{editor_id, type: :image | :video}}` — Insert requested
  - `{:leaf_mode_changed, %{editor_id, mode: :visual | :markdown}}` — Mode switched
  - `{:leaf_suggest, %{editor_id, trigger, query, seq}}` — Inline suggestion
    requested (only when `suggestions` is configured; see below)
  - `{:leaf_submit, %{editor_id, markdown, html}}` — Enter was pressed in an
    editor with `submit_on_enter` (the default for `chrome={:minimal}`)
  - `{:leaf_toolbar_action, %{editor_id, id, selection}}` — A `toolbar_extra`
    button was pressed. `selection` is `%{text, range, markdown, bookmark}`:
    the selected markdown and a bookmark on it (see "Bookmarks" below)
  - `{:leaf_bookmark, %{editor_id, bookmark, status}}` — The outcome of
    `:apply_bookmark`: `:applied`, `:conflict` (the passage was edited),
    `:unknown` (discarded, or the document was replaced) or `:unsupported`
    (HTML mode, or a read-only editor)
  - `{:leaf_paste_image, %{editor_id, data_url, name, mime}}` — A picture was
    pasted or dropped (`upload_handler` and `emit_events` set)
  - `{:leaf_focus, …}`, `{:leaf_blur, …}`, `{:leaf_selection_changed, %{text,
    range}}` — with `emit_events`
  - `{:leaf_resolve_links, %{editor_id, targets, seq}}` and
    `{:leaf_link_clicked, %{editor_id, target, heading, href, modifier}}` —
    with `wiki_links`
  - `{:leaf_ready, …}`, `{:leaf_operation, …}`, `{:leaf_awareness, …}`,
    `{:leaf_resync, …}` — live editing; `Leaf.Collab.join/2` handles them

  Commands (`send_update(Leaf, id: …, action: …)`): `:set_content`,
  `:set_mode`, `:insert_image`, `:insert_markdown`, `:flush`, `:mark_saved`, `:focus`,
  `:suggestions`, `:link_targets`, `:apply_bookmark`, `:discard_bookmark`, and
  for live editing `:apply_operation`, `:revision`, `:peer_cursors`.

  ## Bookmarks (a delayed edit)

  A `toolbar_extra` action whose answer takes a while — a proofreading
  proposal, say — need not freeze the writer. The action's `selection`
  carries a `bookmark` on the selected passage (or on the caret), and the
  passage as `markdown`. Later:

      send_update(Leaf, id: "my-editor", action: :apply_bookmark,
        bookmark: bookmark, markdown: replacement)

  replaces exactly that passage — even if the writer has since moved the
  caret, or edited elsewhere — as one edit that one Undo reverses, sent to
  the host as an ordinary `{:leaf_changed, …}`. If the passage itself was
  edited or deleted, nothing changes and the answer is `:conflict`. The
  answer arrives as `{:leaf_bookmark, %{bookmark: …, status: …}}`. An empty
  passage (a caret) inserts. `action: :discard_bookmark` forgets one the
  writer declined. Works in visual, hybrid and markdown modes.

  ## Flushing (save before navigate)

  `send_update(Leaf, id: …, action: :flush)` tells the client to push its
  pending keystrokes immediately. On its own that reply is an ordinary
  `{:leaf_changed, …}` — indistinguishable from the debounce firing — so a
  host that needs to *await* the flush (version switch, language switch,
  translation enqueue) passes a correlation `ref`:

      send_update(Leaf, id: "content-editor", action: :flush, ref: "save-42")

  The client echoes it back on a dedicated message, after the matching
  `{:leaf_changed, …}`:

      def handle_info({:leaf_flushed, %{ref: "save-42", markdown: md}}, socket) do
        # every keystroke is in; safe to persist and navigate
      end

  `ref` must be JSON-encodable (a string or integer). Without a `ref` no
  `{:leaf_flushed, …}` is sent at all, so hosts written against older
  versions keep their exact behaviour — a `handle_info/2` that does not
  match the new message can never be reached by accident.

  ## Inline Suggestions

  The editor can offer a popup as the writer types a trigger character —
  `#` for tags, `@` for people, `/` for components, `:` for emoji. It knows
  nothing about any of those: it detects a configured trigger, asks the host
  what matches, renders the list and inserts the pick.

      <.leaf_editor
        id="post-content-editor"
        content={@content}
        suggestions={[
          %{
            trigger: "#",
            boundary: :word_start,
            token: ~r/[\\p{L}\\p{N}_-]/u,
            first_char: ~r/\\p{L}/u,
            max_length: 30,
            min_chars: 0,
            debounce: 150,
            max_results: 10,
            allow_create: true,
            insert_suffix: " ",
            label: "Tags"
          }
        ]}
      />

  Every key but `:trigger` is optional. Keys may be atoms or strings, and
  `:token` / `:first_char` take either a `Regex` or a raw character-class
  string.

  | Key | Default | Meaning |
  | --- | --- | --- |
  | `:trigger` | — | Required. The character(s) that open the popup. |
  | `:boundary` | `:word_start` | Where a token may start: `:word_start` (start of input, whitespace or `(`), `:line_start`, `:not_line_start` (like `:word_start`, but never the first character of a line), or `:any`. |
  | `:token` | `~r/[\\p{L}\\p{N}_-]/u` | Characters that continue the token. Typing anything else closes the popup. |
  | `:first_char` | none | Extra constraint on the first character after the trigger. |
  | `:min_chars` | `0` | Query length before the popup opens. `0` opens on the bare trigger. |
  | `:max_length` | unlimited | Longest token that still counts. |
  | `:debounce` | `150` | Milliseconds before the query goes to the host. |
  | `:max_results` | `10` | Rows rendered from the host's reply. |
  | `:allow_create` | `false` | Adds a "Create …" row when nothing matches exactly. |
  | `:keep_trigger` | `true` | Whether the accepted text keeps the trigger. `#` and `@` keep it; a `/` command menu sets `false` so `/im` becomes `<Image />`, not `/<Image />`. |
  | `:insert_suffix` | `" "` | Appended after the accepted value. |
  | `:label` | none | Heading shown above the list. |
  | `:exclude` | `[:code, :link]` | Contexts where the popup must not open. |

  ### The round trip

  A request arrives as a message to the host LiveView, and the reply goes
  back through `send_update/2` — the same shape as every other Leaf command:

      def handle_info({:leaf_suggest, %{editor_id: id, trigger: "#", query: q, seq: seq}}, socket) do
        results =
          Enum.map(Hashtags.suggest(socket.assigns.group, q, limit: 10), fn tag ->
            %{value: tag.name, label: "#" <> tag.name, sublabel: "\#{tag.count} posts", icon: "hero-hashtag"}
          end)

        send_update(Leaf, id: id, action: :suggestions, trigger: "#", query: q, seq: seq, results: results)
        {:noreply, socket}
      end

  Results may also be plain strings (`["elixir", "phoenix"]`). `:icon` is a
  CSS class name (the heroicons convention) and is rendered only when given,
  so an app without that plugin never shows an empty gutter.

  A person can show their face instead: `avatar: %{url: "/u/anna.jpg",
  initials: "AK"}` (either key alone, or a bare URL string) draws a round
  20px picture before the label, the initials while it loads, when it fails,
  or when there is no URL. A URL that is not http(s), relative or a raster
  `data:` image is not used. An avatar takes the place of `:icon`.

  Two rules outrank the shape of any of this:

  - **Stale replies are dropped.** Keystrokes routinely outrun a round trip,
    so echo `trigger`, `query` and `seq` back unchanged — the client matches
    on all three and ignores anything superseded.
  - **Typing is never blocked.** A host that never answers gets a short
    spinner and then the popup closes on its own. A hand-typed `#tag` is
    already valid; this is an enhancement over something that works without
    it.

  ### What the popup will not do

  With `exclude: [:code, :link]` (the default) the popup stays shut inside
  fenced and inline code, inside a markdown link/image destination
  (`[jump](#section)`), and — via the `:word_start` boundary — after a
  non-space character, which covers URL fragments like `/page#section`.
  The checks are client-side approximations: in the visual and hybrid modes
  they ask the DOM for `<code>` / `<pre>` / `<a>` ancestors, in the markdown
  and HTML modes they count delimiters. A stray popup is cosmetic — nothing
  is ever written to the document except by accepting a row.

  One case worth knowing about `#` specifically. In markdown a heading is
  `#` followed by a **space** — `# Notes` is a heading, `#notes` is a
  paragraph containing a tag, and the editor's hybrid preview agrees with
  MDEx on this. But a lone `#` on an otherwise empty line is a valid (empty)
  heading, so with `min_chars: 0` that single keystroke both renders as a
  heading and opens the tag popup. It resolves itself on the next character:
  a letter makes it a tag, a space makes it a heading. Set `min_chars: 1` if
  you would rather the popup never appear in that ambiguous moment, or
  `boundary: :not_line_start` to keep the popup off the first column
  entirely — then `#` opens a heading and `#tag` mid-line opens the popup,
  with no keystroke where both are live.

  ### Hashtag styling

  Configuring a `#` trigger also tells Leaf that `#` means "tag" in this
  editor, so hashtags render as tinted, slightly-italic tokens in the
  visual and hybrid surfaces instead of reading as ordinary prose. It is
  purely a decoration — the markdown stays `#tag` and serialization is
  unchanged. An editor with no `#` trigger gets no hashtag styling, so a
  document that uses `#` for issue numbers is left alone.

  ### Interaction

  ↑/↓ move (wrapping), Enter and Tab accept, Escape dismisses. While the
  popup is open Enter neither inserts a newline, nor continues a list, nor
  submits the surrounding form. Clicking a row does not steal focus from the
  editor. The popup is portaled to `<body>`, anchored to the caret, flips
  above it when there is no room below, and never opens mid-IME-composition.

  ### Testing a trigger

  The popup lives entirely on the client, so a LiveView test drives the
  server half directly:

      render_hook(view, "suggest", %{"trigger" => "#", "query" => "eli", "seq" => 1})
      assert_receive {:leaf_suggest, %{trigger: "#", query: "eli", seq: 1}}

  Popup DOM carries stable hooks for browser-level tests: the popup is
  `#\#{editor_id}-suggest`, rows are `[data-leaf-suggest-index]` and carry
  `data-leaf-suggest-value` and `data-leaf-suggest-kind`
  (`"result"` / `"create"`).

  ## Custom component tags (`preserve_tags`)

  > #### Read this before putting component tags through the editor {: .warning}
  >
  > Markdown holding custom tags — `<Hero />`, `<Showcase>…</Showcase>` —
  > **must** declare them in `preserve_tags`. Without it the visual and
  > hybrid surfaces flatten each one into loose paragraphs on the first
  > keystroke, and autosave writes that back over the original. Leaf logs
  > a warning (see below) the first time it sees an undeclared PascalCase
  > tag, but the declaration is what actually protects the content.

      <.leaf_editor
        id="post-content-editor"
        content={@content}
        preserve_tags={["Hero", "Showcase", "Note", "Audio", "EntityForm"]}
      />

  A declared tag is pulled out before the markdown parser runs, rendered
  as an **atomic block** — non-editable, so nothing inside it can be
  corrupted in place — and restored verbatim on the way back out, so the
  source round-trips byte for byte.

  The block reads as a *preview of the component*, not as its source.
  Known attribute names map to typographic roles and are typeset in the
  editor's own prose voice:

  | Role | Attribute names |
  | --- | --- |
  | Eyebrow | `kicker`, `eyebrow`, `overline`, `badge`, `category` |
  | Title | `title`, `heading`, `headline`, `name`, and `label` with no link |
  | Supporting text | `subtitle`, `subheading`, `tagline`, `description`, `summary`, `caption`, `blurb`, `text`, `body`, `alt` |
  | Banner | `image`, `img`, `poster`, `thumbnail`, `cover`, `background`, `avatar`, `photo`, `banner`, and an image-shaped `src` |
  | Call to action | `label`/`cta`/`button` next to `href`/`url`/`link`/`to` |

  Children render as formatted text, so bold and links inside
  `<Header>…</Header>` are visible while you write. Anything with no role
  falls through to a small, faint source line — for those there is nothing
  better to say. A tag with nothing to show collapses to its nameplate.

  This is a convention, not a contract: Leaf has never seen your `<Hero>`,
  so getting it wrong costs nothing beyond an attribute landing on the
  source line. The scale stays close to prose on purpose — a placeholder
  that reads like a document, not an imitation of the published component.

  **Double-click** a block to edit its raw source in place; ⌘/Ctrl+Enter
  or the Save button commits, Escape cancels.

  When `preserve_tags` is missing a tag that the content uses, Leaf emits
  a one-off `Logger.warning` naming it. Disable with:

      config :leaf, warn_unpreserved_tags: false

  ## Security Note

  Markdown may carry raw HTML, and Leaf writes some itself (figures, details,
  sized images), so it is rendered with raw HTML allowed — and then passed
  through an allow-list (`Leaf.Sanitizer`) before it reaches the page: tags
  and attributes Leaf's own markup uses, URLs that are relative or `http`,
  `https`, `mailto`, `tel`. A `<script>`, an `on*` handler or a `javascript:`
  link in a document is dropped, whoever typed it — with live editing that is
  another collaborator's browser. The client refuses the same URLs in its link
  and image dialogs and strips them from pasted markup.

  The `deny` list is a UX layer on top of that, not a security boundary.
  The markdown a host saves is still the writer's text: render it on a public
  page through a sanitizer of your own, as you would any user content.

  ## Minimal input

  `chrome={:minimal}` is the hybrid editor with nothing drawn around it, for
  a one-line input such as "add a task": no toolbar, no mode switcher, no
  selection bubble, no counters and no border (wrap it in your own). The
  height grows with the text, markdown shortcuts and Ctrl/⌘+B-style keys
  still work. Pass `badge` ("task", "note") for a small label in the
  bottom-right corner saying what the input is; there is none by default.

  Enter submits; Shift+Enter breaks the line:

      <.leaf_editor id="new-task" chrome={:minimal} badge="task"
                    placeholder="Add a task…" />

      def handle_info({:leaf_submit, %{editor_id: "new-task", markdown: md}}, socket) do
        send_update(Leaf, id: "new-task", action: :set_content, content: "")
        {:noreply, create_task(socket, md)}
      end

  Leaf does not clear itself, so a host can keep the text when saving
  fails. `submit_on_enter` works with the full chrome too.

  ## Denying features

  `deny` removes affordances entirely — the markup is never rendered, and
  the matching client paths refuse to act, so it is one rule rather than a
  default a stray click can talk its way past.

  | Atom | Effect |
  | --- | --- |
  | `:links` | No link button; `<a>`/`[…](…)` stripped from content |
  | `:images` | No image button; `<img>`/`![…](…)` stripped from content |
  | `:video` | No video button |
  | `:visual_mode` | No visual tab, in any switcher |
  | `:hybrid_mode` | No hybrid tab, in any switcher |
  | `:markdown_mode` | No markdown tab, in any switcher |
  | `:html_mode` | No HTML tab, in any switcher |

  A host whose documents are built from custom component tags typically
  wants the markdown surface only — the visual surfaces cannot edit an
  atomic block's source anyway:

      <.leaf_editor id="content-editor" mode={:markdown}
                    deny={[:visual_mode, :hybrid_mode]} … />

  Denying the mode the host also passed as `mode` falls back to the first
  allowed mode in `:hybrid`, `:visual`, `:markdown`, `:html` order.
  Denying *every* mode raises — it is always a mistake. When only one mode
  survives the switcher is hidden rather than rendered as a single dead tab.

  ## Commands from Parent

  Use `send_update/2`:

      send_update(Leaf, id: "my-editor", action: :insert_image, url: "https://...", alt: "description")
      send_update(Leaf, id: "my-editor", action: :set_content, content: "# Hello")
      send_update(Leaf, id: "my-editor", action: :set_mode, mode: :visual)
      send_update(Leaf, id: "my-editor", action: :flush, ref: "save-42")
      send_update(Leaf, id: "my-editor", action: :mark_saved)
      send_update(Leaf, id: "my-editor", action: :focus, at: :end)

  `:set_content` re-baselines the dirty snapshot by default — replacing the
  content programmatically is not a user edit, so an untouched editor still
  reads clean and `protect_navigation` does not prompt. Pass
  `mark_saved: false` to keep the old baseline (i.e. treat the new content
  as unsaved work).

  `:mark_saved` takes the editor's current content as the saved baseline.
  A host that saves asynchronously should say what it saved instead:

      send_update(Leaf, id: "my-editor", action: :mark_saved, content: markdown)

  where `markdown` is the text of the `{:leaf_flushed, …}` or
  `{:leaf_changed, …}` it stored, unmodified. Whatever was typed after that
  snapshot still counts as unsaved, so `protect_navigation` keeps prompting
  until it is saved too.

  ## JS Setup

  Add to your app.js:

      import "../../../deps/leaf/priv/static/assets/leaf.js"

      let Hooks = {
        Leaf: window.LeafHooks.Leaf,
        // ... your other hooks
      }

  ### Checking the bundle is present and current

  Leaf does not bundle its own JS into the host — an editor whose hook
  never attaches renders, looks ordinary and does nothing at all. Two
  things guard against losing an afternoon to that:

  - If the hook has not attached shortly after paint, the editor logs a
    console error naming the likely causes. It stays on its loading
    shimmer rather than pretending to be an editor.
  - `window.LeafHooks.version` reports the version of the loaded bundle.
    Compare it against `Leaf.js_version/0` (which equals the `:leaf`
    application version) to catch a **vendored** copy that stayed behind
    after `mix deps.update leaf`:

        if Leaf.js_version() != vendored_version_from_somewhere do
          Logger.warning("Vendored leaf.js is stale")
        end

    The client does the same check itself whenever the server-rendered
    `data-leaf-js-version` disagrees with the loaded bundle, and warns.

  ## Gettext (optional)

  To enable translations, configure a gettext backend:

      config :leaf, :gettext_backend, MyApp.Gettext

  Otherwise, English strings are used as-is.

  Leaf ships its own catalog template at `priv/gettext/leaf.pot` — a
  host's `mix gettext.extract` cannot see msgids living in a dependency's
  source, so copy it in and merge instead of extracting:

      cp deps/leaf/priv/gettext/leaf.pot priv/gettext/leaf.pot
      mix gettext.merge priv/gettext

  Then translate `priv/gettext/<locale>/LC_MESSAGES/leaf.po`. Lookups try
  the `"leaf"` domain first and fall back to the `"default"` domain, so
  hosts that would rather keep every string in `default.po` can append the
  msgids there and skip the extra domain.

  The strings leaf.js draws itself (popovers, dialogs, the block menu) are in
  the catalog too, and reach the browser translated as `data-leaf-i18n`.
  """

  use Phoenix.LiveComponent

  import Leaf.Translate, only: [t: 1]
  import Leaf.Styles, only: [loading_state_css: 1]

  import Leaf.PreservedTags,
    only: [
      extract_preserved_tags: 2,
      preserved_chip: 3,
      normalize_tag_previews: 1
    ]

  import Leaf.Markdown,
    only: [
      markdown_to_html: 2,
      sanitize_html: 2,
      sanitize_markdown: 2
    ]

  import Phoenix.HTML, only: [raw: 1]

  require Logger

  # Mode preference order. `normalize_mode/2` falls back along this list
  # when the requested mode is denied, so a host that denies its own
  # `mode:` lands somewhere sensible instead of somewhere arbitrary.
  @mode_order [:hybrid, :visual, :markdown, :html]

  @doc """
  The version of the JS bundle this library ships, as a string.

  Equals the `:leaf` application version. Hosts that **vendor**
  `priv/static/assets/leaf.js` into their own asset pipeline (rather than
  importing it from `deps/`) can compare this against
  `window.LeafHooks.version` to catch a copy that stayed behind after
  `mix deps.update leaf` — the editor renders identically either way, so
  a stale bundle is otherwise silent.
  """
  @spec js_version() :: String.t()
  def js_version do
    case :application.get_key(:leaf, :vsn) do
      {:ok, vsn} -> List.to_string(vsn)
      _ -> "unknown"
    end
  end

  @doc """
  Renders a Leaf editor as a function component.

  This is a convenience wrapper around the `Leaf` LiveComponent.
  Import it in your view helpers:

      import Leaf, only: [leaf_editor: 1]

  Then use it in your templates:

      <.leaf_editor id="my-editor" content={@content} />

  All attributes are passed through to the underlying LiveComponent.
  """
  attr(:id, :string, required: true)
  attr(:content, :string, default: "")
  attr(:mode, :atom, default: :hybrid, values: [:visual, :hybrid, :markdown, :html])
  attr(:preset, :atom, default: :advanced, values: [:advanced, :simple])
  attr(:toolbar, :list, default: [])

  attr(:deny, :list,
    default: [],
    doc: """
    Features to remove entirely: `:links`, `:images`, `:video`,
    `:visual_mode`, `:hybrid_mode`, `:markdown_mode`, `:html_mode`. Denied
    modes lose their tab in every switcher and refuse a `:set_mode`
    command. Denying all four modes raises.
    """
  )

  attr(:placeholder, :string, default: "Write something...")
  attr(:readonly, :boolean, default: false)

  attr(:chrome, :atom,
    default: :full,
    values: [:full, :minimal],
    doc: """
    How much editor is drawn around the text. `:full` (default) is the
    toolbar, the mode switcher and the counters footer. `:minimal` is the
    hybrid surface and nothing else, for a one-line input such as "add a
    task": no toolbar, no switcher, no selection bubble, no counters, no
    border, and the height grows with the text. Markdown shortcuts and
    keyboard formatting still work. Enter submits (see `:submit_on_enter`)
    and a `:badge`, if given, sits in the bottom-right corner. A minimal editor is
    always in `:hybrid` mode, so denying `:hybrid_mode` with it raises.
    """
  )

  attr(:badge, :string,
    default: nil,
    doc: """
    Small text in the bottom-right corner of a `chrome={:minimal}` editor,
    saying what the input is ("task"). None by default (`nil` or `""`).
    Not drawn with the full chrome.
    """
  )

  attr(:inset, :boolean,
    default: true,
    doc: """
    With `chrome={:minimal}`: `false` drops the surface's padding and makes
    the minimum height one line, for an editor that sits inside the host's
    own padded box. The padding can also be set outright with the CSS
    variable `--leaf-minimal-padding`; Leaf's own rules have zero
    specificity, so any host rule wins.
    """
  )

  attr(:submit_on_enter, :boolean,
    default: nil,
    doc: """
    Enter sends `{:leaf_submit, %{editor_id, markdown, html}}` to the
    parent instead of starting a new paragraph; Shift+Enter still breaks
    the line. Defaults to `true` with `chrome={:minimal}` and `false`
    otherwise. Enter inside an open suggestion list picks the item, and
    an empty editor submits nothing. Leaf does not clear itself: reply
    with `send_update(Leaf, id: …, action: :set_content, content: "")`.
    """
  )

  attr(:height, :string,
    default: nil,
    doc: ~s|Surface height. `nil` means `"480px"`, or `"auto"` with `chrome={:minimal}`.|
  )

  attr(:min_height, :string, default: nil)
  attr(:max_height, :string, default: nil)
  attr(:debounce, :integer, default: 400)
  attr(:flush_on_blur, :boolean, default: true)
  attr(:emit_events, :boolean, default: false)

  attr(:autofocus, :boolean,
    default: false,
    doc:
      "Put the caret in the editor, at the end, as soon as it mounts — for an editor opened to be typed in straight away."
  )

  attr(:notify, :any,
    default: nil,
    doc: """
    Where Leaf's messages go. `nil` sends them to the LiveView, as always.
    `{module, id}` sends each one to that LiveComponent instead, as
    `send_update(module, id: id, leaf: message)` — for an editor inside a
    component, which shares the LiveView's process and has no `handle_info`.
    """
  )

  attr(:toolbar_extra, :list,
    default: [],
    doc: """
    Host-defined toolbar buttons. Each entry is a map (atom or string
    keys):

    - `:id` — required; echoed back as `{:leaf_toolbar_action, %{id: id}}`
    - `:label` — text shown on the button
    - `:title` — tooltip / aria-label
    - `:icon` — **rendered as raw markup** so an inline `<svg>` works.
      That makes it trusted HTML: never build it from user-influenced
      input, or you have an XSS. Use `:glyph` for a built-in icon name
      instead when you don't need custom artwork.
    - `:glyph` — name of a bundled icon, used in the overflow menus
    - `:class` — extra classes on the button
    - `:collapse` — `false` pins the button to the main toolbar row
      instead of letting it fold into the "More" menu when the toolbar
      gets narrow. Use it for the actions your documents are actually
      built from; leave it unset for secondary tools.
    """
  )

  attr(:toolbar_layout, :atom, default: :fixed, values: [:fixed, :floating, :both])

  attr(:tag_edit, :any,
    default: nil,
    doc: """
    Who edits a preserved tag when the writer double-clicks its block (or
    presses Enter on a selected one). `nil` (the default): Leaf, with its
    raw source editor. `:host`, or a list of tag names (`["Video", "Image"]`):
    the host, for those tags — Leaf sends `{:leaf_tag_edit, %{…}}` instead of
    opening its editor, and the host answers with `action: :replace_tag`,
    `:release_tag` or `:edit_tag_source`. See "Editing a preserved tag with
    your own form" in the README.
    """
  )

  attr(:preserve_tags, :list,
    default: [],
    doc: """
    Custom component tag names (`["Hero", "Showcase"]`) to protect from
    the HTML round-trip. **Required** for any content using such tags —
    see the "Custom component tags" section; without it the visual and
    hybrid surfaces flatten them into loose paragraphs.
    """
  )

  attr(:media_url, :any,
    default: nil,
    doc: """
    A function `(tag_name, attrs) -> url | nil` that lets a host say which
    picture a preserved tag stands for. `attrs` is a map of the tag's
    attributes (`%{"file_uuid" => "…", "alt" => "…"}`); return a URL to draw
    it as a thumbnail, or `nil` for none. Leaf cannot guess that a
    `file_uuid` is an image or turn it into a URL, so without this a
    `<Image file_uuid="…"/>` or a `<Gallery>` of them previews as text.
    Asked while the document is drawn, and again when a tag is inserted from
    the host, so keep it cheap. A raise is treated as `nil`.
    """
  )

  attr(:tag_previews, :map,
    default: %{},
    doc: """
    How a preserved tag looks in the editor, as `%{"Tag" => kind}`. By
    default every preserved tag is the same generic box (nameplate, title,
    attributes as a faint source line), which tells a writer little about
    what the component will be. A kind draws it like the thing it is:

    - `:headline` — the body text, set large. Attributes stay out of sight.
    - `:split` — a picture beside its text, on the side the tag's `side`
      attribute names (default left). The picture is the host's `:media_url`
      or an image-shaped `src`; with none, a placeholder says so.
    - `:button` — the body or `label`, drawn as a button, with its `href`.
    - `:frame` — an embedded page: its `title`, `src` and `height`.
    - `:audio` — a player bar with the tag's `title`.

    A tag with no entry, or an unknown kind, keeps the generic box. Only the
    block form (a tag on its own line) uses a kind; inline tags stay words.
    """
  )

  attr(:maxlength, :integer,
    default: nil,
    doc: """
    Character cap, kept by the browser while typing and pasting. It is a
    courtesy to the writer, not a guarantee: a host that must enforce a
    length validates the text it saves.
    """
  )

  attr(:spellcheck, :boolean, default: true)
  attr(:dir, :string, default: "ltr", values: ["ltr", "rtl", "auto"])
  attr(:smart_typography, :boolean, default: false)
  attr(:export, :boolean, default: false)
  attr(:protect_navigation, :boolean, default: false)

  attr(:save_status, :atom,
    default: nil,
    values: [nil, :saved, :saving, :unsaved]
  )

  attr(:suggestions, :list, default: [])

  # Obsidian-style `[[Target]]` links. `%{resolve: true}` turns the decoration
  # on and asks the host to resolve targets; only the host knows which notes
  # exist. Off by default, so a document using `[[…]]` for something else is
  # untouched.
  attr(:wiki_links, :any, default: nil)

  # Mention tokens — `@[type:id|Label]` (a person) and `#[type:id|Label]` (a
  # record), phoenix_kit's mention grammar — shown as "@Label" / "#Label"
  # chips instead of their source, and kept byte for byte when the document
  # is written back (visual mode would otherwise escape the `[`). Leaf only
  # displays them: what the popup offers, and what a mention links to, are the
  # host's (`suggestions`). Off by default. Each chip carries the token's
  # parts — `data-leaf-mention-type` ("user", "project", …) and
  # `data-leaf-mention-id` — beside `data-leaf-mention-raw`, so a host can
  # style or decorate it (a face beside a person) with its own CSS or JS.
  attr(:mentions, :boolean, default: false)

  # Multi-user editing. `%{operations: true}` makes the editor emit what
  # CHANGED alongside the snapshot it already sends, which is what a host needs
  # to merge two people's edits. `%{awareness: true}` additionally reports
  # where this editor's caret is, and renders the carets the host sends back.
  # Both off by default; a host that only wants the markdown sees exactly the
  # traffic it always did.
  attr(:collaboration, :any, default: nil)
  # Diagnostics for dead keystrokes: arms the typing/mouse trace and mirrors
  # it into an on-page panel, so a reporter can paste what happened without
  # opening a console. A debugging aid, not a shipping switch.
  attr(:debug_typing, :boolean, default: false)
  attr(:gettext_backend, :any, default: nil)
  attr(:upload_handler, :any, default: nil)
  attr(:sync_input_name, :string, default: nil)
  attr(:class, :string, default: nil)

  attr(:script_nonce, :string,
    default: "",
    doc: """
    CSP nonce applied to the bundle-presence `<script>` (see
    `:bundle_check`), and to the inline `<style>` block unless
    `:style_nonce` is given.
    """
  )

  attr(:style_nonce, :string,
    default: nil,
    doc: """
    CSP nonce for the inline `<style>` block, for a page whose
    `style-src` allows only nonced styles. Defaults to `:script_nonce`
    for the block. Giving it also moves the editor's few inline `style`
    attributes, which such a policy blocks, into `data-leaf-style`, applied
    by the hook. The stylesheet the JS bundle adds takes its nonce from the
    page. See "Content-Security-Policy" in the README.
    """
  )

  attr(:appearance, :map,
    default: nil,
    doc: """
    The writing surface's font, text size, line spacing and column width,
    for a host that lets each writer choose: `%{font_family: :serif,
    font_size: 18, line_height: 1.7, column_width: "68ch"}`. Change it at
    any time — the text reflows in place, keeping the caret and unsaved
    edits. `nil` is Leaf's defaults. See `Leaf.Appearance`.
    """
  )

  attr(:bundle_check, :boolean,
    default: true,
    doc: """
    Emit the tiny inline `<script>` that logs a console error when the
    Leaf JS hook never attaches — the difference between "the editor
    silently does nothing" and a one-line diagnosis.

    Set `false` for a host whose CSP forbids inline scripts and which
    cannot supply a `script_nonce`; the check is a diagnostic, nothing
    depends on it. Everything else about the editor is unaffected.
    """
  )

  attr(:loading_preset, :atom,
    default: :random,
    values: [
      :default,
      :random,
      :unpuzzling,
      :brewing,
      :polishing,
      :composing,
      :crafting,
      :tidying
    ]
  )

  attr(:loading_text, :string, default: nil)
  attr(:rest, :global)

  def leaf_editor(assigns) do
    ~H"""
    <.live_component module={Leaf} {assigns} />
    """
  end

  @impl true
  def mount(socket) do
    {:ok,
     socket
     |> assign_new(:content, fn -> "" end)
     |> assign_new(:preset, fn -> :advanced end)
     |> assign_new(:toolbar, fn -> [] end)
     |> assign_new(:deny, fn -> [] end)
     |> assign_new(:placeholder, fn -> "Write something..." end)
     |> assign_new(:height, fn -> nil end)
     |> assign_new(:chrome, fn -> :full end)
     |> assign_new(:badge, fn -> nil end)
     |> assign_new(:submit_on_enter, fn -> nil end)
     |> assign_new(:inset, fn -> true end)
     |> assign_new(:min_height, fn -> nil end)
     |> assign_new(:max_height, fn -> nil end)
     |> assign_new(:debounce, fn -> 400 end)
     |> assign_new(:flush_on_blur, fn -> true end)
     |> assign_new(:autofocus, fn -> false end)
     |> assign_new(:emit_events, fn -> false end)
     |> assign_new(:toolbar_extra, fn -> [] end)
     |> assign_new(:toolbar_layout, fn -> :fixed end)
     |> assign_new(:preserve_tags, fn -> [] end)
     |> assign_new(:tag_edit, fn -> nil end)
     |> assign_new(:maxlength, fn -> nil end)
     |> assign_new(:spellcheck, fn -> true end)
     |> assign_new(:dir, fn -> "ltr" end)
     |> assign_new(:smart_typography, fn -> false end)
     |> assign_new(:export, fn -> false end)
     |> assign_new(:protect_navigation, fn -> false end)
     |> assign_new(:save_status, fn -> nil end)
     |> assign_new(:suggestions, fn -> [] end)
     |> assign_new(:wiki_links, fn -> nil end)
     |> assign_new(:mentions, fn -> false end)
     |> assign_new(:collaboration, fn -> nil end)
     |> assign_new(:debug_typing, fn -> false end)
     |> assign_new(:gettext_backend, fn -> nil end)
     |> assign_new(:readonly, fn -> false end)
     |> assign_new(:upload_handler, fn -> nil end)
     |> assign_new(:sync_input_name, fn -> nil end)
     |> assign_new(:loading_preset, fn -> :random end)
     |> assign_new(:loading_text, fn -> nil end)
     |> assign_new(:class, fn -> nil end)
     |> assign_new(:script_nonce, fn -> "" end)
     |> assign_new(:style_nonce, fn -> nil end)
     |> assign_new(:appearance, fn -> nil end)
     |> assign_new(:bundle_check, fn -> true end)}
  end

  @impl true
  def update(%{action: :insert_image, url: url} = assigns, socket) do
    alt = Map.get(assigns, :alt, "")

    {:ok,
     push_event(socket, "leaf-command:#{socket.assigns.id}", %{
       action: "insert_image",
       url: url,
       alt: alt
     })}
  end

  # Replacing the content programmatically is not a user edit, so the
  # dirty snapshot is re-baselined alongside it — otherwise loading a
  # different version (or a collaborative sync) leaves `protect_navigation`
  # accusing the writer of unsaved work they never did. `mark_saved: false`
  # opts out, for the rare case where the new content really is a draft.
  def update(%{action: :set_content, content: content} = assigns, socket) do
    deny = Map.get(socket.assigns, :deny, [])
    sanitized_markdown = sanitize_markdown(content, deny)

    html =
      sanitized_markdown
      |> markdown_to_html(render_opts(socket))
      |> sanitize_html(deny)

    {:ok,
     socket
     |> assign(:content, sanitized_markdown)
     |> assign(:visual_html, html)
     |> assign_rendered(sanitized_markdown, html)
     |> push_event("leaf-command:#{socket.assigns.id}", %{
       action: "set_content",
       content: sanitized_markdown,
       html: html,
       mark_saved: Map.get(assigns, :mark_saved, true) != false
     })}
  end

  # Ask the editor for the text it is holding. Sent when its fingerprint does
  # not match the host's, so the host can report which character parted company
  # rather than only that something did.
  def update(%{action: :debug_snapshot}, socket) do
    {:ok, push_event(socket, "leaf-debug-snapshot:#{socket.assigns.id}", %{})}
  end

  # Tell the editor which version of the document it is now working from, so
  # the next edit it sends says what it was written against. Sent to the author
  # of an edit once the host has placed it; peers learn it from the operation.
  def update(%{action: :revision, revision: revision} = assigns, socket) do
    {:ok,
     socket
     |> assign(:collab_revision, revision)
     |> assign(:collab_settled_seq, Map.get(assigns, :seq))
     |> push_event("leaf-revision:#{socket.assigns.id}", %{
       revision: revision,
       # Which of this editor's own edits this settles. Until an edit is
       # settled it has to be counted when placing everybody else's.
       seq: Map.get(assigns, :seq)
     })}
  end

  # Show other people's carets in this editor. `cursors` is a list of
  # `%{id:, label:, color:, offset:}`, and an empty list clears them.
  #
  # The offset is a character position in the document's rendered text with
  # hybrid mode's markdown markers excluded — the coordinate system `awareness`
  # reports in, chosen because it is the same in every session viewing the
  # document, which a raw DOM offset is not: hybrid shows the markdown of
  # whichever block that session's own caret is in.
  def update(%{action: :peer_cursors, cursors: cursors}, socket) do
    {:ok,
     push_event(socket, "leaf-peer-cursors:#{socket.assigns.id}", %{
       cursors: Enum.map(cursors, &normalize_cursor/1)
     })}
  end

  @doc """
  Apply someone else's edit to this editor without disturbing the local caret.

  `content` is the full document after the edit and `op` is the splice that
  produced it (`%{at:, remove:, insert:}`), in markdown character offsets.
  Both are needed: the HTML is rendered from `content` because markdown→HTML
  only happens here on the server, while `op` is what lets the client work out
  where the caret should end up.

  Nothing about this is collaboration-specific — a host replaying an edit log
  or streaming a generated document can use it the same way. It is a sibling of
  `:set_content`, differing only in that it preserves the selection instead of
  resetting it, and does not reset the undo stack.
  """
  def update(%{action: :apply_operation, content: content, op: op}, socket) do
    deny = Map.get(socket.assigns, :deny, [])
    sanitized_markdown = sanitize_markdown(content, deny)

    html =
      sanitized_markdown
      |> markdown_to_html(render_opts(socket))
      |> sanitize_html(deny)

    resync? = Map.get(op, :resync, false) == true

    {:ok,
     socket
     |> assign(:content, sanitized_markdown)
     |> assign(:visual_html, html)
     # Not `assign_rendered/3` for an ordinary edit: the editor applies it
     # itself from the event below, and what the template draws from is
     # `phx-update="ignore"` in the browser. Assigning it sent the whole
     # document down the socket three more times per keystroke of every
     # peer — the surface's html and both textareas (Leaf #26). A wholesale
     # replacement still moves the template's copy along.
     |> then(&if(resync?, do: assign_rendered(&1, sanitized_markdown, html), else: &1))
     |> assign(:collab_revision, Map.get(op, :revision))
     |> push_event("leaf-remote-operation:#{socket.assigns.id}", %{
       content: sanitized_markdown,
       html: html,
       at: Map.get(op, :at, 0),
       remove: Map.get(op, :remove, 0),
       insert: Map.get(op, :insert, ""),
       rendered: normalize_rendered(Map.get(op, :rendered)),
       revision: Map.get(op, :revision),
       # Whose edit and which of theirs, when the host says (see
       # `Leaf.Collab`): lets the editor leave that person's caret alone if
       # it was reported with this edit already in it.
       by: op |> Map.get(:by) |> then(&if(&1, do: to_string(&1))),
       seq: Map.get(op, :seq),
       # A wholesale settle-up rather than one edit: the editor drops whatever
       # it still had in the air instead of trying to place this against it.
       resync: Map.get(op, :resync, false) == true
     })}
  end

  # A denied mode is ignored outright rather than redirected: the deny list
  # is one rule, not a default the host can talk its way past. (The client
  # resolves `[data-mode-tab="…"]` to perform the switch, and that button
  # does not exist for a denied mode, so it degrades quietly there too.)
  def update(%{action: :set_mode, mode: mode}, socket)
      when mode in [:visual, :hybrid, :markdown, :html] do
    deny = Map.get(socket.assigns, :deny, [])

    if mode_denied?(mode, deny) do
      {:ok, socket}
    else
      {:ok,
       socket
       |> assign(:mode, mode)
       |> push_event("leaf-command:#{socket.assigns.id}", %{
         action: "set_mode",
         mode: to_string(mode)
       })}
    end
  end

  def update(%{action: :insert_markdown} = assigns, socket) do
    text = Map.get(assigns, :text, "")

    payload = %{action: "insert_markdown", text: text}

    # A text that is exactly one preserved tag goes in as the finished chip,
    # drawn here with the same code (and the host's `:media_url`) as when the
    # document loads. The browser can only draw a bare approximation: no
    # markdown renderer, no way to turn a `file_uuid` into a picture.
    payload =
      case inserted_chip(text, socket) do
        nil -> payload
        extra -> Map.merge(payload, extra)
      end

    {:ok, push_event(socket, "leaf-command:#{socket.assigns.id}", payload)}
  end

  # Bookmarks (#15): replace the passage a `toolbar_extra` action bookmarked,
  # or forget it. The answer comes back as `{:leaf_bookmark, …}`.
  def update(%{action: :apply_bookmark, bookmark: bookmark} = assigns, socket)
      when is_binary(bookmark) do
    {:ok,
     push_event(socket, "leaf-command:#{socket.assigns.id}", %{
       action: "apply_bookmark",
       bookmark: bookmark,
       markdown: to_string(Map.get(assigns, :markdown, ""))
     })}
  end

  def update(%{action: :discard_bookmark, bookmark: bookmark}, socket) when is_binary(bookmark) do
    {:ok,
     push_event(socket, "leaf-command:#{socket.assigns.id}", %{
       action: "discard_bookmark",
       bookmark: bookmark
     })}
  end

  # Reply to a `{:leaf_suggest, …}` request. `trigger`, `query` and `seq` are
  # echoed straight back so the client can drop replies that a later keystroke
  # already superseded — keystrokes routinely outrun a server round trip.
  def update(%{action: :suggestions} = assigns, socket) do
    {:ok,
     push_event(socket, "leaf-suggestions:#{socket.assigns.id}", %{
       trigger: to_string(Map.get(assigns, :trigger, "")),
       query: to_string(Map.get(assigns, :query, "")),
       seq: Map.get(assigns, :seq),
       results: normalize_suggestion_results(Map.get(assigns, :results, []))
     })}
  end

  # Reply to a `{:leaf_resolve_links, …}` request. `seq` is echoed back so the
  # client can drop an answer a later edit already superseded — the same guard
  # the suggestion round trip uses, and for the same reason: typing routinely
  # outruns a server round trip.
  def update(%{action: :link_targets} = assigns, socket) do
    {:ok,
     push_event(socket, "leaf-link-targets:#{socket.assigns.id}", %{
       seq: Map.get(assigns, :seq),
       targets: normalize_link_targets(Map.get(assigns, :targets, %{}))
     })}
  end

  # A bare flush produces an ordinary `{:leaf_changed, …}` and nothing
  # else — the historical behaviour. Passing `ref:` opts into a second,
  # identifiable `{:leaf_flushed, %{ref: …}}` so a host can *await* the
  # flush (save-before-navigate) instead of guessing which `:leaf_changed`
  # was the answer. The ref is echoed verbatim; keep it JSON-encodable.
  # The host's answer to `{:leaf_tag_edit, …}` (`tag_edit`, Leaf #28).
  #
  # `:replace_tag` swaps the block for `markdown` (the tag's new source) as
  # one Undo step, with an ordinary `{:leaf_changed, …}` after it; the
  # outcome comes back as `{:leaf_tag_replaced, %{ref:, status:}}` —
  # `:applied`, `:conflict` (the block was edited or deleted meanwhile) or
  # `:unknown` (no such ref). `:release_tag` forgets the ref.
  # `:edit_tag_source` opens Leaf's own source editor on the block after all.
  def update(%{action: action, ref: ref} = assigns, socket)
      when action in [:replace_tag, :release_tag, :edit_tag_source] do
    {:ok,
     push_event(socket, "leaf-command:#{socket.assigns.id}", %{
       action: Atom.to_string(action),
       ref: to_string(ref),
       markdown: if(action == :replace_tag, do: to_string(Map.get(assigns, :markdown, "")))
     })}
  end

  def update(%{action: :flush} = assigns, socket) do
    {:ok,
     push_event(socket, "leaf-command:#{socket.assigns.id}", %{
       action: "flush",
       ref: Map.get(assigns, :ref)
     })}
  end

  # Focus the editor, caret at the end (default) or the start. For a focus
  # that must happen inside a user gesture (a phone raising its keyboard),
  # call `el.leafFocus({at: "end"})` on the editor's element from host JS
  # instead: a server round trip arrives too late.
  def update(%{action: :focus} = assigns, socket) do
    at = if Map.get(assigns, :at) in [:start, "start"], do: "start", else: "end"
    {:ok, push_event(socket, "leaf-command:#{socket.assigns.id}", %{action: "focus", at: at})}
  end

  # With `content`, the client takes that text as its saved baseline, not
  # whatever the editor holds when the command arrives — so an edit made
  # while the host was writing stays unsaved.
  def update(%{action: :mark_saved} = assigns, socket) do
    payload =
      case Map.get(assigns, :content) do
        content when is_binary(content) -> %{action: "mark_saved", content: content}
        _ -> %{action: "mark_saved"}
      end

    {:ok, push_event(socket, "leaf-command:#{socket.assigns.id}", payload)}
  end

  def update(assigns, socket) do
    {parent_mode, assigns} = Map.pop(assigns, :mode, :hybrid)
    assigns = keep_live_content(assigns, socket)

    socket =
      socket
      |> assign(assigns)
      |> assign_new(:mode, fn -> parent_mode end)
      # Read by the hook once, when it mounts. Rendered from the live content
      # it would ride the whole document down in every diff after every edit.
      |> then(&assign_new(&1, :initial_markdown, fn -> &1.assigns.content end))

    deny = Map.get(socket.assigns, :deny, [])
    validate_deny!(deny)
    validate_notify!(Map.get(socket.assigns, :notify))
    chrome = validate_chrome!(Map.get(socket.assigns, :chrome, :full), deny)

    mode =
      if chrome == :minimal, do: :hybrid, else: normalize_mode(socket.assigns.mode, deny)

    socket =
      socket
      |> assign(:mode, mode)
      |> assign(:height, socket.assigns[:height] || default_height(chrome))

    socket =
      assign_new(socket, :visual_html, fn ->
        warn_unpreserved_tags(socket.assigns.content, preserve_tags(socket))

        socket.assigns.content
        |> sanitize_markdown(deny)
        |> markdown_to_html(render_opts(socket))
        |> sanitize_html(deny)
      end)

    socket =
      socket
      |> assign_new(:rendered_markdown, fn -> socket.assigns.content end)
      |> assign_new(:rendered_html, fn -> socket.assigns.visual_html end)

    {:ok, socket}
  end

  # What the template draws the document from: the content as it was when
  # the editor was mounted, or last replaced by the host (`set_content`, a
  # collaborator's operation). Not the live `:content` / `:visual_html`, which
  # every keystroke updates: rendered from those, each keystroke re-rendered
  # the component, and LiveView's patch put back everything the hook had
  # changed on the server's markup (the toolbar's overflow state, the sticky
  # placeholder) — the toolbar wrapped and unwrapped as you typed. The parts
  # that draw the document are `phx-update="ignore"` anyway: the browser
  # holds the text.
  defp assign_rendered(socket, markdown, html) do
    socket
    |> assign(:rendered_markdown, markdown)
    |> assign(:rendered_html, html)
  end

  # A parent that re-renders passes `content` again. Unchanged, it is the
  # document the editor started from, not the one it holds now — taking it
  # would make the next `{:leaf_changed, …}` report text the writer has long
  # since typed over. A changed value is a new document and is taken.
  defp keep_live_content(%{content: content} = assigns, socket) do
    case socket.assigns do
      %{host_content: ^content} -> Map.delete(assigns, :content)
      _ -> Map.put(assigns, :host_content, content)
    end
  end

  defp keep_live_content(assigns, _socket), do: assigns

  @doc false
  def strip_denied(markdown, deny) when is_binary(markdown) and is_list(deny),
    do: sanitize_markdown(markdown, deny)

  @impl true
  def render(assigns) do
    Process.put(:leaf_gettext_backend, assigns[:gettext_backend])

    deny = assigns[:deny] || []
    validate_deny!(deny)
    minimal = assigns[:chrome] == :minimal

    allowed_modes =
      if minimal, do: [:hybrid], else: Enum.reject(@mode_order, &mode_denied?(&1, deny))

    {pinned_extra, overflow_extra} =
      Enum.split_with(assigns[:toolbar_extra] || [], &(efetch(&1, :collapse) == false))

    assigns =
      assigns
      |> assign(:suggest_configs, normalized_suggestions(assigns[:suggestions] || []))
      |> assign(:allowed_modes, allowed_modes)
      # A lone tab is a dead affordance — nothing to switch to. Hide the
      # switcher entirely rather than render it.
      |> assign(:show_mode_switcher, length(allowed_modes) > 1)
      |> assign(:minimal, minimal)
      |> assign(:submit_on_enter?, submit_on_enter?(assigns))
      |> assign(:height, assigns[:height] || default_height(assigns[:chrome]))
      |> assign(:min_height, assigns[:min_height] || minimal_min_height(minimal, assigns[:inset]))
      |> assign(:badge_shown, minimal and assigns[:badge] not in [nil, ""])
      |> assign(:strict_styles, assigns[:style_nonce] not in [nil, ""])
      |> assign(:pinned_extra, pinned_extra)
      |> assign(:overflow_extra, overflow_extra)

    ~H"""
    <div
      id={@id}
      phx-hook="Leaf"
      class={["min-w-0", @class]}
      {inline_style(@strict_styles, "container-type: inline-size; container-name: leaf-editor;")}
      data-leaf-mount-state="loading"
      data-editor-id={@id}
      data-mode={to_string(@mode)}
      data-leaf-i18n={client_strings_json()}
      data-placeholder={@placeholder}
      data-initial-markdown={@initial_markdown}
      data-debounce={@debounce}
      data-flush-on-blur={to_string(@flush_on_blur)}
      data-autofocus={to_string(@autofocus)}
      data-emit-events={to_string(@emit_events)}
      data-preserve-tags={Enum.map_join(@preserve_tags, ",", &String.downcase(to_string(&1)))}
      data-tag-edit={tag_edit_attr(@tag_edit)}
      data-toolbar-layout={if @minimal, do: "fixed", else: to_string(@toolbar_layout)}
      data-leaf-chrome={if @minimal, do: "minimal", else: "full"}
      data-leaf-inset={to_string(@inset != false)}
      data-leaf-badge-shown={to_string(@badge_shown)}
      data-submit-on-enter={to_string(@submit_on_enter?)}
      data-readonly={@readonly}
      data-height={@height}
      data-min-height={@min_height}
      data-max-height={@max_height}
      data-maxlength={@maxlength}
      data-smart-typography={to_string(@smart_typography)}
      data-protect-navigation={to_string(@protect_navigation)}
      data-has-upload={to_string(@upload_handler != nil)}
      data-sync-input-name={@sync_input_name}
      data-leaf-js-version={js_version()}
      data-hashtags={to_string(hashtag_trigger?(@suggest_configs))}
      data-collab-operations={to_string(collab_operations?(@collaboration))}
      data-collab-awareness={to_string(collab_awareness?(@collaboration))}
      data-collab-debug={to_string(collab_debug?(@collaboration))}
      data-collab-interval={collab_interval(@collaboration)}
      data-debug-typing={to_string(@debug_typing == true)}
      data-collab-revision={collab_revision(@collaboration)}
      data-wikilinks={to_string(wiki_links_enabled?(@wiki_links))}
      data-mentions={to_string(@mentions == true)}
      data-wikilinks-resolve={to_string(wiki_links_resolve?(@wiki_links))}
      data-wikilinks-follow={wiki_links_follow(@wiki_links)}
      data-deny-links={to_string(:links in @deny)}
      data-deny-images={to_string(:images in @deny)}
      data-deny-video={to_string(:video in @deny)}
      data-deny-visual-mode={to_string(:visual_mode in @deny)}
      data-deny-hybrid-mode={to_string(:hybrid_mode in @deny)}
      data-deny-markdown-mode={to_string(:markdown_mode in @deny)}
      data-deny-html-mode={to_string(:html_mode in @deny)}
      data-fallback-mode={to_string(List.first(@allowed_modes))}
      data-appearance={Leaf.Appearance.to_json(@appearance)}
    >
      {loading_state_style_tag(@height, @style_nonce || @script_nonce)}
      <%= if @bundle_check do %>{bundle_check_script_tag(@script_nonce)}<% end %>

      <%!-- Inline-suggestion trigger configs. Rendered only when the host
           passes `suggestions`, so an editor without them gets exactly the
           markup (and exactly the listeners) it got before this existed. --%>
      <div
        :if={@suggest_configs != []}
        hidden
        data-leaf-suggestions
        data-t-searching={t("Searching…")}
        data-t-no-matches={t("No matches")}
        data-t-create={t("Create")}
        data-t-results={t("results")}
      >
        <span
          :for={s <- @suggest_configs}
          data-leaf-suggest
          data-trigger={s.trigger}
          data-boundary={s.boundary}
          data-token={s.token}
          data-first-char={s.first_char}
          data-min-chars={s.min_chars}
          data-max-length={s.max_length}
          data-debounce={s.debounce}
          data-max-results={s.max_results}
          data-allow-create={s.allow_create}
          data-keep-trigger={s.keep_trigger}
          data-insert-suffix={s.insert_suffix}
          data-label={s.label}
          data-exclude={s.exclude}
        >
        </span>
      </div>

      <%!-- Toolbar --%>
      <div
        :if={!@minimal}
        id={"#{@id}-toolbar"}
        phx-update="ignore"
        class="flex flex-wrap items-center gap-1 mb-2 p-2 bg-base-200 rounded-lg min-w-0"
        data-visual-toolbar
        data-toolbar-preset={to_string(@preset)}
        leaf-toolbar-pending
      >
        <%= unless @readonly do %>
          <div data-visual-toolbar-buttons class="contents">
            <%!-- Undo/Redo --%>
            <div class="flex items-center gap-0.5 mr-2">
              <button
                type="button"
                data-toolbar-action="undo"
                class="btn btn-xs btn-ghost px-2"
                title={t("Undo")}
                aria-label={t("Undo")}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  class="w-3.5 h-3.5"
                >
                  <path
                    fill-rule="evenodd"
                    d="M7.793 2.232a.75.75 0 01-.025 1.06L3.622 7.25h10.003a5.375 5.375 0 010 10.75H10.75a.75.75 0 010-1.5h2.875a3.875 3.875 0 000-7.75H3.622l4.146 3.957a.75.75 0 01-1.036 1.085l-5.5-5.25a.75.75 0 010-1.085l5.5-5.25a.75.75 0 011.06.025z"
                    clip-rule="evenodd"
                  />
                </svg>
              </button>
              <button
                type="button"
                data-toolbar-action="redo"
                class="btn btn-xs btn-ghost px-2"
                title={t("Redo")}
                aria-label={t("Redo")}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  class="w-3.5 h-3.5"
                >
                  <path
                    fill-rule="evenodd"
                    d="M12.207 2.232a.75.75 0 00.025 1.06l4.146 3.958H6.375a5.375 5.375 0 000 10.75H9.25a.75.75 0 000-1.5H6.375a3.875 3.875 0 010-7.75h10.003l-4.146 3.957a.75.75 0 001.036 1.085l5.5-5.25a.75.75 0 000-1.085l-5.5-5.25a.75.75 0 00-1.06.025z"
                    clip-rule="evenodd"
                  />
                </svg>
              </button>
            </div>

            <div class="divider divider-horizontal mx-0.5 h-6"></div>

            <%!-- Inline Formatting --%>
            <div class="flex items-center gap-0.5 mr-2">
              <%!-- Headings dropdown --%>
              <%= if @preset == :advanced do %><div class="relative" data-heading-dropdown>
                <button
                  type="button"
                  class="btn btn-xs btn-ghost font-bold px-2"
                  title={t("Headings")}
                  aria-label={t("Headings")}
                  data-heading-trigger
                >
                  <span data-heading-trigger-label>H</span>
                </button>
                <ul
                  class={leaf_menu_class("hidden left-0")}
                  data-leaf-menu
                  data-heading-menu
                >
                  <li>
                    <button type="button" data-toolbar-action="paragraph">
                      {t("Normal text")}
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      data-toolbar-action="heading1"
                      class="font-bold text-lg"
                    >
                      H1
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      data-toolbar-action="heading2"
                      class="font-bold text-base"
                    >
                      H2
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      data-toolbar-action="heading3"
                      class="font-bold text-sm"
                    >
                      H3
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      data-toolbar-action="heading4"
                      class="font-bold text-xs"
                    >
                      H4
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      data-toolbar-action="heading5"
                      class="font-bold text-xs"
                    >
                      H5
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      data-toolbar-action="heading6"
                      class="font-bold text-xs"
                    >
                      H6
                    </button>
                  </li>
                </ul>
              </div><% end %>
              <button
                type="button"
                data-toolbar-action="bold"
                class="btn btn-xs btn-ghost font-bold px-2"
                title={t("Bold")}
                aria-label={t("Bold")}
              >
                B
              </button>
              <button
                type="button"
                data-toolbar-action="italic"
                class="btn btn-xs btn-ghost italic px-2"
                title={t("Italic")}
                aria-label={t("Italic")}
              >
                I
              </button>
              <button
                type="button"
                data-toolbar-action="strike"
                class="btn btn-xs btn-ghost line-through px-2"
                title={t("Strikethrough")}
                aria-label={t("Strikethrough")}
              >
                S
              </button>
              <%= if @preset == :advanced do %>
                <%!-- More inline formatting --%>
                <div class="relative" data-inline-more-dropdown>
                  <button
                    type="button"
                    class="btn btn-xs btn-ghost px-1.5"
                    title={t("More formatting")}
                    aria-label={t("More formatting")}
                    data-inline-more-trigger
                  >
                    <.tool_icon name="ellipsis" />
                  </button>
                  <ul
                    class={leaf_menu_class("hidden left-0")}
                    data-leaf-menu
                    data-inline-more-menu
                  >
                    <li>
                      <button type="button" data-toolbar-action="superscript">
                        <.tool_icon name="superscript" /><span>{t("Superscript")}</span>
                      </button>
                    </li>
                    <li>
                      <button type="button" data-toolbar-action="subscript">
                        <.tool_icon name="subscript" /><span>{t("Subscript")}</span>
                      </button>
                    </li>
                    <li>
                      <button type="button" data-toolbar-action="code">
                        <.tool_icon name="code" /><span>{t("Inline Code")}</span>
                      </button>
                    </li>
                    <li>
                      <button type="button" data-toolbar-action="spoiler">
                        <.tool_icon name="spoiler" /><span>{t("Spoiler")}</span>
                      </button>
                    </li>
                    <li class="menu-title text-xs px-2 pt-1 hidden" data-compact-overflow="lists-title">
                      {t("Lists")}
                    </li>
                    <li class="hidden" data-compact-overflow="list-bullet">
                      <button type="button" data-toolbar-action="bulletList">
                        <.tool_icon name="bullet-list" /><span>{t("Bullet List")}</span>
                      </button>
                    </li>
                    <li class="hidden" data-compact-overflow="list-ordered">
                      <button type="button" data-toolbar-action="orderedList">
                        <.tool_icon name="ordered-list" /><span>{t("Numbered List")}</span>
                      </button>
                    </li>
                    <%= if @preset == :advanced do %>
                      <li class="hidden" data-compact-overflow="list-indent">
                        <button type="button" data-toolbar-action="indent">
                          <.tool_icon name="indent" /><span>{t("Increase Indent")}</span>
                        </button>
                      </li>
                      <li class="hidden" data-compact-overflow="list-outdent">
                        <button type="button" data-toolbar-action="outdent">
                          <.tool_icon name="outdent" /><span>{t("Decrease Indent")}</span>
                        </button>
                      </li>
                    <% end %>
                    <li class="menu-title text-xs px-2 pt-1 hidden" data-compact-overflow="insert-title">
                      {t("Insert")}
                    </li>
                    <%= unless :links in @deny do %>
                      <li class="hidden" data-compact-overflow="insert-link">
                        <button type="button" data-toolbar-action="link">
                          <.tool_icon name="link" /><span>{t("Link")}</span>
                        </button>
                      </li>
                    <% end %>
                    <li class="hidden" data-compact-overflow="insert-emoji">
                      <button type="button" data-toolbar-action="emoji">
                        <.tool_icon name="emoji" /><span>{t("Emoji")}</span>
                      </button>
                    </li>
                    <%= if @preset == :advanced and :image in @toolbar and :images not in @deny do %>
                      <li class="hidden" data-compact-overflow="insert-image">
                        <button type="button" data-toolbar-action="insert-image">
                          <.tool_icon name="image" /><span>{t("Image")}</span>
                        </button>
                      </li>
                    <% end %>
                    <%= if @preset == :advanced and :video in @toolbar and :video not in @deny do %>
                      <li class="hidden" data-compact-overflow="insert-video">
                        <button type="button" data-toolbar-action="insert-video">
                          <.tool_icon name="video" /><span>{t("Video")}</span>
                        </button>
                      </li>
                    <% end %>
                    <%= if @preset == :advanced do %>
                      <li class="hidden" data-compact-overflow="insert-table">
                        <button type="button" data-toolbar-action="table">
                          <.tool_icon name="table" /><span>{t("Table")}</span>
                        </button>
                      </li>
                      <li class="hidden" data-compact-overflow="insert-blockquote">
                        <button type="button" data-toolbar-action="blockquote">
                          <.tool_icon name="blockquote" /><span>{t("Blockquote")}</span>
                        </button>
                      </li>
                      <li class="hidden" data-compact-overflow="insert-codeblock">
                        <button type="button" data-toolbar-action="codeBlock">
                          <.tool_icon name="code-block" /><span>{t("Code Block")}</span>
                        </button>
                      </li>
                      <li class="hidden" data-compact-overflow="insert-hr">
                        <button type="button" data-toolbar-action="horizontalRule">
                          <.tool_icon name="horizontal-rule" /><span>{t("Horizontal Rule")}</span>
                        </button>
                      </li>
                      <li class="hidden" data-compact-overflow="insert-more-extra">
                        <button type="button" data-toolbar-action="taskList">
                          <.tool_icon name="task-list" /><span>{t("Task List")}</span>
                        </button>
                      </li>
                      <li class="hidden" data-compact-overflow="insert-more-extra">
                        <button type="button" data-toolbar-action="callout">
                          <.tool_icon name="callout" /><span>{t("Callout")}</span>
                        </button>
                      </li>
                      <li class="hidden" data-compact-overflow="insert-more-extra">
                        <button type="button" data-toolbar-action="detailsBlock">
                          <.tool_icon name="details" /><span>{t("Details / Accordion")}</span>
                        </button>
                      </li>
                      <li class="hidden" data-compact-overflow="insert-more-extra">
                        <button type="button" data-toolbar-action="symbols">
                          <.tool_icon name="symbols" /><span>{t("Symbols / Date")}</span>
                        </button>
                      </li>
                    <% end %>
                    <li class="hidden" data-compact-overflow="remove-format">
                      <button type="button" data-toolbar-action="removeFormat">
                        <.tool_icon name="remove-format" /><span>{t("Remove Formatting")}</span>
                      </button>
                    </li>
                    <%!-- Only the collapsible half of toolbar_extra gets a
                         mirror row here; buttons marked `collapse: false`
                         stay pinned to the main row, so listing them would
                         duplicate them. --%>
                    <%= if @overflow_extra != [] and not @readonly do %>
                      <li class="menu-title text-xs px-2 pt-1 hidden" data-compact-overflow="extra">
                        {t("Components")}
                      </li>
                      <%= for btn <- @overflow_extra do %>
                        <li class="hidden" data-compact-overflow="extra">
                          <button type="button" data-host-action={efetch(btn, :id)}>
                            <.tool_icon name={efetch(btn, :glyph) || "squares-plus"} />
                            <span>{efetch(btn, :label) || efetch(btn, :title) || efetch(btn, :id)}</span>
                          </button>
                        </li>
                      <% end %>
                    <% end %>
                    <%= if @export and not @readonly do %>
                      <li class="menu-title text-xs px-2 pt-1 hidden" data-compact-overflow="export">
                        {t("Export")}
                      </li>
                      <li class="hidden" data-compact-overflow="export">
                        <button type="button" data-toolbar-action="copyMarkdown">
                          <.tool_icon name="clipboard" /><span>{t("Copy as Markdown")}</span>
                        </button>
                      </li>
                      <li class="hidden" data-compact-overflow="export">
                        <button type="button" data-toolbar-action="copyHtml">
                          <.tool_icon name="clipboard" /><span>{t("Copy as HTML")}</span>
                        </button>
                      </li>
                      <li class="hidden" data-compact-overflow="export">
                        <button type="button" data-toolbar-action="downloadMarkdown">
                          <.tool_icon name="download" /><span>{t("Download .md")}</span>
                        </button>
                      </li>
                    <% end %>
                  </ul>
                </div>
              <% else %>
                <button
                  type="button"
                  data-toolbar-action="code"
                  class="btn btn-xs btn-ghost px-2"
                  title={t("Inline Code")}
                  aria-label={t("Inline Code")}
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    class="w-3.5 h-3.5"
                  >
                    <path
                      fill-rule="evenodd"
                      d="M6.28 5.22a.75.75 0 010 1.06L2.56 10l3.72 3.72a.75.75 0 01-1.06 1.06L.97 10.53a.75.75 0 010-1.06l4.25-4.25a.75.75 0 011.06 0zm7.44 0a.75.75 0 011.06 0l4.25 4.25a.75.75 0 010 1.06l-4.25 4.25a.75.75 0 01-1.06-1.06L17.44 10l-3.72-3.72a.75.75 0 010-1.06z"
                      clip-rule="evenodd"
                    />
                  </svg>
                </button>
              <% end %>
            </div>

            <div class="divider divider-horizontal mx-0.5 h-6" data-toolbar-divider="lists"></div>

            <%!-- Lists --%>
            <div class="flex items-center gap-0.5 mr-2" data-toolbar-section="lists">
              <button
                type="button"
                data-toolbar-action="bulletList"
                data-toolbar-overflow="list-bullet"
                class="btn btn-xs btn-ghost px-2"
                title={t("Bullet List")}
                aria-label={t("Bullet List")}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  class="w-3.5 h-3.5"
                >
                  <path
                    fill-rule="evenodd"
                    d="M6 4.75A.75.75 0 016.75 4h10.5a.75.75 0 010 1.5H6.75A.75.75 0 016 4.75zM6 10a.75.75 0 01.75-.75h10.5a.75.75 0 010 1.5H6.75A.75.75 0 016 10zm0 5.25a.75.75 0 01.75-.75h10.5a.75.75 0 010 1.5H6.75a.75.75 0 01-.75-.75zM1.99 4.75a1 1 0 011-1H3a1 1 0 011 1v.01a1 1 0 01-1 1h-.01a1 1 0 01-1-1v-.01zM1.99 15.25a1 1 0 011-1H3a1 1 0 011 1v.01a1 1 0 01-1 1h-.01a1 1 0 01-1-1v-.01zM1.99 10a1 1 0 011-1H3a1 1 0 011 1v.01a1 1 0 01-1 1h-.01a1 1 0 01-1-1V10z"
                    clip-rule="evenodd"
                  />
                </svg>
              </button>
              <button
                type="button"
                data-toolbar-action="orderedList"
                data-toolbar-overflow="list-ordered"
                class="btn btn-xs btn-ghost px-2"
                title={t("Numbered List")}
                aria-label={t("Numbered List")}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  class="w-3.5 h-3.5"
                >
                  <path d="M3.0002 1.25C2.58599 1.25 2.2502 1.58579 2.2502 2C2.2502 2.41421 2.58599 2.75 3.0002 2.75H3.2502V5.25C3.2502 5.66421 3.58599 6 4.0002 6C4.41441 6 4.7502 5.66421 4.7502 5.25V2C4.7502 1.58579 4.41441 1.25 4.0002 1.25H3.0002Z" />
                  <path d="M2.97049 8.65372C3.29513 8.55397 3.64067 8.5 4.0002 8.5C4.16835 8.5 4.33333 8.5118 4.49444 8.53453C4.49127 8.53922 4.48691 8.54312 4.48165 8.54575L2.41479 9.57918C2.1607 9.70622 2.0002 9.96592 2.0002 10.25V11.25C2.0002 11.6642 2.33599 12 2.7502 12H5.2502C5.66441 12 6.0002 11.6642 6.0002 11.25C6.0002 10.8358 5.66441 10.5 5.2502 10.5H3.92725L5.15247 9.88739C5.67202 9.62762 6.0002 9.09661 6.0002 8.51574C6.0002 7.86944 5.57097 7.18897 4.80714 7.06489C4.54401 7.02215 4.27442 7 4.0002 7C3.48967 7 2.99569 7.07676 2.52991 7.21988C2.13397 7.34154 1.91162 7.76115 2.03328 8.15709C2.15494 8.55303 2.57455 8.77538 2.97049 8.65372Z" />
                  <path d="M7.75 3C7.33579 3 7 3.33579 7 3.75C7 4.16421 7.33579 4.5 7.75 4.5H17.25C17.6642 4.5 18 4.16421 18 3.75C18 3.33579 17.6642 3 17.25 3H7.75Z" />
                  <path d="M7.75 9.25C7.33579 9.25 7 9.58579 7 10C7 10.4142 7.33579 10.75 7.75 10.75H17.25C17.6642 10.75 18 10.4142 18 10C18 9.58579 17.6642 9.25 17.25 9.25H7.75Z" />
                  <path d="M7.75 15.5C7.33579 15.5 7 15.8358 7 16.25C7 16.6642 7.33579 17 7.75 17H17.25C17.6642 17 18 16.6642 18 16.25C18 15.8358 17.6642 15.5 17.25 15.5H7.75Z" />
                  <path d="M2.625 13.875C2.21079 13.875 1.875 14.2108 1.875 14.625C1.875 15.0392 2.21079 15.375 2.625 15.375H4.125C4.19404 15.375 4.25 15.431 4.25 15.5C4.25 15.569 4.19404 15.625 4.125 15.625H3.5C3.08579 15.625 2.75 15.9608 2.75 16.375C2.75 16.7892 3.08579 17.125 3.5 17.125H4.125C4.19404 17.125 4.25 17.181 4.25 17.25C4.25 17.319 4.19404 17.375 4.125 17.375H2.625C2.21079 17.375 1.875 17.7108 1.875 18.125C1.875 18.5392 2.21079 18.875 2.625 18.875H4.125C5.02246 18.875 5.75 18.1475 5.75 17.25C5.75 16.9278 5.65625 16.6276 5.49454 16.375C5.65625 16.1224 5.75 15.8222 5.75 15.5C5.75 14.6025 5.02246 13.875 4.125 13.875H2.625Z" />
                </svg>
              </button>
              <%= if @preset == :advanced do %><button
                type="button"
                data-toolbar-action="indent"
                data-toolbar-overflow="list-indent"
                class="btn btn-xs btn-ghost px-2"
                title={t("Increase Indent")}
                aria-label={t("Increase Indent")}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  class="w-3.5 h-3.5"
                >
                  <path
                    fill-rule="evenodd"
                    d="M2 3.75A.75.75 0 012.75 3h14.5a.75.75 0 010 1.5H2.75A.75.75 0 012 3.75zm0 12.5A.75.75 0 012.75 15.5h14.5a.75.75 0 010 1.5H2.75a.75.75 0 01-.75-.75zM8.75 7.5a.75.75 0 000 1.5h8.5a.75.75 0 000-1.5h-8.5zM8 11.75a.75.75 0 01.75-.75h8.5a.75.75 0 010 1.5h-8.5a.75.75 0 01-.75-.75zM2.22 7.97a.75.75 0 011.06 0L5.03 9.72a.75.75 0 010 1.06l-1.75 1.75a.75.75 0 01-1.06-1.06l1.22-1.22-1.22-1.22a.75.75 0 010-1.06z"
                    clip-rule="evenodd"
                  />
                </svg>
              </button>
              <button
                type="button"
                data-toolbar-action="outdent"
                data-toolbar-overflow="list-outdent"
                class="btn btn-xs btn-ghost px-2"
                title={t("Decrease Indent")}
                aria-label={t("Decrease Indent")}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  class="w-3.5 h-3.5"
                >
                  <path
                    fill-rule="evenodd"
                    d="M2 3.75A.75.75 0 012.75 3h14.5a.75.75 0 010 1.5H2.75A.75.75 0 012 3.75zm0 12.5A.75.75 0 012.75 15.5h14.5a.75.75 0 010 1.5H2.75a.75.75 0 01-.75-.75zM8.75 7.5a.75.75 0 000 1.5h8.5a.75.75 0 000-1.5h-8.5zM8 11.75a.75.75 0 01.75-.75h8.5a.75.75 0 010 1.5h-8.5a.75.75 0 01-.75-.75zM5.78 7.97a.75.75 0 010 1.06L4.56 10.25l1.22 1.22a.75.75 0 11-1.06 1.06L2.97 10.78a.75.75 0 010-1.06l1.75-1.75a.75.75 0 011.06 0z"
                    clip-rule="evenodd"
                  />
                </svg>
              </button><% end %>
            </div>

            <div class="divider divider-horizontal mx-0.5 h-6" data-toolbar-divider="insert"></div>

            <%!-- Insert --%>
            <div class="flex items-center gap-0.5 mr-2" data-toolbar-section="insert">
              <%= unless :links in @deny do %>
                <button
                  type="button"
                  data-toolbar-action="link"
                  data-toolbar-overflow="insert-link"
                  class="btn btn-xs btn-ghost px-2"
                  title={t("Insert Link")}
                  aria-label={t("Insert Link")}
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    class="w-3.5 h-3.5"
                  >
                    <path d="M12.232 4.232a2.5 2.5 0 013.536 3.536l-1.225 1.224a.75.75 0 001.061 1.06l1.224-1.224a4 4 0 00-5.656-5.656l-3 3a4 4 0 00.225 5.865.75.75 0 00.977-1.138 2.5 2.5 0 01-.142-3.667l3-3z" />
                    <path d="M11.603 7.963a.75.75 0 00-.977 1.138 2.5 2.5 0 01.142 3.667l-3 3a2.5 2.5 0 01-3.536-3.536l1.225-1.224a.75.75 0 00-1.061-1.06l-1.224 1.224a4 4 0 105.656 5.656l3-3a4 4 0 00-.225-5.865z" />
                  </svg>
                </button>
              <% end %>
              <button
                type="button"
                data-toolbar-action="emoji"
                data-toolbar-overflow="insert-emoji"
                class="btn btn-xs btn-ghost px-2"
                title={t("Insert Emoji")}
                aria-label={t("Insert Emoji")}
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  class="w-3.5 h-3.5"
                >
                  <path
                    fill-rule="evenodd"
                    d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.536-4.464a.75.75 0 10-1.06-1.06 3.5 3.5 0 01-4.95 0 .75.75 0 00-1.06 1.06 5 5 0 007.07 0zM9 8.5c0 .828-.448 1.5-1 1.5s-1-.672-1-1.5S7.448 7 8 7s1 .672 1 1.5zm3 1.5c.552 0 1-.672 1-1.5S12.552 7 12 7s-1 .672-1 1.5.448 1.5 1 1.5z"
                    clip-rule="evenodd"
                  />
                </svg>
              </button>
              <%= if @preset == :advanced and :image in @toolbar and :images not in @deny do %>
                <div class="relative inline-flex" data-image-split-btn data-toolbar-overflow="insert-image">
                  <button
                    type="button"
                    data-toolbar-action="insert-image"
                    class="btn btn-xs btn-ghost px-2 rounded-r-none"
                    title={t("Insert Image")}
                    aria-label={t("Insert Image")}
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 20 20"
                      fill="currentColor"
                      class="w-3.5 h-3.5"
                    >
                      <path
                        fill-rule="evenodd"
                        d="M1 5.25A2.25 2.25 0 013.25 3h13.5A2.25 2.25 0 0119 5.25v9.5A2.25 2.25 0 0116.75 17H3.25A2.25 2.25 0 011 14.75v-9.5zm1.5 5.81v3.69c0 .414.336.75.75.75h13.5a.75.75 0 00.75-.75v-2.69l-2.22-2.219a.75.75 0 00-1.06 0l-1.91 1.909-4.97-4.969a.75.75 0 00-1.06 0L2.5 11.06zm10-3.56a1.5 1.5 0 113 0 1.5 1.5 0 01-3 0z"
                        clip-rule="evenodd"
                      />
                    </svg>
                  </button>
                  <button
                    type="button"
                    class="btn btn-xs btn-ghost px-0.5 rounded-l-none border-l border-base-300"
                    title={t("Image options")}
                    aria-label={t("Image options")}
                    data-image-dropdown-trigger
                  >
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 20 20"
                      fill="currentColor"
                      class="w-3 h-3"
                    >
                      <path
                        fill-rule="evenodd"
                        d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z"
                        clip-rule="evenodd"
                      />
                    </svg>
                  </button>
                  <ul
                    class={leaf_menu_class("hidden left-0 !z-[10000]")}
                    data-leaf-menu
                    data-image-dropdown-menu
                  >
                    <li>
                      <button type="button" data-toolbar-action="insert-image-upload">
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" class="w-3.5 h-3.5">
                          <path d="M9.25 13.25a.75.75 0 0 0 1.5 0V4.636l2.955 3.129a.75.75 0 0 0 1.09-1.03l-4.25-4.5a.75.75 0 0 0-1.09 0l-4.25 4.5a.75.75 0 1 0 1.09 1.03L9.25 4.636v8.614Z" />
                          <path d="M3.5 12.75a.75.75 0 0 0-1.5 0v2.5A2.75 2.75 0 0 0 4.75 18h10.5A2.75 2.75 0 0 0 18 15.25v-2.5a.75.75 0 0 0-1.5 0v2.5c0 .69-.56 1.25-1.25 1.25H4.75c-.69 0-1.25-.56-1.25-1.25v-2.5Z" />
                        </svg>
                        <span>{t("Upload")}</span>
                      </button>
                    </li>
                    <li>
                      <button type="button" data-toolbar-action="insert-image-url">
                        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" class="w-3.5 h-3.5">
                          <path d="M12.232 4.232a2.5 2.5 0 013.536 3.536l-1.225 1.224a.75.75 0 001.061 1.06l1.224-1.224a4 4 0 00-5.656-5.656l-3 3a4 4 0 00.225 5.865.75.75 0 00.977-1.138 2.5 2.5 0 01-.142-3.667l3-3z" />
                          <path d="M11.603 7.963a.75.75 0 00-.977 1.138 2.5 2.5 0 01.142 3.667l-3 3a2.5 2.5 0 01-3.536-3.536l1.225-1.224a.75.75 0 00-1.061-1.06l-1.224 1.224a4 4 0 105.656 5.656l3-3a4 4 0 00-.225-5.865z" />
                        </svg>
                        <span>{t("By URL")}</span>
                      </button>
                    </li>
                  </ul>
                </div>
              <% end %>
              <%= if @preset == :advanced and :video in @toolbar and :video not in @deny do %>
                <button
                  type="button"
                  data-toolbar-action="insert-video"
                  data-toolbar-overflow="insert-video"
                  class="btn btn-xs btn-ghost px-2"
                  title={t("Insert Video")}
                  aria-label={t("Insert Video")}
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    class="w-3.5 h-3.5"
                  >
                    <path d="M3.25 4A2.25 2.25 0 001 6.25v7.5A2.25 2.25 0 003.25 16h7.5A2.25 2.25 0 0013 13.75v-7.5A2.25 2.25 0 0010.75 4h-7.5zM19 4.75a.75.75 0 00-1.28-.53l-3 3a.75.75 0 00-.22.53v4.5c0 .199.079.39.22.53l3 3A.75.75 0 0019 15.25v-10.5z" />
                  </svg>
                </button>
              <% end %>
              <%= if @preset == :advanced do %><%!-- Table dropdown --%>
              <div class="relative" data-table-dropdown data-toolbar-overflow="insert-table">
                <button
                  type="button"
                  class="btn btn-xs btn-ghost px-2"
                  title={t("Table")}
                  aria-label={t("Table")}
                  data-table-trigger
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    class="w-3.5 h-3.5"
                  >
                    <path
                      fill-rule="evenodd"
                      d="M.99 5.24A2.25 2.25 0 0 1 3.25 3h13.5A2.25 2.25 0 0 1 19 5.25l.01 9.5A2.25 2.25 0 0 1 16.76 17H3.26A2.267 2.267 0 0 1 1 14.74l-.01-9.5Zm8.26 9.52v-.625a.75.75 0 0 0-.75-.75H3.25a.75.75 0 0 0-.75.75v.615c0 .414.336.75.75.75h5.373a.75.75 0 0 0 .627-.74Zm1.5 0a.75.75 0 0 0 .627.74h5.373a.75.75 0 0 0 .75-.75v-.615a.75.75 0 0 0-.75-.75H11.5a.75.75 0 0 0-.75.75v.625Zm6.75-3.63v-.625a.75.75 0 0 0-.75-.75H11.5a.75.75 0 0 0-.75.75v.625c0 .414.336.75.75.75h5.25a.75.75 0 0 0 .75-.75Zm-8.25 0v-.625a.75.75 0 0 0-.75-.75H3.25a.75.75 0 0 0-.75.75v.625c0 .414.336.75.75.75H8.5a.75.75 0 0 0 .75-.75ZM17.5 7.5v-.625a.75.75 0 0 0-.75-.75H11.5a.75.75 0 0 0-.75.75V7.5c0 .414.336.75.75.75h5.25a.75.75 0 0 0 .75-.75Zm-8.25 0v-.625a.75.75 0 0 0-.75-.75H3.25a.75.75 0 0 0-.75.75V7.5c0 .414.336.75.75.75H8.5a.75.75 0 0 0 .75-.75Z"
                      clip-rule="evenodd"
                    />
                  </svg>
                </button>
                <ul
                  class={leaf_menu_class("hidden left-0")}
                  data-leaf-menu
                  data-table-menu
                >
                  <li>
                    <button type="button" data-toolbar-action="table">
                      <.tool_icon name="table" /><span>{t("Insert Table")}</span>
                    </button>
                  </li>
                  <%!-- The rest act on the table the caret is in, and are
                       shown only while it is in one (`data-table-only`). --%>
                  <li class="menu-title text-xs px-2 pt-1 hidden" data-table-only>{t("Rows")}</li>
                  <li class="hidden" data-table-only>
                    <button type="button" data-toolbar-action="tableAddRow">
                      <.tool_icon name="plus" /><span>{t("Add Row Below")}</span>
                    </button>
                  </li>
                  <li class="hidden" data-table-only>
                    <button type="button" data-toolbar-action="tableRemoveRow">
                      <.tool_icon name="minus" /><span>{t("Remove Row")}</span>
                    </button>
                  </li>
                  <li class="menu-title text-xs px-2 pt-1 hidden" data-table-only>{t("Columns")}</li>
                  <li class="hidden" data-table-only>
                    <button type="button" data-toolbar-action="tableAddCol">
                      <.tool_icon name="plus" /><span>{t("Add Column Right")}</span>
                    </button>
                  </li>
                  <li class="hidden" data-table-only>
                    <button type="button" data-toolbar-action="tableRemoveCol">
                      <.tool_icon name="minus" /><span>{t("Remove Column")}</span>
                    </button>
                  </li>
                  <li class="menu-title text-xs px-2 pt-1 hidden" data-table-only>{t("Column align")}</li>
                  <li class="hidden" data-table-only>
                    <button type="button" data-toolbar-action="tableAlignLeft">
                      <.tool_icon name="align-left" /><span>{t("Align Left")}</span>
                    </button>
                  </li>
                  <li class="hidden" data-table-only>
                    <button type="button" data-toolbar-action="tableAlignCenter">
                      <.tool_icon name="align-center" /><span>{t("Align Center")}</span>
                    </button>
                  </li>
                  <li class="hidden" data-table-only>
                    <button type="button" data-toolbar-action="tableAlignRight">
                      <.tool_icon name="align-right" /><span>{t("Align Right")}</span>
                    </button>
                  </li>
                  <li class="hidden" data-table-only>
                    <button type="button" data-toolbar-action="tableToggleHeader">
                      <.tool_icon name="table-header" /><span>{t("Toggle Header Row")}</span>
                    </button>
                  </li>
                </ul>
              </div>
              <%!-- More inserts --%>
              <div class="relative" data-insert-more-dropdown data-toolbar-overflow="insert-more">
                <button
                  type="button"
                  class="btn btn-xs btn-ghost px-1.5"
                  title={t("More inserts")}
                  aria-label={t("More inserts")}
                  data-insert-more-trigger
                >
                  <%!-- Same ellipsis as "More formatting": every overflow
                       trigger means "more of this section", and the section
                       dividers already tell them apart. --%>
                  <.tool_icon name="ellipsis" />
                </button>
                <ul
                  class={leaf_menu_class("hidden left-0")}
                  data-leaf-menu
                  data-insert-more-menu
                >
                  <li>
                    <button type="button" data-toolbar-action="blockquote">
                      <.tool_icon name="blockquote" /><span>{t("Blockquote")}</span>
                    </button>
                  </li>
                  <li>
                    <button type="button" data-toolbar-action="codeBlock">
                      <.tool_icon name="code-block" /><span>{t("Code Block")}</span>
                    </button>
                  </li>
                  <li>
                    <button type="button" data-toolbar-action="horizontalRule">
                      <.tool_icon name="horizontal-rule" /><span>{t("Horizontal Rule")}</span>
                    </button>
                  </li>
                  <li>
                    <button type="button" data-toolbar-action="detailsBlock">
                      <.tool_icon name="details" /><span>{t("Details / Accordion")}</span>
                    </button>
                  </li>
                  <li>
                    <button type="button" data-toolbar-action="taskList">
                      <.tool_icon name="task-list" /><span>{t("Task List")}</span>
                    </button>
                  </li>
                  <li>
                    <button type="button" data-toolbar-action="callout">
                      <.tool_icon name="callout" /><span>{t("Callout")}</span>
                    </button>
                  </li>
                  <li>
                    <button type="button" data-toolbar-action="symbols">
                      <.tool_icon name="symbols" /><span>{t("Symbols / Date")}</span>
                    </button>
                  </li>
                </ul>
              </div>
              <% end %>
            </div>

            <div class="divider divider-horizontal mx-0.5 h-6" data-toolbar-divider="remove-format"></div>

            <%!-- Clear Formatting --%>
            <div class="flex items-center gap-0.5" data-toolbar-section="remove-format">
              <button
                type="button"
                data-toolbar-action="removeFormat"
                data-toolbar-overflow="remove-format"
                class="btn btn-xs btn-ghost px-2"
                title={t("Remove Formatting")}
                aria-label={t("Remove Formatting")}
              >
                <.tool_icon name="remove-format" />
              </button>
            </div>
          </div>
        <% end %>

        <%!-- Host-defined toolbar buttons (toolbar_extra). Rendered as a
             sibling of the formatting buttons so they stay visible across
             every mode (including HTML, where the formatting buttons hide).
             Each click pushes "toolbar_action" with the button id + the
             current selection; the host LiveView receives
             {:leaf_toolbar_action, %{editor_id, id, selection}}. --%>
        <%!-- Buttons marked `collapse: false` are the host's primary
             actions — the components its documents are built from — so
             they render in a group with no `data-toolbar-overflow` key and
             the compact CSS never folds them into the "More" menu. The
             rest keep the original collapse-on-narrow behaviour. --%>
        <%= if @pinned_extra != [] and not @readonly do %>
          <div class="divider divider-horizontal mx-0.5 h-6" data-toolbar-divider="extra-pinned"></div>
          <div class="flex items-center gap-0.5" data-toolbar-extra data-toolbar-extra-pinned>
            <.toolbar_extra_button :for={btn <- @pinned_extra} btn={btn} />
          </div>
        <% end %>
        <%= if @overflow_extra != [] and not @readonly do %>
          <div class="divider divider-horizontal mx-0.5 h-6" data-toolbar-divider="extra"></div>
          <div class="flex items-center gap-0.5" data-toolbar-extra data-toolbar-overflow="extra">
            <.toolbar_extra_button :for={btn <- @overflow_extra} btn={btn} />
          </div>
        <% end %>

        <%!-- Export / copy (opt-in via export={true}). Client-side actions
             reading the current markdown/HTML; no server round-trip. --%>
        <%= if @export and not @readonly do %>
          <div class="divider divider-horizontal mx-0.5 h-6" data-toolbar-divider="export"></div>
          <div class="flex items-center gap-0.5" data-toolbar-export data-toolbar-overflow="export">
            <button type="button" data-toolbar-action="copyMarkdown" class="btn btn-xs btn-ghost px-2" title={t("Copy as Markdown")} aria-label={t("Copy as Markdown")}>
              <span class="text-xs font-semibold">MD</span>
            </button>
            <button type="button" data-toolbar-action="copyHtml" class="btn btn-xs btn-ghost px-2" title={t("Copy as HTML")} aria-label={t("Copy as HTML")}>
              <span class="text-xs font-semibold">HTML</span>
            </button>
            <button type="button" data-toolbar-action="downloadMarkdown" class="btn btn-xs btn-ghost px-2" title={t("Download .md")} aria-label={t("Download .md")}>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" class="w-3.5 h-3.5">
                <path d="M10.75 2.75a.75.75 0 0 0-1.5 0v8.614L6.295 8.235a.75.75 0 1 0-1.09 1.03l4.25 4.5a.75.75 0 0 0 1.09 0l4.25-4.5a.75.75 0 0 0-1.09-1.03l-2.955 3.129V2.75Z" />
                <path d="M3.5 12.75a.75.75 0 0 0-1.5 0v2.5A2.75 2.75 0 0 0 4.75 18h10.5A2.75 2.75 0 0 0 18 15.25v-2.5a.75.75 0 0 0-1.5 0v2.5c0 .69-.56 1.25-1.25 1.25H4.75c-.69 0-1.25-.56-1.25-1.25v-2.5Z" />
              </svg>
            </button>
          </div>
        <% end %>

        <%!-- Spacer --%>
        <div class="flex-1"></div>

        <%!-- Mode Switcher. Every tab is gated on the deny list, and the
             whole switcher disappears when only one mode survives — a lone
             tab switches to nothing. --%>
        <div :if={@show_mode_switcher} class="flex items-center gap-0.5" data-mode-switcher="inline">
          <div class="divider divider-horizontal mx-0.5 h-6"></div>
          <%= if :hybrid in @allowed_modes do %>
            <button
              type="button"
              data-mode-tab="hybrid"
              class={["btn btn-xs px-2", (@mode == :hybrid && "btn-active") || "btn-ghost"]}
              title={t("Hybrid mode")}
              aria-label={t("Hybrid mode")}
            >
              <%!-- The sparkle is drawn off-center in its 20x20 box (ink centre
                   at 8.5, 11.58), so the viewBox is shifted onto it. --%>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="-1.5 1.58 20 20"
                fill="currentColor"
                class="w-3.5 h-3.5"
              >
                <path
                  fill-rule="evenodd"
                  d="M9 4.5a.75.75 0 0 1 .721.544l.813 2.846a3.75 3.75 0 0 0 2.576 2.576l2.846.813a.75.75 0 0 1 0 1.442l-2.846.813a3.75 3.75 0 0 0-2.576 2.576l-.813 2.846a.75.75 0 0 1-1.442 0l-.813-2.846a3.75 3.75 0 0 0-2.576-2.576L1.044 12.22a.75.75 0 0 1 0-1.442l2.846-.813A3.75 3.75 0 0 0 6.466 7.39l.813-2.846A.75.75 0 0 1 9 4.5Z"
                  clip-rule="evenodd"
                />
              </svg>
            </button>
          <% end %>
          <%= if :visual in @allowed_modes do %>
            <button
              type="button"
              data-mode-tab="visual"
              class={["btn btn-xs px-2", (@mode == :visual && "btn-active") || "btn-ghost"]}
              title={t("Visual mode")}
              aria-label={t("Visual mode")}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 20 20"
                fill="currentColor"
                class="w-3.5 h-3.5"
              >
                <path d="M10 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z" />
                <path
                  fill-rule="evenodd"
                  d="M.664 10.59a1.651 1.651 0 010-1.186A10.004 10.004 0 0110 3c4.257 0 7.893 2.66 9.336 6.41.147.381.146.804 0 1.186A10.004 10.004 0 0110 17c-4.257 0-7.893-2.66-9.336-6.41zM14 10a4 4 0 11-8 0 4 4 0 018 0z"
                  clip-rule="evenodd"
                />
              </svg>
            </button>
          <% end %>
          <%= if :markdown in @allowed_modes do %>
            <button
              type="button"
              data-mode-tab="markdown"
              class={["btn btn-xs px-2", (@mode == :markdown && "btn-active") || "btn-ghost"]}
              title={t("Markdown mode")}
              aria-label={t("Markdown mode")}
            >
              <svg viewBox="23.5 26 168 76" fill="currentColor" class="w-5 h-2.5">
                <path d="M30 98V30h20l20 25 20-25h20v68H90V59L70 84 50 59v39zm125 0l-30-33h20V30h20v35h20z" />
              </svg>
            </button>
          <% end %>
          <%= if :html in @allowed_modes do %>
            <button
              type="button"
              data-mode-tab="html"
              class={["btn btn-xs px-2", (@mode == :html && "btn-active") || "btn-ghost"]}
              title={t("HTML mode")}
              aria-label={t("HTML mode")}
            >
              &lt;/&gt;
            </button>
          <% end %>
        </div>

        <%!-- Fullscreen toggle (advanced preset only) --%>
        <%= if @preset == :advanced do %>
          <div class="flex items-center gap-0.5" data-toolbar-section="fullscreen">
            <div class="divider divider-horizontal mx-0.5 h-6"></div>
            <button
              type="button"
              data-toolbar-action="fullscreen"
              data-leaf-fullscreen-btn
              class="btn btn-xs btn-ghost px-2"
              title={t("Toggle fullscreen")}
              aria-label={t("Toggle fullscreen")}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                stroke-width="2"
                stroke="currentColor"
                class="w-3.5 h-3.5"
                data-leaf-fullscreen-enter
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  d="M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15"
                />
              </svg>
              <svg
                xmlns="http://www.w3.org/2000/svg"
                fill="none"
                viewBox="0 0 24 24"
                stroke-width="2"
                stroke="currentColor"
                class="w-3.5 h-3.5"
                data-leaf-fullscreen-exit
                {inline_style(@strict_styles, "display:none")}
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  d="M9 9V4.5M9 9H4.5M9 9 3.75 3.75M9 15v4.5M9 15H4.5M9 15l-5.25 5.25M15 9h4.5M15 9V4.5M15 9l5.25-5.25M15 15h4.5M15 15v4.5m0-4.5l5.25 5.25"
                />
              </svg>
            </button>
          </div>
        <% end %>

        <details class="relative hidden" data-mode-switcher-compact>
          <summary
            class="btn btn-xs btn-ghost px-1.5 cursor-pointer"
            title={t("More editor options")}
            aria-label={t("More editor options")}
          >
            <span class="text-base font-bold leading-none">&#8942;</span>
          </summary>
          <ul
            class={leaf_menu_class("right-0")}
            data-leaf-menu
            data-mode-menu
          >
            <%= if @show_mode_switcher do %>
              <li class="menu-title text-xs px-2 pt-1">{t("Mode")}</li>
              <li :if={:hybrid in @allowed_modes}>
                <button
                  type="button"
                  data-mode-tab="hybrid"
                  class={(@mode == :hybrid && "btn-active") || "btn-ghost"}
                >
                  <.tool_icon name="sparkles" /><span>{t("Hybrid")}</span>
                </button>
              </li>
              <li :if={:visual in @allowed_modes}>
                <button
                  type="button"
                  data-mode-tab="visual"
                  class={(@mode == :visual && "btn-active") || "btn-ghost"}
                >
                  <.tool_icon name="eye" /><span>{t("Visual")}</span>
                </button>
              </li>
              <li :if={:markdown in @allowed_modes}>
                <button
                  type="button"
                  data-mode-tab="markdown"
                  class={(@mode == :markdown && "btn-active") || "btn-ghost"}
                >
                  <.tool_icon name="markdown" /><span>{t("Markdown")}</span>
                </button>
              </li>
              <li :if={:html in @allowed_modes}>
                <button
                  type="button"
                  data-mode-tab="html"
                  class={(@mode == :html && "btn-active") || "btn-ghost"}
                >
                  <.tool_icon name="html" /><span>{t("HTML")}</span>
                </button>
              </li>
            <% end %>
            <%= if @preset == :advanced do %>
              <li class="menu-title text-xs px-2 pt-1">{t("View")}</li>
              <li>
                <button type="button" data-toolbar-action="fullscreen">
                  <.tool_icon name="fullscreen" /><span>{t("Fullscreen")}</span>
                </button>
              </li>
            <% end %>
          </ul>
        </details>
      </div>

      <%= unless @readonly or @minimal do %>
        <%!-- Mobile writing toolbar --%>
        <div
          id={"#{@id}-mobile-toolbar"}
          phx-update="ignore"
          class="hidden items-center gap-1 mb-2 p-1.5 bg-base-200 rounded-lg min-w-0"
          data-mobile-toolbar
          data-toolbar-preset={to_string(@preset)}
        >
          <button
            type="button"
            data-toolbar-action="bold"
            class="btn btn-sm btn-ghost font-bold px-3"
            title={t("Bold")}
            aria-label={t("Bold")}
          >
            B
          </button>
          <button
            type="button"
            data-toolbar-action="italic"
            class="btn btn-sm btn-ghost italic px-3"
            title={t("Italic")}
            aria-label={t("Italic")}
          >
            I
          </button>
          <%= unless :links in @deny do %>
            <button
              type="button"
              data-toolbar-action="link"
              class="btn btn-sm btn-ghost px-2.5"
              title={t("Link")}
              aria-label={t("Link")}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 20 20"
                fill="currentColor"
                class="w-4 h-4"
              >
                <path d="M12.232 4.232a2.5 2.5 0 013.536 3.536l-1.225 1.224a.75.75 0 001.061 1.06l1.224-1.224a4 4 0 00-5.656-5.656l-3 3a4 4 0 00.225 5.865.75.75 0 00.977-1.138 2.5 2.5 0 01-.142-3.667l3-3z" />
                <path d="M11.603 7.963a.75.75 0 00-.977 1.138 2.5 2.5 0 01.142 3.667l-3 3a2.5 2.5 0 01-3.536-3.536l1.225-1.224a.75.75 0 00-1.061-1.06l-1.224 1.224a4 4 0 105.656 5.656l3-3a4 4 0 00-.225-5.865z" />
              </svg>
            </button>
          <% end %>
          <button
            type="button"
            data-toolbar-action="bulletList"
            class="btn btn-sm btn-ghost px-2.5"
            title={t("Bullet List")}
            aria-label={t("Bullet List")}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 20 20"
              fill="currentColor"
              class="w-4 h-4"
            >
              <path
                fill-rule="evenodd"
                d="M6 4.75A.75.75 0 016.75 4h10.5a.75.75 0 010 1.5H6.75A.75.75 0 016 4.75zM6 10a.75.75 0 01.75-.75h10.5a.75.75 0 010 1.5H6.75A.75.75 0 016 10zm0 5.25a.75.75 0 01.75-.75h10.5a.75.75 0 010 1.5H6.75a.75.75 0 01-.75-.75zM1.99 4.75a1 1 0 011-1H3a1 1 0 011 1v.01a1 1 0 01-1 1h-.01a1 1 0 01-1-1v-.01zM1.99 15.25a1 1 0 011-1H3a1 1 0 011 1v.01a1 1 0 01-1 1h-.01a1 1 0 01-1-1v-.01zM1.99 10a1 1 0 011-1H3a1 1 0 011 1v.01a1 1 0 01-1 1h-.01a1 1 0 01-1-1V10z"
                clip-rule="evenodd"
              />
            </svg>
          </button>

          <%!-- A host button marked `collapse: false` is one the documents are
               built from. It stays a button here too, before the menu, rather
               than disappearing with the desktop row at this width. --%>
          <%= if @pinned_extra != [] and not @readonly do %>
            <div class="flex items-center gap-0.5" data-toolbar-extra data-toolbar-extra-pinned>
              <.toolbar_extra_button :for={btn <- @pinned_extra} btn={btn} class="btn-sm px-2.5" />
            </div>
          <% end %>

          <details class="relative" data-mobile-tools-menu>
            <summary
              class="btn btn-sm btn-ghost px-2.5 cursor-pointer"
              title={t("More formatting")}
              aria-label={t("More formatting")}
            >
              <.tool_icon name="ellipsis" class="w-4 h-4" />
            </summary>
            <ul class={leaf_menu_class("left-0")} data-leaf-menu>
              <li data-mobile-history-menu>
                <button type="button" data-toolbar-action="undo">
                  <.tool_icon name="undo" /><span>{t("Undo")}</span>
                </button>
              </li>
              <li data-mobile-history-menu>
                <button type="button" data-toolbar-action="redo">
                  <.tool_icon name="redo" /><span>{t("Redo")}</span>
                </button>
              </li>
              <li class="menu-title text-xs px-2 pt-1">{t("Format")}</li>
              <li>
                <button type="button" data-toolbar-action="heading2">
                  <.tool_icon name="heading" /><span>{t("Heading")}</span>
                </button>
              </li>
              <li>
                <button type="button" data-toolbar-action="strike">
                  <.tool_icon name="strike" /><span>{t("Strikethrough")}</span>
                </button>
              </li>
              <li>
                <button type="button" data-toolbar-action="orderedList">
                  <.tool_icon name="ordered-list" /><span>{t("Numbered List")}</span>
                </button>
              </li>
              <li>
                <button type="button" data-toolbar-action="code">
                  <.tool_icon name="code" /><span>{t("Inline Code")}</span>
                </button>
              </li>
              <%= if @preset == :advanced do %>
                <li>
                  <button type="button" data-toolbar-action="blockquote">
                    <.tool_icon name="blockquote" /><span>{t("Blockquote")}</span>
                  </button>
                </li>
                <li>
                  <button type="button" data-toolbar-action="codeBlock">
                    <.tool_icon name="code-block" /><span>{t("Code Block")}</span>
                  </button>
                </li>
                <li class="menu-title text-xs px-2 pt-1">{t("Insert")}</li>
                <li>
                  <button type="button" data-toolbar-action="emoji">
                    <.tool_icon name="emoji" /><span>{t("Insert Emoji")}</span>
                  </button>
                </li>
                <li>
                  <button type="button" data-toolbar-action="table">
                    <.tool_icon name="table" /><span>{t("Insert Table")}</span>
                  </button>
                </li>
                <li class="hidden" data-table-only>
                  <button type="button" data-toolbar-action="tableAddRow">
                    <.tool_icon name="plus" /><span>{t("Add Row Below")}</span>
                  </button>
                </li>
                <li class="hidden" data-table-only>
                  <button type="button" data-toolbar-action="tableRemoveRow">
                    <.tool_icon name="minus" /><span>{t("Remove Row")}</span>
                  </button>
                </li>
                <li class="hidden" data-table-only>
                  <button type="button" data-toolbar-action="tableAddCol">
                    <.tool_icon name="plus" /><span>{t("Add Column Right")}</span>
                  </button>
                </li>
                <li class="hidden" data-table-only>
                  <button type="button" data-toolbar-action="tableRemoveCol">
                    <.tool_icon name="minus" /><span>{t("Remove Column")}</span>
                  </button>
                </li>
                <li>
                  <button type="button" data-toolbar-action="horizontalRule">
                    <.tool_icon name="horizontal-rule" /><span>{t("Horizontal Rule")}</span>
                  </button>
                </li>
                <li>
                  <button type="button" data-toolbar-action="taskList">
                    <.tool_icon name="task-list" /><span>{t("Task List")}</span>
                  </button>
                </li>
                <li>
                  <button type="button" data-toolbar-action="callout">
                    <.tool_icon name="callout" /><span>{t("Callout")}</span>
                  </button>
                </li>
                <li>
                  <button type="button" data-toolbar-action="detailsBlock">
                    <.tool_icon name="details" /><span>{t("Details / Accordion")}</span>
                  </button>
                </li>
                <li>
                  <button type="button" data-toolbar-action="symbols">
                    <.tool_icon name="symbols" /><span>{t("Symbols / Date")}</span>
                  </button>
                </li>
                <%= if :image in @toolbar and :images not in @deny do %>
                  <li>
                    <button type="button" data-toolbar-action="insert-image">
                      <.tool_icon name="image" /><span>{t("Image")}</span>
                    </button>
                  </li>
                <% end %>
                <%= if :video in @toolbar and :video not in @deny do %>
                  <li>
                    <button type="button" data-toolbar-action="insert-video">
                      <.tool_icon name="video" /><span>{t("Video")}</span>
                    </button>
                  </li>
                <% end %>
              <% end %>
              <%!-- Only the collapsible buttons: the pinned ones are on the row. --%>
              <%= if @overflow_extra != [] and not @readonly do %>
                <li class="menu-title text-xs px-2 pt-1">{t("Components")}</li>
                <%= for btn <- @overflow_extra do %>
                  <li>
                    <button type="button" data-host-action={efetch(btn, :id)}>
                      <.tool_icon name={efetch(btn, :glyph) || "squares-plus"} />
                      <span>{efetch(btn, :label) || efetch(btn, :title) || efetch(btn, :id)}</span>
                    </button>
                  </li>
                <% end %>
              <% end %>
              <%= if @export and not @readonly do %>
                <li class="menu-title text-xs px-2 pt-1">{t("Export")}</li>
                <li>
                  <button type="button" data-toolbar-action="copyMarkdown">
                    <.tool_icon name="clipboard" /><span>{t("Copy as Markdown")}</span>
                  </button>
                </li>
                <li>
                  <button type="button" data-toolbar-action="copyHtml">
                    <.tool_icon name="clipboard" /><span>{t("Copy as HTML")}</span>
                  </button>
                </li>
                <li>
                  <button type="button" data-toolbar-action="downloadMarkdown">
                    <.tool_icon name="download" /><span>{t("Download .md")}</span>
                  </button>
                </li>
              <% end %>
              <li class="menu-title text-xs px-2 pt-1">{t("Clean up")}</li>
              <li>
                <button type="button" data-toolbar-action="removeFormat">
                  <.tool_icon name="remove-format" /><span>{t("Remove Formatting")}</span>
                </button>
              </li>
            </ul>
          </details>

          <div class="flex-1"></div>

          <%!-- Undo / redo: a phone has no Ctrl+Z. On the row while the
               editor is wide enough for two more buttons; below that they
               are the first rows of the "…" menu instead (`styles.ex`). --%>
          <div class="flex items-center gap-1" data-mobile-history>
            <button
              type="button"
              data-toolbar-action="undo"
              class="btn btn-sm btn-ghost px-2"
              title={t("Undo")}
              aria-label={t("Undo")}
            >
              <.tool_icon name="undo" class="w-4 h-4" />
            </button>
            <button
              type="button"
              data-toolbar-action="redo"
              class="btn btn-sm btn-ghost px-2"
              title={t("Redo")}
              aria-label={t("Redo")}
            >
              <.tool_icon name="redo" class="w-4 h-4" />
            </button>
          </div>

          <details class="relative" data-mobile-options-menu>
            <summary
              class="btn btn-sm btn-ghost px-2.5 cursor-pointer"
              title={t("More editor options")}
              aria-label={t("More editor options")}
            >
              <span class="text-base font-bold leading-none">&#8942;</span>
            </summary>
            <ul class={leaf_menu_class("right-0")} data-leaf-menu>
              <%= if @show_mode_switcher do %>
                <li class="menu-title text-xs px-2 pt-1">{t("Mode")}</li>
                <li :if={:hybrid in @allowed_modes}>
                  <button
                    type="button"
                    data-mode-tab="hybrid"
                    class={(@mode == :hybrid && "btn-active") || "btn-ghost"}
                  >
                    <.tool_icon name="sparkles" /><span>{t("Hybrid")}</span>
                  </button>
                </li>
                <li :if={:visual in @allowed_modes}>
                  <button
                    type="button"
                    data-mode-tab="visual"
                    class={(@mode == :visual && "btn-active") || "btn-ghost"}
                  >
                    <.tool_icon name="eye" /><span>{t("Visual")}</span>
                  </button>
                </li>
                <li :if={:markdown in @allowed_modes}>
                  <button
                    type="button"
                    data-mode-tab="markdown"
                    class={(@mode == :markdown && "btn-active") || "btn-ghost"}
                  >
                    <.tool_icon name="markdown" /><span>{t("Markdown")}</span>
                  </button>
                </li>
                <li :if={:html in @allowed_modes}>
                  <button
                    type="button"
                    data-mode-tab="html"
                    class={(@mode == :html && "btn-active") || "btn-ghost"}
                  >
                    <.tool_icon name="html" /><span>{t("HTML")}</span>
                  </button>
                </li>
              <% end %>
              <%= if @preset == :advanced do %>
                <li class="menu-title text-xs px-2 pt-1">{t("View")}</li>
                <li>
                  <button type="button" data-toolbar-action="fullscreen">
                    <.tool_icon name="fullscreen" /><span>{t("Fullscreen")}</span>
                  </button>
                </li>
              <% end %>
            </ul>
          </details>
        </div>
      <% end %>

      <div
        class={[
          "overflow-hidden",
          (@minimal && "relative") || "border border-base-300"
        ]}
        {inline_style(@strict_styles, "border-radius: 0.5rem")}
        data-leaf-body-wrapper
      >
        <div data-leaf-loading>
          <span>{@loading_text || loading_preset_text(resolve_loading_preset(@loading_preset))}</span>
        </div>

        <div data-leaf-content>
        <%!-- Visual Editor (contenteditable) --%>
        <div data-visual-wrapper class={["relative", @mode not in [:visual, :hybrid] && "hidden"]}>
          <%!-- Block drag handle (positioned by JS) --%>
          <div data-drag-handle class="leaf-drag-handle" {inline_style(@strict_styles, "display:none")}>
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor">
              <circle cx="5.5" cy="3.5" r="1.5" /><circle cx="10.5" cy="3.5" r="1.5" />
              <circle cx="5.5" cy="8" r="1.5" /><circle cx="10.5" cy="8" r="1.5" />
              <circle cx="5.5" cy="12.5" r="1.5" /><circle cx="10.5" cy="12.5" r="1.5" />
            </svg>
          </div>
          <div
            id={"#{@id}-visual"}
            data-editor-visual
            data-placeholder={@placeholder}
            phx-update="ignore"
            contenteditable={if @readonly, do: "false", else: "true"}
            autocapitalize="sentences"
            autocorrect="on"
            dir={@dir}
            spellcheck={to_string(@spellcheck)}
            class={[
              "content-editor-visual",
              (@minimal && "overflow-auto") || "overflow-auto p-4 pl-10",
              "focus:outline-none",
              @readonly && "opacity-70 cursor-not-allowed"
            ]}
            {inline_style(@strict_styles, surface_style(@height, @min_height, @max_height))}
          >
            {raw(@rendered_html)}
          </div>
        </div>

        <%!-- Markdown Mode: Plain textarea --%>
        <div data-markdown-wrapper class={[@mode != :markdown && "hidden"]}>
          <textarea
            id={"#{@id}-markdown-textarea"}
            phx-update="ignore"
            class={[
              "textarea w-full font-mono text-sm leading-relaxed border-0 rounded-none focus:outline-none focus:ring-0",
              @readonly && "opacity-70 cursor-not-allowed"
            ]}
            {inline_style(@strict_styles, surface_style(@height, @min_height, @max_height))}
            placeholder={@placeholder}
            readonly={@readonly}
            maxlength={@maxlength}
            spellcheck={to_string(@spellcheck)}
            dir={@dir}
            phx-debounce={@debounce}
          ><%= @rendered_markdown %></textarea>
        </div>

        <%!-- HTML Mode: Plain textarea --%>
        <div data-html-wrapper class={[@mode != :html && "hidden"]}>
          <textarea
            id={"#{@id}-html-textarea"}
            phx-update="ignore"
            class={[
              "textarea w-full font-mono text-sm leading-relaxed border-0 rounded-none focus:outline-none focus:ring-0",
              @readonly && "opacity-70 cursor-not-allowed"
            ]}
            {inline_style(@strict_styles, surface_style(@height, @min_height, @max_height))}
            placeholder="<p>Write HTML here...</p>"
            readonly={@readonly}
            phx-debounce={@debounce}
          ><%= @rendered_html %></textarea>
        </div>
        </div>

        <span
          :if={@badge_shown}
          data-leaf-badge
          class="pointer-events-none select-none"
          {inline_style(
            @strict_styles,
            "position: absolute; right: 0.5rem; bottom: 0.3rem; font-size: 10px; line-height: 1; opacity: 0.45;"
          )}
        >{@badge}</span>

        <div
          :if={!@minimal}
          class="flex items-center justify-between gap-4 px-3 py-1 text-xs text-base-content/50 border-t border-base-300"
        >
          <%!-- Save-status badge: server-driven (NOT inside the ignored
               counts block), so updating the save_status assign re-renders it. --%>
          <span :if={@save_status} class="flex items-center gap-1">
            <span
              class="inline-block w-1.5 h-1.5 rounded-full"
              {inline_style(@strict_styles, save_status_dot(@save_status))}
            >
            </span>
            {save_status_label(@save_status)}
          </span>
          <span :if={!@save_status}></span>
          <div id={"#{@id}-footer"} phx-update="ignore" data-editor-footer class="flex gap-4">
            <span data-word-count>{String.replace(t("{count} words"), "{count}", "0")}</span>
            <span data-char-count>{String.replace(t("{count} chars"), "{count}", "0")}</span>
            <span data-reading-time>{String.replace(t("{count} min read"), "{count}", "0")}</span>
            <span data-maxlength-count></span>
          </div>
        </div>
      </div>
    </div>
    """
  end

  # Editor-surface sizing. `height="auto"` enables auto-grow: the surface
  # sizes to its content between min_height and max_height (the textareas
  # also get a JS resize-to-content hook). A fixed height keeps the classic
  # user-resizable box.
  # The few inline styles the template renders. Under a strict style policy
  # (a `style_nonce` is given) a `style` attribute is blocked, so they go out
  # as `data-leaf-style` instead and the hook applies them through
  # `el.style`, which such a policy allows. Without a `style_nonce` the
  # markup is the plain `style` attribute it always was.
  defp inline_style(true, css), do: [{"data-leaf-style", css}]
  defp inline_style(_, css), do: [style: css]

  defp surface_style("auto", min_h, max_h) do
    [
      "min-height: ",
      min_h || "8rem",
      "; height: auto;",
      if(max_h, do: " max-height: #{max_h}; overflow: auto;", else: "")
    ]
    |> Enum.join()
  end

  defp surface_style(height, _min_h, _max_h) do
    "min-height: #{height}; height: #{height}; resize: vertical;"
  end

  defp save_status_label(:saved), do: t("Saved")
  defp save_status_label(:saving), do: t("Saving…")
  defp save_status_label(:unsaved), do: t("Unsaved changes")
  defp save_status_label(_), do: ""

  defp save_status_dot(:saved), do: "background:#22c55e;"
  defp save_status_dot(:saving), do: "background:#eab308;"
  defp save_status_dot(:unsaved), do: "background:#9ca3af;"
  defp save_status_dot(_), do: "background:transparent;"

  # Shared geometry for every toolbar dropdown.
  #
  # `min-w-max` lets the widest row size the menu, instead of the old fixed
  # `w-40`/`w-44` that clipped or wrapped labels like "Details / Accordion"
  # once they gained a leading icon. The max-width clamps to the viewport on
  # a phone, and the max-height keeps a twenty-row menu scrollable instead
  # of running off the bottom of the screen.
  #
  # Row height, nowrap and the flip/clamp behaviour live in the injected CSS
  # + the `data-leaf-menu` handling in the hook, so they don't depend on the
  # host's Tailwind picking up arbitrary variants from this file.
  defp leaf_menu_class(extra) do
    [
      "absolute top-full menu bg-base-200 rounded-box z-50 p-1 shadow-lg",
      "min-w-max max-w-[min(20rem,calc(100vw-1.5rem))]",
      # `flex-nowrap` is load-bearing: daisyUI's `.menu` sets `flex-wrap:
      # wrap`, so capping the height below the content height makes rows
      # spill into a SECOND COLUMN instead of scrolling.
      "flex-col flex-nowrap max-h-[min(70vh,28rem)] overflow-y-auto",
      extra
    ]
  end

  # -- Toolbar icons --

  # One fixed-size slot for every menu row and compact button, so a menu
  # mixing icon rows with text-glyph rows (Ω, X², H) still has a straight
  # left edge. Rows with no icon at all pass an unknown name and get an
  # empty slot of the same width rather than shifting their label left.
  #
  # Glyphs are either a list of SVG path `d` strings or a short string
  # rendered as text. Framed icons (code block, details) put the frame and
  # its contents in a SINGLE `d` so `fill-rule="evenodd"` punches the inner
  # shape out — separate `<path>` elements would each fill independently
  # and the frame would come out solid.
  attr(:name, :string, required: true)
  attr(:class, :string, default: "w-3.5 h-3.5")

  defp tool_icon(assigns) do
    assigns = assign(assigns, :glyph, tool_glyph(assigns.name))

    ~H"""
    <span
      class="inline-flex w-4 h-4 shrink-0 items-center justify-center"
      aria-hidden="true"
    >
      <svg
        :if={is_list(@glyph)}
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 20 20"
        fill="currentColor"
        class={@class}
      >
        <path :for={d <- @glyph} fill-rule="evenodd" clip-rule="evenodd" d={d} />
      </svg>
      <%!-- A glyph with a box or a drawing style of its own: an outline
           icon, or one that is not square. --%>
      <svg
        :if={is_map(@glyph) and @glyph[:stroke]}
        xmlns="http://www.w3.org/2000/svg"
        viewBox={@glyph.view_box}
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        class={@glyph[:class] || @class}
      >
        <path :for={d <- @glyph.paths} d={d} />
      </svg>
      <svg
        :if={is_map(@glyph) and !@glyph[:stroke]}
        xmlns="http://www.w3.org/2000/svg"
        viewBox={@glyph.view_box}
        fill="currentColor"
        class={@glyph[:class] || @class}
      >
        <path :for={d <- @glyph.paths} d={d} />
      </svg>
      <span :if={is_binary(@glyph)} class="text-[0.7rem] font-semibold leading-none">
        {@glyph}
      </span>
    </span>
    """
  end

  # One host-defined toolbar button. `:icon` is rendered raw so hosts can
  # pass an inline `<svg>` — see the `toolbar_extra` attr docs; that makes
  # it trusted markup and never safe to build from user input.
  attr(:btn, :map, required: true)
  attr(:class, :string, default: "btn-xs px-2")

  defp toolbar_extra_button(assigns) do
    ~H"""
    <button
      type="button"
      data-host-action={efetch(@btn, :id)}
      class={["btn btn-ghost", @class, efetch(@btn, :class)]}
      title={efetch(@btn, :title)}
      aria-label={efetch(@btn, :title)}
    >
      <%= if icon = efetch(@btn, :icon) do %>{raw(icon)}<% end %>
      <%= if label = efetch(@btn, :label) do %><span>{label}</span><% end %>
    </button>
    """
  end

  # Text glyphs — conventional enough that a drawn icon would be worse.
  defp tool_glyph("superscript"), do: "X²"
  defp tool_glyph("subscript"), do: "X₂"
  defp tool_glyph("symbols"), do: "Ω"
  defp tool_glyph("heading"), do: "H"
  # The same marks the mode tabs on the bar carry: the Markdown "M↓" and
  # the "</>" of HTML. (The menu used to say "M" and "<>", the second too
  # wide for its slot.)
  defp tool_glyph("markdown"),
    do: %{
      view_box: "23.5 26 168 76",
      class: "w-4 h-2",
      paths: ["M30 98V30h20l20 25 20-25h20v68H90V59L70 84 50 59v39zm125 0l-30-33h20V30h20v35h20z"]
    }

  defp tool_glyph("html"),
    do: [
      "M6.28 5.22a.75.75 0 0 1 0 1.06L2.56 10l3.72 3.72a.75.75 0 0 1-1.06 1.06L.97 10.53a.75.75 0 0 1 0-1.06l4.25-4.25a.75.75 0 0 1 1.06 0Zm7.44 0a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.75.75 0 0 1-1.06-1.06L17.44 10l-3.72-3.72a.75.75 0 0 1 0-1.06ZM11.377 2.011a.75.75 0 0 1 .612.867l-2.5 14.5a.75.75 0 0 1-1.478-.255l2.5-14.5a.75.75 0 0 1 .866-.612Z"
    ]

  # Table tools. Alignment is drawn as the lines of text it produces.
  defp tool_glyph("align-left"), do: [bar(2, 4.75, 16), bar(2, 10, 10), bar(2, 15.25, 13)]
  defp tool_glyph("align-center"), do: [bar(2, 4.75, 16), bar(5, 10, 10), bar(3.5, 15.25, 13)]
  defp tool_glyph("align-right"), do: [bar(2, 4.75, 16), bar(8, 10, 10), bar(5, 15.25, 13)]

  # A table whose top row is filled in.
  defp tool_glyph("table-header"),
    do: [
      "M3.25 3A2.25 2.25 0 0 0 1 5.25v9.5A2.25 2.25 0 0 0 3.25 17h13.5A2.25 2.25 0 0 0 19 14.75v-9.5A2.25 2.25 0 0 0 16.75 3H3.25ZM2.5 8.5h15v6.25a.75.75 0 0 1-.75.75H3.25a.75.75 0 0 1-.75-.75V8.5Z"
    ]

  defp tool_glyph("plus"),
    do: [
      "M10.75 4.75a.75.75 0 0 0-1.5 0v4.5h-4.5a.75.75 0 0 0 0 1.5h4.5v4.5a.75.75 0 0 0 1.5 0v-4.5h4.5a.75.75 0 0 0 0-1.5h-4.5v-4.5Z"
    ]

  defp tool_glyph("minus"), do: [bar(4, 10, 12)]

  defp tool_glyph("undo"),
    do: [
      "M7.793 2.232a.75.75 0 01-.025 1.06L3.622 7.25h10.003a5.375 5.375 0 010 10.75H10.75a.75.75 0 010-1.5h2.875a3.875 3.875 0 000-7.75H3.622l4.146 3.957a.75.75 0 01-1.036 1.085l-5.5-5.25a.75.75 0 010-1.085l5.5-5.25a.75.75 0 011.06.025z"
    ]

  defp tool_glyph("redo"),
    do: [
      "M12.207 2.232a.75.75 0 00.025 1.06l4.146 3.958H6.375a5.375 5.375 0 000 10.75H9.25a.75.75 0 000-1.5H6.375a3.875 3.875 0 010-7.75h10.003l-4.146 3.957a.75.75 0 001.036 1.085l5.5-5.25a.75.75 0 000-1.085l-5.5-5.25a.75.75 0 00-1.06.025z"
    ]

  defp tool_glyph("strike"), do: "S̶"
  defp tool_glyph("paragraph"), do: "¶"

  defp tool_glyph("bold"), do: "B"
  defp tool_glyph("italic"), do: "I"

  # Inline code: bare chevrons. Deliberately distinct from "code-block"
  # below, which frames them — the two used to be near-identical.
  defp tool_glyph("code"),
    do: [
      "M6.28 5.22a.75.75 0 010 1.06L2.56 10l3.72 3.72a.75.75 0 01-1.06 1.06L.97 10.53a.75.75 0 010-1.06l4.25-4.25a.75.75 0 011.06 0zm7.44 0a.75.75 0 011.06 0l4.25 4.25a.75.75 0 010 1.06l-4.25 4.25a.75.75 0 01-1.06-1.06L17.44 10l-3.72-3.72a.75.75 0 010-1.06z"
    ]

  defp tool_glyph("code-block"),
    do: [
      "M4.25 2A2.25 2.25 0 0 0 2 4.25v11.5A2.25 2.25 0 0 0 4.25 18h11.5A2.25 2.25 0 0 0 18 15.75V4.25A2.25 2.25 0 0 0 15.75 2H4.25Zm3.03 5.22a.75.75 0 0 1 0 1.06L5.56 10l1.72 1.72a.75.75 0 1 1-1.06 1.06l-2.25-2.25a.75.75 0 0 1 0-1.06l2.25-2.25a.75.75 0 0 1 1.06 0Zm5.44 0a.75.75 0 0 1 1.06 0l2.25 2.25a.75.75 0 0 1 0 1.06l-2.25 2.25a.75.75 0 1 1-1.06-1.06L14.44 10l-1.72-1.72a.75.75 0 0 1 0-1.06Z"
    ]

  # Task list: two ticks + two lines. The old glyph here was a chevron-left
  # with a bar — an outdent icon that had nothing to do with checkboxes.
  defp tool_glyph("task-list"),
    do: [
      "M2.22 5.03a.75.75 0 0 1 1.06 0l.72.72 1.97-1.97a.75.75 0 1 1 1.06 1.06L4.53 7.34a.75.75 0 0 1-1.06 0L2.22 6.09a.75.75 0 0 1 0-1.06Z",
      "M9.75 5a.75.75 0 0 0 0 1.5h7.5a.75.75 0 0 0 0-1.5h-7.5Z",
      "M2.22 12.03a.75.75 0 0 1 1.06 0l.72.72 1.97-1.97a.75.75 0 1 1 1.06 1.06l-2.5 2.5a.75.75 0 0 1-1.06 0l-1.25-1.25a.75.75 0 0 1 0-1.06Z",
      "M9.75 12a.75.75 0 0 0 0 1.5h7.5a.75.75 0 0 0 0-1.5h-7.5Z"
    ]

  # Remove formatting: a backspace, not the bare ✕ it used to be — an ✕
  # reads as "close this menu", not "strip the styling".
  defp tool_glyph("remove-format"),
    do: [
      "M7.22 3.22A.75.75 0 0 1 7.75 3h8.5A2.75 2.75 0 0 1 19 5.75v8.5A2.75 2.75 0 0 1 16.25 17h-8.5a.75.75 0 0 1-.53-.22l-5.5-5.5a1.75 1.75 0 0 1 0-2.47l5.5-5.59Zm3.06 4.28a.75.75 0 0 0-1.06 1.06L10.94 10l-1.72 1.72a.75.75 0 1 0 1.06 1.06L12 11.06l1.72 1.72a.75.75 0 1 0 1.06-1.06L13.06 10l1.72-1.72a.75.75 0 1 0-1.06-1.06L12 8.94l-1.72-1.72Z"
    ]

  # Blockquote: the conventional bar-plus-lines, instead of the bars-3 that
  # was indistinguishable from the list and indent glyphs.
  defp tool_glyph("blockquote"),
    do: [
      "M3 4a1 1 0 0 1 1-1h.5a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4Z",
      "M8.75 5a.75.75 0 0 0 0 1.5h8.5a.75.75 0 0 0 0-1.5h-8.5Z",
      "M8.75 9.25a.75.75 0 0 0 0 1.5h8.5a.75.75 0 0 0 0-1.5h-8.5Z",
      "M8.75 13.5a.75.75 0 0 0 0 1.5h5.5a.75.75 0 0 0 0-1.5h-5.5Z"
    ]

  # Details / accordion: a framed chevron, so it no longer collides with
  # the bare chevron used by the image-options dropdown.
  defp tool_glyph("details"),
    do: [
      "M4.25 3A2.25 2.25 0 0 0 2 5.25v9.5A2.25 2.25 0 0 0 4.25 17h11.5A2.25 2.25 0 0 0 18 14.75v-9.5A2.25 2.25 0 0 0 15.75 3H4.25Zm2.47 4.97a.75.75 0 0 1 1.06 0L10 10.19l2.22-2.22a.75.75 0 1 1 1.06 1.06l-2.75 2.75a.75.75 0 0 1-1.06 0L6.72 9.03a.75.75 0 0 1 0-1.06Z"
    ]

  defp tool_glyph("horizontal-rule"),
    do: ["M3 10a.75.75 0 0 1 .75-.75h12.5a.75.75 0 0 1 0 1.5H3.75A.75.75 0 0 1 3 10Z"]

  # Spoiler: eye-slash reads as "hidden until revealed"; the old filled bar
  # was ambiguous with the horizontal rule.
  defp tool_glyph("spoiler"),
    do: [
      "M3.28 2.22a.75.75 0 0 0-1.06 1.06l14.5 14.5a.75.75 0 1 0 1.06-1.06l-1.745-1.745a10.029 10.029 0 0 0 3.3-4.38 1.651 1.651 0 0 0 0-1.185A10.004 10.004 0 0 0 9.999 3a9.956 9.956 0 0 0-4.744 1.194L3.28 2.22Zm4.472 4.47 1.092 1.092a2.5 2.5 0 0 1 3.374 3.373l1.091 1.092a4 4 0 0 0-5.557-5.557Z",
      "M10.748 13.93l2.523 2.523a9.987 9.987 0 0 1-3.27.547c-4.258 0-7.894-2.66-9.337-6.41a1.651 1.651 0 0 1 0-1.186A10.007 10.007 0 0 1 2.839 6.02L6.07 9.252a4 4 0 0 0 4.678 4.678Z"
    ]

  defp tool_glyph("bullet-list"),
    do: [
      "M6 4.75A.75.75 0 016.75 4h10.5a.75.75 0 010 1.5H6.75A.75.75 0 016 4.75zM6 10a.75.75 0 01.75-.75h10.5a.75.75 0 010 1.5H6.75A.75.75 0 016 10zm0 5.25a.75.75 0 01.75-.75h10.5a.75.75 0 010 1.5H6.75a.75.75 0 01-.75-.75zM1.99 4.75a1 1 0 011-1H3a1 1 0 011 1v.01a1 1 0 01-1 1h-.01a1 1 0 01-1-1v-.01zM1.99 15.25a1 1 0 011-1H3a1 1 0 011 1v.01a1 1 0 01-1 1h-.01a1 1 0 01-1-1v-.01zM1.99 10a1 1 0 011-1H3a1 1 0 011 1v.01a1 1 0 01-1 1h-.01a1 1 0 01-1-1V10z"
    ]

  defp tool_glyph("ordered-list"),
    do: [
      "M3.0002 1.25C2.58599 1.25 2.2502 1.58579 2.2502 2C2.2502 2.41421 2.58599 2.75 3.0002 2.75H3.2502V5.25C3.2502 5.66421 3.58599 6 4.0002 6C4.41441 6 4.7502 5.66421 4.7502 5.25V2C4.7502 1.58579 4.41441 1.25 4.0002 1.25H3.0002Z",
      "M2.97049 8.65372C3.29513 8.55397 3.64067 8.5 4.0002 8.5C4.16835 8.5 4.33333 8.5118 4.49444 8.53453C4.49127 8.53922 4.48691 8.54312 4.48165 8.54575L2.41479 9.57918C2.1607 9.70622 2.0002 9.96592 2.0002 10.25V11.25C2.0002 11.6642 2.33599 12 2.7502 12H5.2502C5.66441 12 6.0002 11.6642 6.0002 11.25C6.0002 10.8358 5.66441 10.5 5.2502 10.5H3.92725L5.15247 9.88739C5.67202 9.62762 6.0002 9.09661 6.0002 8.51574C6.0002 7.86944 5.57097 7.18897 4.80714 7.06489C4.54401 7.02215 4.27442 7 4.0002 7C3.48967 7 2.99569 7.07676 2.52991 7.21988C2.13397 7.34154 1.91162 7.76115 2.03328 8.15709C2.15494 8.55303 2.57455 8.77538 2.97049 8.65372Z",
      "M7.75 3C7.33579 3 7 3.33579 7 3.75C7 4.16421 7.33579 4.5 7.75 4.5H17.25C17.6642 4.5 18 4.16421 18 3.75C18 3.33579 17.6642 3 17.25 3H7.75Z",
      "M7.75 9.25C7.33579 9.25 7 9.58579 7 10C7 10.4142 7.33579 10.75 7.75 10.75H17.25C17.6642 10.75 18 10.4142 18 10C18 9.58579 17.6642 9.25 17.25 9.25H7.75Z",
      "M7.75 15.5C7.33579 15.5 7 15.8358 7 16.25C7 16.6642 7.33579 17 7.75 17H17.25C17.6642 17 18 16.6642 18 16.25C18 15.8358 17.6642 15.5 17.25 15.5H7.75Z",
      "M2.625 13.875C2.21079 13.875 1.875 14.2108 1.875 14.625C1.875 15.0392 2.21079 15.375 2.625 15.375H4.125C4.19404 15.375 4.25 15.431 4.25 15.5C4.25 15.569 4.19404 15.625 4.125 15.625H3.5C3.08579 15.625 2.75 15.9608 2.75 16.375C2.75 16.7892 3.08579 17.125 3.5 17.125H4.125C4.19404 17.125 4.25 17.181 4.25 17.25C4.25 17.319 4.19404 17.375 4.125 17.375H2.625C2.21079 17.375 1.875 17.7108 1.875 18.125C1.875 18.5392 2.21079 18.875 2.625 18.875H4.125C5.02246 18.875 5.75 18.1475 5.75 17.25C5.75 16.9278 5.65625 16.6276 5.49454 16.375C5.65625 16.1224 5.75 15.8222 5.75 15.5C5.75 14.6025 5.02246 13.875 4.125 13.875H2.625Z"
    ]

  # Indent / outdent: the two inner lines are short, and a solid arrowhead
  # in the gap points the way they move. (The arrow used to be a hairline
  # chevron, and the two buttons were hard to tell apart.)
  defp tool_glyph("indent"),
    do: [
      bar(2, 4.75, 16),
      bar(9, 8.25, 9),
      bar(9, 11.75, 9),
      bar(2, 15.25, 16),
      "M2.5 7.25 6.5 10l-4 2.75v-5.5Z"
    ]

  defp tool_glyph("outdent"),
    do: [
      bar(2, 4.75, 16),
      bar(9, 8.25, 9),
      bar(9, 11.75, 9),
      bar(2, 15.25, 16),
      "M6.5 7.25 2.5 10l4 2.75v-5.5Z"
    ]

  defp tool_glyph("link"),
    do: [
      "M12.232 4.232a2.5 2.5 0 013.536 3.536l-1.225 1.224a.75.75 0 001.061 1.06l1.224-1.224a4 4 0 00-5.656-5.656l-3 3a4 4 0 00.225 5.865.75.75 0 00.977-1.138 2.5 2.5 0 01-.142-3.667l3-3z",
      "M11.603 7.963a.75.75 0 00-.977 1.138 2.5 2.5 0 01.142 3.667l-3 3a2.5 2.5 0 01-3.536-3.536l1.225-1.224a.75.75 0 00-1.061-1.06l-1.224 1.224a4 4 0 105.656 5.656l3-3a4 4 0 00-.225-5.865z"
    ]

  defp tool_glyph("emoji"),
    do: [
      "M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM7 8.5a1 1 0 1 1 0-2 1 1 0 0 1 0 2Zm7-1a1 1 0 1 1-2 0 1 1 0 0 1 2 0Zm-7.536 4.036a.75.75 0 0 1 1.06 0 3.5 3.5 0 0 0 4.95 0 .75.75 0 1 1 1.061 1.06 5 5 0 0 1-7.07 0 .75.75 0 0 1 0-1.06Z"
    ]

  defp tool_glyph("image"),
    do: [
      "M1 5.25A2.25 2.25 0 0 1 3.25 3h13.5A2.25 2.25 0 0 1 19 5.25v9.5A2.25 2.25 0 0 1 16.75 17H3.25A2.25 2.25 0 0 1 1 14.75v-9.5Zm1.5 5.81v3.69c0 .414.336.75.75.75h13.5a.75.75 0 0 0 .75-.75v-2.69l-2.22-2.219a.75.75 0 0 0-1.06 0l-1.91 1.909.47.47a.75.75 0 1 1-1.06 1.06L6.53 8.091a.75.75 0 0 0-1.06 0l-2.97 2.97ZM12 7a1 1 0 1 1 2 0 1 1 0 0 1-2 0Z"
    ]

  defp tool_glyph("video"),
    do: [
      "M3.25 4A2.25 2.25 0 001 6.25v7.5A2.25 2.25 0 003.25 16h7.5A2.25 2.25 0 0013 13.75v-7.5A2.25 2.25 0 0010.75 4h-7.5z",
      "M19 4.75a.75.75 0 0 0-1.28-.53l-3.22 3.22v5.12l3.22 3.22a.75.75 0 0 0 1.28-.53V4.75Z"
    ]

  defp tool_glyph("table"),
    do: [
      "M.99 5.24A2.25 2.25 0 013.25 3h13.5A2.25 2.25 0 0119 5.25v9.5A2.25 2.25 0 0116.75 17H3.25A2.25 2.25 0 011 14.75v-9.5l-.01-.01ZM2.5 7.5V9h5V7.5h-5Zm6.5 0V9h8.5V7.5H9Zm8.5 3H9V12h8.5v-1.5Zm0 3H9V15h7.75a.75.75 0 0 0 .75-.75v-.75Zm-10 1.5V13.5h-5v.75c0 .414.336.75.75.75H7.5Zm-5-3h5V10.5h-5V12Z"
    ]

  defp tool_glyph("callout"),
    do: [
      "M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-7-4a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM9 9a.75.75 0 0 0 0 1.5h.253a.25.25 0 0 1 .244.304l-.459 2.066A1.75 1.75 0 0 0 10.747 15H11a.75.75 0 0 0 0-1.5h-.253a.25.25 0 0 1-.244-.304l.459-2.066A1.75 1.75 0 0 0 9.253 9H9Z"
    ]

  defp tool_glyph("clipboard"),
    do: [
      "M13.887 3.182c.396.037.79.083 1.183.138C16.194 3.482 17 4.464 17 5.578V16.25A2.75 2.75 0 0 1 14.25 19h-8.5A2.75 2.75 0 0 1 3 16.25V5.578c0-1.114.806-2.096 1.93-2.258.393-.055.787-.101 1.183-.138A3.001 3.001 0 0 1 9 1h2c1.373 0 2.531.923 2.887 2.182ZM7.5 4A1.5 1.5 0 0 1 9 2.5h2A1.5 1.5 0 0 1 12.5 4v.5h-5V4Z"
    ]

  defp tool_glyph("download"),
    do: [
      "M10.75 2.75a.75.75 0 0 0-1.5 0v8.614L6.295 8.235a.75.75 0 1 0-1.09 1.03l4.25 4.5a.75.75 0 0 0 1.09 0l4.25-4.5a.75.75 0 0 0-1.09-1.03l-2.955 3.129V2.75Z",
      "M3.5 12.75a.75.75 0 0 0-1.5 0v2.5A2.75 2.75 0 0 0 4.75 18h10.5A2.75 2.75 0 0 0 18 15.25v-2.5a.75.75 0 0 0-1.5 0v2.5c0 .69-.56 1.25-1.25 1.25H4.75c-.69 0-1.25-.56-1.25-1.25v-2.5Z"
    ]

  # The arrows of the bar's own fullscreen button.
  defp tool_glyph("fullscreen"),
    do: %{
      stroke: true,
      view_box: "0 0 24 24",
      paths: [
        "M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15"
      ]
    }

  defp tool_glyph("eye"),
    do: [
      "M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
      "M.664 10.59a1.651 1.651 0 0 1 0-1.186A10.004 10.004 0 0 1 10 3c4.257 0 7.893 2.66 9.336 6.41.147.381.146.804 0 1.186A10.004 10.004 0 0 1 10 17c-4.257 0-7.893-2.66-9.336-6.41ZM14 10a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z"
    ]

  defp tool_glyph("sparkles"),
    do: [
      "M15.98 1.804a1 1 0 0 0-1.96 0l-.24 1.192a1 1 0 0 1-.784.785l-1.192.238a1 1 0 0 0 0 1.962l1.192.238a1 1 0 0 1 .785.785l.238 1.192a1 1 0 0 0 1.962 0l.238-1.192a1 1 0 0 1 .785-.785l1.192-.238a1 1 0 0 0 0-1.962l-1.192-.238a1 1 0 0 1-.785-.785l-.238-1.192ZM6.949 5.684a1 1 0 0 0-1.898 0l-.683 2.051a1 1 0 0 1-.633.633l-2.051.683a1 1 0 0 0 0 1.898l2.051.684a1 1 0 0 1 .633.632l.683 2.051a1 1 0 0 0 1.898 0l.683-2.051a1 1 0 0 1 .633-.633l2.051-.683a1 1 0 0 0 0-1.898l-2.051-.683a1 1 0 0 1-.633-.633L6.95 5.684Z"
    ]

  # Every overflow trigger uses the ellipsis — they all mean "more of this
  # section", and the toolbar's section dividers are what distinguish them.
  defp tool_glyph("ellipsis"),
    do: [
      "M3 10a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0Zm5.5 0a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0Zm5.5 0a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0Z"
    ]

  defp tool_glyph("squares-plus"),
    do: [
      "M3.75 3A1.75 1.75 0 0 0 2 4.75v3.5C2 9.216 2.784 10 3.75 10h3.5A1.75 1.75 0 0 0 9 8.25v-3.5A1.75 1.75 0 0 0 7.25 3h-3.5Z",
      "M3.75 11A1.75 1.75 0 0 0 2 12.75v3.5c0 .966.784 1.75 1.75 1.75h3.5A1.75 1.75 0 0 0 9 16.25v-3.5A1.75 1.75 0 0 0 7.25 11h-3.5Z",
      "M12.75 3A1.75 1.75 0 0 0 11 4.75v3.5c0 .966.784 1.75 1.75 1.75h3.5A1.75 1.75 0 0 0 18 8.25v-3.5A1.75 1.75 0 0 0 16.25 3h-3.5Z",
      "M14.5 12.5a.75.75 0 0 0-1.5 0v1.75h-1.75a.75.75 0 0 0 0 1.5H13v1.75a.75.75 0 0 0 1.5 0V15.75h1.75a.75.75 0 0 0 0-1.5H14.5V12.5Z"
    ]

  # Unknown name → an empty slot of the same width, so a row without an
  # icon still lines its label up with the rest.
  defp tool_glyph(_), do: nil

  # One rounded 1.5-high line of an icon, `w` wide from (`x`, `y` centre).
  defp bar(x, y, w) do
    "M#{x} #{y}a.75.75 0 0 1 .75-.75h#{w - 1.5}a.75.75 0 0 1 0 1.5h-#{w - 1.5}a.75.75 0 0 1-.75-.75Z"
  end

  # -- Events from JS Hook --

  @impl true
  def handle_event("content_changed", %{"markdown" => markdown, "html" => html} = params, socket) do
    sanitized_markdown = sanitize_markdown(markdown, socket.assigns.deny)
    sanitized_html = sanitize_html(html, socket.assigns.deny)

    notify(
      socket,
      {:leaf_changed,
       %{
         editor_id: socket.assigns.id,
         markdown: sanitized_markdown,
         html: sanitized_html,
         dirty: Map.get(params, "dirty", true)
       }}
    )

    socket =
      socket
      |> assign(:content, sanitized_markdown)
      |> assign(:visual_html, sanitized_html)

    # If a denied element was stripped from the HTML, push the clean version
    # back to the client so the hybrid contenteditable doesn't keep showing it.
    socket =
      if sanitized_html != html do
        push_event(socket, "leaf-set-html:#{socket.assigns.id}", %{html: sanitized_html})
      else
        socket
      end

    {:noreply, socket}
  end

  # Reply to an explicit `send_update(action: :flush, ref: …)`. Pushed by
  # the client right after the matching content event, so the host's
  # `{:leaf_changed, …}` has already landed and this only has to say
  # "that one was yours". No ref, no message — see the "Flushing" section.
  def handle_event("flushed", %{"ref" => ref} = params, socket) do
    markdown = sanitize_markdown(Map.get(params, "markdown", ""), socket.assigns.deny)
    html = sanitize_html(Map.get(params, "html", ""), socket.assigns.deny)

    notify(
      socket,
      {:leaf_flushed,
       %{
         editor_id: socket.assigns.id,
         ref: ref,
         markdown: markdown,
         html: html
       }}
    )

    {:noreply, socket}
  end

  # Enter in an editor with `submit_on_enter`. The client pushes the
  # matching content event first, so the host's `{:leaf_changed, …}` has
  # already landed when this one arrives.
  def handle_event("submit", params, socket) do
    markdown = sanitize_markdown(Map.get(params, "markdown", ""), socket.assigns.deny)
    html = sanitize_html(Map.get(params, "html", ""), socket.assigns.deny)

    notify(
      socket,
      {:leaf_submit, %{editor_id: socket.assigns.id, markdown: markdown, html: html}}
    )

    {:noreply, socket}
  end

  # Double-clicking an atomic preserved block opens a raw-source editor for
  # just that block. On save the client sends the new source here so the
  # preview (attributes, thumbnail, rendered children) can be rebuilt by
  # the same code that built it on first render — the client has no
  # markdown renderer of its own.
  # Plain text pasted into the visual or hybrid surface that has markdown
  # block structure (a list, headings, a quote). The browser has no markdown
  # renderer, so it is drawn here, the same way as a loaded document.
  def handle_event("render_paste", %{"text" => text}, socket) when is_binary(text) do
    deny = socket.assigns.deny

    html =
      text
      |> sanitize_markdown(deny)
      |> markdown_to_html(render_opts(socket))
      |> sanitize_html(deny)

    {:reply, %{html: html}, socket}
  end

  # A double-click (or Enter) on a preserved tag the host edits itself.
  def handle_event("tag_edit", %{"raw" => raw, "ref" => ref}, socket)
      when is_binary(raw) and is_binary(ref) do
    parsed = Leaf.PreservedTags.parse_tag(raw)

    notify(
      socket,
      {:leaf_tag_edit,
       %{
         editor_id: socket.assigns.id,
         tag: parsed.tag,
         attrs: parsed.attrs,
         attr_order: parsed.attr_order,
         inner: parsed.inner,
         raw: raw,
         ref: ref
       }}
    )

    {:noreply, socket}
  end

  def handle_event("tag_replaced", %{"ref" => ref, "status" => status}, socket)
      when is_binary(ref) do
    status =
      case status do
        "applied" -> :applied
        "conflict" -> :conflict
        _ -> :unknown
      end

    notify(
      socket,
      {:leaf_tag_replaced, %{editor_id: socket.assigns.id, ref: ref, status: status}}
    )

    {:noreply, socket}
  end

  def handle_event("render_preserved", %{"raw" => raw, "token" => token}, socket) do
    {:noreply,
     push_event(socket, "leaf-preserved-html:#{socket.assigns.id}", %{
       token: token,
       html: preserved_chip(raw, :block, render_opts(socket))
     })}
  end

  def handle_event("markdown_content_changed", %{"content" => content} = params, socket) do
    sanitized_markdown = sanitize_markdown(content, socket.assigns.deny)

    html =
      sanitized_markdown
      |> markdown_to_html(render_opts(socket))
      |> sanitize_html(socket.assigns.deny)

    notify(
      socket,
      {:leaf_changed,
       %{
         editor_id: socket.assigns.id,
         markdown: sanitized_markdown,
         html: html,
         dirty: Map.get(params, "dirty", true)
       }}
    )

    {:noreply, assign(socket, :content, sanitized_markdown)}
  end

  def handle_event("mode_changed", %{"mode" => mode} = params, socket)
      when mode in ["visual", "hybrid", "markdown", "html"] do
    deny = Map.get(socket.assigns, :deny, [])
    mode_atom = normalize_mode(String.to_existing_atom(mode), deny)

    content =
      case Map.get(params, "content") do
        content when is_binary(content) -> sanitize_markdown(content, deny)
        _ -> socket.assigns.content
      end

    notify(
      socket,
      {:leaf_mode_changed,
       %{
         editor_id: socket.assigns.id,
         mode: mode_atom
       }}
    )

    {:noreply, socket |> assign(:mode, mode_atom) |> assign(:content, content)}
  end

  # Anything but one of the four modes is a client that is not ours.
  def handle_event("mode_changed", _params, socket), do: {:noreply, socket}

  # One splice against the state the host last heard about. `remove` characters
  # at `at` are replaced by `insert`.
  #
  # This is the operation-shaped counterpart to `content_changed`, which stays
  # exactly as it was — a host that wants snapshots is unaffected. `base_length`
  # is the length of the text the splice applies to, so a host holding a
  # document of a different length can tell it has diverged instead of applying
  # an offset that no longer means what it meant.
  def handle_event("ready", params, socket) do
    notify(
      socket,
      {:leaf_ready,
       %{
         editor_id: socket.assigns.id,
         markdown: to_string(Map.get(params, "markdown", "")),
         revision: Map.get(params, "revision")
       }}
    )

    {:noreply, socket}
  end

  def handle_event("debug_state", params, socket) do
    notify(socket, {:leaf_debug_state, atomize_debug(params)})
    {:noreply, socket}
  end

  def handle_event("resync", _params, socket) do
    notify(socket, {:leaf_resync, %{editor_id: socket.assigns.id}})
    {:noreply, socket}
  end

  def handle_event("awareness", params, socket) do
    notify(
      socket,
      {:leaf_awareness,
       %{
         editor_id: socket.assigns.id,
         offset: Map.get(params, "offset"),
         # Where the selection began. Equal to the caret when nothing is
         # selected; the pair is what a peer needs to draw the range and put
         # the caret on the end being moved.
         anchor: Map.get(params, "anchor"),
         focused: Map.get(params, "focused", true) == true,
         # What the caret was measured against: the document version this
         # editor held and how many of its own operations it had sent.
         revision: Map.get(params, "revision"),
         seq: Map.get(params, "seq"),
         # On a blur (`offset` nil, `focused` false): where the caret last
         # stood, for a host that keeps a blurred person's caret on show.
         last_offset: Map.get(params, "last_offset"),
         last_anchor: Map.get(params, "last_anchor"),
         # A caret on an empty line: which one, counted down from the text
         # at `offset` (an empty line has no offset of its own).
         gap: Map.get(params, "gap"),
         debug: atomize_debug(Map.get(params, "debug"))
       }}
    )

    {:noreply, socket}
  end

  def handle_event("operation", %{"at" => at, "remove" => remove} = params, socket)
      when is_integer(at) and is_integer(remove) do
    notify(
      socket,
      {:leaf_operation,
       %{
         editor_id: socket.assigns.id,
         at: at,
         remove: remove,
         insert: to_string(Map.get(params, "insert", "")),
         # The same edit in rendered coordinates, when the editor could work it
         # out. Lets a peer apply plain typing straight into its text rather
         # than rebuilding its document; nil simply means the slow path.
         rendered: normalize_rendered(Map.get(params, "rendered")),
         debug: atomize_debug(Map.get(params, "debug")),
         # Which version of the document this edit was written against, so a
         # host can rebase it over anything that landed in the meantime.
         revision: Map.get(params, "revision"),
         seq: Map.get(params, "seq"),
         base_length: Map.get(params, "base_length")
       }}
    )

    {:noreply, socket}
  end

  # The client has found `[[…]]` targets it has no answer for yet. Only the host
  # knows which notes exist, so it does the resolving and replies with
  # `action: :link_targets`.
  def handle_event("resolve_links", %{"targets" => targets} = params, socket)
      when is_list(targets) do
    notify(
      socket,
      {:leaf_resolve_links,
       %{
         editor_id: socket.assigns.id,
         targets: Enum.filter(targets, &is_binary/1),
         seq: Map.get(params, "seq")
       }}
    )

    {:noreply, socket}
  end

  # A wiki link was clicked. Leaf does not navigate: where a target lives is the
  # host's question, and it may want a modal, a new tab or a "create this note"
  # flow instead of a plain navigation.
  def handle_event("link_clicked", %{"target" => target} = params, socket)
      when is_binary(target) do
    notify(
      socket,
      {:leaf_link_clicked,
       %{
         editor_id: socket.assigns.id,
         target: target,
         heading: params["heading"],
         href: params["href"],
         modifier: params["modifier"] == true
       }}
    )

    {:noreply, socket}
  end

  def handle_event("suggest", %{"trigger" => trigger, "query" => query} = params, socket) do
    notify(
      socket,
      {:leaf_suggest,
       %{
         editor_id: socket.assigns.id,
         trigger: trigger,
         query: query,
         seq: Map.get(params, "seq")
       }}
    )

    {:noreply, socket}
  end

  def handle_event("insert_request", %{"type" => type}, socket) when type in ["image", "video"] do
    notify(
      socket,
      {:leaf_insert_request,
       %{
         editor_id: socket.assigns.id,
         type: String.to_existing_atom(type)
       }}
    )

    {:noreply, socket}
  end

  def handle_event("insert_request", _params, socket), do: {:noreply, socket}

  def handle_event("html_content_changed", %{"content" => html} = params, socket) do
    sanitized_html = sanitize_html(html, socket.assigns.deny)

    notify(
      socket,
      {:leaf_changed,
       %{
         editor_id: socket.assigns.id,
         markdown: socket.assigns.content,
         html: sanitized_html,
         dirty: Map.get(params, "dirty", true)
       }}
    )

    {:noreply, assign(socket, :visual_html, sanitized_html)}
  end

  def handle_event("sync_markdown_to_visual", %{"markdown" => markdown}, socket) do
    html =
      markdown
      |> sanitize_markdown(socket.assigns.deny)
      |> markdown_to_html(render_opts(socket))
      |> sanitize_html(socket.assigns.deny)

    {:noreply, push_event(socket, "leaf-set-html:#{socket.assigns.id}", %{html: html})}
  end

  def handle_event("sync_html_to_visual", %{"html" => html}, socket) do
    sanitized_html = sanitize_html(html, socket.assigns.deny)

    {:noreply, push_event(socket, "leaf-set-html:#{socket.assigns.id}", %{html: sanitized_html})}
  end

  def handle_event("convert_markdown_to_html", %{"markdown" => markdown}, socket) do
    html =
      markdown
      |> sanitize_markdown(socket.assigns.deny)
      |> markdown_to_html(render_opts(socket))
      |> sanitize_html(socket.assigns.deny)

    {:noreply, push_event(socket, "leaf-set-html-textarea:#{socket.assigns.id}", %{html: html})}
  end

  def handle_event("focus", _params, socket) do
    notify(socket, {:leaf_focus, %{editor_id: socket.assigns.id}})
    {:noreply, socket}
  end

  def handle_event("blur", _params, socket) do
    notify(socket, {:leaf_blur, %{editor_id: socket.assigns.id}})
    {:noreply, socket}
  end

  def handle_event("selection_changed", params, socket) do
    notify(
      socket,
      {:leaf_selection_changed,
       %{
         editor_id: socket.assigns.id,
         text: Map.get(params, "text", ""),
         range: Map.get(params, "range")
       }}
    )

    {:noreply, socket}
  end

  def handle_event("paste_image", params, socket) do
    notify(
      socket,
      {:leaf_paste_image,
       %{
         editor_id: socket.assigns.id,
         data_url: Map.get(params, "data_url"),
         name: Map.get(params, "name"),
         mime: Map.get(params, "mime")
       }}
    )

    {:noreply, socket}
  end

  def handle_event("toolbar_action", %{"id" => id} = params, socket) do
    notify(
      socket,
      {:leaf_toolbar_action,
       %{
         editor_id: socket.assigns.id,
         id: id,
         selection: %{
           text: Map.get(params, "text", ""),
           range: Map.get(params, "range"),
           markdown: Map.get(params, "markdown"),
           bookmark: Map.get(params, "bookmark")
         }
       }}
    )

    {:noreply, socket}
  end

  # `apply_bookmark` in visual/hybrid mode: the client has spliced the
  # replacement into its markdown and needs the document drawn, which only
  # the server can do. Rendered like a loaded document.
  def handle_event("bookmark_render", %{"markdown" => markdown}, socket)
      when is_binary(markdown) do
    deny = socket.assigns.deny

    html =
      markdown
      |> sanitize_markdown(deny)
      |> markdown_to_html(render_opts(socket))
      |> sanitize_html(deny)

    {:reply, %{html: html}, socket}
  end

  def handle_event("bookmark_result", %{"bookmark" => bookmark, "status" => status}, socket) do
    status =
      case status do
        "applied" -> :applied
        "conflict" -> :conflict
        "unsupported" -> :unsupported
        _ -> :unknown
      end

    notify(
      socket,
      {:leaf_bookmark, %{editor_id: socket.assigns.id, bookmark: bookmark, status: status}}
    )

    {:noreply, socket}
  end

  # The image-URL dialog (and other media popovers) push these to signal the
  # server that a modal UI is active. Currently no-op on the server side —
  # they exist so a future hook can react (suspend autosave, freeze the
  # component, etc.) without the LiveView crashing on an unmatched event.
  def handle_event("media_ui_opened", _params, socket), do: {:noreply, socket}
  def handle_event("media_ui_closed", _params, socket), do: {:noreply, socket}

  # -- Inline suggestions --

  @default_suggestion_token "[\\p{L}\\p{N}_-]"
  @suggestion_boundaries ~w(word_start line_start not_line_start any)

  @doc false
  # Turn the host's `suggestions` list into the flat string map the template
  # writes out as data attributes. Everything is optional but `:trigger`;
  # entries without one are dropped rather than shipped half-configured.
  #
  # Keys may be atoms or strings, and `:token` / `:first_char` accept either a
  # `Regex` (whose source is extracted) or a raw character-class string, so
  # `token: ~r/[\p{L}\p{N}_-]/u` and `token: "[a-z]"` both work.
  def normalized_suggestions(list) when is_list(list) do
    list
    |> Enum.map(&normalize_suggestion/1)
    |> Enum.reject(&is_nil/1)
  end

  def normalized_suggestions(_), do: []

  defp normalize_suggestion(spec) when is_map(spec) do
    case to_string(efetch(spec, :trigger) || "") do
      "" ->
        nil

      trigger ->
        %{
          trigger: trigger,
          boundary: suggestion_boundary(efetch(spec, :boundary)),
          token: char_class(efetch(spec, :token), @default_suggestion_token),
          first_char: char_class(efetch(spec, :first_char), nil),
          min_chars: non_neg_int(efetch(spec, :min_chars), 0),
          max_length: non_neg_int(efetch(spec, :max_length), 0),
          debounce: non_neg_int(efetch(spec, :debounce), 150),
          max_results: non_neg_int(efetch(spec, :max_results), 10),
          allow_create: to_string(efetch(spec, :allow_create) == true),
          keep_trigger: to_string(efetch(spec, :keep_trigger) != false),
          insert_suffix: suggestion_suffix(efetch(spec, :insert_suffix)),
          label: to_string(efetch(spec, :label) || ""),
          exclude: suggestion_exclusions(efetch(spec, :exclude))
        }
    end
  end

  defp normalize_suggestion(_), do: nil

  defp suggestion_boundary(nil), do: "word_start"

  defp suggestion_boundary(value) do
    string = to_string(value)
    if string in @suggestion_boundaries, do: string, else: "word_start"
  end

  # `nil` means "not configured"; an explicit "" means "no suffix".
  defp suggestion_suffix(nil), do: " "
  defp suggestion_suffix(value), do: to_string(value)

  # Default exclusions match what a markdown parser would ignore anyway:
  # fenced/inline code and markdown link/image destinations. URL fragments
  # (`…/page#section`) are already excluded by the `:word_start` boundary.
  defp suggestion_exclusions(nil), do: "code,link"

  defp suggestion_exclusions(list) when is_list(list),
    do: Enum.map_join(list, ",", &to_string/1)

  defp suggestion_exclusions(value), do: to_string(value)

  defp char_class(nil, default), do: default
  defp char_class(%Regex{} = regex, _default), do: Regex.source(regex)
  defp char_class(value, _default) when is_binary(value), do: value
  defp char_class(_, default), do: default

  defp non_neg_int(value, _default) when is_integer(value) and value >= 0, do: value
  defp non_neg_int(_, default), do: default

  # Host replies may be plain strings (`["elixir"]`) or maps with any mix of
  # atom/string keys. Normalize to the shape the client renders, dropping
  # anything without a usable value.
  defp normalize_suggestion_results(results) when is_list(results) do
    results
    |> Enum.map(&normalize_suggestion_result/1)
    |> Enum.reject(&is_nil/1)
  end

  defp normalize_suggestion_results(_), do: []

  defp normalize_suggestion_result(value) when is_binary(value) do
    %{value: value, label: value, sublabel: "", icon: ""}
  end

  defp normalize_suggestion_result(result) when is_map(result) do
    value = efetch(result, :value) || efetch(result, :label)

    case value && to_string(value) do
      nil ->
        nil

      "" ->
        nil

      value ->
        row = %{
          value: value,
          label: to_string(efetch(result, :label) || value),
          sublabel: to_string(efetch(result, :sublabel) || ""),
          icon: to_string(efetch(result, :icon) || "")
        }

        case normalize_suggestion_avatar(efetch(result, :avatar)) do
          nil -> row
          avatar -> Map.put(row, :avatar, avatar)
        end
    end
  end

  defp normalize_suggestion_result(_), do: nil

  # `avatar: %{url: "…"}` and/or `%{initials: "AK"}` (a bare string is a URL).
  # Only strings go to the client, which checks the URL before using it.
  defp normalize_suggestion_avatar(url) when is_binary(url) and url != "",
    do: %{url: url, initials: ""}

  defp normalize_suggestion_avatar(avatar) when is_map(avatar) do
    url = efetch(avatar, :url)
    initials = efetch(avatar, :initials)
    url = if is_binary(url), do: url, else: ""
    initials = if is_binary(initials), do: String.slice(initials, 0, 3), else: ""
    if url == "" and initials == "", do: nil, else: %{url: url, initials: initials}
  end

  defp normalize_suggestion_avatar(_), do: nil

  # -- Helpers --

  defp preserve_tags(socket), do: Map.get(socket.assigns, :preserve_tags, [])

  # Fetch a key from a host-supplied map, tolerating either atom or string
  # keys (so `%{id: "hero"}` and `%{"id" => "hero"}` both work).
  defp efetch(map, key) when is_map(map) and is_atom(key) do
    case Map.fetch(map, key) do
      {:ok, value} -> value
      :error -> Map.get(map, Atom.to_string(key))
    end
  end

  # The strings leaf.js draws itself — dialogs, popovers, the block menu —
  # translated here and handed over as `data-leaf-i18n`, keyed by the English
  # the client falls back to. Literal `t/1` calls so `mix leaf.gettext.extract`
  # puts them in the catalog template. Only translations that differ are sent;
  # an editor with no backend gets no attribute at all.
  defp client_strings do
    %{
      "Align center" => t("Align center"),
      "Align left" => t("Align left"),
      "Align right" => t("Align right"),
      "Alt text (optional)" => t("Alt text (optional)"),
      "Alt text..." => t("Alt text..."),
      "Cancel" => t("Cancel"),
      "Caption..." => t("Caption..."),
      "Code block" => t("Code block"),
      "Code language" => t("Code language"),
      "Copied" => t("Copied"),
      "Copy" => t("Copy"),
      "Delete" => t("Delete"),
      "Describe the image" => t("Describe the image"),
      "Drag to resize · Double-click to fit content" =>
        t("Drag to resize · Double-click to fit content"),
      "Duplicate" => t("Duplicate"),
      "Double-click to edit" => t("Double-click to edit"),
      "Edit <{tag}> source" => t("Edit <{tag}> source"),
      "Edit image URL" => t("Edit image URL"),
      "Edit link" => t("Edit link"),
      "Edit link URL" => t("Edit link URL"),
      "Exit fullscreen" => t("Exit fullscreen"),
      "Heading 1" => t("Heading 1"),
      "Heading 2" => t("Heading 2"),
      "Heading 3" => t("Heading 3"),
      "Image URL" => t("Image URL"),
      "Image alt text" => t("Image alt text"),
      "Image caption" => t("Image caption"),
      "Insert" => t("Insert"),
      "Insert date" => t("Insert date"),
      "Insert time" => t("Insert time"),
      "Link URL" => t("Link URL"),
      "Open image" => t("Open image"),
      "Quote" => t("Quote"),
      "Remove image" => t("Remove image"),
      "Remove link" => t("Remove link"),
      "Search emoji..." => t("Search emoji..."),
      "Set language" => t("Set language"),
      "Summary" => t("Summary"),
      "Text" => t("Text"),
      "Toggle fullscreen" => t("Toggle fullscreen"),
      # The counters under the editor. `{count}`, not gettext's `%{count}`: the
      # browser fills it, and a translation words it so one form fits every
      # number ("Слов: {count}").
      "{count} word" => t("{count} word"),
      "{count} words" => t("{count} words"),
      "{count} char" => t("{count} char"),
      "{count} chars" => t("{count} chars"),
      "{count} min read" => t("{count} min read")
    }
  end

  @doc false
  def client_strings_json do
    case client_strings() |> Enum.reject(fn {english, shown} -> english == shown end) do
      [] -> nil
      changed -> changed |> Map.new() |> Phoenix.json_library().encode!()
    end
  end

  @bundled_random_loading_presets [
    :unpuzzling,
    :brewing,
    :polishing,
    :composing,
    :crafting,
    :tidying
  ]

  defp loading_preset_text(:default), do: "Loading…"
  defp loading_preset_text(:unpuzzling), do: "Unpuzzling…"
  defp loading_preset_text(:brewing), do: "Brewing…"
  defp loading_preset_text(:polishing), do: "Polishing…"
  defp loading_preset_text(:composing), do: "Composing…"
  defp loading_preset_text(:crafting), do: "Crafting…"
  defp loading_preset_text(:tidying), do: "Tidying…"

  defp resolve_loading_preset(:random), do: Enum.random(@bundled_random_loading_presets)
  defp resolve_loading_preset(other), do: other

  # Inline <style> tag for the loading state. HEEx treats <style> bodies as
  # opaque text, so we build the tag as a safe HTML iolist outside the
  # template and let the {...} interpolation dump it.
  defp loading_state_style_tag(height, nonce) do
    nonce_str = nonce |> Phoenix.HTML.html_escape() |> Phoenix.HTML.safe_to_string()

    raw([
      ~s(<style nonce="),
      nonce_str,
      ~s(">),
      loading_state_css(height),
      ~s(</style>)
    ])
  end

  # Bundle-presence check. Leaf does not bundle its JS into the host, and
  # an editor whose hook never attached is indistinguishable from a working
  # one at a glance — it renders, it looks ordinary, it silently captures
  # nothing. This is the only place the check can live: if the bundle is
  # absent there is no Leaf JS around to notice its own absence.
  #
  # Guarded so exactly one timer runs per page however many editors are on
  # it, and it only ever writes to the console. Hosts under a CSP that
  # forbids inline scripts and cannot pass a `script_nonce` turn it off
  # with `bundle_check={false}` — it is a diagnostic, nothing depends on it.
  defp bundle_check_script_tag(nonce) do
    nonce_str = nonce |> Phoenix.HTML.html_escape() |> Phoenix.HTML.safe_to_string()

    raw([
      ~s(<script nonce="),
      nonce_str,
      ~s(">),
      bundle_check_js(),
      ~s(</script>)
    ])
  end

  defp bundle_check_js do
    """
    (function(){
      if (window.__leafBundleCheck) return;
      window.__leafBundleCheck = 1;
      setTimeout(function(){
        var stuck = document.querySelector('[phx-hook="Leaf"][data-leaf-mount-state="loading"]');
        if (!stuck) return;
        var missing = !(window.LeafHooks && window.LeafHooks.Leaf);
        console.error(
          '[leaf] editor "' + (stuck.id || '?') + '" never attached its JS hook, so it ' +
          'captures nothing you type. ' +
          (missing
            ? 'window.LeafHooks.Leaf is not defined: leaf.js was never loaded.'
            : 'leaf.js IS loaded, so the hook is most likely not registered with the LiveSocket.') +
          '\\n  1. import "../../../deps/leaf/priv/static/assets/leaf.js" in app.js' +
          '\\n  2. spread window.LeafHooks into the LiveSocket `hooks` option' +
          '\\n  3. check that the LiveView connected at all (earlier console errors)' +
          '\\nSee the "JS Setup" section of the Leaf docs.'
        );
      }, 5000);
    })();
    """
  end

  # The per-render knobs the markdown→HTML pass needs, read off the
  # component's own assigns rather than threaded through every call site.
  defp render_opts(socket) do
    %{
      preserve_tags: preserve_tags(socket),
      media_url: Map.get(socket.assigns, :media_url),
      tag_previews: normalize_tag_previews(Map.get(socket.assigns, :tag_previews)),
      hashtags:
        socket.assigns
        |> Map.get(:suggestions, [])
        |> normalized_suggestions()
        |> hashtag_trigger?(),
      wiki_links: wiki_links_enabled?(socket.assigns[:wiki_links]),
      mentions: socket.assigns[:mentions] == true
    }
  end

  # `[[…]]` is only a link if the host said so. Without the opt-in, the
  # brackets are left as literal text — a document using them for something
  # else should not sprout links.
  #
  # Decorating and RESOLVING are separate capabilities. A host that only wants
  # the brackets to read as links — a viewer, or one whose targets are known to
  # exist — sets `resolve: false` and is never asked to answer anything. Tying
  # the two together would have made "render these as links" impossible without
  # also implementing a resolver.
  defp wiki_links_enabled?(nil), do: false
  defp wiki_links_enabled?(false), do: false
  defp wiki_links_enabled?(_), do: true

  defp collab_operations?(%{} = config), do: Map.get(config, :operations, false) == true
  defp collab_operations?(true), do: true
  defp collab_operations?(_), do: false

  defp collab_awareness?(%{} = config), do: Map.get(config, :awareness, false) == true
  defp collab_awareness?(_), do: false

  # Diagnostics: the editor reports a fingerprint of what it holds with every
  # operation, and hands over the text itself when the host asks. Off unless
  # a host turns it on — it is for finding a disagreement, not for running with.
  defp collab_debug?(%{} = config), do: Map.get(config, :debug, false) == true
  defp collab_debug?(_), do: false

  # The version of the document the editor is being handed. A freshly loaded
  # editor otherwise has no idea, and an edit that claims to be written against
  # the beginning of time gets rebased over the entire history — far enough to
  # point outside the document, so the first thing the writer types is refused.
  defp collab_revision(%{} = config) do
    case Map.get(config, :revision) do
      revision when is_integer(revision) -> to_string(revision)
      _ -> nil
    end
  end

  defp collab_revision(_), do: nil

  # How long the editor gathers keystrokes into one operation, in ms
  # (`collaboration: %{interval: 80}`). Nil leaves the editor's own default.
  defp collab_interval(%{} = config) do
    case Map.get(config, :interval) do
      ms when is_integer(ms) and ms >= 0 -> to_string(ms)
      _ -> nil
    end
  end

  defp collab_interval(_), do: nil

  # `tag_edit` for the editor: "*" for every preserved tag, a comma list of
  # lower-cased names for some, nothing when Leaf keeps its own editor.
  defp tag_edit_attr(:host), do: "*"
  defp tag_edit_attr(true), do: "*"

  defp tag_edit_attr(tags) when is_list(tags) and tags != [],
    do: Enum.map_join(tags, ",", &String.downcase(to_string(&1)))

  defp tag_edit_attr(_), do: nil

  # Diagnostics arrive with string keys like any other client payload; the host
  # reads them as a map, so they are converted once here rather than at every
  # use. Unknown keys are dropped — this is a debug channel, not an open door.
  @debug_keys ~w(digest length visible_digest visible_length caret pending revision markdown visible editor_id)

  defp atomize_debug(%{} = debug) do
    Map.new(@debug_keys, fn key -> {String.to_atom(key), Map.get(debug, key)} end)
  end

  defp atomize_debug(_), do: nil

  defp normalize_rendered(%{} = rendered) do
    %{
      at: Map.get(rendered, "at", Map.get(rendered, :at, 0)),
      remove: Map.get(rendered, "remove", Map.get(rendered, :remove, 0)),
      insert: to_string(Map.get(rendered, "insert", Map.get(rendered, :insert, "")))
    }
  end

  defp normalize_rendered(_), do: nil

  defp normalize_cursor(cursor) do
    offset = Map.get(cursor, :offset) || 0

    %{
      id: to_string(Map.get(cursor, :id, "")),
      # Whatever the host calls this person. A session id is a reasonable
      # fallback and a poor label; hosts with real users pass their names.
      label: to_string(Map.get(cursor, :label, "")),
      color: to_string(Map.get(cursor, :color, "#888")),
      offset: offset,
      # Defaults to the caret, which draws nothing: no selection.
      anchor: Map.get(cursor, :anchor) || offset,
      # Optional, from `Leaf.Collab.Room.cursors/2`: what the caret was
      # measured against, whether its editor has the focus, and for a
      # blurred one how long until it should be dropped.
      revision: Map.get(cursor, :revision),
      seq: Map.get(cursor, :seq),
      focused: Map.get(cursor, :focused, true) != false,
      hide_in_ms: Map.get(cursor, :hide_in_ms),
      gap: Map.get(cursor, :gap)
    }
  end

  defp wiki_links_resolve?(%{} = config), do: Map.get(config, :resolve, true) != false
  defp wiki_links_resolve?(other), do: wiki_links_enabled?(other)

  # How a link is followed. `:click` (the default) is Obsidian's live-preview
  # gesture: a bare click on the rendered link follows it and never places the
  # caret — editing is entered by arrowing in, shift+clicking, or
  # double-clicking, any of which reveals the raw `[[target]]`. `:modifier`
  # keeps a bare click for the caret and asks Ctrl/Cmd to follow, for a host
  # whose links are decoration first.
  defp wiki_links_follow(%{} = config), do: to_string(Map.get(config, :follow, :click))
  defp wiki_links_follow(_), do: "click"

  # `#` is only a tag sigil if the host said so by configuring a `#`
  # suggestion trigger. Without that, `#` is left alone — a document using
  # it for issue numbers or CSS ids should not sprout tag chips.
  defp hashtag_trigger?(suggest_configs) when is_list(suggest_configs) do
    Enum.any?(suggest_configs, &(Map.get(&1, :trigger) == "#"))
  end

  defp hashtag_trigger?(_), do: false

  # `%{"target" => %{href: …, exists: bool}}`, tolerant of string or atom keys
  # and of a bare href string, so a host can answer in whichever shape is
  # natural without the client having to guess.
  defp normalize_link_targets(targets) when is_map(targets) do
    Map.new(targets, fn {target, info} ->
      {to_string(target), normalize_link_target(info)}
    end)
  end

  defp normalize_link_targets(_), do: %{}

  defp normalize_link_target(%{} = info) do
    href = Map.get(info, :href) || Map.get(info, "href")

    title = Map.get(info, :title) || Map.get(info, "title")

    %{
      href: if(is_binary(href), do: href, else: nil),
      exists: Map.get(info, :exists, Map.get(info, "exists", is_binary(href))) == true,
      # Optional tooltip. Leaf ships no wording of its own for this: a label
      # like "Not found" is the host's to write, in the host's language, about
      # the host's own idea of what a target is.
      title: if(is_binary(title), do: title, else: nil)
    }
  end

  defp normalize_link_target(href) when is_binary(href),
    do: %{href: href, exists: true, title: nil}

  defp normalize_link_target(_), do: %{href: nil, exists: false, title: nil}

  # `%{chip:, raw:, layout:}` for a text that is exactly one preserved tag,
  # else nil. The layout follows how the host wrote it: a tag with a line
  # break before or after is a block of its own (`"<Headline>…</Headline>\n\n"`);
  # one without (`"<Note>the phrase</Note>"`) goes in at the caret.
  defp inserted_chip(text, socket) do
    preserve = preserve_tags(socket)
    trimmed = String.trim(text)

    if preserve == [] or trimmed == "" do
      nil
    else
      {protected, store} = extract_preserved_tags(trimmed, preserve)

      case {String.trim(protected), Map.to_list(store)} do
        {token, [{token, raw}]} ->
          block? = String.starts_with?(text, "\n") or String.ends_with?(text, "\n")
          layout = if block?, do: :block, else: :inline

          %{
            chip: preserved_chip(raw, layout, render_opts(socket)),
            raw: raw,
            layout: Atom.to_string(layout)
          }

        _ ->
          nil
      end
    end
  end

  # Custom component tags that the host forgot to declare in
  # `preserve_tags` are the single most expensive mistake this library
  # allows: the visual surfaces flatten them into loose paragraphs and
  # autosave writes that back over the only copy. Nothing here can fix
  # that — only the declaration can — but a named warning turns silent
  # irreversible content loss into a one-line diagnosis.
  #
  # Warned once per tag name per editor process (the LiveView owning it),
  # so a re-render storm doesn't flood the log.
  @unpreserved_tag_re ~r/<([A-Z][A-Za-z0-9]*)\b/

  defp warn_unpreserved_tags(content, preserve_tags) when is_binary(content) do
    if Application.get_env(:leaf, :warn_unpreserved_tags, true) do
      declared = MapSet.new(preserve_tags, &String.downcase(to_string(&1)))
      already_warned = Process.get(:leaf_warned_tags, MapSet.new())

      undeclared =
        content
        # A tag inside a code fence or inline code is a code sample, not
        # content the editor will mangle.
        |> String.replace(~r/```.*?```/s, "")
        |> String.replace(~r/`[^`\n]*`/, "")
        |> then(&Regex.scan(@unpreserved_tag_re, &1, capture: :all_but_first))
        |> Enum.map(&hd/1)
        |> Enum.uniq()
        |> Enum.reject(&(String.downcase(&1) in declared or &1 in already_warned))

      if undeclared != [] do
        Process.put(:leaf_warned_tags, MapSet.union(already_warned, MapSet.new(undeclared)))
        Logger.warning(unpreserved_tags_message(undeclared))
      end
    end

    :ok
  end

  defp warn_unpreserved_tags(_content, _preserve_tags), do: :ok

  defp unpreserved_tags_message(tags) do
    named = Enum.map_join(tags, ", ", &"<#{&1}>")
    declaration = Enum.map_join(tags, ", ", &~s("#{&1}"))

    """
    [leaf] content contains custom tag(s) #{named} that are not declared in `preserve_tags`.

    The visual and hybrid surfaces flatten undeclared tags into loose paragraphs on the \
    first keystroke, and autosave then writes that back over the original — the tag and \
    everything it wrapped are gone. Declare them:

        <.leaf_editor … preserve_tags={[#{declaration}]} />

    Silence this warning with: config :leaf, warn_unpreserved_tags: false
    """
  end

  # Every message to the host goes through here. A LiveComponent shares its
  # LiveView's process, so `send(self(), …)` from an editor inside one lands in
  # the host page — which never asked for it, and crashes on it without a
  # catch-all `handle_info`. `notify: {module, id}` routes it to the component.
  defp notify(socket, message) do
    case socket.assigns[:notify] do
      {module, id} -> Phoenix.LiveView.send_update(module, id: id, leaf: message)
      _ -> send(self(), message)
    end
  end

  defp validate_notify!(nil), do: :ok
  defp validate_notify!({module, _id}) when is_atom(module) and not is_nil(module), do: :ok

  defp validate_notify!(other) do
    raise ArgumentError,
          "Leaf `notify` must be nil or {LiveComponentModule, id}, got: #{inspect(other)}"
  end

  defp validate_deny!(deny) when is_list(deny) do
    if Enum.all?(@mode_order, &mode_denied?(&1, deny)) do
      raise ArgumentError, """
      Leaf: `deny` removes every editing mode, leaving nothing to render.

      Got: #{inspect(deny)}

      At least one of :visual_mode, :hybrid_mode, :markdown_mode, :html_mode \
      must stay allowed.
      """
    end

    :ok
  end

  defp validate_deny!(_deny), do: :ok

  # A denied mode falls back to the first allowed one in @mode_order rather
  # than to a hardcoded :visual — which stopped being a safe default the
  # moment :visual itself became deniable.
  defp normalize_mode(mode, deny)
       when mode in [:visual, :hybrid, :markdown, :html] and is_list(deny) do
    if mode_denied?(mode, deny) do
      validate_deny!(deny)
      Enum.find(@mode_order, &(not mode_denied?(&1, deny)))
    else
      mode
    end
  end

  defp minimal_min_height(false, _inset), do: nil
  defp minimal_min_height(true, false), do: "1lh"
  defp minimal_min_height(true, _inset), do: "2.5rem"

  defp default_height(:minimal), do: "auto"
  defp default_height(_), do: "480px"

  defp submit_on_enter?(assigns) do
    case assigns[:submit_on_enter] do
      nil -> assigns[:chrome] == :minimal
      value -> value == true
    end
  end

  defp validate_chrome!(:minimal, deny) do
    if :hybrid_mode in deny do
      raise ArgumentError,
            "Leaf: chrome={:minimal} is a hybrid editor, so it cannot deny :hybrid_mode"
    end

    :minimal
  end

  defp validate_chrome!(chrome, _deny), do: chrome

  defp mode_denied?(:hybrid, deny), do: :hybrid_mode in deny
  defp mode_denied?(:visual, deny), do: :visual_mode in deny
  defp mode_denied?(:markdown, deny), do: :markdown_mode in deny
  defp mode_denied?(:html, deny), do: :html_mode in deny
end
