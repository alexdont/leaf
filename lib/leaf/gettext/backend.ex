if Code.ensure_loaded?(Gettext.Backend) do
  defmodule Leaf.Gettext.Backend do
    @moduledoc """
    Leaf's own translations of its UI strings: `priv/gettext/<locale>/LC_MESSAGES/leaf.po`.

    Used by the editor after the host's backend (see "Gettext" in `Leaf`), so
    a host gets a translated editor without copying the catalog, and can
    still override any string. Compiled only when `:gettext` (an optional
    dependency of Leaf) is present.
    """
    use Gettext.Backend, otp_app: :leaf, priv: "priv/gettext"
  end
end
