defmodule Leaf.AITest do
  @moduledoc """
  `Leaf.AI`, the host's helpers for the AI writing helper: the test
  process stands in for the LiveView and receives the `send_update`s.
  """
  use ExUnit.Case, async: true

  import ExUnit.CaptureLog

  alias Phoenix.LiveView.Socket

  @request %{
    editor_id: "notes",
    bookmark: "bm-1-abc",
    action: "fix",
    markdown: "Teh clients.",
    context: %{before: "# Notes\n\n", after: "\n\nNext."}
  }

  defp updated(timeout \\ 1_000) do
    receive do
      {:phoenix, :send_update, {{Leaf, "notes"}, assigns}} -> assigns
    after
      timeout -> :none
    end
  end

  test "run/3 applies what the function returns" do
    :ok = Leaf.AI.run(@request, fn r -> {:ok, String.replace(r.markdown, "Teh", "The")} end)

    assert %{action: :apply_bookmark, bookmark: "bm-1-abc", markdown: "The clients."} =
             updated()
  end

  test "run/3 takes the markdown alone too" do
    Leaf.AI.run(@request, fn _ -> "Fixed." end)
    assert %{action: :apply_bookmark, markdown: "Fixed."} = updated()
  end

  test "an error message is shown; any other error or an empty answer gets a general one" do
    Leaf.AI.run(@request, fn _ -> {:error, "Rate limited."} end)
    assert %{action: :discard_bookmark, error: "Rate limited."} = updated()

    Leaf.AI.run(%{@request | bookmark: "bm-2"}, fn _ -> {:error, :econnrefused} end)
    assert %{bookmark: "bm-2", error: "The writing helper failed."} = updated()

    Leaf.AI.run(%{@request | bookmark: "bm-3"}, fn _ -> {:ok, "  \n"} end)
    assert %{bookmark: "bm-3", error: "The answer was empty."} = updated()
  end

  test "an exception unlocks the passage and is logged without the writer's text" do
    log =
      capture_log(fn ->
        Leaf.AI.run(@request, fn r -> raise ArgumentError, r.markdown end)
        assert %{action: :discard_bookmark, error: "The writing helper failed."} = updated()
      end)

    assert log =~ "ArgumentError"
    refute log =~ "Teh clients"
  end

  test "no answer within :timeout unlocks it" do
    Leaf.AI.run(@request, fn _ -> Process.sleep(5_000) end, timeout: 50)
    assert %{action: :discard_bookmark, error: "No answer came back."} = updated()
  end

  test "cancel/1 stops the work: no answer is sent" do
    test = self()

    Leaf.AI.run(@request, fn _ ->
      send(test, {:worker, self()})
      Process.sleep(300)
      {:ok, "late"}
    end)

    assert_receive {:worker, worker}
    assert :ok = Leaf.AI.cancel(%{editor_id: "notes", bookmark: "bm-1-abc"})
    assert updated(600) == :none
    refute Process.alive?(worker)
    # A second cancel, or one for unknown work, is harmless.
    assert :ok = Leaf.AI.cancel(%{editor_id: "notes", bookmark: "bm-1-abc"})
  end

  test "the work stops when the LiveView goes away" do
    test = self()

    view =
      spawn(fn ->
        Leaf.AI.run(@request, fn _ ->
          send(test, {:worker, self()})
          Process.sleep(5_000)
        end)

        receive do
          :stop -> :ok
        end
      end)

    assert_receive {:worker, worker}
    ref = Process.monitor(worker)
    send(view, :stop)
    assert_receive {:DOWN, ^ref, :process, _, _}, 1_000
  end

  test "answer/2, fail/2 and run_action/2 are the editor's commands" do
    Leaf.AI.answer(@request, "Done.")
    assert %{action: :apply_bookmark, bookmark: "bm-1-abc", markdown: "Done."} = updated()

    Leaf.AI.fail(@request, "Nope.")
    assert %{action: :discard_bookmark, error: "Nope."} = updated()

    Leaf.AI.fail(@request)
    assert assigns = updated()
    refute Map.has_key?(assigns, :error)

    Leaf.AI.run_action("notes", "fix")
    assert %{action: :ai_run, ai_action: "fix"} = updated()
  end

  test "the :ai_run command pushes the action to the browser" do
    socket = %Socket{assigns: %{__changed__: %{}, id: "notes"}}
    {:ok, socket} = Leaf.update(%{action: :ai_run, ai_action: "fix"}, socket)

    assert [%{event: "leaf-command:notes", payload: %{action: "ai_run", ai_action: "fix"}}] =
             push_events(socket)
  end

  test "prompt/2 carries the context, the instruction and the passage; clean/1 strips wrappers" do
    %{system: system, prompt: prompt} = Leaf.AI.prompt(@request, "Fix it.")
    assert system =~ "Reply with the rewritten passage only"
    assert prompt =~ "# Notes"
    assert prompt =~ "Next."
    assert prompt =~ "Task: Fix it."
    assert prompt =~ "<<<\nTeh clients.\n>>>"

    assert Leaf.AI.clean("```markdown\nThe text.\n```") == "The text."
    assert Leaf.AI.clean("<<<\nThe text.\n>>>") == "The text."
    assert Leaf.AI.clean("  The text.  ") == "The text."
  end

  defp push_events(socket) do
    socket
    |> Map.get(:private, %{})
    |> get_in([:live_temp, :push_events])
    |> Kernel.||([])
    |> Enum.map(fn [event, payload] -> %{event: event, payload: payload} end)
  end
end
