defmodule Leaf.AiHelperTest do
  @moduledoc """
  ALEX-186, the AI writing helper: the `ai_actions` menu and the request and
  cancel messages the host gets. The answer goes through the bookmark
  commands (`:apply_bookmark`, `:discard_bookmark`).
  """
  use ExUnit.Case, async: true

  import Phoenix.LiveViewTest

  alias Phoenix.LiveView.Socket

  @actions [
    %{id: "improve", label: "Improve writing"},
    %{"id" => "fix", "label" => "Fix spelling"}
  ]

  defp socket(assigns) do
    %Socket{
      assigns:
        Map.merge(
          %{__changed__: %{}, id: "editor-1", deny: [], ai_actions: @actions},
          Map.new(assigns)
        )
    }
  end

  test "no ai_actions: no AI menu" do
    refute render_component(Leaf, id: "e") =~ "data-leaf-ai-menu"
  end

  test "the menu lists each action once, atom or string keys" do
    html =
      render_component(Leaf,
        id: "e",
        ai_actions: @actions ++ [%{id: "fix", label: "Again"}, %{label: "no id"}]
      )

    assert html =~ "data-leaf-ai-trigger"
    assert html =~ ~s(data-leaf-ai-action="improve")
    assert html =~ "Improve writing"
    assert html =~ ~s(data-leaf-ai-action="fix")
    refute html =~ "Again"
    refute html =~ "no id"
  end

  test "a read-only editor has no AI menu" do
    refute render_component(Leaf, id: "e", ai_actions: @actions, readonly: true) =~
             "data-leaf-ai-menu"
  end

  test "a request reaches the host with the passage and its context" do
    params = %{
      "action" => "improve",
      "bookmark" => "bm-1",
      "markdown" => "Teh cat.",
      "before" => "Intro.\n\n",
      "after" => "\n\nOutro."
    }

    assert {:noreply, _} = Leaf.handle_event("ai_request", params, socket([]))

    assert_received {:leaf_ai_request,
                     %{
                       editor_id: "editor-1",
                       action: "improve",
                       bookmark: "bm-1",
                       markdown: "Teh cat.",
                       context: %{before: "Intro.\n\n", after: "\n\nOutro."}
                     }}
  end

  test "an action the editor does not offer is not passed on" do
    Leaf.handle_event("ai_request", %{"action" => "delete_all", "bookmark" => "b"}, socket([]))
    Leaf.handle_event("ai_request", %{"action" => "improve"}, socket([]))

    Leaf.handle_event(
      "ai_request",
      %{"action" => "improve", "bookmark" => "b"},
      socket(ai_actions: [])
    )

    refute_received {:leaf_ai_request, _}
  end

  test "missing or odd text fields arrive as empty strings" do
    Leaf.handle_event(
      "ai_request",
      %{"action" => "fix", "bookmark" => "b", "markdown" => 5},
      socket([])
    )

    assert_received {:leaf_ai_request, %{markdown: "", context: %{before: "", after: ""}}}
  end

  test "a cancel reaches the host" do
    Leaf.handle_event("ai_cancel", %{"bookmark" => "bm-1"}, socket([]))
    assert_received {:leaf_ai_cancel, %{editor_id: "editor-1", bookmark: "bm-1"}}
    Leaf.handle_event("ai_cancel", %{}, socket([]))
    refute_received {:leaf_ai_cancel, _}
  end

  test "discard_bookmark carries an error for the writer, or none" do
    {:ok, s} =
      Leaf.update(%{action: :discard_bookmark, bookmark: "b", error: "Rate limited"}, socket([]))

    assert %{action: "discard_bookmark", bookmark: "b", error: "Rate limited"} = last_command(s)
    {:ok, s} = Leaf.update(%{action: :discard_bookmark, bookmark: "b"}, socket([]))
    refute Map.has_key?(last_command(s), :error)
  end

  defp last_command(socket) do
    socket.private
    |> get_in([:live_temp, :push_events])
    |> List.wrap()
    |> Enum.filter(fn [name, _] -> String.starts_with?(name, "leaf-command:") end)
    |> List.last()
    |> then(fn [_, payload] -> payload end)
  end
end
