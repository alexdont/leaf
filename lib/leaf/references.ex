defmodule Leaf.References do
  @moduledoc false
  # Markdown that renders to something with no source form of its own, kept
  # through the visual/hybrid round trip (Leaf #13, #16).
  #
  # - Footnotes. MDEx runs without its footnote extension, so `[^label]` and
  #   `[^label]: text` came out as literal text, and the client escaped their
  #   `[` on the way back (`\[^label]`) — a footnote-aware renderer then read
  #   both as plain text.
  # - Reference-style links. MDEx resolves `[text][label]` to an `<a>` and
  #   drops the `[label]: url` line; written back from the HTML, the link was
  #   inline and the definition gone.
  #
  # `protect/1` swaps them for tokens MDEx passes through untouched — a
  # reference link becomes an inline link whose title is its token — and
  # `restore/2` puts back elements that carry their source: a chip with
  # `data-leaf-md` (written back verbatim), or an `<a>` with `data-leaf-ref`
  # (written back as `[text][label]` while its href is still the
  # definition's). Code spans and fences are left alone.

  import Leaf.PreservedTags, only: [escape_attr: 1, escape_text: 1]

  @code_re ~r/```.*?```|~~~.*?~~~|`[^`\n]*`/s

  # `[label]: destination "optional title"`, the whole line.
  @definition_re ~r/^ {0,3}\[((?:[^\]\\\n]|\\.)+)\]:[ \t]*(<[^>\n]*>|\S+)(?:[ \t]+("[^"\n]*"|'[^'\n]*'|\([^)\n]*\)))?[ \t]*$/m
  @footnote_def_re ~r/^ {0,3}\[\^([^\]\s]+)\]:/m
  @footnote_ref_re ~r/(?<!\\)\[\^([^\]\s]+)\](?!:)/
  # `[text][label]` and `[text][]` (not an image: `![…]` stays MDEx's).
  @full_ref_re ~r/(?<![\\!\]])\[((?:[^\[\]\\\n]|\\.)*)\]\[((?:[^\[\]\\\n]|\\.)*)\]/
  # `[label]` on its own — a link only when that label is defined.
  @shortcut_ref_re ~r/(?<![\\!\]])\[((?:[^\[\]\\\n]|\\.)+)\](?![\[(:])/

  @token_re ~r/LEAFREF(\d+)LEAFEND/

  @doc false
  @spec protect(String.t()) :: {String.t(), map()}
  def protect(markdown) when is_binary(markdown) do
    if String.contains?(markdown, "[") do
      segments = String.split(markdown, @code_re, include_captures: true)
      defs = definitions(segments)

      {parts, store} =
        segments
        |> Enum.with_index()
        |> Enum.map_reduce(%{}, fn {segment, i}, store ->
          protect_segment(segment, i, defs, store)
        end)

      # The definitions again, after everything: the tokens above replaced
      # them, and an image (`![alt][label]`, left to MDEx) still needs them.
      # A definition renders nothing, so this adds no output.
      {Enum.join(parts) <> definition_tail(segments), store}
    else
      {markdown, %{}}
    end
  end

  @doc false
  @spec restore(String.t(), map()) :: String.t()
  def restore(html, store) when map_size(store) == 0, do: html

  def restore(html, store) do
    html =
      Regex.replace(~r/<a ([^>]*?)title="LEAFREF(\d+)LEAFEND"([^>]*)>/, html, fn whole,
                                                                                 pre,
                                                                                 n,
                                                                                 post ->
        case Map.get(store, String.to_integer(n)) do
          {:ref, label, form, title} ->
            attrs = String.trim(pre <> post)
            href = ref_href(attrs)

            "<a " <>
              attrs <>
              title_attr(title) <>
              ~s( data-leaf-ref="#{escape_attr(label)}" data-leaf-ref-form="#{form}") <>
              ~s( data-leaf-ref-href="#{href}">)

          _ ->
            whole
        end
      end)

    Regex.replace(@token_re, html, fn whole, n ->
      case Map.get(store, String.to_integer(n)) do
        {:chip, kind, raw, label} -> chip(kind, raw, label)
        _ -> whole
      end
    end)
  end

  defp chip(:footnote_ref, raw, label),
    do:
      ~s(<sup class="leaf-footnote-ref" contenteditable="false" data-leaf-md="#{escape_attr(raw)}">) <>
        escape_text(label) <> "</sup>"

  defp chip(:footnote_def, raw, label),
    do:
      ~s(<span class="leaf-footnote-def" contenteditable="false" data-leaf-md="#{escape_attr(raw)}">) <>
        escape_text(label) <> "</span>"

  defp chip(:definition, raw, _label),
    do:
      ~s(<span class="leaf-link-def" contenteditable="false" data-leaf-md="#{escape_attr(raw)}">) <>
        escape_text(raw) <> "</span>"

  defp ref_href(attrs) do
    case Regex.run(~r/href="([^"]*)"/, attrs) do
      [_, href] -> href
      _ -> ""
    end
  end

  defp title_attr(nil), do: ""
  defp title_attr(title), do: ~s( title="#{escape_attr(title)}")

  # Every `[label]: url` outside code, by normalized label.
  defp definitions(segments) do
    segments
    |> Enum.with_index()
    |> Enum.reject(fn {_s, i} -> rem(i, 2) == 1 end)
    |> Enum.flat_map(fn {s, _} -> Regex.scan(@definition_re, s) end)
    |> Enum.reject(fn [_, label | _] -> String.starts_with?(label, "^") end)
    |> Enum.reduce(%{}, fn [_whole, label, dest | rest], acc ->
      # The first definition of a label wins, as in CommonMark.
      Map.put_new(acc, normalize(label), {unwrap_dest(dest), unwrap_title(rest)})
    end)
  end

  defp definition_tail(segments) do
    segments
    |> Enum.with_index()
    |> Enum.reject(fn {_s, i} -> rem(i, 2) == 1 end)
    |> Enum.flat_map(fn {s, _} -> Regex.scan(@definition_re, s) end)
    |> Enum.reject(fn [_, label | _] -> String.starts_with?(label, "^") end)
    |> case do
      [] ->
        ""

      found ->
        "\n\n" <> Enum.map_join(found, "\n", fn [whole | _] -> String.trim(whole) end) <> "\n"
    end
  end

  # Odd indexes are the captured code spans and fences.
  defp protect_segment(segment, i, _defs, store) when rem(i, 2) == 1, do: {segment, store}
  defp protect_segment(segment, _i, defs, store), do: protect_text(segment, defs, store)

  defp protect_text(text, defs, store) do
    {text, store} = replace(text, @definition_re, store, &definition_token/2)
    {text, store} = replace(text, @footnote_def_re, store, &footnote_def_token/2)
    {text, store} = replace(text, @footnote_ref_re, store, &footnote_ref_token/2)

    if map_size(defs) == 0 do
      {text, store}
    else
      {text, store} = replace(text, @full_ref_re, store, &full_ref_token(&1, &2, defs))
      replace(text, @shortcut_ref_re, store, &shortcut_ref_token(&1, &2, defs))
    end
  end

  # Regex.replace with a store threaded through; a callback returning nil
  # leaves the match as it was.
  defp replace(text, re, store, fun) do
    re
    |> Regex.split(text, include_captures: true)
    |> Enum.map_reduce(store, &replace_piece(&1, &2, re, fun))
    |> then(fn {parts, acc} -> {Enum.join(parts), acc} end)
  end

  defp replace_piece(piece, acc, re, fun) do
    with [^piece | _] = match <- Regex.run(re, piece),
         {out, acc} <- fun.(match, acc) do
      {out, acc}
    else
      _ -> {piece, acc}
    end
  end

  defp put(store, value) do
    n = map_size(store)
    {"LEAFREF#{n}LEAFEND", Map.put(store, n, value)}
  end

  defp definition_token([whole, label | _], store) do
    if String.starts_with?(label, "^") do
      nil
    else
      {token, store} = put(store, {:chip, :definition, String.trim(whole), label})
      # Keep the indentation (at most three spaces) out of the token.
      {String.replace(whole, String.trim(whole), token), store}
    end
  end

  defp footnote_def_token([whole, label], store) do
    lead = String.replace(whole, ~r/\[.*$/s, "")
    {token, store} = put(store, {:chip, :footnote_def, String.trim_leading(whole), label})
    {lead <> token, store}
  end

  defp footnote_ref_token([whole, label], store),
    do: put(store, {:chip, :footnote_ref, whole, label})

  defp full_ref_token([_whole, text, ""], store, defs),
    do: ref_link(text, text, "collapsed", store, defs)

  defp full_ref_token([_whole, text, label], store, defs),
    do: ref_link(text, label, "full", store, defs)

  defp shortcut_ref_token([_whole, text], store, defs),
    do: ref_link(text, text, "shortcut", store, defs)

  defp ref_link(text, label, form, store, defs) do
    case Map.get(defs, normalize(label)) do
      nil ->
        nil

      {url, title} ->
        {token, store} = put(store, {:ref, label, form, title})
        {"[" <> text <> "](<" <> url <> "> \"" <> token <> "\")", store}
    end
  end

  defp normalize(label),
    do: label |> String.trim() |> String.replace(~r/\s+/, " ") |> String.downcase()

  defp unwrap_dest("<" <> rest), do: String.trim_trailing(rest, ">")
  defp unwrap_dest(dest), do: dest

  defp unwrap_title([]), do: nil
  defp unwrap_title([""]), do: nil
  defp unwrap_title([t]), do: String.slice(t, 1..-2//1)
end
