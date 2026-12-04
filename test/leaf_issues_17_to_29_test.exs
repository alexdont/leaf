defmodule Leaf.Issues17To29Test do
  @moduledoc """
  The server half of Leaf issues #17 to #29 (mdon, from live editing in
  PhoenixKit Publishing). The browser half is in
  test/js/issues_17_to_29_dom.test.cjs.
  """
  use ExUnit.Case, async: true

  defp html(md), do: Leaf.Markdown.markdown_to_html(md)

  alias Leaf.Collab.Room
  alias Phoenix.LiveView.Lifecycle
  alias Phoenix.LiveView.Socket

  defp room(content \\ "Hello world.") do
    name = :"issues-#{System.unique_integer([:positive])}"

    start_supervised!(
      {Room, name: name, pubsub: Leaf.TestPubSub, document_id: "t", initial_content: content},
      id: name
    )

    name
  end

  # A joined LiveView socket, with its session present in the room (join/2
  # itself only enters the room from a connected socket).
  defp joined(room, opts \\ []) do
    socket =
      Leaf.Collab.join(
        %Socket{
          assigns: %{__changed__: %{}},
          private: %{lifecycle: %Phoenix.LiveView.Lifecycle{}}
        },
        [room: room, editor_id: "e"] ++ opts
      )

    Room.join(room, socket.assigns.leaf_collab.session_id, self(), %{name: "Wren"})
    socket
  end

  defp awareness(socket, info) do
    Lifecycle.handle_info(
      {:leaf_awareness, Map.merge(%{editor_id: "e", anchor: nil, debug: nil}, info)},
      socket
    )
  end

  describe "a caret says what it was measured against (#23)" do
    test "the room keeps the revision and sequence and hands them to peers" do
      room = room()
      Room.join(room, "A", self(), %{name: "A"})
      Room.put_cursor(room, "A", 7, 7, %{revision: 4, seq: 3})

      assert [%{id: "A", offset: 7, revision: 4, seq: 3, focused: true}] = Room.cursors(room, "B")
    end

    test "put_cursor/4 still works, and such a caret says nothing about itself" do
      room = room()
      Room.join(room, "A", self(), %{name: "A"})
      Room.put_cursor(room, "A", 7)

      assert [%{id: "A", offset: 7, anchor: 7, revision: nil, seq: nil, focused: true}] =
               Room.cursors(room, "B")
    end

    test "an applied operation carries its sender's sequence number" do
      room = room()
      Room.join(room, "A", self(), %{name: "A"})

      result =
        Room.apply_operation(room, "A", %{
          at: 12,
          remove: 0,
          insert: "X",
          revision: 0,
          seq: 5,
          base_length: 12
        })

      assert result.applied != false
      assert result.entry.session == "A"
      assert result.entry.seq == 5
    end

    test "a caret on an empty line says which one" do
      room = room()
      socket = joined(room)

      assert {:halt, _} = awareness(socket, %{offset: 12, focused: true, gap: 2})
      assert [%{offset: 12, gap: 2}] = Room.cursors(room, "someone-else")

      assert {:halt, _} = awareness(socket, %{offset: 12, focused: true})
      assert [%{offset: 12, gap: nil}] = Room.cursors(room, "someone-else")
    end

    test "Leaf.Collab passes them from the editor's report to the room" do
      room = room()
      socket = joined(room)

      assert {:halt, _} = awareness(socket, %{offset: 5, focused: true, revision: 2, seq: 9})
      assert [%{offset: 5, revision: 2, seq: 9}] = Room.cursors(room, "someone-else")
    end

    test "the relayed operation names its author to the editor" do
      {:ok, socket} =
        Leaf.update(
          %{
            action: :apply_operation,
            content: "xy",
            op: %{at: 1, remove: 0, insert: "y", revision: 3, by: "A", seq: 2}
          },
          %Socket{assigns: %{__changed__: %{}, id: "e", deny: [], render_opts: %{}}}
        )

      [[_name, payload] | _] = Enum.reverse(socket.private.live_temp.push_events)
      assert payload.by == "A"
      assert payload.seq == 2
    end
  end

  describe "an empty line is part of the document (#18)" do
    test "each blank line beyond the first is an empty paragraph" do
      assert html("A\n\nB") == "<p>A</p>\n<p>B</p>"
      assert html("A\n\n\nB") == "<p>A</p>\n<p><br></p>\n<p>B</p>"
      assert html("A\n\n\n\nB") == "<p>A</p>\n<p><br></p>\n<p><br></p>\n<p>B</p>"
    end

    test "below the last line too; an ordinary file ending is not one" do
      assert html("A\n\n\n") == "<p>A</p>\n<p><br></p>"
      assert html("A\n\n\n\n") == "<p>A</p>\n<p><br></p>\n<p><br></p>"
      assert html("A\n") == "<p>A</p>"
      assert html("A\n\n") == "<p>A</p>"
    end

    test "above the first line they are not kept" do
      assert html("\n\n\nA") == "<p>A</p>"
    end

    test "between any two blocks" do
      assert html("# H\n\n\ntext") == "<h1>H</h1>\n<p><br></p>\n<p>text</p>"

      assert html("- a\n\n\n- b") ==
               "<ul>\n<li>a</li>\n</ul>\n<p><br></p>\n<ul>\n<li>b</li>\n</ul>"

      assert html("A\n\n\n| x | y |\n| - | - |\n| 1 | 2 |") =~ "<p>A</p>\n<p><br></p>\n<table>"
    end

    test "blank lines inside code are the code's own" do
      assert html("```\na\n\n\nb\n```\n\n\nafter") ==
               "<pre><code>a\n\n\nb\n</code></pre>\n<p><br></p>\n<p>after</p>"

      assert html("~~~~\na\n\n\n```\n\n\nb\n~~~~") =~ "a\n\n\n```\n\n\nb"
      assert html("    code\n\n\n    more") == "<pre><code>code\n\n\nmore\n</code></pre>"
    end

    test "the stand-in never reaches the page, and text without a gap is untouched" do
      for md <- ["A\n\n\nB", "A\n\n\n\n", "> q\n\n\n> r", "- a\n\n\n  b"] do
        refute html(md) =~ "\u{E002}"
      end

      assert Leaf.Markdown.mark_empty_lines("A\n\nB\n") == "A\n\nB\n"
    end

    test "a preserved tag's own blank lines are not the document's" do
      out =
        Leaf.Markdown.markdown_to_html("<Note>one\n\n\ntwo</Note>\n\n\nafter", %{
          preserve_tags: ["Note"]
        })

      assert out =~ ~s(data-leaf-raw="&lt;Note&gt;one\n\n\ntwo&lt;/Note&gt;")
      assert out =~ "<p><br></p>"
    end
  end

  describe "a peer's keystroke costs less (#26)" do
    defp editor_socket(assigns \\ %{}) do
      %Socket{
        assigns:
          Map.merge(
            %{
              __changed__: %{},
              id: "e",
              deny: [],
              rendered_markdown: "start",
              rendered_html: "<p>start</p>"
            },
            assigns
          )
      }
    end

    test "an ordinary remote edit does not re-send the document through the template" do
      {:ok, socket} =
        Leaf.update(
          %{
            action: :apply_operation,
            content: "starts",
            op: %{at: 5, remove: 0, insert: "s", revision: 1}
          },
          editor_socket()
        )

      # The template's copy is what LiveView diffs; left alone, nothing of
      # the document is in the patch. The editor gets the edit as an event.
      assert socket.assigns.rendered_markdown == "start"
      assert socket.assigns.rendered_html == "<p>start</p>"
      refute Map.has_key?(socket.assigns.__changed__, :rendered_html)
      assert socket.assigns.content == "starts"

      [[_name, payload] | _] = Enum.reverse(socket.private.live_temp.push_events)
      assert payload.content == "starts"
      assert payload.html =~ "starts"
    end

    test "a wholesale settle-up still moves the template's copy along" do
      {:ok, socket} =
        Leaf.update(
          %{
            action: :apply_operation,
            content: "other",
            op: %{at: 0, remove: 0, insert: "", revision: 9, resync: true}
          },
          editor_socket()
        )

      assert socket.assigns.rendered_markdown == "other"
    end

    test "decoration is skipped where there is nothing to decorate, and unchanged where there is" do
      plain = "<p>nothing here</p><p>or here</p>"
      assert Leaf.Markdown.decorate_hashtags(plain) == plain
      assert Leaf.Markdown.decorate_wiki_links(plain) == plain

      assert Leaf.Markdown.decorate_hashtags("<p>a #tag</p><p>plain</p><pre>#no</pre>") ==
               ~s(<p>a <span class="leaf-hashtag">#tag</span></p><p>plain</p><pre>#no</pre>)

      assert Leaf.Markdown.decorate_wiki_links("<p>see [[Note]]</p><p>plain [x]</p>") =~
               ~s(data-leaf-wikilink)
    end

    test "caret moves are gathered: a burst reads the room once" do
      room = room()
      socket = joined(room)

      assert {:halt, socket} = Lifecycle.handle_info(:leaf_collab_cursors, socket)
      assert socket.assigns.leaf_collab.cursors_due == true
      assert {:halt, socket} = Lifecycle.handle_info(:leaf_collab_cursors, socket)
      assert {:halt, socket} = Lifecycle.handle_info(:leaf_collab_cursors, socket)

      # One timer for the three.
      assert_receive :leaf_collab_cursors_now, 500
      refute_receive :leaf_collab_cursors_now, 120

      Room.join(room, "peer", self(), %{name: "Otter"})
      Room.put_cursor(room, "peer", 3)
      assert {:halt, socket} = Lifecycle.handle_info(:leaf_collab_cursors_now, socket)
      assert [%{id: "peer", offset: 3}] = socket.assigns.leaf_collab.people
      assert socket.assigns.leaf_collab.cursors_due == false
    end

    test "leaving takes a gathered caret update with it" do
      room = room()
      socket = joined(room)
      assert {:halt, socket} = Lifecycle.handle_info(:leaf_collab_cursors, socket)

      # With the hook detached the message would reach the host's own
      # handle_info/2, which has no clause for it.
      socket = %{socket | transport_pid: nil}
      Leaf.Collab.leave(socket)
      refute_receive :leaf_collab_cursors_now, 150
    end

    test "the send interval can be set by the host" do
      room = room()
      assert joined(room, interval: 80).assigns.leaf_collab.collaboration.interval == 80
      assert joined(room).assigns.leaf_collab.collaboration.interval == nil
    end
  end

  describe "the host edits a preserved tag with its own form (#28)" do
    import Phoenix.LiveViewTest, only: [render_component: 2]

    test "tag_edit is off by default and named on the editor when set" do
      refute render_component(Leaf, id: "e1") =~ "data-tag-edit"
      assert render_component(Leaf, id: "e2", tag_edit: :host) =~ ~s(data-tag-edit="*")

      assert render_component(Leaf, id: "e3", tag_edit: ["Video", "Image"]) =~
               ~s(data-tag-edit="video,image")
    end

    test "a tag's source is taken apart for the host" do
      assert Leaf.PreservedTags.parse_tag(
               ~s(<Video url="https://a.example/v" caption='Two words' />)
             ) ==
               %{
                 tag: "Video",
                 attrs: %{"url" => "https://a.example/v", "caption" => "Two words"},
                 attr_order: ["url", "caption"],
                 inner: nil
               }

      assert %{tag: "Note", attrs: %{"kind" => "tip"}, inner: "Body **text**"} =
               Leaf.PreservedTags.parse_tag(~s(<Note kind="tip">Body **text**</Note>))

      assert %{inner: ""} = Leaf.PreservedTags.parse_tag("<Note></Note>")
    end

    test "the double-click reaches the host as {:leaf_tag_edit, …}" do
      raw = ~s(<Video url="https://a.example/v" />)

      {:noreply, _} =
        Leaf.handle_event(
          "tag_edit",
          %{"raw" => raw, "ref" => "tag-1", "tag" => "Video"},
          %Socket{assigns: %{__changed__: %{}, id: "e", deny: []}}
        )

      assert_receive {:leaf_tag_edit,
                      %{
                        editor_id: "e",
                        tag: "Video",
                        attrs: %{"url" => "https://a.example/v"},
                        attr_order: ["url"],
                        inner: nil,
                        raw: ^raw,
                        ref: "tag-1"
                      }}
    end

    test "the host's answers go to the editor as commands" do
      for {action, markdown} <- [
            replace_tag: ~s(<Video url="b" />),
            release_tag: nil,
            edit_tag_source: nil
          ] do
        assigns = %{action: action, ref: "tag-1"}
        assigns = if markdown, do: Map.put(assigns, :markdown, markdown), else: assigns

        {:ok, socket} =
          Leaf.update(assigns, %Socket{assigns: %{__changed__: %{}, id: "e", deny: []}})

        [[name, payload] | _] = Enum.reverse(socket.private.live_temp.push_events)

        assert name == "leaf-command:e"
        assert payload.action == Atom.to_string(action)
        assert payload.ref == "tag-1"
        assert payload.markdown == markdown
      end
    end

    test "the outcome reaches the host as {:leaf_tag_replaced, …}" do
      for {sent, status} <- [
            {"applied", :applied},
            {"conflict", :conflict},
            {"unknown", :unknown},
            {"??", :unknown}
          ] do
        {:noreply, _} =
          Leaf.handle_event(
            "tag_replaced",
            %{"ref" => "tag-1", "status" => sent},
            %Socket{assigns: %{__changed__: %{}, id: "e", deny: []}}
          )

        assert_receive {:leaf_tag_replaced, %{editor_id: "e", ref: "tag-1", status: ^status}}
      end
    end

    test "the send interval and the hint text are on the page" do
      html = render_component(Leaf, id: "e4", collaboration: %{operations: true, interval: 80})
      assert html =~ ~s(data-collab-interval="80")
      refute render_component(Leaf, id: "e5") =~ "data-collab-interval"
    end
  end

  describe "a blurred person's caret can be kept (#27)" do
    test "by default a blur removes the caret, as before" do
      room = room()
      socket = joined(room)

      awareness(socket, %{offset: 5, focused: true})
      awareness(socket, %{offset: nil, focused: false, last_offset: 5, last_anchor: 5})

      assert [] = Room.cursors(room, "someone-else")
    end

    test "with keep_on_blur it stays, marked unfocused" do
      room = room()
      socket = joined(room, awareness: [keep_on_blur: true])

      assert socket.assigns.leaf_collab.collaboration.awareness == true
      awareness(socket, %{offset: 5, focused: true})
      awareness(socket, %{offset: nil, focused: false, last_offset: 5, last_anchor: 3})

      assert [%{offset: 5, anchor: 3, focused: false, idle_ms: idle}] =
               Room.cursors(room, "someone-else")

      assert is_integer(idle)
    end

    test "a blur with no position to keep still removes it" do
      room = room()
      socket = joined(room, awareness: [keep_on_blur: true])

      awareness(socket, %{offset: 5, focused: true})
      awareness(socket, %{offset: nil, focused: false})

      assert [] = Room.cursors(room, "someone-else")
    end

    test "awareness: false still turns awareness off, a list turns it on" do
      room = room()
      assert joined(room, awareness: false).assigns.leaf_collab.collaboration.awareness == false
      assert joined(room, awareness: []).assigns.leaf_collab.collaboration.awareness == true
      # Passed through as given otherwise: nil was "off" before and still is.
      assert joined(room, awareness: nil).assigns.leaf_collab.collaboration.awareness == nil
      assert joined(room).assigns.leaf_collab.collaboration.awareness == true
    end
  end

  describe "strikethrough and tables are rendered (#17)" do
    test "the toolbar's own `~~strike~~` is struck, not literal tildes" do
      assert html("one ~~two~~ three") == "<p>one <del>two</del> three</p>"
    end

    test "inside a task item too" do
      out = html("- [ ] ~~gone~~\n- [x] done")
      assert out =~ ~s(<span class="leaf-task-box" contenteditable="false"></span><del>gone</del>)
    end

    test "a single tilde is a tilde: the editor neither writes nor reads `~x~`" do
      # The extension would strike it, and the serializer would then store
      # `~~x~~` where the writer typed `~x~`.
      assert html("a ~single~ tilde") == "<p>a ~single~ tilde</p>"
      assert html("price ~5, home ~/x") == "<p>price ~5, home ~/x</p>"
      assert html("~a~ and ~~b~~") == "<p>~a~ and <del>b</del></p>"
    end

    test "tildes in code are left exactly as they are" do
      assert html("`c ~ d`") == "<p><code>c ~ d</code></p>"
      assert html("~~~\ncode ~ x\n~~~") =~ "<code>code ~ x\n</code>"
      assert html("```\na ~ b\n```") =~ "<code>a ~ b\n</code>"
    end

    test "an escaped pair stays literal" do
      assert html("x \\~\\~no\\~\\~ y") == "<p>x ~~no~~ y</p>"
    end

    test "a table is a table, with its alignment, not a paragraph of pipes" do
      out = html("| A | B |\n| :--- | :---: |\n| 1 | 2 |")
      assert out =~ "<table>"
      assert out =~ ~s(<th align="left">A</th>)
      assert out =~ ~s(<th align="center">B</th>)
      assert out =~ "<td align=\"left\">1</td>"
      refute out =~ "| A |"
    end

    test "a bare URL stays text: as a link it would be stored as `[url](url)`" do
      assert html("see https://example.com now") == "<p>see https://example.com now</p>"
    end

    test "a tilde is a tilde wherever it stands" do
      # Each of these gained a backslash when lone tildes were escaped for
      # the renderer: markdown only reads an escape in running text.
      assert html("<https://x.com/~user>") ==
               ~s(<p><a href="https://x.com/~user">https://x.com/~user</a></p>)

      assert html(~s|[a](/~u) <a href="https://x.com/~user">t</a>|) ==
               ~s|<p><a href="/~u">a</a> <a href="https://x.com/~user">t</a></p>|

      assert html(~s(<img src="/~u/a.png">)) =~ ~s(src="/~u/a.png")
      assert html(~s(<span title="~5 min">x</span>)) =~ ~s(title="~5 min")
      assert html("<pre>a ~ b</pre>") == "<pre>a ~ b</pre>"
      assert html("``a ~ b``") == "<p><code>a ~ b</code></p>"
      assert html("para\n\n    ls ~ x") =~ "<code>ls ~ x\n</code>"
      assert html("````\n```\na ~ b\n````") =~ "a ~ b"
      assert html("`a\n~ b`") == "<p><code>a ~ b</code></p>"
    end

    test "the stand-in for a lone tilde never reaches the page" do
      for md <- ["a ~ b", "<https://x.com/~u>", "`~`", "~", "~a~ ~~b~~ ~"] do
        out = html(md)
        refute out =~ "\u{E000}"
        refute out =~ "%EE%80%80"
      end

      assert Leaf.Markdown.hide_lone_tildes("plain *text*") == "plain *text*"
      assert Leaf.Markdown.hide_lone_tildes("~~kept~~ \\~ too") == "~~kept~~ \\~ too"
    end

    test "a table that would lose text is not drawn as one" do
      # GFM drops the cells a row has beyond its header's. As a paragraph of
      # pipes the text is all there, as it always was.
      out = html("Pros | Cons\n-- | --\nfast | fragile | see note 3")
      refute out =~ "<table"
      assert out =~ "see note 3"

      # A pipe inside inline code splits the cell and pushes the rest out.
      out = html("| a | b |\n| --- | --- |\n| `p|q` | z |")
      refute out =~ "<table"
      assert out =~ "<code>p|q</code>"
      assert out =~ "z"

      # Written the way the editor writes it, it is a table with everything in.
      out = html("| a | b |\n| --- | --- |\n| `p\\|q` | ~~z~~ **y** |")
      assert out =~ "<table"
      assert out =~ "<code>p|q</code>"
      assert out =~ "<del>z</del> <strong>y</strong>"
    end

    test "a preserved tag's preview is rendered the same way" do
      out =
        Leaf.Markdown.markdown_to_html("<Note>~~old~~ new</Note>", %{
          preserve_tags: ["Note"],
          tag_previews: %{"Note" => :frame}
        })

      refute out =~ "~~old~~</"
    end
  end
end
