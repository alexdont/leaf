defmodule LeafTest do
  use ExUnit.Case
  import Phoenix.LiveViewTest

  alias Phoenix.LiveView.Socket

  test "module can be loaded" do
    assert Code.ensure_loaded?(Leaf)
  end

  test "leaf_editor component renders basic markup" do
    rendered =
      render_component(&Leaf.leaf_editor/1,
        id: "editor-1",
        content: "",
        mode: :visual
      )

    assert rendered =~ "phx-hook=\"Leaf\""
    assert rendered =~ "data-editor-id=\"editor-1\""
  end

  # Regression for 0.2.24: the :class attr default (added in 0.2.23) was only
  # filled in for function-component calls (<.leaf_editor />). The matching
  # mount/1 assign_new was missed, so <.live_component module={Leaf}> callers
  # who omitted class= crashed with `KeyError: key :class not found` on first
  # render. Rendering the component directly exercises the mount/1 -> update/2
  # -> render/1 path that live_component uses.
  test "renders via live_component path with no attrs beyond :id" do
    html = render_component(Leaf, id: "t")

    assert html =~ ~s(id="t")
    assert html =~ "min-w-0"
  end

  test "content_changed strips denied links and images" do
    socket = base_socket(deny: [:links, :images])

    html = ~s(<p>See <a href="https://example.com">docs</a> <img src="/x.png" alt="x"></p>)
    markdown = "See [docs](https://example.com) ![x](/x.png)"

    assert {:noreply, new_socket} =
             Leaf.handle_event(
               "content_changed",
               %{"markdown" => markdown, "html" => html},
               socket
             )

    assert_received {:leaf_changed,
                     %{editor_id: "editor-1", markdown: pushed_md, html: pushed_html}}

    refute pushed_md =~ "[docs](https://example.com)"
    refute pushed_md =~ "![x](/x.png)"
    refute pushed_html =~ ~r/<a\b/i
    refute pushed_html =~ ~r/<img\b/i

    assert new_socket.assigns.content == pushed_md
    assert new_socket.assigns.visual_html == pushed_html
  end

  test "markdown_content_changed sanitizes denied markdown and generated html" do
    socket = base_socket(deny: [:links, :images])
    markdown = "Visit [docs](https://example.com) and ![x](/x.png)"

    assert {:noreply, new_socket} =
             Leaf.handle_event("markdown_content_changed", %{"content" => markdown}, socket)

    assert_received {:leaf_changed, %{markdown: pushed_md, html: pushed_html}}
    refute pushed_md =~ "[docs](https://example.com)"
    refute pushed_md =~ "![x](/x.png)"
    refute pushed_html =~ ~r/<a\b/i
    refute pushed_html =~ ~r/<img\b/i
    assert new_socket.assigns.content == pushed_md
  end

  test "html_content_changed sanitizes denied html" do
    socket = base_socket(deny: [:links, :images], content: "safe")
    html = ~s(<p><a href="https://example.com">docs</a><img src="/x.png" alt="x"></p>)

    assert {:noreply, new_socket} =
             Leaf.handle_event("html_content_changed", %{"content" => html}, socket)

    assert_received {:leaf_changed, %{markdown: "safe", html: pushed_html}}
    refute pushed_html =~ ~r/<a\b/i
    refute pushed_html =~ ~r/<img\b/i
    assert new_socket.assigns.visual_html == pushed_html
  end

  test "set_content sanitizes markdown before assigning content" do
    socket = base_socket(deny: [:links, :images])
    content = "See [docs](https://example.com) ![x](/x.png)"

    assert {:ok, new_socket} =
             Leaf.update(%{action: :set_content, content: content}, socket)

    refute new_socket.assigns.content =~ "[docs](https://example.com)"
    refute new_socket.assigns.content =~ "![x](/x.png)"
  end

  test "set_content keeps image markdown when only links are denied" do
    socket = base_socket(deny: [:links])
    content = "See [docs](https://example.com) ![x](/x.png)"

    assert {:ok, new_socket} =
             Leaf.update(%{action: :set_content, content: content}, socket)

    refute new_socket.assigns.content =~ "[docs](https://example.com)"
    assert new_socket.assigns.content =~ "![x](/x.png)"
  end

  describe "apply_operation" do
    test "pushes the new document, its html, and the splice that produced it" do
      socket = base_socket(content: "hello")

      assert {:ok, new_socket} =
               Leaf.update(
                 %{
                   action: :apply_operation,
                   content: "hello there",
                   op: %{at: 5, remove: 0, insert: " there"}
                 },
                 socket
               )

      assert [["leaf-remote-operation:editor-1", payload]] =
               new_socket.private.live_temp.push_events

      # The client needs all three: the html because markdown->html only
      # happens here, and the splice because that is what tells it where the
      # caret should end up.
      assert payload.content == "hello there"
      assert payload.html =~ "hello there"
      assert %{at: 5, remove: 0, insert: " there"} = payload

      assert new_socket.assigns.content == "hello there"
    end

    test "carries the rendered splice through to the client" do
      socket = base_socket(content: "hello")

      assert {:ok, new_socket} =
               Leaf.update(
                 %{
                   action: :apply_operation,
                   content: "hello!",
                   op: %{
                     at: 5,
                     remove: 0,
                     insert: "!",
                     rendered: %{at: 5, remove: 0, insert: "!"}
                   }
                 },
                 socket
               )

      assert [["leaf-remote-operation:editor-1", payload]] =
               new_socket.private.live_temp.push_events

      assert payload.rendered == %{at: 5, remove: 0, insert: "!"}
    end

    test "an operation without a rendered splice is still applied" do
      socket = base_socket(content: "hello")

      assert {:ok, new_socket} =
               Leaf.update(
                 %{
                   action: :apply_operation,
                   content: "hello!",
                   op: %{at: 5, remove: 0, insert: "!"}
                 },
                 socket
               )

      assert [["leaf-remote-operation:editor-1", payload]] =
               new_socket.private.live_temp.push_events

      assert payload.rendered == nil
    end

    test "tells the editor which version the document is now at" do
      socket = base_socket(content: "hello")

      assert {:ok, new_socket} =
               Leaf.update(
                 %{
                   action: :apply_operation,
                   content: "hello!",
                   op: %{at: 5, remove: 0, insert: "!", revision: 7}
                 },
                 socket
               )

      assert [["leaf-remote-operation:editor-1", payload]] =
               new_socket.private.live_temp.push_events

      # Without this a peer's next edit says it was written against a version
      # it has already moved past, and the host rebases it over changes it has
      # in fact already accounted for.
      assert payload.revision == 7
      assert new_socket.assigns.collab_revision == 7
    end

    test "sanitizes the incoming document the same way set_content does" do
      socket = base_socket(deny: [:links, :images])

      assert {:ok, new_socket} =
               Leaf.update(
                 %{
                   action: :apply_operation,
                   content: "See [docs](https://example.com) ![x](/x.png)",
                   op: %{at: 0, remove: 0, insert: "See "}
                 },
                 socket
               )

      refute new_socket.assigns.content =~ "[docs](https://example.com)"
      refute new_socket.assigns.visual_html =~ ~r/<a\b/i
    end
  end

  test "deny flags are exposed for toolbar actions" do
    rendered =
      render_component(&Leaf.leaf_editor/1,
        id: "editor-1",
        content: "",
        mode: :visual,
        preset: :advanced,
        toolbar: [:image, :video],
        deny: [:links, :images, :video]
      )

    assert rendered =~ ~s(data-deny-links="true")
    assert rendered =~ ~s(data-deny-images="true")
    assert rendered =~ ~s(data-deny-video="true")
    refute rendered =~ ~s(data-toolbar-action="link")
    refute rendered =~ ~s(data-toolbar-action="insert-image")
    refute rendered =~ ~s(data-toolbar-action="insert-video")
  end

  test "deny mode flags are exposed to the client" do
    rendered =
      render_component(&Leaf.leaf_editor/1,
        id: "editor-1",
        content: "",
        mode: :visual,
        deny: [:markdown_mode, :html_mode]
      )

    assert rendered =~ ~s(data-deny-markdown-mode="true")
    assert rendered =~ ~s(data-deny-html-mode="true")
  end

  # Defensive path only — a denied mode has no tab to click, so the client
  # cannot normally report one. The fallback is the first *allowed* mode
  # rather than a hardcoded :visual, which stopped being a safe default
  # once :visual itself became deniable.
  test "mode_changed falls back to the first allowed mode when the requested one is denied" do
    socket = base_socket(deny: [:html_mode], mode: :visual)

    assert {:noreply, new_socket} =
             Leaf.handle_event("mode_changed", %{"mode" => "html", "content" => "x"}, socket)

    assert_received {:leaf_mode_changed, %{mode: :hybrid}}
    assert new_socket.assigns.mode == :hybrid
  end

  # A freshly loaded editor has no idea which version it is looking at. Sending
  # zero claims to have been written against the beginning of time, and a host
  # that keeps versions rebases such an edit over everything that ever
  # happened — far enough to point outside the document.
  test "the editor is told which version it is starting from" do
    rendered =
      render_component(&Leaf.leaf_editor/1,
        id: "editor-1",
        content: "",
        collaboration: %{operations: true, revision: 92}
      )

    assert rendered =~ ~s(data-collab-revision="92")
  end

  test "no revision is rendered when the host does not keep them" do
    rendered =
      render_component(&Leaf.leaf_editor/1,
        id: "editor-1",
        content: "",
        collaboration: %{operations: true}
      )

    refute rendered =~ "data-collab-revision="
  end

  test "the operation event forwards the rendered splice to the host" do
    socket = base_socket([])

    assert {:noreply, _} =
             Leaf.handle_event(
               "operation",
               %{
                 "at" => 3,
                 "remove" => 1,
                 "insert" => "z",
                 "rendered" => %{"at" => 3, "remove" => 1, "insert" => "z"}
               },
               socket
             )

    assert_received {:leaf_operation, %{rendered: %{at: 3, remove: 1, insert: "z"}}}
  end

  test "an operation without a rendered splice reaches the host as nil" do
    socket = base_socket([])

    assert {:noreply, _} =
             Leaf.handle_event("operation", %{"at" => 3, "remove" => 1, "insert" => "z"}, socket)

    assert_received {:leaf_operation, %{rendered: nil}}
  end

  describe "inline suggestions" do
    test "no suggestion markup when the host configures none" do
      rendered = render_component(&Leaf.leaf_editor/1, id: "editor-1", content: "")

      refute rendered =~ "data-leaf-suggestions"
      refute rendered =~ "data-leaf-suggest"
    end

    test "trigger config renders with defaults filled in" do
      rendered =
        render_component(&Leaf.leaf_editor/1,
          id: "editor-1",
          content: "",
          suggestions: [%{trigger: "#", label: "Tags", allow_create: true}]
        )

      assert rendered =~ "data-leaf-suggestions"
      assert rendered =~ ~s(data-trigger="#")
      assert rendered =~ ~s(data-label="Tags")
      assert rendered =~ ~s(data-allow-create="true")
      assert rendered =~ ~s(data-boundary="word_start")
      assert rendered =~ ~s(data-min-chars="0")
      assert rendered =~ ~s(data-debounce="150")
      assert rendered =~ ~s(data-max-results="10")
      assert rendered =~ ~s(data-exclude="code,link")
    end

    test "token/first_char accept a Regex or a raw character class" do
      rendered =
        render_component(&Leaf.leaf_editor/1,
          id: "editor-1",
          content: "",
          suggestions: [%{trigger: "@", token: ~r/[a-z0-9_]/u, first_char: "[a-z]"}]
        )

      assert rendered =~ ~s(data-token="[a-z0-9_]")
      assert rendered =~ ~s(data-first-char="[a-z]")
    end

    test "string keys work and entries without a trigger are dropped" do
      rendered =
        render_component(&Leaf.leaf_editor/1,
          id: "editor-1",
          content: "",
          suggestions: [%{"trigger" => "/", "label" => "Components"}, %{label: "nope"}]
        )

      assert rendered =~ ~s(data-trigger="/")
      assert rendered =~ ~s(data-label="Components")
      refute rendered =~ ~s(data-label="nope")
    end

    test "multiple triggers survive normalization in order" do
      configs = Leaf.normalized_suggestions([%{trigger: "#"}, %{trigger: "@"}])

      assert Enum.map(configs, & &1.trigger) == ["#", "@"]
    end

    test "an explicit empty insert_suffix is kept, a missing one defaults to a space" do
      assert [%{insert_suffix: ""}] =
               Leaf.normalized_suggestions([%{trigger: "#", insert_suffix: ""}])

      assert [%{insert_suffix: " "}] = Leaf.normalized_suggestions([%{trigger: "#"}])
    end

    test "suggest event forwards trigger, query and seq to the host" do
      socket = base_socket([])

      assert {:noreply, _socket} =
               Leaf.handle_event(
                 "suggest",
                 %{"trigger" => "#", "query" => "eli", "seq" => 7},
                 socket
               )

      assert_received {:leaf_suggest,
                       %{editor_id: "editor-1", trigger: "#", query: "eli", seq: 7}}
    end

    test ":suggestions reply echoes the request and normalizes results" do
      socket = base_socket([])

      assert {:ok, new_socket} =
               Leaf.update(
                 %{
                   action: :suggestions,
                   trigger: "#",
                   query: "eli",
                   seq: 7,
                   results: [
                     %{value: "elixir", label: "#elixir", sublabel: "12 posts"},
                     "phoenix",
                     %{"label" => "erlang", "icon" => "hero-hashtag"},
                     %{sublabel: "no value at all"}
                   ]
                 },
                 socket
               )

      assert [["leaf-suggestions:editor-1", payload]] =
               new_socket.private.live_temp.push_events

      assert %{trigger: "#", query: "eli", seq: 7} = payload

      assert payload.results == [
               %{value: "elixir", label: "#elixir", sublabel: "12 posts", icon: ""},
               %{value: "phoenix", label: "phoenix", sublabel: "", icon: ""},
               %{value: "erlang", label: "erlang", sublabel: "", icon: "hero-hashtag"}
             ]
    end
  end

  describe "a parent that re-renders" do
    test "passing the original content again does not overwrite what the editor holds" do
      {:ok, socket} = Leaf.mount(%Socket{assigns: %{__changed__: %{}}})
      {:ok, socket} = Leaf.update(%{id: "editor-1", content: "original"}, socket)
      assert socket.assigns.content == "original"

      {:noreply, socket} =
        Leaf.handle_event(
          "content_changed",
          %{"markdown" => "typed since", "html" => "<p>typed since</p>"},
          socket
        )

      {:ok, socket} = Leaf.update(%{id: "editor-1", content: "original"}, socket)
      assert socket.assigns.content == "typed since"

      {:ok, socket} = Leaf.update(%{id: "editor-1", content: "a new document"}, socket)
      assert socket.assigns.content == "a new document"
    end

    # Another record opened under the same `id` (a patch to `?doc=2`): the
    # browser part is `phx-update="ignore"`, so unless it is told, it keeps
    # the old document and sends it back with the next keystroke.
    defp mounted(content) do
      {:ok, socket} = Leaf.mount(%Socket{assigns: %{__changed__: %{}}})
      {:ok, socket} = Leaf.update(%{id: "editor-1", content: content}, socket)
      %{socket | private: Map.put(socket.private, :live_temp, %{})}
    end

    defp typed(socket, text) do
      {:noreply, socket} =
        Leaf.handle_event(
          "content_changed",
          %{"markdown" => text, "html" => "<p>#{text}</p>"},
          socket
        )

      socket
    end

    defp pushed(socket), do: get_in(socket.private, [:live_temp, :push_events]) || []

    defp mounted(content, key) do
      {:ok, socket} = Leaf.mount(%Socket{assigns: %{__changed__: %{}}})
      {:ok, socket} = Leaf.update(%{id: "editor-1", content: content, document_key: key}, socket)
      %{socket | private: Map.put(socket.private, :live_temp, %{})}
    end

    test "mounting pushes nothing" do
      assert pushed(mounted("doc 1")) == []
      assert pushed(mounted("doc 1", 1)) == []
    end

    test "another record (a changed document_key) reaches the browser" do
      {:ok, socket} =
        Leaf.update(%{id: "editor-1", content: "doc 2", document_key: 2}, mounted("doc 1", 1))

      assert [
               [
                 "leaf-command:editor-1",
                 %{action: "set_content", content: "doc 2", mark_saved: true}
               ]
             ] = pushed(socket)

      assert socket.assigns.content == "doc 2"
      assert socket.assigns.rendered_markdown == "doc 2"
    end

    test "a new key replaces even when the two records' texts are the same" do
      {:ok, socket} =
        Leaf.update(%{id: "editor-1", content: "same", document_key: 2}, mounted("same", 1))

      assert [["leaf-command:editor-1", %{action: "set_content", content: "same"}]] =
               pushed(socket)
    end

    test "a changed content under the same key changes nothing in the browser" do
      # Comments: a mention token rewritten by the host, handed back while
      # the writer types. Replacing it rebuilt the editor under the caret.
      socket = "doc 1" |> mounted(1) |> typed("Hi @\\[user:1|Ada] and")

      {:ok, socket} =
        Leaf.update(
          %{id: "editor-1", content: "Hi @[user:1|Ada] and", document_key: 1},
          socket
        )

      assert pushed(socket) == []

      # Without a key at all, as before 0.18.1.
      socket = "doc 1" |> mounted() |> typed("typed")
      {:ok, socket} = Leaf.update(%{id: "editor-1", content: "a rewritten text"}, socket)
      assert pushed(socket) == []
    end

    test "a host's own set_content keeps its mark_saved: false (no replacement first)" do
      # Publishing restores a text it has not saved: it assigns `content` and
      # sends set_content with mark_saved: false. The text must stay unsaved.
      socket = "doc 1" |> mounted(1) |> typed("doc 1 edited")
      {:ok, socket} = Leaf.update(%{id: "editor-1", content: "restored", document_key: 1}, socket)

      {:ok, socket} =
        Leaf.update(
          %{id: "editor-1", action: :set_content, content: "restored", mark_saved: false},
          socket
        )

      assert [["leaf-command:editor-1", %{action: "set_content", mark_saved: false}]] =
               pushed(socket)
    end

    test "the editor's own text handed back is not taken back" do
      socket = "doc 1" |> mounted() |> typed("saved") |> typed("saved, then typed on")
      {:ok, socket} = Leaf.update(%{id: "editor-1", content: "saved"}, socket)

      assert pushed(socket) == []
      assert socket.assigns.content == "saved, then typed on"
    end

    test "going back to the record open a moment ago replaces again" do
      socket = "doc 1" |> mounted(1) |> typed("doc 1 edited")
      {:ok, socket} = Leaf.update(%{id: "editor-1", content: "doc 2", document_key: 2}, socket)
      socket = %{socket | private: Map.put(socket.private, :live_temp, %{})}

      {:ok, socket} =
        Leaf.update(%{id: "editor-1", content: "doc 1 edited", document_key: 1}, socket)

      assert [["leaf-command:editor-1", %{action: "set_content", content: "doc 1 edited"}]] =
               pushed(socket)
    end

    test "the markup the hook reads at mount does not follow every edit" do
      {:ok, socket} = Leaf.mount(%Socket{assigns: %{__changed__: %{}}})
      {:ok, socket} = Leaf.update(%{id: "editor-1", content: "original"}, socket)

      {:noreply, socket} =
        Leaf.handle_event(
          "content_changed",
          %{"markdown" => "edited", "html" => "<p>edited</p>"},
          socket
        )

      assert socket.assigns.initial_markdown == "original"
    end
  end

  describe "a client that is not ours" do
    test "mode_changed with a mode that is not one of the four is ignored" do
      socket = base_socket(mode: :visual)

      for mode <- ["zzz", "ok", "nil", ""] do
        assert {:noreply, ^socket} = Leaf.handle_event("mode_changed", %{"mode" => mode}, socket)
      end

      refute_received {:leaf_mode_changed, _}
    end

    test "mode_changed sanitizes the content it carries" do
      socket = base_socket(deny: [:links])

      assert {:noreply, socket} =
               Leaf.handle_event(
                 "mode_changed",
                 %{"mode" => "markdown", "content" => "see [docs](https://example.com)"},
                 socket
               )

      assert socket.assigns.mode == :markdown
      refute socket.assigns.content =~ "https://example.com"
    end

    test "insert_request with an unknown type is ignored" do
      socket = base_socket([])

      for type <- ["nil", "zzz", "Elixir.File"] do
        assert {:noreply, ^socket} =
                 Leaf.handle_event("insert_request", %{"type" => type}, socket)
      end

      refute_received {:leaf_insert_request, _}

      assert {:noreply, ^socket} =
               Leaf.handle_event("insert_request", %{"type" => "video"}, socket)

      assert_received {:leaf_insert_request, %{type: :video}}
    end
  end

  defp base_socket(opts) do
    %Socket{
      assigns: %{
        __changed__: %{},
        id: "editor-1",
        mode: Keyword.get(opts, :mode, :visual),
        content: Keyword.get(opts, :content, ""),
        visual_html: Keyword.get(opts, :visual_html, ""),
        deny: Keyword.get(opts, :deny, [])
      }
    }
  end
end
