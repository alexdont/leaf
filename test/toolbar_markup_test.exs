defmodule Leaf.ToolbarMarkupTest do
  @moduledoc """
  The toolbar's markup after the toolbar review: real icons for the table
  tools, a label a screen reader can read on every button, "Normal text" in
  the headings menu, and undo / redo, strikethrough, emoji and table on the
  phone toolbar.
  """
  use ExUnit.Case, async: true

  import Phoenix.LiveViewTest

  defp html, do: render_component(Leaf, id: "e1", preset: :advanced)

  test "every button that has a tooltip has the same text as its label" do
    for [tag] <- Regex.scan(~r/<(?:button|summary)\b[^>]*\btitle="[^"]*"[^>]*>/, html()) do
      [_, title] = Regex.run(~r/\btitle="([^"]*)"/, tag)
      assert tag =~ ~s(aria-label="#{title}"), tag
    end
  end

  test "the table tools have drawn icons, and are marked as table-only" do
    [menu] = Regex.run(~r/<ul[^>]*data-table-menu.*?<\/ul>/s, html())

    refute menu =~ "⌑"
    refute menu =~ "▤"

    for action <- ~w(tableAddRow tableRemoveRow tableAddCol tableRemoveCol
                     tableAlignLeft tableAlignCenter tableAlignRight tableToggleHeader) do
      [item] =
        Regex.run(~r/<li[^>]*>\s*<button[^>]*data-toolbar-action="#{action}".*?<\/li>/s, menu)

      assert item =~ "data-table-only", action
      assert item =~ ~r/inline-flex w-4 h-4[^>]*>\s*<svg/s, action
    end

    # Inserting a table is always offered.
    [insert] = Regex.run(~r/<li[^>]*>\s*<button[^>]*data-toolbar-action="table".*?<\/li>/s, menu)
    refute insert =~ "data-table-only"
  end

  test "the three alignments are three different icons" do
    [menu] = Regex.run(~r/<ul[^>]*data-table-menu.*?<\/ul>/s, html())

    icons =
      for side <- ~w(Left Center Right) do
        [item] = Regex.run(~r/data-toolbar-action="tableAlign#{side}".*?<\/svg>/s, menu)
        Regex.scan(~r/ d="([^"]*)"/, item)
      end

    assert length(Enum.uniq(icons)) == 3
  end

  test "the headings menu starts with Normal text" do
    [menu] = Regex.run(~r/<ul[^>]*data-heading-menu.*?<\/ul>/s, html())
    [first | _] = Regex.scan(~r/data-toolbar-action="([^"]*)"/, menu, capture: :all_but_first)
    assert first == ["paragraph"]
    assert menu =~ "Normal text"
  end

  test "the mode menu draws Markdown and HTML as the bar does, and one fullscreen icon is used" do
    page = html()
    [menu] = Regex.run(~r/<details[^>]*data-mode-switcher-compact.*?<\/details>/s, page)

    [md] = Regex.run(~r/<button[^>]*data-mode-tab="markdown".*?<\/button>/s, menu)
    assert md =~ ~s(viewBox="23.5 26 168 76")
    [h] = Regex.run(~r/<button[^>]*data-mode-tab="html".*?<\/button>/s, menu)
    assert h =~ "<svg"

    arrows = "M3.75 3.75v4.5m0-4.5h4.5"

    for [button] <-
          Regex.scan(~r/<button[^>]*data-toolbar-action="fullscreen".*?<\/button>/s, page) do
      assert button =~ arrows, button
    end
  end

  test "the phone toolbar has undo and redo, on the row and in the menu, and the missing tools" do
    [bar] = Regex.run(~r/<div[^>]*data-mobile-toolbar.*?data-mobile-options-menu/s, html())

    [row] = Regex.run(~r/<div[^>]*data-mobile-history>.*?<\/div>/s, bar)
    assert row =~ ~s(data-toolbar-action="undo")
    assert row =~ ~s(data-toolbar-action="redo")

    in_menu = Regex.scan(~r/<li data-mobile-history-menu>.*?<\/li>/s, bar)
    assert length(in_menu) == 2

    for action <- ~w(strike emoji table) do
      assert bar =~ ~s(data-toolbar-action="#{action}"), action
    end
  end

  test "undo and redo move between the row and the menu by the editor's width" do
    css = html()
    assert css =~ ~r/max-width: 400px\)\s*\{\s*\[data-mobile-history\]\s*\{\s*display: none/

    assert css =~
             ~r/min-width: 400\.02px\)\s*\{\s*\[data-mobile-history-menu\]\s*\{\s*display: none/
  end
end
