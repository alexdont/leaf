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
    page = render_component(Leaf, id: "e1", preset: :advanced, html_mode: true)

    [bar] =
      Regex.run(
        ~r/<div[^>]*data-mode-switcher="inline".*?data-toolbar-section="fullscreen"/s,
        page
      )

    [menu] = Regex.run(~r/<details[^>]*data-mode-switcher-compact.*?<\/details>/s, page)

    for mode <- ~w(hybrid visual markdown html) do
      [bar_btn] = Regex.run(~r/<button[^>]*data-mode-tab="#{mode}".*?<\/button>/s, bar)
      [menu_btn] = Regex.run(~r/<button[^>]*data-mode-tab="#{mode}".*?<\/button>/s, menu)
      assert bar_btn =~ ~s(viewBox="0 0 24 24"), mode
      assert bar_btn =~ ~s(stroke-width="1.85"), mode
      assert menu_btn =~ ~s(viewBox="0 0 24 24"), mode
      assert menu_btn =~ ~s(stroke-width="1.85"), mode
    end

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

  test "focus paragraph toggle is rendered in the header toolbar and compact/mobile view menus" do
    page = html()
    buttons = Regex.scan(~r/<button[^>]*data-toolbar-action="focusMode".*?<\/button>/s, page)
    assert length(buttons) == 3
    assert page =~ ~s(data-leaf-focus-btn)
    assert page =~ "Focus paragraph"
  end

  test "unified stroke icons and dedicated right-edge overflow menu" do
    page = html()

    [toolbar] =
      Regex.run(
        ~r/<div[^>]*data-visual-toolbar.*?<\/div>\s*(?:<div[^>]*data-mobile-toolbar|<div[^>]*data-leaf-body-wrapper)/s,
        page
      )

    # Inline formatting dropdown only contains inline formatting extras — no compact overflow items.
    [inline_menu] = Regex.run(~r/<ul[^>]*data-inline-more-menu.*?<\/ul>/s, toolbar)
    assert inline_menu =~ ~s(data-toolbar-action="superscript")
    assert inline_menu =~ ~s(data-toolbar-action="subscript")
    assert inline_menu =~ ~s(data-toolbar-action="code")
    assert inline_menu =~ ~s(data-toolbar-action="spoiler")
    refute inline_menu =~ "data-compact-overflow"

    # Dedicated right-edge overflow dropdown holds all collapsed tools and uses the sole horizontal ellipsis trigger.
    [overflow_dropdown] =
      Regex.run(~r/<div[^>]*data-overflow-more-dropdown.*?<\/ul>\s*<\/div>/s, toolbar)

    assert overflow_dropdown =~ ~s(data-overflow-more-trigger)
    assert overflow_dropdown =~ ~s(title="More tools")
    assert overflow_dropdown =~ ~s(data-compact-overflow="remove-format")
    assert overflow_dropdown =~ ~s(data-compact-overflow="insert-table")
    assert overflow_dropdown =~ ~s(data-compact-overflow="list-bullet")

    # Inline-more and insert-more triggers use subtle down chevrons (not duplicate ellipsis dots).
    [inline_trigger] = Regex.run(~r/<button[^>]*data-inline-more-trigger.*?<\/button>/s, toolbar)
    [insert_trigger] = Regex.run(~r/<button[^>]*data-insert-more-trigger.*?<\/button>/s, toolbar)

    [overflow_trigger] =
      Regex.run(~r/<button[^>]*data-overflow-more-trigger.*?<\/button>/s, toolbar)

    assert inline_trigger =~ "m6 9 6 6 6-6"
    assert insert_trigger =~ "m6 9 6 6 6-6"
    refute inline_trigger =~ "M5 12h.01"
    refute insert_trigger =~ "M5 12h.01"
    assert overflow_trigger =~ "M5 12h.01"

    # Bold / Italic / Strike / Heading desktop buttons use unified SVG stroke icons rather than bold letters.
    for action <- ~w(bold italic strike) do
      [btn] = Regex.run(~r/<button[^>]*data-toolbar-action="#{action}".*?<\/button>/s, toolbar)
      assert btn =~ ~s(viewBox="24 24") or btn =~ ~s(viewBox="0 0 24 24"), action
      assert btn =~ ~s(stroke="currentColor"), action
    end

    [heading_btn] = Regex.run(~r/<button[^>]*data-heading-trigger.*?<\/button>/s, toolbar)
    assert heading_btn =~ ~s(viewBox="0 0 24 24")
    assert heading_btn =~ ~s(stroke="currentColor")
    refute heading_btn =~ "font-bold"
  end

  test "image and video buttons are unified chevron-free dropdowns with Upload and By URL" do
    page = render_component(Leaf, id: "e_vid", preset: :advanced, toolbar: [:image, :video])

    [img_wrap] = Regex.run(~r/<div[^>]*data-image-split-btn.*?<\/ul>\s*<\/div>/s, page)
    assert img_wrap =~ ~s(data-image-dropdown-trigger)
    assert img_wrap =~ ~s(data-toolbar-action="insert-image-upload")
    assert img_wrap =~ ~s(data-toolbar-action="insert-image-url")
    refute img_wrap =~ "m6 9 6 6 6-6"

    [vid_wrap] = Regex.run(~r/<div[^>]*data-video-split-btn.*?<\/ul>\s*<\/div>/s, page)
    assert vid_wrap =~ ~s(data-video-dropdown-trigger)
    assert vid_wrap =~ ~s(data-toolbar-action="insert-video-upload")
    assert vid_wrap =~ ~s(data-toolbar-action="insert-video-url")
    refute vid_wrap =~ "m6 9 6 6 6-6"
  end
end
