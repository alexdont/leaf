defmodule Leaf.PluginsTest do
  @moduledoc """
  The plugin interface, server side: the `plugins` attribute, plugin
  toolbar buttons, and the channel between a plugin and the host LiveView
  (`{:leaf_plugin, ...}` one way, `Leaf.push_plugin/4` the other).
  """
  use ExUnit.Case, async: true

  import Phoenix.LiveViewTest

  alias Phoenix.LiveView.Socket

  defp socket(assigns) do
    %Socket{
      assigns:
        Map.merge(
          %{__changed__: %{}, id: "editor-1", deny: [], plugins: %{"leaf_ai" => %{}}},
          Map.new(assigns)
        )
    }
  end

  test "no plugins: no data-leaf-plugins" do
    refute render_component(Leaf, id: "e") =~ "data-leaf-plugins"
  end

  test "the plugins and their settings go to the browser as JSON, names as strings" do
    html = render_component(Leaf, id: "e", plugins: %{leaf_ai: %{"tone" => "dry"}, other: nil})
    [json] = Regex.run(~r/data-leaf-plugins="([^"]*)"/, html, capture: :all_but_first)
    decoded = json |> String.replace("&quot;", "\"") |> JSON.decode!()
    assert decoded == %{"leaf_ai" => %{"tone" => "dry"}, "other" => %{}}
  end

  test "a toolbar_extra button with :plugin goes to the plugin, with its data" do
    html =
      render_component(Leaf,
        id: "e",
        plugins: %{"leaf_ai" => %{}},
        toolbar_extra: [
          %{id: "ask", label: "Ask", plugin: "leaf_ai", data: %{"instruction" => "Shorter"}},
          %{"id" => "plain", "label" => "Plain"}
        ]
      )

    assert html =~ ~s(data-leaf-plugin-action="ask")
    assert html =~ ~s(data-leaf-plugin="leaf_ai")
    assert html =~ ~s(data-leaf-plugin-data="{&quot;instruction&quot;:&quot;Shorter&quot;}")
    refute html =~ ~s(data-host-action="ask")
    assert html =~ ~s(data-host-action="plain")
    refute html =~ ~s(data-leaf-plugin-action="plain")
  end

  test "a plugin's message reaches the host, for a plugin the editor names only" do
    params = %{"plugin" => "leaf_ai", "event" => "ask", "payload" => %{"x" => 1}}
    assert {:noreply, _} = Leaf.handle_event("plugin_event", params, socket([]))

    assert_received {:leaf_plugin,
                     %{
                       editor_id: "editor-1",
                       plugin: "leaf_ai",
                       event: "ask",
                       payload: %{"x" => 1}
                     }}

    Leaf.handle_event("plugin_event", %{params | "plugin" => "intruder"}, socket([]))
    Leaf.handle_event("plugin_event", %{"plugin" => "leaf_ai"}, socket([]))
    Leaf.handle_event("plugin_event", params, socket(plugins: %{}))
    refute_received {:leaf_plugin, _}

    Leaf.handle_event(
      "plugin_event",
      Map.delete(params, "payload"),
      socket(plugins: %{leaf_ai: %{}})
    )

    assert_received {:leaf_plugin, %{plugin: "leaf_ai", payload: %{}}}
  end

  test "a plugin's message inside a component goes to that component" do
    s = socket(notify: {Leaf.PluginsTest.Target, "c1"})
    Leaf.handle_event("plugin_event", %{"plugin" => "leaf_ai", "event" => "e"}, s)
    refute_received {:leaf_plugin, _}
  end

  test "push_plugin sends the plugin a command" do
    {:ok, s} =
      Leaf.update(
        %{action: :plugin_push, plugin: "leaf_ai", event: :answer, payload: %{"id" => "b"}},
        socket([])
      )

    assert %{action: "plugin", plugin: "leaf_ai", event: "answer", payload: %{"id" => "b"}} =
             last_command(s)

    {:ok, s} = Leaf.update(%{action: :plugin_push, plugin: "p", event: "e"}, socket([]))
    assert %{payload: %{}} = last_command(s)
  end

  test "push_plugin, from the LiveView or another process, reaches the editor" do
    assert :ok = Leaf.push_plugin("ed", "leaf_ai", "answer", %{"id" => "b"})
    assert_received {:phoenix, :send_update, {{Leaf, "ed"}, assigns}}
    assert %{action: :plugin_push, plugin: "leaf_ai", event: "answer"} = Map.new(assigns)

    parent = self()

    Task.async(fn -> Leaf.push_plugin(parent, "ed", "leaf_ai", "fail", %{"id" => "c"}) end)
    |> Task.await()

    assert_received {:phoenix, :send_update, {{Leaf, "ed"}, assigns}}
    assert %{event: "fail", payload: %{"id" => "c"}} = Map.new(assigns)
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
