defmodule Leaf.Issues10To16Test do
  @moduledoc """
  The server half of Leaf issues #12 (writing appearance), #13 (footnotes),
  #15 (bookmarks) and #16 (reference-style links). The browser half is in
  test/js; #10's `mark_saved` content is in host_integration_test.exs.
  """
  use ExUnit.Case, async: true

  import Phoenix.LiveViewTest

  alias Phoenix.LiveView.Socket

  defp html(md), do: Leaf.Markdown.markdown_to_html(md)

  defp socket(assigns \\ []) do
    %Socket{
      assigns: Map.merge(%{__changed__: %{}, id: "editor-1", deny: []}, Map.new(assigns))
    }
  end

  defp last_command(%Socket{} = socket) do
    [[_name, payload] | _] = Enum.reverse(socket.private.live_temp.push_events)
    payload
  end

  describe "footnotes (#13)" do
    test "a reference and its definition carry their source" do
      out = html("A press.[^source]\n\n[^source]: The ledger.")

      assert out =~
               ~s(<sup class="leaf-footnote-ref" contenteditable="false" data-leaf-md="[^source]">source</sup>)

      assert out =~
               ~s(<p><span class="leaf-footnote-def" contenteditable="false" data-leaf-md="[^source]:">source</span> The ledger.</p>)
    end

    test "an escaped marker and one in code stay text" do
      out = html("Literal \\[^x] and `[^y]`.\n\n```\n[^z]: code\n```")

      refute out =~ "data-leaf-md"
      assert out =~ "Literal [^x]"
      assert out =~ "<code>[^y]</code>"
      assert out =~ "[^z]: code"
    end
  end

  describe "reference-style links (#16)" do
    @doc_md """
    See the [source][press], [press] and [it][].

    [press]: https://example.com/press "Press page"
    [it]: <https://example.com/a b>
    """

    test "each form is a link that remembers its label and form" do
      out = html(@doc_md)

      assert out =~
               ~s(<a href="https://example.com/press" title="Press page" data-leaf-ref="press" data-leaf-ref-form="full" data-leaf-ref-href="https://example.com/press">source</a>)

      assert out =~ ~s(data-leaf-ref="press" data-leaf-ref-form="shortcut")
      assert out =~ ~s(data-leaf-ref="it" data-leaf-ref-form="collapsed")
      assert out =~ ~s(href="https://example.com/a%20b")
      refute out =~ "LEAFREF"
    end

    test "the definitions stay in the document as chips" do
      out = html(@doc_md)

      assert out =~
               ~s(<span class="leaf-link-def" contenteditable="false" data-leaf-md="[press]: https://example.com/press &quot;Press page&quot;">)

      assert out =~ ~s(data-leaf-md="[it]: &lt;https://example.com/a b&gt;")
    end

    test "an image still resolves its definition" do
      assert html("![alt][press]\n\n[press]: https://example.com/p.png") =~
               ~s(<img src="https://example.com/p.png" alt="alt")
    end

    test "an undefined label, task boxes and callouts are left alone" do
      out = html("[x][nowhere] and [nothing]\n\n- [ ] task\n\n> [!NOTE]\n> hi")

      refute out =~ "data-leaf-ref"
      assert out =~ "leaf-task"
      assert out =~ "leaf-callout"
    end

    test "a document without brackets is untouched" do
      assert Leaf.References.protect("plain *text*") == {"plain *text*", %{}}
    end
  end

  describe "appearance (#12)" do
    test "usable values become CSS, the rest are dropped" do
      assert Leaf.Appearance.normalize(%{
               font_family: :serif,
               font_size: 18,
               line_height: 1.7,
               column_width: "68ch"
             }) == %{
               "font_family" => ~s(ui-serif, Georgia, Cambria, "Times New Roman", Times, serif),
               "font_size" => "18px",
               "line_height" => "1.7",
               "column_width" => "68ch"
             }

      assert Leaf.Appearance.normalize(%{
               "font_family" => "Inter; color: red",
               font_size: "big",
               line_height: -1,
               column_width: "url(x)",
               other: 1
             }) == %{}

      assert Leaf.Appearance.normalize(nil) == %{}

      assert Leaf.Appearance.normalize(%{font_family: "Georgia, serif"}) == %{
               "font_family" => "Georgia, serif"
             }
    end

    test "the editor carries it for the hook" do
      html = render_component(Leaf, id: "e", appearance: %{font_size: 20})
      assert html =~ ~s(data-appearance="{&quot;font_size&quot;:&quot;20px&quot;}")
      assert render_component(Leaf, id: "e") =~ ~s(data-appearance="{}")
    end
  end

  describe "bookmarks (#15)" do
    test "a toolbar action reports the bookmark and its markdown" do
      Leaf.handle_event(
        "toolbar_action",
        %{"id" => "proofread", "text" => "two", "markdown" => "**two**", "bookmark" => "bm-1"},
        socket()
      )

      assert_received {:leaf_toolbar_action,
                       %{
                         id: "proofread",
                         selection: %{text: "two", markdown: "**two**", bookmark: "bm-1"}
                       }}
    end

    test "apply and discard are pushed to the client" do
      {:ok, s} =
        Leaf.update(%{action: :apply_bookmark, bookmark: "bm-1", markdown: "new"}, socket())

      assert last_command(s) == %{action: "apply_bookmark", bookmark: "bm-1", markdown: "new"}

      {:ok, s} = Leaf.update(%{action: :discard_bookmark, bookmark: "bm-1"}, socket())
      assert last_command(s) == %{action: "discard_bookmark", bookmark: "bm-1"}
    end

    test "the spliced document is drawn like a loaded one" do
      assert {:reply, %{html: html}, _} =
               Leaf.handle_event("bookmark_render", %{"markdown" => "A **b**[^1]"}, socket())

      assert html =~ "<strong>b</strong>"
      assert html =~ "leaf-footnote-ref"
    end

    test "the outcome reaches the host" do
      for {sent, status} <- [
            {"applied", :applied},
            {"conflict", :conflict},
            {"unsupported", :unsupported},
            {"whatever", :unknown}
          ] do
        Leaf.handle_event("bookmark_result", %{"bookmark" => "bm-1", "status" => sent}, socket())

        assert_received {:leaf_bookmark,
                         %{editor_id: "editor-1", bookmark: "bm-1", status: ^status}}
      end
    end
  end
end
