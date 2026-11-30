defmodule Leaf.Appearance do
  @moduledoc """
  How the writing surface looks, chosen per writer (Leaf #12).

  The `:appearance` attribute takes a map of any of:

    * `:font_family` — `:serif`, `:sans`, `:mono`, or a CSS font-family list
      (`"Georgia, serif"`)
    * `:font_size` — a number of pixels, or a CSS length (`"1.125rem"`)
    * `:line_height` — a unitless number (`1.7`), or a CSS length
    * `:column_width` — the widest the prose column may get: a number of
      pixels or a CSS length (`"68ch"`). Narrower screens are not widened;
      the column only ever shrinks to fit.

  Missing keys keep Leaf's defaults, and `nil` (or `%{}`) restores them all.
  A value that is not one of these is ignored. Changing it while the editor
  is mounted reflows the text in place: the caret, the selection, unsaved
  edits and the dirty state are untouched, and nothing is sent back.
  """

  @families %{
    serif: ~s(ui-serif, Georgia, Cambria, "Times New Roman", Times, serif),
    sans:
      ~s(ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif),
    mono: ~s(ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace)
  }

  @length ~r/\A\d+(\.\d+)?(px|rem|em|pt|ch|%)\z/
  @family ~r/\A[A-Za-z0-9 ,'"._-]{1,200}\z/

  @doc false
  @spec to_json(term()) :: String.t()
  def to_json(appearance), do: appearance |> normalize() |> Phoenix.json_library().encode!()

  @doc """
  The appearance map with only usable values, as the strings the client
  applies (`%{"font_size" => "18px", …}`).
  """
  @spec normalize(term()) :: %{optional(String.t()) => String.t()}
  def normalize(appearance) when is_map(appearance) do
    for {key, value} <- appearance,
        key = to_string(key),
        css = value(key, value),
        css != nil,
        into: %{},
        do: {key, css}
  end

  def normalize(_), do: %{}

  defp value("font_family", v) when is_atom(v) and not is_nil(v), do: Map.get(@families, v)

  defp value("font_family", v) when is_binary(v) do
    v = String.trim(v)

    case Map.get(@families, safe_atom(v)) do
      nil -> if Regex.match?(@family, v), do: v
      stack -> stack
    end
  end

  defp value("font_size", v), do: length(v, "px")
  defp value("column_width", v), do: length(v, "px")
  defp value("line_height", v) when is_number(v) and v > 0, do: number(v)
  defp value("line_height", v), do: length(v, nil)
  defp value(_key, _v), do: nil

  defp length(v, unit) when is_number(v) and v > 0 and is_binary(unit), do: number(v) <> unit

  defp length(v, _unit) when is_binary(v) do
    v = String.trim(v)
    if Regex.match?(@length, v), do: v
  end

  defp length(_v, _unit), do: nil

  defp number(v) when is_integer(v), do: Integer.to_string(v)
  defp number(v) when is_float(v), do: :erlang.float_to_binary(v, [:compact, decimals: 4])

  defp safe_atom(v) when v in ["serif", "sans", "mono"], do: String.to_existing_atom(v)
  defp safe_atom(_), do: nil
end
