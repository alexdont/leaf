defmodule Leaf.AI do
  @moduledoc """
  Helpers for answering Leaf's AI writing helper (`ai_actions`) from a host
  LiveView, for any model or service: Leaf calls none itself.

  The editor sends the host `{:leaf_ai_request, request}` with the locked
  passage and holds it until the host answers. The smallest complete host:

      def handle_info({:leaf_ai_request, request}, socket) do
        Leaf.AI.run(request, fn request ->
          %{system: system, prompt: prompt} =
            Leaf.AI.prompt(request, instruction(request.action))

          with {:ok, text} <- MyApp.LLM.complete(system, prompt) do
            {:ok, Leaf.AI.clean(text)}
          end
        end)

        {:noreply, socket}
      end

      def handle_info({:leaf_ai_cancel, request}, socket) do
        Leaf.AI.cancel(request)
        {:noreply, socket}
      end

  `run/3` works in a process of its own, so the LiveView stays responsive
  and several passages can be worked on at once. It answers the editor
  itself (`answer/2` or `fail/2`), gives up after `:timeout`, and stops the
  work when the passage is cancelled (`cancel/1`) or the LiveView goes away.

  A host with its own job system calls `answer/2` and `fail/2` directly from
  the LiveView process when the result comes back, and `run_action/2` starts
  an action on the writer's current paragraph from the server (a button of
  the host's own, a command palette).

  ## The request

      %{
        editor_id: "notes",          # the editor's `id`
        action: "fix",               # one of the editor's ai_actions ids
        bookmark: "bm-3-k2x9",       # names the locked passage
        markdown: "Teh clients ...", # the passage, whole blocks
        context: %{before: "...", after: "..."}  # text around it (≤2000 / ≤1000)
      }

  In the browser the same request is the `leaf:ai-request` DOM event, which
  a page can answer without the server: see the "AI writing helper" section
  of `Leaf`'s documentation.
  """

  require Logger

  import Leaf.Translate, only: [t: 1]

  @typedoc "What the editor sends with `{:leaf_ai_request, request}`."
  @type request :: %{
          required(:editor_id) => String.t(),
          required(:bookmark) => String.t(),
          optional(:action) => String.t(),
          optional(:markdown) => String.t(),
          optional(:context) => %{before: String.t(), after: String.t()},
          optional(atom()) => term()
        }

  @typedoc "What the function given to `run/3` returns."
  @type result :: {:ok, String.t()} | String.t() | {:error, String.t() | term()}

  # Below the editor's own two minutes, so the host's message is the one shown.
  @default_timeout 110_000

  @system """
  You edit one passage of a Markdown document for the writer.
  Reply with the rewritten passage only, as Markdown: no preface, no
  explanation, no quotation marks around it, no code fences around it.
  Keep its Markdown structure (headings, list items) and its formatting:
  bold, italic, strikethrough, underline (<u>), inline code and links stay
  on the words they cover. Write in the passage's own language. Do what the
  task asks even where it means changing these. The text around the passage
  is given for context only: never repeat or change it.
  """

  @doc """
  Puts `markdown` in place of the locked passage and unlocks it (one Undo
  step; the writer gets Revert / Keep on it). Call it from the LiveView
  process that renders the editor.

  The editor checks the passage is still what it sent: if it is not (an
  undo reached into it), the answer is refused and the host receives
  `{:leaf_bookmark, %{status: :conflict}}`.
  """
  @spec answer(request(), String.t()) :: :ok
  def answer(%{editor_id: editor_id, bookmark: bookmark}, markdown) when is_binary(markdown) do
    Phoenix.LiveView.send_update(Leaf,
      id: editor_id,
      action: :apply_bookmark,
      bookmark: bookmark,
      markdown: markdown
    )
  end

  @doc """
  Unlocks the passage unchanged and shows `message` under it for a few
  seconds (nil: no message). Call it from the LiveView process.
  """
  @spec fail(request(), String.t() | nil) :: :ok
  def fail(%{editor_id: editor_id, bookmark: bookmark}, message \\ nil) do
    opts = [id: editor_id, action: :discard_bookmark, bookmark: bookmark]
    opts = if is_binary(message), do: Keyword.put(opts, :error, message), else: opts
    Phoenix.LiveView.send_update(Leaf, opts)
  end

  @doc """
  Starts an action on the writer's current paragraph (or selection), as if
  they had picked it from the menu. `action` must be one of the editor's
  `ai_actions` ids; nothing happens if it is not, or if the caret is not in
  the editor. Call it from the LiveView process.
  """
  @spec run_action(String.t(), String.t()) :: :ok
  def run_action(editor_id, action) when is_binary(editor_id) and is_binary(action) do
    Phoenix.LiveView.send_update(Leaf, id: editor_id, action: :ai_run, ai_action: action)
  end

  @doc """
  Works on `request` in a process of its own and answers the editor with
  what `fun` returns. Call it from the LiveView process (it answers that
  process's editor).

  `fun` gets the request and returns `{:ok, markdown}` (or the markdown
  alone) to apply it, or `{:error, message}` to unlock the passage with
  `message` shown under it. Any other error, an empty answer, an exception
  or no answer within `:timeout` unlocks it with a general message; the
  exception is logged by its module only, never with the writer's text.

  Options:

    * `:timeout` - milliseconds before giving up (default 110 000, below
      the editor's own two minutes).
  """
  @spec run(request(), (request() -> result()), keyword()) :: :ok
  def run(%{editor_id: editor_id, bookmark: bookmark} = request, fun, opts \\ [])
      when is_function(fun, 1) do
    live_view = self()
    timeout = Keyword.get(opts, :timeout, @default_timeout)

    # Translated here, in the LiveView process, where the editor's locale is.
    messages = %{
      failed: t("The writing helper failed."),
      empty: t("The answer was empty."),
      timeout: t("No answer came back.")
    }

    prune()

    {:ok, pid} =
      Task.start(fn -> supervise(live_view, request, fun, timeout, messages) end)

    Process.put({__MODULE__, editor_id, bookmark}, pid)
    :ok
  end

  @doc """
  Stops the work `run/3` started for this request, if it is still going.
  Takes the `{:leaf_ai_cancel, request}` payload as it comes. Call it from
  the LiveView process that called `run/3`.
  """
  @spec cancel(%{editor_id: String.t(), bookmark: String.t()}) :: :ok
  def cancel(%{editor_id: editor_id, bookmark: bookmark}) do
    case Process.delete({__MODULE__, editor_id, bookmark}) do
      pid when is_pid(pid) -> send(pid, :cancel)
      _ -> nil
    end

    :ok
  end

  @doc """
  A ready prompt for a model: `%{system: system, prompt: prompt}`, where
  `prompt` carries the text around the passage as context, the
  `instruction` ("Correct spelling and grammar. Change nothing else.") and
  the passage. Optional: a host may build its own.
  """
  @spec prompt(request(), String.t()) :: %{system: String.t(), prompt: String.t()}
  def prompt(request, instruction) when is_binary(instruction) do
    context = Map.get(request, :context) || %{}

    prompt = """
    Text before the passage (context only):
    <<<
    #{Map.get(context, :before, "")}
    >>>

    Text after the passage (context only):
    <<<
    #{Map.get(context, :after, "")}
    >>>

    Task: #{instruction}

    The passage:
    <<<
    #{Map.get(request, :markdown, "")}
    >>>
    """

    %{system: @system, prompt: prompt}
  end

  @doc """
  A model's answer made ready to apply: trimmed, without a code fence or
  the `<<< >>>` markers of `prompt/2` around it.
  """
  @spec clean(String.t()) :: String.t()
  def clean(text) when is_binary(text) do
    text
    |> String.trim()
    |> String.replace(~r/\A```[a-zA-Z]*\n(.*)\n```\z/s, "\\1")
    |> String.replace(~r/\A<<<\s*(.*?)\s*>>>\z/s, "\\1")
    |> String.trim()
  end

  # The work runs in a process of its own (`worker`), watched from this
  # one: its answer, a crash, the LiveView leaving, a cancel or the time
  # running out, whichever comes first.
  defp supervise(live_view, request, fun, timeout, messages) do
    view_ref = Process.monitor(live_view)
    parent = self()

    {worker, worker_ref} =
      spawn_monitor(fn -> send(parent, {:leaf_ai_result, self(), call(fun, request)}) end)

    receive do
      {:leaf_ai_result, ^worker, result} ->
        Process.demonitor(worker_ref, [:flush])
        deliver(live_view, request, result, messages)

      {:DOWN, ^worker_ref, :process, _, _reason} ->
        deliver(live_view, request, {:error, :crashed}, messages)

      {:DOWN, ^view_ref, :process, _, _reason} ->
        Process.exit(worker, :kill)

      :cancel ->
        Process.exit(worker, :kill)
    after
      timeout ->
        Process.exit(worker, :kill)
        deliver(live_view, request, {:error, :timeout}, messages)
    end
  end

  defp call(fun, request) do
    fun.(request)
  rescue
    e ->
      Logger.error("[Leaf.AI] the action raised #{inspect(e.__struct__)}")
      {:error, :crashed}
  catch
    kind, _ ->
      Logger.error("[Leaf.AI] the action failed (#{kind})")
      {:error, :crashed}
  end

  defp deliver(live_view, request, result, messages) do
    case normalize(result, messages) do
      {:ok, markdown} -> send_answer(live_view, request, markdown)
      {:error, message} -> send_failure(live_view, request, message)
    end
  end

  @doc false
  # What a `run/3` function's result becomes: the markdown to apply or the
  # message to show.
  def normalize(result, messages) do
    case result do
      {:ok, markdown} when is_binary(markdown) -> non_empty(markdown, messages)
      markdown when is_binary(markdown) -> non_empty(markdown, messages)
      {:error, :timeout} -> {:error, messages.timeout}
      {:error, message} when is_binary(message) and message != "" -> {:error, message}
      _ -> {:error, messages.failed}
    end
  end

  defp non_empty(markdown, messages) do
    if String.trim(markdown) == "", do: {:error, messages.empty}, else: {:ok, markdown}
  end

  defp send_answer(live_view, %{editor_id: id, bookmark: bookmark}, markdown) do
    Phoenix.LiveView.send_update(live_view, Leaf,
      id: id,
      action: :apply_bookmark,
      bookmark: bookmark,
      markdown: markdown
    )
  end

  defp send_failure(live_view, %{editor_id: id, bookmark: bookmark}, message) do
    Phoenix.LiveView.send_update(live_view, Leaf,
      id: id,
      action: :discard_bookmark,
      bookmark: bookmark,
      error: message
    )
  end

  # Entries of work that has finished.
  defp prune do
    for {{__MODULE__, _, _} = key, pid} <- Process.get(), not Process.alive?(pid) do
      Process.delete(key)
    end

    :ok
  end
end
