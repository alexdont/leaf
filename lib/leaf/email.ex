defmodule Leaf.Email do
  @moduledoc """
  Email-ready HTML from what a `preset={:email}` editor writes.

      html = Leaf.Email.to_html(template.markdown)

  The markdown is rendered with Leaf's own renderer and allow-list
  (`Leaf.Sanitizer`), then given the inline styles email clients need,
  because many of them drop a `<style>` block:

    * a Button (`<a href="…" class="leaf-button">Label</a>`) becomes a
      solid, rounded, padded link;
    * an image is at most as wide as the email (`max-width: 100%`);
    * a divider is one thin line.

  Placeholders (`{{first_name}}`, `{{{line_items_html}}}`) are left as they
  are, for the host's own substitution, including in a link or image
  address, where the renderer would otherwise have percent-encoded the
  braces (`%7B%7B`).

  The result is the body's content, not a whole email: put it in your
  layout.

  ## Options

    * `:button_color`: the Button's background, `"#2563eb"` by default
    * `:button_text_color`: its text, `"#ffffff"` by default
  """

  @button_class ~r/<a\b(?=[^>]*\bclass="(?:[^"]*\s)?leaf-button(?:\s[^"]*)?")([^>]*)>/i

  @doc """
  The HTML of `markdown`, styled for email. See the module documentation.
  """
  @spec to_html(String.t() | nil, keyword()) :: String.t()
  def to_html(markdown, opts \\ [])
  def to_html(nil, opts), do: to_html("", opts)

  def to_html(markdown, opts) when is_binary(markdown) do
    html =
      case Leaf.Markdown.to_html(markdown,
             render: [unsafe: true],
             sanitize: Leaf.Sanitizer.options()
           ) do
        {:ok, html} -> html
        {:error, _} -> ""
      end

    html
    |> style_buttons(opts)
    |> style_images()
    |> style_rules()
    |> unescape_placeholders()
  end

  defp style_buttons(html, opts) do
    bg = color(Keyword.get(opts, :button_color), "#2563eb")
    fg = color(Keyword.get(opts, :button_text_color), "#ffffff")

    style =
      "display:inline-block;padding:12px 24px;background-color:#{bg};color:#{fg};" <>
        "border-radius:6px;text-decoration:none;font-weight:600;line-height:1.2;"

    Regex.replace(@button_class, html, fn _whole, attrs ->
      "<a" <> strip_style(attrs) <> ~s( style="#{style}">)
    end)
  end

  defp style_images(html) do
    Regex.replace(~r/<img\b([^>]*?)\s*\/?>/i, html, fn _whole, attrs ->
      "<img" <> strip_style(attrs) <> ~s( style="max-width:100%;height:auto;border:0;">)
    end)
  end

  defp style_rules(html) do
    Regex.replace(
      ~r/<hr\b[^>]*\/?>/i,
      html,
      ~s(<hr style="border:0;border-top:1px solid #e5e7eb;margin:24px 0;">)
    )
  end

  # The sanitizer keeps no `style`; one in the attributes would be the
  # writer's, and ours replaces it.
  defp strip_style(attrs), do: Regex.replace(~r/\sstyle="[^"]*"/i, attrs, "")

  # `{{name}}` and `{{{name}}}` as written, where an address encoded them.
  defp unescape_placeholders(html) do
    Regex.replace(~r/(?:%7B){2,3}([A-Za-z0-9_.\-]+)(?:%7D){2,3}/i, html, fn whole, name ->
      n = whole |> String.upcase() |> String.split("%7B") |> length() |> Kernel.-(1)
      String.duplicate("{", n) <> name <> String.duplicate("}", n)
    end)
  end

  # A colour for a style attribute: a hex value or a plain name, nothing
  # that could close the attribute.
  defp color(value, default) when is_binary(value) do
    if Regex.match?(~r/^(#[0-9a-fA-F]{3,8}|[a-zA-Z]{3,20})$/, value), do: value, else: default
  end

  defp color(_, default), do: default
end
