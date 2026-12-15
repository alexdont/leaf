defmodule Leaf.Gettext.Pot do
  @moduledoc """
  Renders `priv/gettext/leaf.pot` from Leaf's source.

  Split out of the mix task so a test can assert the shipped file is
  current without shelling out — a new toolbar string that never reaches
  the catalog ships untranslatable, and nobody notices until a host asks
  why half the editor is still in English.
  """

  @header """
  ## Leaf editor UI strings.
  ##
  ## Leaf ships its translations next to this file
  ## (`<locale>/LC_MESSAGES/leaf.po`): a host needs none of its own.
  ##
  ## To override some strings, copy this file into your own `priv/gettext/`,
  ## run `mix gettext.merge priv/gettext` and translate what you want
  ## different; your backend is asked first (the "leaf" domain, then
  ## "default"), Leaf's catalog fills in the rest.
  ##
  ## Regenerate with `mix leaf.gettext.extract`, then
  ## `mix gettext.merge priv/gettext` to bring the catalogs up to date.
  msgid ""
  msgstr ""
  "Language: \\n"
  "Plural-Forms: nplurals=2\\n"
  """

  @doc """
  The source the catalog is built from: `lib/leaf.ex` and everything under
  `lib/leaf/`, where the component's strings and the chip renderer's live.
  Not the tooling — this module and the mix task — whose docs talk about
  translated calls without being any.
  """
  @spec source() :: String.t()
  def source do
    ["lib/leaf.ex" | Path.wildcard("lib/leaf/**/*.ex")]
    |> Enum.reject(&String.starts_with?(&1, "lib/leaf/gettext/"))
    |> Enum.sort()
    |> Enum.map_join("\n", &File.read!/1)
  end

  @doc """
  The full `.pot` contents for the given Elixir source.
  """
  @spec render(String.t()) :: String.t()
  def render(source) do
    entries =
      source
      |> msgids()
      |> Enum.map_join("", fn msgid -> "\nmsgid \"#{escape(msgid)}\"\nmsgstr \"\"\n" end)

    @header <> entries
  end

  @doc """
  Every `t("…")` msgid in `source`, deduplicated and sorted.
  """
  @spec msgids(String.t()) :: [String.t()]
  def msgids(source) do
    ~r/\bt\("((?:[^"\\]|\\.)*)"\)/
    |> Regex.scan(source, capture: :all_but_first)
    |> Enum.map(fn [literal] -> unescape(literal) end)
    |> Enum.uniq()
    |> Enum.sort()
  end

  defp escape(string) do
    string |> String.replace("\\", "\\\\") |> String.replace("\"", "\\\"")
  end

  defp unescape(literal) do
    literal |> String.replace("\\\"", "\"") |> String.replace("\\\\", "\\")
  end
end
