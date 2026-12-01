defmodule Leaf.ToolbarFirstPaintTest do
  @moduledoc """
  The page as the server sends it: the toolbar is held to one row until
  leaf.js has measured it (test/js/toolbar_first_paint_dom.test.cjs), so the
  full toolbar no longer shows wrapped over two rows and then jumps into the
  compact one when the editor connects.
  """
  use ExUnit.Case, async: true

  import Phoenix.LiveViewTest

  test "the toolbar is rendered pending, and the page holds a pending toolbar to one row" do
    html = render_component(Leaf, id: "e1", preset: :advanced)

    [toolbar] = Regex.run(~r/<div[^>]*data-visual-toolbar[^>]*>/, html)
    assert toolbar =~ "leaf-toolbar-pending"
    assert toolbar =~ ~s(phx-update="ignore")

    assert html =~
             ~r/\[data-visual-toolbar\]\[leaf-toolbar-pending\] \{\s*flex-wrap: nowrap;\s*overflow: hidden;/
  end

  test "the pending mark is not a data- attribute, which LiveView would put back on every patch" do
    html = render_component(Leaf, id: "e1")
    refute html =~ "data-leaf-toolbar-pending"
  end
end
