defmodule Leaf.EmailPresetTest do
  # `preset={:email}`: a trimmed editor for email templates, and
  # `Leaf.Email.to_html/2` for what it writes.
  use ExUnit.Case, async: true

  import Phoenix.LiveViewTest

  defp actions(html) do
    ~r/<button\b[^>]*?data-toolbar-action="([^"]+)"/
    |> Regex.scan(html)
    |> Enum.map(fn [_, a] -> a end)
    |> MapSet.new()
  end

  describe "the toolbar" do
    test "keeps the email tools and drops the rest" do
      html = render_component(Leaf, id: "m", preset: :email)
      have = actions(html)

      for a <- ~w(undo redo heading1 heading2 heading3 bold italic bulletList orderedList link
                  insert-image-upload insert-image-url emailButton horizontalRule removeFormat) do
        assert a in have, "missing #{a}"
      end

      for a <- ~w(strike code emoji heading4 heading5 heading6 table codeBlock taskList callout
                  detailsBlock blockquote superscript spoiler insert-video-url indent) do
        refute a in have, "#{a} should not be in the email toolbar"
      end

      assert html =~ ~s(data-leaf-preset="email")
    end

    test "Insert Variable only with variables" do
      refute "variables" in actions(render_component(Leaf, id: "m", preset: :email))

      html = render_component(Leaf, id: "m", preset: :email, variables: ["first_name"])
      assert "variables" in actions(html)
    end

    test "no Button under deny: [:links], no image under deny: [:images]" do
      have = actions(render_component(Leaf, id: "m", preset: :email, deny: [:links, :images]))
      refute "emailButton" in have
      refute "link" in have
      refute "insert-image-url" in have
    end

    test "the other presets are unchanged" do
      have = actions(render_component(Leaf, id: "m"))
      assert "strike" in have and "table" in have and "emoji" in have
      refute "emailButton" in have
    end
  end

  describe "a Button in the content" do
    @content ~s(Hi\n\n<a href="https://x.test/a?b=1&amp;c=2" class="leaf-button">Shop now</a>\n)

    test "is a chip named Button that keeps its source, in the email preset" do
      html = render_component(Leaf, id: "m", preset: :email, content: @content)
      assert html =~ ~s(data-leaf-tag="a")
      assert html =~ ~s(<span class="leaf-atomic-name">Button</span>)
      assert html =~ "leaf-kind-button"
      assert html =~ "Shop now"
    end

    test "is an ordinary link elsewhere" do
      html = render_component(Leaf, id: "m", content: @content)
      refute html =~ ~s(data-leaf-tag="a")
    end
  end

  test "variables reach the client as key and label, odd keys dropped" do
    json =
      Leaf.variables_json([
        "first_name",
        :order_id,
        %{key: "shop.name", label: "Shop"},
        %{"key" => "x-y", "label" => "X"},
        %{key: "bad key"},
        %{label: "no key"},
        ~s(a"b),
        42
      ])

    assert Jason.decode!(json) == [
             %{"key" => "first_name", "label" => "first_name"},
             %{"key" => "order_id", "label" => "order_id"},
             %{"key" => "shop.name", "label" => "Shop"},
             %{"key" => "x-y", "label" => "X"}
           ]

    assert Leaf.variables_json(nil) == "[]"
  end

  describe "Leaf.Email.to_html/2" do
    test "a Button is a styled link, its colours configurable" do
      md = ~s(<a href="https://x.test" class="leaf-button">Go</a>)
      html = Leaf.Email.to_html(md)

      assert html =~
               ~r/<a href="https:\/\/x\.test" class="leaf-button" style="display:inline-block;[^"]*background-color:#2563eb;color:#ffffff;[^"]*">Go<\/a>/

      html = Leaf.Email.to_html(md, button_color: "#16a34a", button_text_color: "black")
      assert html =~ "background-color:#16a34a;color:black;"
    end

    test "a colour that is not one is ignored" do
      html =
        Leaf.Email.to_html(~s(<a href="https://x.test" class="leaf-button">Go</a>),
          button_color: ~s(red" onclick="x)
        )

      assert html =~ "background-color:#2563eb;"
      refute html =~ "onclick"
    end

    test "placeholders stay as written, in text and in addresses" do
      md = """
      Hi {{first_name}}

      <a href="https://x.test/o/{{order_id}}" class="leaf-button">Order</a> [link]({{url}})

      ![logo]({{logo_url}})

      {{{line_items_html}}}
      """

      html = Leaf.Email.to_html(md)
      assert html =~ "Hi {{first_name}}"
      assert html =~ ~s(href="https://x.test/o/{{order_id}}")
      assert html =~ ~s(href="{{url}}")
      assert html =~ ~s(src="{{logo_url}}")
      assert html =~ "{{{line_items_html}}}"
      refute html =~ "%7B"
    end

    test "images fit the email and a divider is one line" do
      html = Leaf.Email.to_html("![a](https://x.test/a.png)\n\n---\n")
      assert html =~ ~s(style="max-width:100%;height:auto;border:0;")
      assert html =~ ~s(<hr style="border:0;border-top:1px solid #e5e7eb;margin:24px 0;">)
    end

    test "what runs code is gone" do
      html =
        Leaf.Email.to_html(
          ~s{<a href="javascript:alert(1)" class="leaf-button" onclick="x()">Bad</a>\n\n<script>alert(1)</script>}
        )

      refute html =~ "javascript:"
      refute html =~ "onclick"
      refute html =~ "<script"
    end

    test "a writer's own style on a button is replaced, not added to" do
      html =
        Leaf.Email.to_html(
          ~s(<a href="https://x.test" class="leaf-button" style="color:red">Go</a>)
        )

      assert length(Regex.scan(~r/style=/, html)) == 1
      refute html =~ "color:red"
    end

    test "nil and empty are empty" do
      assert Leaf.Email.to_html(nil) == ""
      assert Leaf.Email.to_html("") == ""
    end
  end
end
