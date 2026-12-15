defmodule Leaf.Translate do
  @moduledoc false
  # The editor's gettext lookup, shared by the component and the chip renderer.

  # Per-instance gettext: render/1 stashes the editor's `gettext_backend` and
  # `locale` assigns in the process dictionary (render runs synchronously in
  # the LiveView process), so the bare `t(...)` calls in the template pick
  # them up without threading them through every call site.
  #
  # The order, first translation wins:
  #
  #   1. The host's backend (the assign, else `config :leaf, :gettext_backend`):
  #      the `"leaf"` domain, then `"default"`, so a host can override any of
  #      Leaf's strings. Gettext returns the msgid unchanged when there is no
  #      translation, which is the signal to look further.
  #   2. Leaf's own catalog (`Leaf.Gettext.Backend`, `priv/gettext/*/leaf.po`),
  #      in the editor's locale: the `locale` assign, else the host backend's
  #      locale, else Gettext's global one. "pt-BR" tries "pt_BR", then "pt".
  #   3. The English msgid.
  @doc false
  def t(string) do
    host =
      Process.get(:leaf_gettext_backend) ||
        Application.get_env(:leaf, :gettext_backend)

    case host_lookup(host, string) do
      ^string -> own_lookup(string, locale(host))
      translated -> translated
    end
  end

  defp host_lookup(nil, string), do: string

  defp host_lookup(backend, string) do
    case Gettext.dgettext(backend, "leaf", string) do
      ^string -> Gettext.gettext(backend, string)
      translated -> translated
    end
  end

  # The same test as the one that compiles Leaf.Gettext.Backend (which may
  # not be compiled yet when this module is).
  if Code.ensure_loaded?(Gettext.Backend) do
    defp locale(host) do
      Process.get(:leaf_locale) ||
        if(host, do: Gettext.get_locale(host), else: Gettext.get_locale())
    end

    defp own_lookup(string, locale) when is_binary(locale) do
      Enum.find_value(candidates(locale), string, fn loc ->
        case Leaf.Gettext.Backend.lgettext(loc, "leaf", nil, string, %{}) do
          {:ok, translated} -> translated
          _ -> nil
        end
      end)
    end

    defp own_lookup(string, _), do: string

    defp candidates(locale) do
      under = String.replace(locale, "-", "_")
      base = under |> String.split("_") |> hd()
      Enum.uniq([locale, under, base])
    end
  else
    # Without :gettext there is no catalog to read: English.
    defp locale(_host), do: nil
    defp own_lookup(string, _locale), do: string
  end
end
