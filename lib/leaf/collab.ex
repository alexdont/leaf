defmodule Leaf.Collab do
  @moduledoc """
  Live editing, wired into a LiveView in one call.

  Everything a shared document needs — placing edits that crossed on the wire,
  agreeing which version everyone is on, putting a session back in step after
  its socket drops, showing where other people's carets are — is here rather
  than in the host. It is not obvious code and it is not code worth writing
  twice; every part of it exists because something went visibly wrong without
  it.

  ## Using it

      def mount(%{"id" => id}, _session, socket) do
        {:ok,
         Leaf.Collab.join(socket,
           room: MyApp.Notes.room_name(id),
           editor_id: "note-editor",
           identity: %{name: socket.assigns.current_user.name}
         )}
      end

  and in the template:

      <.leaf_editor
        id="note-editor"
        content={@leaf_collab.content}
        collaboration={@leaf_collab.collaboration}
      />

  That is the whole integration. `join/2` attaches a `handle_info` hook, so the
  host writes no message handling of its own. A LiveView that switches
  documents without remounting calls `leave/1` before joining the next room —
  see `leave/1`.

  ## What the hook consumes

  The hook handles — and stops — `{:leaf_operation, …}`, `{:leaf_awareness, …}`,
  `{:leaf_ready, …}`, `{:leaf_resync, …}`, `{:leaf_debug_state, …}`,
  `{:leaf_changed, …}`, and the room's `{:leaf_conflict, …}` /
  `{:leaf_conflict_cleared, …}`. A collaborating LiveView therefore does **not** receive
  `{:leaf_changed, …}`: read the document from `@leaf_collab.content`, which is
  kept current on every edit, local or remote. Anything the hook does not
  recognise passes through to the host's own `handle_info` clauses untouched.

  One collaborative editor per LiveView: `join/2` owns the `@leaf_collab`
  assign and the hook name.

  ## What the host still owns

  Starting a room per document and supervising it — Leaf has no opinion about
  how many nodes you run or how you name processes. And saying where documents
  live, which is `Leaf.Collab.Store`.

  ## Turning it off

  Not calling `join/2` costs nothing. The editor does no collaboration work
  unless it is asked to: no coordinates measured, no fingerprints taken, no
  selection listener attached. Somebody using Leaf for a comment box pays for
  none of this.
  """
  import Phoenix.Component, only: [assign: 3]

  import Phoenix.LiveView,
    only: [attach_hook: 4, detach_hook: 3, connected?: 1, send_update: 2]

  alias Leaf.Collab.Log
  alias Leaf.Collab.Room

  # How long caret moves are gathered before the room is read and the
  # carets redrawn.
  @cursor_gather_ms 40

  @doc """
  Join the document this room holds.

  Options:

    * `:room` — the room process, started and supervised by the host
    * `:editor_id` — the `id` given to `leaf_editor`
    * `:identity` — `%{name:, color:}`, both optional. A host with signed-in
      users passes theirs so everyone sees a name rather than an identifier.
    * `:awareness` — show other people's carets and selections. Defaults true.
      A keyword list turns it on with options: `keep_on_blur: true` keeps a
      person's caret, marked unfocused (the editor draws it dimmed), when
      their editor loses the focus; `idle_after: ms` is how long it then
      stays.
    * `:interval` — how long the editor gathers keystrokes into one
      operation, in ms. Defaults to the editor's own 40.
    * `:deny` — the editor's `deny` list, when it has one. An editor that
      shows the document without its links holds a different text from the
      room's; without this it would be taken for a rewrite and adopted, and
      the links would be gone for everyone.
    * `:debug` — diagnostics. Defaults false; see `Leaf.Collab.Log`.
  """
  def join(socket, opts) do
    room = Keyword.fetch!(opts, :room)
    editor_id = Keyword.fetch!(opts, :editor_id)
    session_id = 4 |> :crypto.strong_rand_bytes() |> Base.encode16(case: :lower)

    info = Room.info(room)

    if connected?(socket) do
      Phoenix.PubSub.subscribe(info.pubsub, info.topic)
      Room.join(room, session_id, self(), Keyword.get(opts, :identity, %{}))
    end

    snapshot = Room.snapshot(room)

    socket
    |> assign(:leaf_collab, %{
      room: room,
      editor_id: editor_id,
      session_id: session_id,
      topic: info.topic,
      pubsub: info.pubsub,
      debug: Keyword.get(opts, :debug, false),
      deny: Keyword.get(opts, :deny, []),
      # `awareness: [keep_on_blur: true, idle_after: ms]` — see the
      # moduledoc. `true` / `false` mean on / off with neither.
      awareness: awareness_options(Keyword.get(opts, :awareness, true)),
      content: snapshot.document,
      revision: snapshot.revision,
      people: Room.cursors(room, session_id),
      # Recent edits, newest first, for a host that wants to show activity.
      # Kept short: it is a feed, not a history.
      activity: [],
      reconcile: false,
      # Whether this session is currently being reconciled. False from the
      # start: a host showing a banner off it must be able to read it before
      # anything has ever gone wrong.
      diverged: false,
      # Whether the store is refusing to write because the document changed
      # outside the session — vim, git, another process. The room broadcasts
      # the transition both ways; a host renders a banner off this and a
      # person acts while the writing is still in memory. Same rule as
      # `diverged`: readable before anything has gone wrong.
      conflict: false,
      collaboration: %{
        operations: true,
        # A list of options means on; anything else is passed as it was
        # given (only `true` is on).
        awareness:
          case Keyword.get(opts, :awareness, true) do
            options when is_list(options) -> true
            other -> other
          end,
        # How long the editor gathers keystrokes into one operation, in ms
        # (`interval: 80`). Nil keeps the editor's own default (40).
        interval: Keyword.get(opts, :interval),
        debug: Keyword.get(opts, :debug, false),
        revision: snapshot.revision
      }
    })
    |> attach_hook(:leaf_collab, :handle_info, &handle_message/2)
  end

  @doc """
  Leave the document, undoing what `join/2` did.

  For a LiveView that outlives its stay in a room — one that switches
  documents without remounting, the way an editor with a sidebar keeps the
  sidebar alive. Closing the tab needs no call: the room monitors the
  process. But a live process that merely moves on is invisible to the
  monitor, so without this the person lingers as a ghost caret in the
  document they left, and the next `join/2` raises on the hook it cannot
  attach twice.

  Removes this session from the room so its caret disappears for everyone
  else, unsubscribes, detaches the hook, and clears `@leaf_collab` — after
  which `join/2` works again with whatever room comes next:

      def handle_params(%{"id" => id}, _uri, socket) do
        {:noreply,
         socket
         |> Leaf.Collab.leave()
         |> Leaf.Collab.join(room: room_for(id), editor_id: "note-editor")}
      end

  Idempotent: leaving without having joined is a no-op, so the pipeline
  above needs no first-mount special case.
  """
  def leave(socket) do
    case socket.assigns[:leaf_collab] do
      nil ->
        socket

      state ->
        if connected?(socket) do
          Room.leave(state.room, state.session_id)

          # The peers re-pull their cursor lists; ours is not among them now.
          Phoenix.PubSub.broadcast_from(state.pubsub, self(), state.topic, :leaf_collab_cursors)
          Phoenix.PubSub.unsubscribe(state.pubsub, state.topic)

          # And the other way round: the carets of the people in the
          # document we left are still drawn in our editor, which redraws
          # what it was last told on every patch. Nothing would tell it
          # otherwise again: the next room may have nobody in it, or there
          # may be no next room (Leaf #38).
          send_update(Leaf, id: state.editor_id, action: :peer_cursors, cursors: [])
        end

        # A gathered caret update still on its way (see `:leaf_collab_cursors`)
        # is ours, not the host's: with the hook gone it would land in the
        # host's own `handle_info/2`, which has no clause for it.
        if timer = Map.get(state, :cursors_timer), do: Process.cancel_timer(timer)

        receive do
          :leaf_collab_cursors_now -> :ok
        after
          0 -> :ok
        end

        socket
        |> detach_hook(:leaf_collab, :handle_info)
        |> assign(:leaf_collab, nil)
    end
  end

  @doc "Everyone in the document, for a host that wants to list them."
  def people(socket), do: socket.assigns.leaf_collab.people

  @doc """
  Put the document back to its starting text, for everyone.

  Handles the part a host would forget: telling the other sessions. A reset
  that only changed the room left every other tab holding the old text, and
  the next reconciliation adopted it straight back — the reset undone by the
  people it was for.
  """
  def reset(socket) do
    state = socket.assigns.leaf_collab
    result = Room.reset(state.room)

    broadcast(state, {:leaf_collab_adopted, result})
    adopt_locally(socket, result)
  end

  # --------------------------------------------------------------------------
  # Messages
  # --------------------------------------------------------------------------

  defp handle_message({:leaf_operation, op}, socket) do
    %{room: room, session_id: session} = state = socket.assigns.leaf_collab
    result = Room.apply_operation(room, session, op)
    if state.debug, do: Log.operation(session, op, result)

    case result do
      %{applied: false} ->
        if state.debug, do: Log.note("refused", session: session, reason: "cannot be placed")

        # Settled even though it did not land: an edit the editor is still
        # counting is an edit every later one is placed against.
        ack(state, Map.get(op, :seq), Room.snapshot(room).revision)

        # Its next snapshot is taken as the truth. Pushing our copy at it
        # instead would be re-derived, disagree again, and refuse the next
        # keystroke too — a loop in which nothing typed survives.
        {:halt, put(socket, %{reconcile: true, diverged: true})}

      result ->
        broadcast(state, {:leaf_collab_changed, result})
        ack(state, Map.get(op, :seq), result.revision)

        if state.debug and
             Log.compare(session, op, result.document, result.revision) == :mismatch do
          send_update(Leaf, id: state.editor_id, action: :debug_snapshot)
        end

        # One call to the room for both: what the editor draws and what
        # the host is told (Leaf #26).
        people = Room.cursors(room, session)
        push_cursors(state, people)

        {:halt,
         put(socket, %{
           content: result.document,
           revision: result.revision,
           people: people,
           activity: note_activity(state, result, :you)
         })}
    end
  end

  # Somebody else's edit. Handed to the editor to apply without moving this
  # reader's caret.
  defp handle_message({:leaf_collab_changed, result}, socket) do
    state = socket.assigns.leaf_collab

    send_update(Leaf,
      id: state.editor_id,
      action: :apply_operation,
      content: result.document,
      op: %{
        at: result.entry.at,
        remove: result.entry.remove,
        insert: result.entry.insert,
        rendered: result.entry.rendered,
        revision: result.revision,
        # Whose edit, and which of theirs: a caret that person reported
        # after making it must not be moved by it a second time.
        by: Map.get(result.entry, :session),
        seq: Map.get(result.entry, :seq)
      }
    )

    push_cursors(state)

    {:halt,
     put(socket, %{
       content: result.document,
       revision: result.revision,
       activity: note_activity(state, result, :peer)
     })}
  end

  defp handle_message({:leaf_collab_adopted, result}, socket) do
    {:halt, adopt_locally(socket, result)}
  end

  defp handle_message({:leaf_awareness, %{offset: offset, focused: focused} = info}, socket) do
    state = socket.assigns.leaf_collab
    log_awareness_debug(state, offset, focused, info)
    {cursor_offset, anchor} = awareness_cursor(info, state)

    Room.put_cursor(state.room, state.session_id, cursor_offset, anchor, %{
      revision: Map.get(info, :revision),
      seq: Map.get(info, :seq),
      focused: focused,
      gap: if(focused, do: Map.get(info, :gap))
    })

    broadcast(state, :leaf_collab_cursors)

    {:halt, socket}
  end

  # Somebody's caret moved. Gathered for a moment rather than acted on at
  # once: every caret move by anyone asks every session to read the room
  # and re-render, and carets move in bursts — one arrow key held down was
  # thirty of these a second, each (Leaf #26).
  defp handle_message(:leaf_collab_cursors, socket) do
    state = socket.assigns.leaf_collab

    if Map.get(state, :cursors_due) do
      {:halt, socket}
    else
      timer = Process.send_after(self(), :leaf_collab_cursors_now, @cursor_gather_ms)
      {:halt, put(socket, %{cursors_due: true, cursors_timer: timer})}
    end
  end

  defp handle_message(:leaf_collab_cursors_now, socket) do
    state = socket.assigns.leaf_collab
    people = Room.cursors(state.room, state.session_id)
    push_cursors(state, people)
    {:halt, put(socket, %{people: people, cursors_due: false})}
  end

  # On load, and again whenever the socket comes back. Either side may have
  # moved while they were apart.
  defp handle_message({:leaf_ready, %{markdown: markdown, revision: revision}}, socket) do
    state = socket.assigns.leaf_collab
    snapshot = Room.snapshot(state.room)

    cond do
      markdown == snapshot.document ->
        {:halt, socket}

      # The same document, minus what this editor is not allowed to show.
      markdown == Leaf.strip_denied(snapshot.document, Map.get(state, :deny, [])) ->
        {:halt, socket}

      # The room went past what this editor last heard, so the room is newer.
      # Not knowing a version is not a claim to be ahead of one.
      snapshot.revision > ((is_integer(revision) && revision) || 0) ->
        {:halt, resync(socket, snapshot)}

      # This editor is holding writing the room never saw — quite possibly the
      # only copy of it.
      true ->
        result = Room.adopt(state.room, state.session_id, markdown)
        broadcast(state, {:leaf_collab_adopted, result})
        ack(state, nil, result.revision)
        {:halt, put(socket, %{content: markdown, revision: result.revision, diverged: false})}
    end
  end

  defp handle_message({:leaf_resync, _}, socket) do
    {:halt, resync(socket, Room.snapshot(socket.assigns.leaf_collab.room))}
  end

  # The snapshot the editor sends on its own. Taken as the truth when an edit
  # of its could not be placed; it carries everything typed since.
  defp handle_message({:leaf_changed, %{markdown: markdown}}, socket) do
    state = socket.assigns.leaf_collab

    if state.reconcile do
      result = Room.adopt(state.room, state.session_id, markdown)
      broadcast(state, {:leaf_collab_adopted, result})
      ack(state, nil, result.revision)

      {:halt,
       put(socket, %{
         reconcile: false,
         diverged: false,
         content: markdown,
         revision: result.revision
       })}
    else
      {:halt, put(socket, %{content: markdown})}
    end
  end

  # The store refused a flush because the document changed outside the
  # session, or a later flush finally landed. Surfaced as an assign and
  # nothing more: what to do about a conflict — re-read the file, offer a
  # merge, warn and wait — is the host's call, about the host's storage.
  defp handle_message({:leaf_conflict, %{document_id: _}}, socket) do
    {:halt, put(socket, %{conflict: true})}
  end

  defp handle_message({:leaf_conflict_cleared, %{document_id: _}}, socket) do
    {:halt, put(socket, %{conflict: false})}
  end

  defp handle_message({:leaf_debug_state, report}, socket) do
    state = socket.assigns.leaf_collab

    if state.debug do
      Room.report(state.room, state.session_id, report)

      Log.divergence(
        state.session_id,
        Map.get(report, :markdown) || "",
        Room.snapshot(state.room).document
      )

      compare_coordinates(state, report)
    end

    {:halt, socket}
  end

  defp handle_message(_message, socket), do: {:cont, socket}

  # --------------------------------------------------------------------------

  defp log_awareness_debug(%{debug: true} = state, offset, focused, info) do
    if focused, do: Log.caret(state.session_id, offset, Map.get(info, :debug))
    check_alignment(state, Map.get(info, :debug))
  end

  defp log_awareness_debug(_state, _offset, _focused, _info), do: :ok

  # `focused && offset` would store false on a blur, which is not nil and so
  # would keep drawing the caret of somebody who has left.
  # …unless the host asked for carets to be kept (`awareness:
  # [keep_on_blur: true]`): then a blurred editor's last position stays,
  # marked unfocused, for peers to draw dimmed.
  # The blurred editor says where its caret last stood in `last_offset`;
  # `offset` itself is nil on a blur, as it always was.
  defp awareness_cursor(%{offset: offset, focused: true} = info, _state) do
    {offset, Map.get(info, :anchor)}
  end

  defp awareness_cursor(info, state) do
    last = Map.get(info, :last_offset)

    if Keyword.get(state.awareness, :keep_on_blur, false) and is_integer(last) do
      {last, Map.get(info, :last_anchor) || last}
    else
      {nil, nil}
    end
  end

  @activity_limit 40

  defp note_activity(state, %{entry: entry}, whose) when is_map(entry) do
    who = if whose == :you, do: "you", else: entry.session

    Enum.take(
      [%{who: who, mine: whose == :you, what: describe(entry)} | state.activity],
      @activity_limit
    )
  end

  defp note_activity(state, _result, _whose), do: state.activity

  defp describe(%{at: at, remove: 0, insert: insert}), do: "insert #{inspect(insert)} at #{at}"
  defp describe(%{at: at, remove: remove, insert: ""}), do: "delete #{remove} at #{at}"

  defp describe(%{at: at, remove: remove, insert: insert}),
    do: "replace #{remove} at #{at} with #{inspect(insert)}"

  defp put(socket, changes) do
    assign(socket, :leaf_collab, Map.merge(socket.assigns.leaf_collab, changes))
  end

  defp broadcast(state, message) do
    # broadcast_from: we have already acted on it here, and PubSub delivers to
    # every subscriber including the sender.
    Phoenix.PubSub.broadcast_from(state.pubsub, self(), state.topic, message)
  end

  defp ack(state, seq, revision) do
    send_update(Leaf, id: state.editor_id, action: :revision, revision: revision, seq: seq)
  end

  defp push_cursors(state, cursors \\ nil) do
    send_update(Leaf,
      id: state.editor_id,
      action: :peer_cursors,
      cursors: visible_cursors(state, cursors || Room.cursors(state.room, state.session_id))
    )
  end

  # Everyone else's carets, less the blurred ones that have sat idle past
  # `idle_after`. The rest of a blurred caret's time is passed along so the
  # editor can drop it when it runs out without being told again.
  defp visible_cursors(state, cursors) do
    idle_after = Keyword.get(Map.get(state, :awareness, []), :idle_after)

    Enum.flat_map(cursors, fn cursor ->
      cond do
        Map.get(cursor, :focused, true) -> [cursor]
        not is_integer(idle_after) -> [cursor]
        cursor.idle_ms >= idle_after -> []
        true -> [Map.put(cursor, :hide_in_ms, idle_after - cursor.idle_ms)]
      end
    end)
  end

  defp awareness_options(opts) when is_list(opts), do: opts
  defp awareness_options(_), do: []

  # Replaces the document while keeping the writer's caret, which set_content
  # would drop at the top of the page.
  defp resync(socket, snapshot) do
    state = socket.assigns.leaf_collab

    send_update(Leaf,
      id: state.editor_id,
      action: :apply_operation,
      content: snapshot.document,
      op: %{
        at: 0,
        remove: 0,
        insert: "",
        rendered: nil,
        resync: true,
        revision: snapshot.revision
      }
    )

    put(socket, %{content: snapshot.document, revision: snapshot.revision, diverged: false})
  end

  defp adopt_locally(socket, result) do
    state = socket.assigns.leaf_collab
    ack(state, nil, result.revision)

    send_update(Leaf,
      id: state.editor_id,
      action: :set_content,
      content: result.document,
      mark_saved: false
    )

    put(socket, %{content: result.document, revision: result.revision, diverged: false})
  end

  # Two sessions can hold the same document and still disagree about how many
  # characters are in it. That is what misplaces a caret, and neither session
  # can see it alone.
  defp check_alignment(_state, nil), do: :ok

  defp check_alignment(state, report) do
    Room.report(state.room, state.session_id, report)

    Room.reports(state.room)
    |> Enum.reject(fn {id, _} -> id == state.session_id end)
    |> Enum.find(fn {_id, other} ->
      Map.get(other, :digest) == Map.get(report, :digest) and
        Map.get(other, :visible_digest) != Map.get(report, :visible_digest)
    end)
    |> case do
      nil ->
        :ok

      {other_id, other} ->
        Log.misaligned(state.session_id, other_id, report, other)
        send_update(Leaf, id: state.editor_id, action: :debug_snapshot)
    end
  end

  defp compare_coordinates(state, report) do
    Room.reports(state.room)
    |> Enum.reject(fn {id, other} ->
      id == state.session_id or is_nil(Map.get(other, :visible))
    end)
    |> Enum.find(fn {_id, other} -> Map.get(other, :visible) != Map.get(report, :visible) end)
    |> case do
      nil ->
        :ok

      {other_id, other} ->
        Log.coordinate_gap(
          state.session_id,
          other_id,
          Map.get(report, :visible) || "",
          Map.get(other, :visible) || ""
        )
    end
  end
end
