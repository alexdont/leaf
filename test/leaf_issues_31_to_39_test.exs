defmodule Leaf.Issues31To39Test do
  @moduledoc """
  The server half of Leaf issues #31 to #39 (mdon, found on 0.14.1 in
  PhoenixKit Publishing). The browser half is in
  test/js/issues_31_to_39_dom.test.cjs.
  """
  use ExUnit.Case, async: true

  import Phoenix.LiveViewTest, only: [render_component: 2]

  alias Leaf.Collab.Room
  alias Phoenix.LiveView.Socket

  defp html(md, opts \\ %{}), do: Leaf.Markdown.markdown_to_html(md, opts)

  describe "#35: a table carries the lines it was written as" do
    test "a compact table" do
      assert html("| a | b |\n|---|---|\n| 1 | 2 |") =~
               ~s(<table data-leaf-src="| a | b |&#10;|---|---|&#10;| 1 | 2 |">)
    end

    test "each of several tables, its own" do
      out = html("x\n\n|a|b|\n|:--|--:|\n|1|2|\n\ny\n\n| c |\n| --- |\n| d |")

      assert out =~ ~s(<table data-leaf-src="|a|b|&#10;|:--|--:|&#10;|1|2|">)
      assert out =~ ~s(<table data-leaf-src="| c |&#10;| --- |&#10;| d |">)
    end

    test "table lines inside a code block are not a table" do
      out = html("```\n| a | b |\n|---|---|\n```\n\n| c | d |\n|---|---|\n| 1 | 2 |")

      assert out =~ ~s(<table data-leaf-src="| c | d |&#10;|---|---|&#10;| 1 | 2 |">)
      assert length(String.split(out, "data-leaf-src")) == 2
    end

    test "the source is escaped as an attribute" do
      out = html(~s(| a "q" | b<c |\n|---|---|\n| 1 & 2 | 3 |))

      assert out =~ "&quot;q&quot;"
      assert out =~ "b&lt;c"
      assert out =~ "1 &amp; 2"
    end

    test "a table the scan does not find one for one is left alone" do
      out = html("> | a | b |\n> |---|---|\n> | 1 | 2 |")

      assert out =~ "<table>"
      refute out =~ "data-leaf-src"
    end

    test "hashtags in a table are not decorated inside the attribute" do
      out = html("| #one | b |\n|---|---|\n| 1 | 2 |", %{hashtags: true})

      assert out =~ ~s(data-leaf-src="| #one | b |&#10;)
    end

    test "a document without tables is untouched" do
      assert Leaf.Markdown.keep_table_sources("<p>a | b</p>", "a | b") == "<p>a | b</p>"
    end
  end

  describe "#35: an empty quote has a line in it" do
    test "a bare quote" do
      assert html(">") == "<blockquote><p><br></p></blockquote>"
    end

    test "an empty callout" do
      assert html("> [!NOTE]") =~ ~s(Note</p><p><br></p></blockquote>)
    end

    test "a quote with text is as it was" do
      assert html("> quote") == "<blockquote><p>quote</p></blockquote>"
    end
  end

  describe "#39: a button tag shows its own look" do
    defp button(raw) do
      Leaf.PreservedTags.preserved_chip(raw, :block, %{tag_previews: %{"cta" => :button}})
    end

    test "style and size become classes and are named on the meta line" do
      out = button(~s(<CTA style="outline" size="lg" href="/signup">Join</CTA>))

      assert out =~
               ~s(<span class="leaf-kind-button leaf-kind-button--outline leaf-kind-button--size-lg">Join</span>)

      assert out =~ ~s(<span class="leaf-kind-meta">→ /signup · outline · lg</span>)
    end

    test "variant is read like style" do
      assert button(~s(<CTA variant="link">Read</CTA>)) =~ "leaf-kind-button--link"
    end

    test "a button with no look named is the plain pill" do
      out = button(~s(<CTA href="/signup">Join us</CTA>))

      assert out =~ ~s(<span class="leaf-kind-button">Join us</span>)
      assert out =~ ~s(<span class="leaf-kind-meta">→ /signup</span>)
    end

    test "a style that is not a name (css) adds no class" do
      out = button(~s(<CTA style="color: red; x" href="/a">Go</CTA>))

      assert out =~ ~s(<span class="leaf-kind-button">Go</span>)
      refute out =~ "leaf-kind-button--"
    end

    test "the looks have rules in the stylesheet" do
      raw =
        render_component(Leaf,
          id: "e",
          content: ~s|<CTA>Go</CTA>|,
          preserve_tags: ["CTA"],
          tag_previews: %{"CTA" => :button}
        )

      [css] = Regex.run(~r|<style.*?</style>|s, raw)

      for look <- ~w(secondary accent outline soft ghost link banner size-sm size-lg) do
        assert css =~ ".leaf-kind-button--#{look}"
      end
    end
  end

  describe "#38: leaving a room" do
    test "tells our own editor to drop the other people's carets" do
      name = :"issues-#{System.unique_integer([:positive])}"

      start_supervised!(
        {Room, name: name, pubsub: Leaf.TestPubSub, document_id: "t", initial_content: "Hi"},
        id: name
      )

      socket =
        Leaf.Collab.join(
          %Socket{
            transport_pid: self(),
            assigns: %{__changed__: %{}},
            private: %{lifecycle: %Phoenix.LiveView.Lifecycle{}}
          },
          room: name,
          editor_id: "e"
        )

      left = Leaf.Collab.leave(socket)
      assert left.assigns.leaf_collab == nil

      assert_receive {:phoenix, :send_update, update}
      assert inspect(update) =~ "Leaf"
      assert inspect(update) =~ "peer_cursors"
      assert inspect(update) =~ "cursors: []"
    end
  end
end
