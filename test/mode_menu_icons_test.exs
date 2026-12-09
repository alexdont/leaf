defmodule Leaf.ModeMenuIconsTest do
  @moduledoc """
  When the toolbar is too narrow for the mode tabs, they move into the "⋮"
  menu. The menu's entries had a label and no icon (the phone menu had
  both), and the inline `</>` tab's sizing rule (12px, centred) matched the
  menu's HTML entry too, which pushed "HTML" right as if after an icon that
  was not there.
  """
  use ExUnit.Case, async: true

  import Phoenix.LiveViewTest

  defp compact_menu do
    html = render_component(Leaf, id: "e1", preset: :advanced, html_mode: true)
    [menu] = Regex.run(~r/<details[^>]*data-mode-switcher-compact.*?<\/details>/s, html)
    menu
  end

  test "every mode in the \"⋮\" menu has its icon before its label" do
    menu = compact_menu()

    for {mode, label} <- [hybrid: "Hybrid", visual: "Visual", markdown: "Markdown", html: "HTML"] do
      [button] = Regex.run(~r/<button[^>]*data-mode-tab="#{mode}".*?<\/button>/s, menu)
      assert button =~ ~r/inline-flex w-4 h-4.*<span[^>]*>#{label}<\/span>/s, "#{mode}: #{button}"
    end
  end

  test "no mode tab is sized as a bar button any more" do
    css = render_component(Leaf, id: "e1", preset: :advanced)
    refute css =~ ~r/\[data-visual-toolbar\][^{]*button\[data-mode-tab=/
  end
end
