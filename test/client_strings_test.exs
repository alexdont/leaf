defmodule Leaf.ClientStringsTest do
  # The strings leaf.js draws itself reach it translated, as `data-leaf-i18n`.
  use ExUnit.Case, async: false

  alias Leaf.Gettext.Pot

  defmodule Backend do
    use Gettext.Backend, otp_app: :leaf, priv: "test/fixtures/gettext"
  end

  setup do
    on_exit(fn ->
      Process.delete(:leaf_gettext_backend)
      Process.delete(:leaf_locale)
      Gettext.put_locale(Backend, "en")
      Gettext.put_locale("en")
    end)
  end

  test "no backend: no attribute" do
    Process.delete(:leaf_gettext_backend)
    assert Leaf.client_strings_json() == nil
  end

  test "a locale neither the host nor Leaf translates: no attribute" do
    Process.put(:leaf_gettext_backend, Backend)
    Gettext.put_locale(Backend, "pt")
    assert Leaf.client_strings_json() == nil
  end

  # Issue #42: Leaf ships its own catalogs.
  test "a host backend without the locale: Leaf's own catalog fills in" do
    Process.put(:leaf_gettext_backend, Backend)
    Gettext.put_locale(Backend, "fr")
    strings = Jason.decode!(Leaf.client_strings_json())
    assert strings["Cancel"] == "Annuler"
    assert map_size(strings) > 20
  end

  test "the host's translation wins over Leaf's; Leaf's fills the rest, keyed by their English" do
    Process.put(:leaf_gettext_backend, Backend)
    Gettext.put_locale(Backend, "de")
    strings = Jason.decode!(Leaf.client_strings_json())

    # The host's fixture says "Quelle von <{tag}> bearbeiten"; Leaf's de.po
    # says "<{tag}>-Quelltext bearbeiten".
    assert strings["Edit <{tag}> source"] == "Quelle von <{tag}> bearbeiten"
    assert strings["Cancel"] == "Abbrechen"
    assert strings["Remove link"] == "Link entfernen"
  end

  test "no host backend: Leaf's catalog in Gettext's global locale" do
    Process.delete(:leaf_gettext_backend)
    Gettext.put_locale("et")

    assert Jason.decode!(Leaf.client_strings_json())["Cancel"] ==
             Leaf.Translate.t("Cancel")

    refute Leaf.Translate.t("Cancel") == "Cancel"
  end

  test "the locale attr wins over the backend's and the global locale; pt-BR falls back to pt, de-AT to de" do
    Process.put(:leaf_gettext_backend, Backend)
    Gettext.put_locale(Backend, "de")
    Process.put(:leaf_locale, "ru")
    assert Leaf.Translate.t("Bold") == "Жирный"

    Process.delete(:leaf_gettext_backend)
    Process.put(:leaf_locale, "de-AT")
    assert Leaf.Translate.t("Bold") == "Fett"

    Process.put(:leaf_locale, "xx")
    assert Leaf.Translate.t("Bold") == "Bold"
  end

  test "the locale attr reaches the rendered editor" do
    import Phoenix.LiveViewTest
    html = render_component(Leaf, id: "e2", locale: "et")
    assert html =~ "0 sõna"
  end

  # A string added to Leaf is translated in the release that adds it.
  test "every shipped catalog translates every msgid of the template" do
    msgids = Pot.msgids(Pot.source())

    for po <- Path.wildcard("priv/gettext/*/LC_MESSAGES/leaf.po") do
      translated =
        po
        |> Expo.PO.parse_file!()
        |> Map.fetch!(:messages)
        |> Enum.reject(&(&1.msgstr == [""] or "fuzzy" in List.flatten(&1.flags)))
        |> MapSet.new(&IO.iodata_to_binary(&1.msgid))

      missing = Enum.reject(msgids, &(&1 in translated))
      assert missing == [], "#{po} lacks: #{inspect(missing)}"
    end
  end

  test "the counters' first render is translated too" do
    import Phoenix.LiveViewTest

    assert render_component(Leaf, id: "e1") =~ "0 words"

    Gettext.put_locale(Backend, "de")
    assert render_component(Leaf, id: "e1", gettext_backend: Backend) =~ "0 Wörter"
  end

  test "the client strings are in the catalog template" do
    msgids = Pot.msgids(Pot.source())

    for s <- ["Edit <{tag}> source", "Insert date", "Remove link", "Search emoji..."] do
      assert s in msgids
    end
  end
end
