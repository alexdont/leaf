defmodule Leaf.FeatureDefaultsTest do
  @moduledoc """
  The slash menu and the table controls began behind lab flags and are on
  for every host now; each has an attribute to switch it off.
  """
  use ExUnit.Case, async: true

  import Phoenix.LiveViewTest

  defp root(opts) do
    page = render_component(Leaf, Keyword.merge([id: "fd"], opts))
    [tag] = Regex.run(~r/<[a-z]+\b[^>]*\bphx-hook="Leaf"[^>]*>/, page)
    tag
  end

  test "on by default" do
    tag = root([])
    assert tag =~ ~s(data-leaf-slash-menu="true")
    assert tag =~ ~s(data-leaf-table-controls="true")
  end

  test "each one off with its attribute" do
    assert root(slash_menu: false) =~ ~s(data-leaf-slash-menu="false")
    assert root(table_controls: false) =~ ~s(data-leaf-table-controls="false")
  end

  test "a minimal editor has no slash menu unless asked" do
    assert root(chrome: :minimal) =~ ~s(data-leaf-slash-menu="false")
    assert root(chrome: :minimal, slash_menu: true) =~ ~s(data-leaf-slash-menu="true")
  end
end
