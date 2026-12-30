defmodule Leaf do
  @moduledoc """
  Dual-mode content editor LiveComponent with visual (WYSIWYG) and markdown modes.

  Visual mode uses a contenteditable div with vanilla JS (no npm dependencies).
  Markdown mode uses a plain textarea with toolbar support.
  Content syncs between modes using MDEx (markdown→HTML) and client-side
  HTML→markdown conversion.

  ## Usage

      import Leaf, only: [leaf_editor: 1]

      <.leaf_editor
        id="my-editor"
        content={@content}
        mode={:visual}
        preset={:advanced}
        toolbar={[:image, :video]}
        placeholder="Write something..."
        readonly={false}
        height="480px"
        debounce={400}
      />

  ## Presets

  - `:advanced` (default) — Full toolbar with all formatting options
  - `:simple` — Compact toolbar for comments/lightweight editing:
    undo/redo, bold, italic, strikethrough, inline code, lists, link, emoji, clear formatting

  ## Messages Sent to Parent

  To the LiveView by default; with `notify: {module, id}`, to that LiveComponent
  instead, as `send_update(module, id: id, leaf: message)`.

  - `{:leaf_changed, %{editor_id, markdown, html}}` — Content updated
  - `{:leaf_flushed, %{editor_id, ref, markdown, html}}` — Reply to an
    explicit `action: :flush` that carried a `ref` (see "Flushing" below)
  - `{:leaf_insert_request, %{editor_id, type: :image | :video}}` — Insert requested
  - `{:leaf_mode_changed, %{editor_id, mode: :visual | :markdown}}` — Mode switched
  - `{:leaf_suggest, %{editor_id, trigger, query, seq}}` — Inline suggestion
    requested (only when `suggestions` is configured; see below)
  - `{:leaf_submit, %{editor_id, markdown, html}}` — Enter was pressed in an
    editor with `submit_on_enter` (the default for `chrome={:minimal}`)
  - `{:leaf_toolbar_action, %{editor_id, id, selection}}` — A `toolbar_extra`
    button was pressed. `selection` is `%{text, range, markdown, bookmark}`:
    the selected markdown and a bookmark on it (see "Bookmarks" below)
  - `{:leaf_ai_request, %{editor_id, action, bookmark, markdown, context}}` —
    An `ai_actions` item was chosen (see "AI writing helper" below)
  - `{:leaf_ai_cancel, %{editor_id, bookmark}}` — The writer cancelled one
  - `{:leaf_plugin, %{editor_id, plugin, event, payload}}` — A plugin the
    editor runs (`plugins`) sent `event`; see "Plugins".
  - `{:leaf_bookmark, %{editor_id, bookmark, status}}` — The outcome of
    `:apply_bookmark`: `:applied`, `:conflict` (the passage was edited),
    `:unknown` (discarded, or the document was replaced) or `:unsupported`
    (HTML mode, or a read-only editor)
  - `{:leaf_paste_image, %{editor_id, data_url, name, mime}}` — A picture was
    pasted or dropped (`upload_handler` and `emit_events` set)
  - `{:leaf_focus, …}`, `{:leaf_blur, …}`, `{:leaf_selection_changed, %{text,
    range}}` — with `emit_events`
  - `{:leaf_resolve_links, %{editor_id, targets, seq}}` and
    `{:leaf_link_clicked, %{editor_id, target, heading, href, modifier}}` —
    with `wiki_links`
  - `{:leaf_ready, …}`, `{:leaf_operation, …}`, `{:leaf_awareness, …}`,
    `{:leaf_resync, …}` — live editing; `Leaf.Collab.join/2` handles them

  Commands (`send_update(Leaf, id: …, action: …)`): `:set_content`,
  `:set_mode`, `:insert_image`, `:insert_markdown`, `:flush`, `:mark_saved`, `:focus`,
  `:suggestions`, `:link_targets`, `:apply_bookmark`, `:discard_bookmark`, and
  for live editing `:apply_operation`, `:revision`, `:peer_cursors`.

  ## Bookmarks (a delayed edit)

  A `toolbar_extra` action whose answer takes a while — a proofreading
  proposal, say — need not freeze the writer. The action's `selection`
  carries a `bookmark` on the selected passage (or on the caret), and the
  passage as `markdown`. Later:

      send_update(Leaf, id: "my-editor", action: :apply_bookmark,
        bookmark: bookmark, markdown: replacement)

  replaces exactly that passage — even if the writer has since moved the
  caret, or edited elsewhere — as one edit that one Undo reverses, sent to
  the host as an ordinary `{:leaf_changed, …}`. If the passage itself was
  edited or deleted, nothing changes and the answer is `:conflict`. The
  answer arrives as `{:leaf_bookmark, %{bookmark: …, status: …}}`. An empty
  passage (a caret) inserts. `action: :discard_bookmark` forgets one the
  writer declined. Works in visual, hybrid and markdown modes.

  ## AI writing helper (a locked passage)

  With `ai_actions` set, the toolbar gets an AI menu:

      <.live_component module={Leaf} id="my-editor" ai_actions={[
        %{id: "improve", label: "Improve writing"},
        %{id: "fix", label: "Fix spelling and grammar"}
      ]} />

  Choosing one works on whole paragraphs: the caret's, or every one the
  selection touches. They are locked while the host works on them (not
  editable, marked as working, with a Cancel button), and the caret goes on
  to a fresh paragraph below, so the writer keeps writing. `Ctrl+J` runs the
  first action. The host gets

      {:leaf_ai_request, %{editor_id: id, action: "improve", bookmark: bm,
                           markdown: passage, context: %{before: md, after: md}}}

  (`context`: up to 2000 characters of the document before the passage and
  1000 after, for the model to read, not to change). Leaf never calls a model
  and holds no key: what an action does, and which model or service does
  it, is the host's.

  ### Answering from the server: `Leaf.AI`

  `Leaf.AI.run/3` does the work in a process of its own and answers the
  editor itself, so the LiveView stays free and several passages can wait
  at once:

      def handle_info({:leaf_ai_request, request}, socket) do
        Leaf.AI.run(request, fn request ->
          %{system: system, prompt: prompt} = Leaf.AI.prompt(request, "Fix the grammar.")
          with {:ok, text} <- MyApp.LLM.complete(system, prompt), do: {:ok, Leaf.AI.clean(text)}
        end)

        {:noreply, socket}
      end

      def handle_info({:leaf_ai_cancel, request}, socket) do
        Leaf.AI.cancel(request)
        {:noreply, socket}
      end

  The function returns `{:ok, markdown}` or `{:error, message}`; a crash,
  an empty answer or no answer in time unlocks the passage with a general
  message. A host with its own job system answers with `Leaf.AI.answer/2`
  and `Leaf.AI.fail/2` (the `:apply_bookmark` / `:discard_bookmark`
  commands), and `Leaf.AI.run_action/2` starts an action on the writer's
  paragraph from the server.

  An applied answer is one Undo and is marked with Revert and Keep until the
  writer edits it or keeps it; an error is shown under the passage for a
  moment. A passage left unanswered for two minutes unlocks by itself, as
  does one the writer cancels; both send `{:leaf_ai_cancel, request}`.
  Visual and hybrid modes; on a phone the actions are on the writing
  toolbar.

  ### In the browser

  The editor's element dispatches DOM events (they bubble), and
  `window.LeafHooks.editor(id)` (the editor's `id`, or an element inside
  it; null until it has mounted) is a handle for a page's own script:

  | Event | `detail` |
  |---|---|
  | `leaf:ai-request` | `editorId, action, bookmark, markdown, context` — cancelable |
  | `leaf:ai-settled` | `editorId, bookmark, action, status` (`applied`, `conflict`, `discarded`, `cancelled`, `timeout`), `error`, and for `applied` the answer's `result` id |
  | `leaf:ai-kept` / `leaf:ai-reverted` | `editorId, result` (`markdown`: the original, on revert) |

  `preventDefault()` on `leaf:ai-request` keeps the request from the server:
  the page answers it itself, from any API it can reach:

      el.addEventListener("leaf:ai-request", async (e) => {
        e.preventDefault();
        const ai = LeafHooks.editor(e.detail.editorId).ai;
        try { ai.answer(e.detail.bookmark, await myModel(e.detail)); }
        catch (err) { ai.fail(e.detail.bookmark, "The model is busy."); }
      });

  `editor(id).ai` has `actions()` (`[{id, label}]`), `run(action)` (the
  bookmark, or null when nothing was locked; only the editor's own
  `ai_actions` run), `answer(bookmark, markdown)`, `fail(bookmark, message)`,
  `cancel(bookmark)`, `pending()` (`[{bookmark, action, markdown}]`), and
  `revert(result)` / `keep(result)`. `editor(id).markdown()` is the
  document. These names are kept across 0.x releases.

  ## Plugins (held passages, buttons, a channel to the host)

  A plugin is a script that adds a feature to the editor without changing
  Leaf: the `leaf_ai` package is one. The host names the plugins an editor
  runs, with each one's settings, and may put plugin buttons on its toolbar:

      <.leaf_editor id="notes" content={@md}
        plugins={%{"my_plugin" => %{"tone" => "friendly"}}}
        toolbar_extra={[%{id: "go", label: "Go", plugin: "my_plugin", data: %{"n" => 1}}]} />

  The plugin's script registers itself once, before or after the editors
  mount:

      LeafHooks.plugin("my_plugin", (ctx) => {
        // ctx.editor (the handle below), ctx.name, ctx.config() (its
        // settings), ctx.push(event, payload) (to the LiveView)
        return {
          action(id, data, button) {},      // its toolbar buttons
          server(event, payload) {},        // from Leaf.push_plugin/4
          destroy() {}
        };
      });

  `ctx.push` reaches the host LiveView as
  `{:leaf_plugin, %{editor_id, plugin, event, payload}}` (only for a plugin
  the editor names); the LiveView answers with `Leaf.push_plugin/4`.

  The handle, `LeafHooks.editor(id)`, holds passages the way the AI helper
  does: `hold(opts)` locks the writer's paragraph (or the selected blocks,
  or with the focus on the page the ones last written in), moves the caret
  on to a fresh line below and returns `{id, markdown, before, after}` (or
  null); `replace(id, markdown, done)` puts text in its place as one undo
  step and calls `done({status, start})`; `release(id, message)` lets it go
  unchanged; `mark(start, markdown, {onDrop})` highlights what a replace put
  there; `badge(id, kind, items)` puts buttons under a held or marked
  passage (`items` of `{text}` or `{label, onClick}`); `note(id, text)`
  shows a message; `held()`, `unmark(id)`, `surface()`, `readonly()` and
  `markdown()` complete it. These names are kept across 0.x releases.

  ## Flushing (save before navigate)

  `send_update(Leaf, id: …, action: :flush)` tells the client to push its
  pending keystrokes immediately. On its own that reply is an ordinary
  `{:leaf_changed, …}` — indistinguishable from the debounce firing — so a
  host that needs to *await* the flush (version switch, language switch,
  translation enqueue) passes a correlation `ref`:

      send_update(Leaf, id: "content-editor", action: :flush, ref: "save-42")

  The client echoes it back on a dedicated message, after the matching
  `{:leaf_changed, …}`:

      def handle_info({:leaf_flushed, %{ref: "save-42", markdown: md}}, socket) do
        # every keystroke is in; safe to persist and navigate
      end

  `ref` must be JSON-encodable (a string or integer). Without a `ref` no
  `{:leaf_flushed, …}` is sent at all, so hosts written against older
  versions keep their exact behaviour — a `handle_info/2` that does not
  match the new message can never be reached by accident.

  ## Inline Suggestions

  The editor can offer a popup as the writer types a trigger character —
  `#` for tags, `@` for people, `/` for components, `:` for emoji. It knows
  nothing about any of those: it detects a configured trigger, asks the host
  what matches, renders the list and inserts the pick.

      <.leaf_editor
        id="post-content-editor"
        content={@content}
        suggestions={[
          %{
            trigger: "#",
            boundary: :word_start,
            token: ~r/[\\p{L}\\p{N}_-]/u,
            first_char: ~r/\\p{L}/u,
            max_length: 30,
            min_chars: 0,
            debounce: 150,
            max_results: 10,
            allow_create: true,
            insert_suffix: " ",
            label: "Tags"
          }
        ]}
      />

  Every key but `:trigger` is optional. Keys may be atoms or strings, and
  `:token` / `:first_char` take either a `Regex` or a raw character-class
  string.

  | Key | Default | Meaning |
  | --- | --- | --- |
  | `:trigger` | — | Required. The character(s) that open the popup. |
  | `:boundary` | `:word_start` | Where a token may start: `:word_start` (start of input, whitespace or `(`), `:line_start`, `:not_line_start` (like `:word_start`, but never the first character of a line), or `:any`. |
  | `:token` | `~r/[\\p{L}\\p{N}_-]/u` | Characters that continue the token. Typing anything else closes the popup. |
  | `:first_char` | none | Extra constraint on the first character after the trigger. |
  | `:min_chars` | `0` | Query length before the popup opens. `0` opens on the bare trigger. |
  | `:max_length` | unlimited | Longest token that still counts. |
  | `:debounce` | `150` | Milliseconds before the query goes to the host. |
  | `:max_results` | `10` | Rows rendered from the host's reply. |
  | `:allow_create` | `false` | Adds a "Create …" row when nothing matches exactly. |
  | `:keep_trigger` | `true` | Whether the accepted text keeps the trigger. `#` and `@` keep it; a `/` command menu sets `false` so `/im` becomes `<Image />`, not `/<Image />`. |
  | `:insert_suffix` | `" "` | Appended after the accepted value. |
  | `:label` | none | Heading shown above the list. |
  | `:exclude` | `[:code, :link]` | Contexts where the popup must not open. |

  ### The round trip

  A request arrives as a message to the host LiveView, and the reply goes
  back through `send_update/2` — the same shape as every other Leaf command:

      def handle_info({:leaf_suggest, %{editor_id: id, trigger: "#", query: q, seq: seq}}, socket) do
        results =
          Enum.map(Hashtags.suggest(socket.assigns.group, q, limit: 10), fn tag ->
            %{value: tag.name, label: "#" <> tag.name, sublabel: "\#{tag.count} posts", icon: "hero-hashtag"}
          end)

        send_update(Leaf, id: id, action: :suggestions, trigger: "#", query: q, seq: seq, results: results)
        {:noreply, socket}
      end

  Results may also be plain strings (`["elixir", "phoenix"]`). `:icon` is a
  CSS class name (the heroicons convention) and is rendered only when given,
  so an app without that plugin never shows an empty gutter.

  A person can show their face instead: `avatar: %{url: "/u/anna.jpg",
  initials: "AK"}` (either key alone, or a bare URL string) draws a round
  20px picture before the label, the initials while it loads, when it fails,
  or when there is no URL. A URL that is not http(s), relative or a raster
  `data:` image is not used. An avatar takes the place of `:icon`.

  Two rules outrank the shape of any of this:

  - **Stale replies are dropped.** Keystrokes routinely outrun a round trip,
    so echo `trigger`, `query` and `seq` back unchanged — the client matches
    on all three and ignores anything superseded.
  - **Typing is never blocked.** A host that never answers gets a short
    spinner and then the popup closes on its own. A hand-typed `#tag` is
    already valid; this is an enhancement over something that works without
    it.

  ### What the popup will not do

  With `exclude: [:code, :link]` (the default) the popup stays shut inside
  fenced and inline code, inside a markdown link/image destination
  (`[jump](#section)`), and — via the `:word_start` boundary — after a
  non-space character, which covers URL fragments like `/page#section`.
  The checks are client-side approximations: in the visual and hybrid modes
  they ask the DOM for `<code>` / `<pre>` / `<a>` ancestors, in the markdown
  and HTML modes they count delimiters. A stray popup is cosmetic — nothing
  is ever written to the document except by accepting a row.

  One case worth knowing about `#` specifically. In markdown a heading is
  `#` followed by a **space** — `# Notes` is a heading, `#notes` is a
  paragraph containing a tag, and the editor's hybrid preview agrees with
  MDEx on this. But a lone `#` on an otherwise empty line is a valid (empty)
  heading, so with `min_chars: 0` that single keystroke both renders as a
  heading and opens the tag popup. It resolves itself on the next character:
  a letter makes it a tag, a space makes it a heading. Set `min_chars: 1` if
  you would rather the popup never appear in that ambiguous moment, or
  `boundary: :not_line_start` to keep the popup off the first column
  entirely — then `#` opens a heading and `#tag` mid-line opens the popup,
  with no keystroke where both are live.

  ### Hashtag styling

  Configuring a `#` trigger also tells Leaf that `#` means "tag" in this
  editor, so hashtags render as tinted, slightly-italic tokens in the
  visual and hybrid surfaces instead of reading as ordinary prose. It is
  purely a decoration — the markdown stays `#tag` and serialization is
  unchanged. An editor with no `#` trigger gets no hashtag styling, so a
  document that uses `#` for issue numbers is left alone.

  ### Interaction

  ↑/↓ move (wrapping), Enter and Tab accept, Escape dismisses. While the
  popup is open Enter neither inserts a newline, nor continues a list, nor
  submits the surrounding form. Clicking a row does not steal focus from the
  editor. The popup is portaled to `<body>`, anchored to the caret, flips
  above it when there is no room below, and never opens mid-IME-composition.

  ### Testing a trigger

  The popup lives entirely on the client, so a LiveView test drives the
  server half directly:

      render_hook(view, "suggest", %{"trigger" => "#", "query" => "eli", "seq" => 1})
      assert_receive {:leaf_suggest, %{trigger: "#", query: "eli", seq: 1}}

  Popup DOM carries stable hooks for browser-level tests: the popup is
  `#\#{editor_id}-suggest`, rows are `[data-leaf-suggest-index]` and carry
  `data-leaf-suggest-value` and `data-leaf-suggest-kind`
  (`"result"` / `"create"`).

  ## Custom component tags (`preserve_tags`)

  > #### Read this before putting component tags through the editor {: .warning}
  >
  > Markdown holding custom tags — `<Hero />`, `<Showcase>…</Showcase>` —
  > **must** declare them in `preserve_tags`. Without it the visual and
  > hybrid surfaces flatten each one into loose paragraphs on the first
  > keystroke, and autosave writes that back over the original. Leaf logs
  > a warning (see below) the first time it sees an undeclared PascalCase
  > tag, but the declaration is what actually protects the content.

      <.leaf_editor
        id="post-content-editor"
        content={@content}
        preserve_tags={["Hero", "Showcase", "Note", "Audio", "EntityForm"]}
      />

  A declared tag is pulled out before the markdown parser runs, rendered
  as an **atomic block** — non-editable, so nothing inside it can be
  corrupted in place — and restored verbatim on the way back out, so the
  source round-trips byte for byte.

  The block reads as a *preview of the component*, not as its source.
  Known attribute names map to typographic roles and are typeset in the
  editor's own prose voice:

  | Role | Attribute names |
  | --- | --- |
  | Eyebrow | `kicker`, `eyebrow`, `overline`, `badge`, `category` |
  | Title | `title`, `heading`, `headline`, `name`, and `label` with no link |
  | Supporting text | `subtitle`, `subheading`, `tagline`, `description`, `summary`, `caption`, `blurb`, `text`, `body`, `alt` |
  | Banner | `image`, `img`, `poster`, `thumbnail`, `cover`, `background`, `avatar`, `photo`, `banner`, and an image-shaped `src` |
  | Call to action | `label`/`cta`/`button` next to `href`/`url`/`link`/`to` |

  Children render as formatted text, so bold and links inside
  `<Header>…</Header>` are visible while you write. Anything with no role
  falls through to a small, faint source line — for those there is nothing
  better to say. A tag with nothing to show collapses to its nameplate.

  This is a convention, not a contract: Leaf has never seen your `<Hero>`,
  so getting it wrong costs nothing beyond an attribute landing on the
  source line. The scale stays close to prose on purpose — a placeholder
  that reads like a document, not an imitation of the published component.

  **Double-click** a block to edit its raw source in place; ⌘/Ctrl+Enter
  or the Save button commits, Escape cancels.

  When `preserve_tags` is missing a tag that the content uses, Leaf emits
  a one-off `Logger.warning` naming it. Disable with:

      config :leaf, warn_unpreserved_tags: false

  ## Security Note

  Markdown may carry raw HTML, and Leaf writes some itself (figures, details,
  sized images), so it is rendered with raw HTML allowed — and then passed
  through an allow-list (`Leaf.Sanitizer`) before it reaches the page: tags
  and attributes Leaf's own markup uses, URLs that are relative or `http`,
  `https`, `mailto`, `tel`. A `<script>`, an `on*` handler or a `javascript:`
  link in a document is dropped, whoever typed it — with live editing that is
  another collaborator's browser. The client refuses the same URLs in its link
  and image dialogs and strips them from pasted markup.

  The `deny` list is a UX layer on top of that, not a security boundary.
  The markdown a host saves is still the writer's text: render it on a public
  page through a sanitizer of your own, as you would any user content.

  ## Minimal input

  `chrome={:minimal}` is the hybrid editor with nothing drawn around it, for
  a one-line input such as "add a task": no toolbar, no mode switcher, no
  selection bubble, no counters and no border (wrap it in your own). The
  height grows with the text, markdown shortcuts and Ctrl/⌘+B-style keys
  still work. Pass `badge` ("task", "note") for a small label in the
  bottom-right corner saying what the input is; there is none by default.

  Enter submits; Shift+Enter breaks the line:

      <.leaf_editor id="new-task" chrome={:minimal} badge="task"
                    placeholder="Add a task…" />

      def handle_info({:leaf_submit, %{editor_id: "new-task", markdown: md}}, socket) do
        send_update(Leaf, id: "new-task", action: :set_content, content: "")
        {:noreply, create_task(socket, md)}
      end

  Leaf does not clear itself, so a host can keep the text when saving
  fails. `submit_on_enter` works with the full chrome too.

  ## Denying features

  `deny` removes affordances entirely — the markup is never rendered, and
  the matching client paths refuse to act, so it is one rule rather than a
  default a stray click can talk its way past.

  | Atom | Effect |
  | --- | --- |
  | `:links` | No link button; `<a>`/`[…](…)` stripped from content |
  | `:images` | No image button; `<img>`/`![…](…)` stripped from content |
  | `:video` | No video button |
  | `:visual_mode` | No visual tab, in any switcher |
  | `:hybrid_mode` | No hybrid tab, in any switcher |
  | `:markdown_mode` | No markdown tab, in any switcher |
  | `:html_mode` | No HTML tab, in any switcher |

  A host whose documents are built from custom component tags typically
  wants the markdown surface only — the visual surfaces cannot edit an
  atomic block's source anyway:

      <.leaf_editor id="content-editor" mode={:markdown}
                    deny={[:visual_mode, :hybrid_mode]} … />

  Denying the mode the host also passed as `mode` falls back to the first
  allowed mode in `:hybrid`, `:visual`, `:markdown`, `:html` order.
  Denying *every* mode raises — it is always a mistake. When only one mode
  survives the switcher is hidden rather than rendered as a single dead tab.

  ## Commands from Parent

  Use `send_update/2`:

      send_update(Leaf, id: "my-editor", action: :insert_image, url: "https://...", alt: "description")
      send_update(Leaf, id: "my-editor", action: :set_content, content: "# Hello")
      send_update(Leaf, id: "my-editor", action: :set_mode, mode: :visual)
      send_update(Leaf, id: "my-editor", action: :flush, ref: "save-42")
      send_update(Leaf, id: "my-editor", action: :mark_saved)
      send_update(Leaf, id: "my-editor", action: :focus, at: :end)

  `:set_content` re-baselines the dirty snapshot by default — replacing the
  content programmatically is not a user edit, so an untouched editor still
  reads clean and `protect_navigation` does not prompt. Pass
  `mark_saved: false` to keep the old baseline (i.e. treat the new content
  as unsaved work).

  `:mark_saved` takes the editor's current content as the saved baseline.
  A host that saves asynchronously should say what it saved instead:

      send_update(Leaf, id: "my-editor", action: :mark_saved, content: markdown)

  where `markdown` is the text of the `{:leaf_flushed, …}` or
  `{:leaf_changed, …}` it stored, unmodified. Whatever was typed after that
  snapshot still counts as unsaved, so `protect_navigation` keeps prompting
  until it is saved too.

  ## JS Setup

  Add to your app.js:

      import "../../../deps/leaf/priv/static/assets/leaf.js"

      let Hooks = {
        Leaf: window.LeafHooks.Leaf,
        // ... your other hooks
      }

  ### Checking the bundle is present and current

  Leaf does not bundle its own JS into the host — an editor whose hook
  never attaches renders, looks ordinary and does nothing at all. Two
  things guard against losing an afternoon to that:

  - If the hook has not attached shortly after paint, the editor logs a
    console error naming the likely causes. It stays on its loading
    shimmer rather than pretending to be an editor.
  - `window.LeafHooks.version` reports the version of the loaded bundle.
    Compare it against `Leaf.js_version/0` (which equals the `:leaf`
    application version) to catch a **vendored** copy that stayed behind
    after `mix deps.update leaf`:

        if Leaf.js_version() != vendored_version_from_somewhere do
          Logger.warning("Vendored leaf.js is stale")
        end

    The client does the same check itself whenever the server-rendered
    `data-leaf-js-version` disagrees with the loaded bundle, and warns.

  ## Gettext (optional)

  Leaf ships translations of its own strings: German, Spanish, Estonian,
  French, Italian, Polish, Russian, Ukrainian and Chinese
  (`priv/gettext/<locale>/LC_MESSAGES/leaf.po`). With `:gettext` in your
  app, the editor shows them in the current locale; nothing to copy.

  The locale is, first that is set: the editor's `locale` attr, the locale
  of your gettext backend (below), or Gettext's global one
  (`Gettext.put_locale/1`). `"pt-BR"` tries `pt_BR`, then `pt`. A language
  Leaf has no catalog for shows English.

  To use your own translations, configure your backend, globally or per
  editor with the `gettext_backend` attr:

      config :leaf, :gettext_backend, MyApp.Gettext

  Your backend is asked first (the `"leaf"` domain, then `"default"`), so it
  can override any string, and a string it has no translation for comes
  from Leaf's catalog. Leaf's template is `priv/gettext/leaf.pot` (a host's
  `mix gettext.extract` cannot see msgids in a dependency's source, so copy
  it in and merge):

      cp deps/leaf/priv/gettext/leaf.pot priv/gettext/leaf.pot
      mix gettext.merge priv/gettext

  Without `:gettext`, English strings are used as-is.

  The strings leaf.js draws itself (popovers, dialogs, the block menu) are in
  the catalog too, and reach the browser translated as `data-leaf-i18n`.
  """

  use Phoenix.LiveComponent

  import Leaf.Translate, only: [t: 1]
  import Leaf.Styles, only: [loading_state_css: 1]

  import Leaf.PreservedTags,
    only: [
      extract_preserved_tags: 2,
      preserved_chip: 3,
      normalize_tag_previews: 1
    ]

  import Leaf.Markdown,
    only: [
      markdown_to_html: 2,
      sanitize_html: 2,
      sanitize_markdown: 2
    ]

  import Phoenix.HTML, only: [raw: 1]

  require Logger

  # Mode preference order. `normalize_mode/2` falls back along this list
  # when the requested mode is denied, so a host that denies its own
  # `mode:` lands somewhere sensible instead of somewhere arbitrary.
  @mode_order [:hybrid, :visual, :markdown, :html]

  @doc """
  The version of the JS bundle this library ships, as a string.

  Equals the `:leaf` application version. Hosts that **vendor**
  `priv/static/assets/leaf.js` into their own asset pipeline (rather than
  importing it from `deps/`) can compare this against
  `window.LeafHooks.version` to catch a copy that stayed behind after
  `mix deps.update leaf` — the editor renders identically either way, so
  a stale bundle is otherwise silent.
  """
  @spec js_version() :: String.t()
  def js_version do
    case :application.get_key(:leaf, :vsn) do
      {:ok, vsn} -> List.to_string(vsn)
      _ -> "unknown"
    end
  end

  @doc """
  Sends `event` with `payload` to the plugin `plugin` of the editor
  `editor_id`, in the browser (its `server(event, payload)`). Call it from
  the LiveView process the editor lives in. See "Plugins".
  """
  @spec push_plugin(String.t(), String.t(), String.t(), map()) :: :ok
  def push_plugin(editor_id, plugin, event, payload \\ %{}) do
    Phoenix.LiveView.send_update(__MODULE__, plugin_push(editor_id, plugin, event, payload))
    :ok
  end

  @doc """
  `push_plugin/4` from any process: `live_view` is the pid of the LiveView
  the editor lives in (a task working for it, for one).
  """
  @spec push_plugin(pid(), String.t(), String.t(), String.t(), map()) :: :ok
  def push_plugin(live_view, editor_id, plugin, event, payload) when is_pid(live_view) do
    Phoenix.LiveView.send_update(
      live_view,
      __MODULE__,
      plugin_push(editor_id, plugin, event, payload)
    )

    :ok
  end

  defp plugin_push(editor_id, plugin, event, payload) do
    [
      id: editor_id,
      action: :plugin_push,
      plugin: to_string(plugin),
      event: to_string(event),
      payload: payload
    ]
  end

  @doc """
  Renders a Leaf editor as a function component.

  This is a convenience wrapper around the `Leaf` LiveComponent.
  Import it in your view helpers:

      import Leaf, only: [leaf_editor: 1]

  Then use it in your templates:

      <.leaf_editor id="my-editor" content={@content} />

  All attributes are passed through to the underlying LiveComponent.
  """
  attr(:id, :string, required: true)

  attr(:content, :string,
    default: "",
    doc: """
    The document the editor starts from. A value passed later does not change
    what the writer sees (the editor holds the text): to put another text in,
    send `action: :set_content`, or change `document_key`.
    """
  )

  attr(:document_key, :any,
    default: nil,
    doc: """
    Which record the editor is showing, for a page that opens another one under
    the same `id` (a patch to `?post=2`). When it changes, `content` replaces
    the document, as `action: :set_content` does, saved baseline and undo
    history included. Leave it out when the `id` already changes per record.
    """
  )

  attr(:mode, :atom, default: :hybrid, values: [:visual, :hybrid, :markdown, :html])

  attr(:html_mode, :boolean,
    default: false,
    doc: "Opt in to the raw HTML view tab. Disabled by default (Markdown-first)."
  )

  attr(:preset, :atom,
    default: :advanced,
    values: [:advanced, :simple, :email],
    doc: """
    How much editor: `:advanced` (everything), `:simple` (the basics), or
    `:email`, for email templates: headings 1-3, bold, italic, lists, links,
    images, a Button (a link drawn as a button), a divider and, with
    `variables`, placeholders such as `{{first_name}}`. Render what it writes
    with `Leaf.Email.to_html/2`.
    """
  )

  attr(:variables, :list,
    default: [],
    doc: """
    Placeholders the writer can insert, from the toolbar and the slash menu:
    `["first_name", "order_number"]`, or `[%{key: "first_name", label: "First
    name"}]`. Inserted as `{{key}}`. Shown with `preset={:email}`.
    """
  )

  attr(:toolbar, :list, default: [])

  attr(:deny, :list,
    default: [],
    doc: """
    Features to remove entirely: `:links`, `:images`, `:video`,
    `:visual_mode`, `:hybrid_mode`, `:markdown_mode`, `:html_mode`. Denied
    modes lose their tab in every switcher and refuse a `:set_mode`
    command. Denying all four modes raises.
    """
  )

  attr(:placeholder, :string, default: "Write something...")
  attr(:readonly, :boolean, default: false)

  attr(:chrome, :atom,
    default: :full,
    values: [:full, :minimal],
    doc: """
    How much editor is drawn around the text. `:full` (default) is the
    toolbar, the mode switcher and the counters footer. `:minimal` is the
    hybrid surface and nothing else, for a one-line input such as "add a
    task": no toolbar, no switcher, no selection bubble, no counters, no
    border, and the height grows with the text. Markdown shortcuts and
    keyboard formatting still work. Enter submits (see `:submit_on_enter`)
    and a `:badge`, if given, sits in the bottom-right corner. A minimal editor is
    always in `:hybrid` mode, so denying `:hybrid_mode` with it raises.
    """
  )

  attr(:badge, :string,
    default: nil,
    doc: """
    Small text in the bottom-right corner of a `chrome={:minimal}` editor,
    saying what the input is ("task"). None by default (`nil` or `""`).
    Not drawn with the full chrome.
    """
  )

  attr(:inset, :boolean,
    default: true,
    doc: """
    With `chrome={:minimal}`: `false` drops the surface's padding and makes
    the minimum height one line, for an editor that sits inside the host's
    own padded box. The padding can also be set outright with the CSS
    variable `--leaf-minimal-padding`; Leaf's own rules have zero
    specificity, so any host rule wins.
    """
  )

  attr(:submit_on_enter, :boolean,
    default: nil,
    doc: """
    Enter sends `{:leaf_submit, %{editor_id, markdown, html}}` to the
    parent instead of starting a new paragraph; Shift+Enter still breaks
    the line. Defaults to `true` with `chrome={:minimal}` and `false`
    otherwise. Enter inside an open suggestion list picks the item, and
    an empty editor submits nothing. Leaf does not clear itself: reply
    with `send_update(Leaf, id: …, action: :set_content, content: "")`.
    """
  )

  attr(:slash_menu, :boolean,
    default: nil,
    doc: """
    Typing `/` at the start of a line (or after a space) opens a menu of
    blocks and formats to insert. Defaults to `true`, and to `false` with
    `chrome={:minimal}`.
    """
  )

  attr(:table_controls, :boolean,
    default: true,
    doc: """
    Controls on tables in visual and hybrid mode: hovering a cell shows a
    small button with a menu to insert, move, duplicate, align and delete
    rows and columns (also on right-click in a cell; Shift+right-click
    keeps the browser's menu), and a `+` on the line between two rows or
    columns inserts one there. `false` leaves tables with the toolbar's
    table menu only.
    """
  )

  attr(:height, :string,
    default: nil,
    doc: ~s|Surface height. `nil` means `"480px"`, or `"auto"` with `chrome={:minimal}`.|
  )

  attr(:min_height, :string, default: nil)
  attr(:max_height, :string, default: nil)
  attr(:debounce, :integer, default: 400)
  attr(:flush_on_blur, :boolean, default: true)
  attr(:emit_events, :boolean, default: false)

  attr(:autofocus, :boolean,
    default: false,
    doc:
      "Put the caret in the editor, at the end, as soon as it mounts — for an editor opened to be typed in straight away."
  )

  attr(:notify, :any,
    default: nil,
    doc: """
    Where Leaf's messages go. `nil` sends them to the LiveView, as always.
    `{module, id}` sends each one to that LiveComponent instead, as
    `send_update(module, id: id, leaf: message)` — for an editor inside a
    component, which shares the LiveView's process and has no `handle_info`.
    """
  )

  attr(:toolbar_extra, :list,
    default: [],
    doc: """
    Host-defined toolbar buttons. Each entry is a map (atom or string
    keys):

    - `:id` — required; echoed back as `{:leaf_toolbar_action, %{id: id}}`
    - `:label` — text shown on the button
    - `:title` — tooltip / aria-label
    - `:icon` — **rendered as raw markup** so an inline `<svg>` works.
      That makes it trusted HTML: never build it from user-influenced
      input, or you have an XSS. Use `:glyph` for a built-in icon name
      instead when you don't need custom artwork.
    - `:glyph` — name of a bundled icon, used in the overflow menus
    - `:class` — extra classes on the button
    - `:collapse` — `false` pins the button to the main toolbar row
      instead of letting it fold into the "More" menu when the toolbar
      gets narrow. Use it for the actions your documents are actually
      built from; leave it unset for secondary tools.
    - `:plugin` — a plugin's name (one in `plugins`): the click goes to that
      plugin in the browser instead of the LiveView, with `:data` (any
      JSON-able value) — see "Plugins".
    """
  )

  attr(:plugins, :map,
    default: %{},
    doc: """
    The plugins this editor runs, by name, each with its settings (a
    JSON-able map): `%{"leaf_ai" => %{...}}`. See "Plugins".
    """
  )

  attr(:ai_actions, :list,
    default: [],
    doc: """
    The AI writing helper's actions (off when empty). Each is a map with an
    `:id`, echoed back in `{:leaf_ai_request, %{action: id}}`, and a
    `:label` shown in the toolbar's AI menu (the host translates it). See
    "AI writing helper".
    """
  )

  attr(:toolbar_layout, :atom, default: :fixed, values: [:fixed, :floating, :both])

  attr(:tag_edit, :any,
    default: nil,
    doc: """
    Who edits a preserved tag when the writer double-clicks its block (or
    presses Enter on a selected one). `nil` (the default): Leaf, with its
    raw source editor. `:host`, or a list of tag names (`["Video", "Image"]`):
    the host, for those tags — Leaf sends `{:leaf_tag_edit, %{…}}` instead of
    opening its editor, and the host answers with `action: :replace_tag`,
    `:release_tag` or `:edit_tag_source`. See "Editing a preserved tag with
    your own form" in the README.
    """
  )

  attr(:preserve_tags, :list,
    default: [],
    doc: """
    Custom component tag names (`["Hero", "Showcase"]`) to protect from
    the HTML round-trip. **Required** for any content using such tags —
    see the "Custom component tags" section; without it the visual and
    hybrid surfaces flatten them into loose paragraphs.
    """
  )

  attr(:media_url, :any,
    default: nil,
    doc: """
    A function `(tag_name, attrs) -> url | nil` that lets a host say which
    picture a preserved tag stands for. `attrs` is a map of the tag's
    attributes (`%{"file_uuid" => "…", "alt" => "…"}`); return a URL to draw
    it as a thumbnail, or `nil` for none. Leaf cannot guess that a
    `file_uuid` is an image or turn it into a URL, so without this a
    `<Image file_uuid="…"/>` or a `<Gallery>` of them previews as text.
    Asked while the document is drawn, and again when a tag is inserted from
    the host, so keep it cheap. A raise is treated as `nil`.
    """
  )

  attr(:tag_previews, :map,
    default: %{},
    doc: """
    How a preserved tag looks in the editor, as `%{"Tag" => kind}`. By
    default every preserved tag is the same generic box (nameplate, title,
    attributes as a faint source line), which tells a writer little about
    what the component will be. A kind draws it like the thing it is:

    - `:headline` — the body text, set large. Attributes stay out of sight.
    - `:split` — a picture beside its text, on the side the tag's `side`
      attribute names (default left). The picture is the host's `:media_url`
      or an image-shaped `src`; with none, a placeholder says so.
    - `:button` — the body or `label`, drawn as a button, with its `href`.
    - `:frame` — an embedded page: its `title`, `src` and `height`.
    - `:audio` — a player bar with the tag's `title`.

    A tag with no entry, or an unknown kind, keeps the generic box. Only the
    block form (a tag on its own line) uses a kind; inline tags stay words.
    """
  )

  attr(:maxlength, :integer,
    default: nil,
    doc: """
    Character cap, kept by the browser while typing and pasting. It is a
    courtesy to the writer, not a guarantee: a host that must enforce a
    length validates the text it saves.
    """
  )

  attr(:spellcheck, :boolean, default: true)
  attr(:dir, :string, default: "ltr", values: ["ltr", "rtl", "auto"])
  attr(:smart_typography, :boolean, default: false)
  attr(:export, :boolean, default: false)
  attr(:protect_navigation, :boolean, default: false)

  attr(:save_status, :atom,
    default: nil,
    values: [nil, :saved, :saving, :unsaved]
  )

  attr(:suggestions, :list, default: [])

  # Obsidian-style `[[Target]]` links. `%{resolve: true}` turns the decoration
  # on and asks the host to resolve targets; only the host knows which notes
  # exist. Off by default, so a document using `[[…]]` for something else is
  # untouched.
  attr(:wiki_links, :any, default: nil)

  # Mention tokens — `@[type:id|Label]` (a person) and `#[type:id|Label]` (a
  # record), phoenix_kit's mention grammar — shown as "@Label" / "#Label"
  # chips instead of their source, and kept byte for byte when the document
  # is written back (visual mode would otherwise escape the `[`). Leaf only
  # displays them: what the popup offers, and what a mention links to, are the
  # host's (`suggestions`). Off by default. Each chip carries the token's
  # parts — `data-leaf-mention-type` ("user", "project", …) and
  # `data-leaf-mention-id` — beside `data-leaf-mention-raw`, so a host can
  # style or decorate it (a face beside a person) with its own CSS or JS.
  attr(:mentions, :boolean, default: false)

  # Multi-user editing. `%{operations: true}` makes the editor emit what
  # CHANGED alongside the snapshot it already sends, which is what a host needs
  # to merge two people's edits. `%{awareness: true}` additionally reports
  # where this editor's caret is, and renders the carets the host sends back.
  # Both off by default; a host that only wants the markdown sees exactly the
  # traffic it always did.
  attr(:collaboration, :any, default: nil)
  # Diagnostics for dead keystrokes: arms the typing/mouse trace and mirrors
  # it into an on-page panel, so a reporter can paste what happened without
  # opening a console. A debugging aid, not a shipping switch.
  attr(:debug_typing, :boolean, default: false)
  attr(:gettext_backend, :any, default: nil)
  # The language of Leaf's own strings ("et", "pt-BR"): see "Gettext" in the
  # moduledoc. nil: the host backend's locale, else Gettext's global one.
  attr(:locale, :string, default: nil)
  attr(:upload_handler, :any, default: nil)
  attr(:sync_input_name, :string, default: nil)
  attr(:class, :string, default: nil)

  attr(:script_nonce, :string,
    default: "",
    doc: """
    CSP nonce applied to the bundle-presence `<script>` (see
    `:bundle_check`), and to the inline `<style>` block unless
    `:style_nonce` is given.
    """
  )

  attr(:style_nonce, :string,
    default: nil,
    doc: """
    CSP nonce for the inline `<style>` block, for a page whose
    `style-src` allows only nonced styles. Defaults to `:script_nonce`
    for the block. Giving it also moves the editor's few inline `style`
    attributes, which such a policy blocks, into `data-leaf-style`, applied
    by the hook. The stylesheet the JS bundle adds takes its nonce from the
    page. See "Content-Security-Policy" in the README.
    """
  )

  attr(:appearance, :map,
    default: nil,
    doc: """
    The writing surface's font, text size, line spacing and column width,
    for a host that lets each writer choose: `%{font_family: :serif,
    font_size: 18, line_height: 1.7, column_width: "68ch"}`. Change it at
    any time — the text reflows in place, keeping the caret and unsaved
    edits. `nil` is Leaf's defaults. See `Leaf.Appearance`.
    """
  )

  attr(:bundle_check, :boolean,
    default: true,
    doc: """
    Emit the tiny inline `<script>` that logs a console error when the
    Leaf JS hook never attaches — the difference between "the editor
    silently does nothing" and a one-line diagnosis.

    Set `false` for a host whose CSP forbids inline scripts and which
    cannot supply a `script_nonce`; the check is a diagnostic, nothing
    depends on it. Everything else about the editor is unaffected.
    """
  )

  attr(:loading_preset, :atom,
    default: :random,
    values: [
      :default,
      :random,
      :unpuzzling,
      :brewing,
      :polishing,
      :composing,
      :crafting,
      :tidying
    ]
  )

  attr(:loading_text, :string, default: nil)
  attr(:rest, :global)

  def leaf_editor(assigns) do
    ~H"""
    <.live_component module={Leaf} {assigns} />
    """
  end

  @impl true
  def mount(socket) do
    {:ok,
     socket
     |> assign_new(:content, fn -> "" end)
     |> assign_new(:html_mode, fn -> false end)
     |> assign_new(:preset, fn -> :advanced end)
     |> assign_new(:variables, fn -> [] end)
     |> assign_new(:toolbar, fn -> [] end)
     |> assign_new(:deny, fn -> [] end)
     |> assign_new(:placeholder, fn -> "Write something..." end)
     |> assign_new(:height, fn -> nil end)
     |> assign_new(:chrome, fn -> :full end)
     |> assign_new(:badge, fn -> nil end)
     |> assign_new(:submit_on_enter, fn -> nil end)
     |> assign_new(:slash_menu, fn -> nil end)
     |> assign_new(:table_controls, fn -> true end)
     |> assign_new(:inset, fn -> true end)
     |> assign_new(:min_height, fn -> nil end)
     |> assign_new(:max_height, fn -> nil end)
     |> assign_new(:debounce, fn -> 400 end)
     |> assign_new(:flush_on_blur, fn -> true end)
     |> assign_new(:autofocus, fn -> false end)
     |> assign_new(:emit_events, fn -> false end)
     |> assign_new(:toolbar_extra, fn -> [] end)
     |> assign_new(:ai_actions, fn -> [] end)
     |> assign_new(:plugins, fn -> %{} end)
     |> assign_new(:toolbar_layout, fn -> :fixed end)
     |> assign_new(:preserve_tags, fn -> [] end)
     |> assign_new(:tag_edit, fn -> nil end)
     |> assign_new(:maxlength, fn -> nil end)
     |> assign_new(:spellcheck, fn -> true end)
     |> assign_new(:dir, fn -> "ltr" end)
     |> assign_new(:smart_typography, fn -> false end)
     |> assign_new(:export, fn -> false end)
     |> assign_new(:protect_navigation, fn -> false end)
     |> assign_new(:save_status, fn -> nil end)
     |> assign_new(:suggestions, fn -> [] end)
     |> assign_new(:wiki_links, fn -> nil end)
     |> assign_new(:mentions, fn -> false end)
     |> assign_new(:collaboration, fn -> nil end)
     |> assign_new(:debug_typing, fn -> false end)
     |> assign_new(:gettext_backend, fn -> nil end)
     |> assign_new(:locale, fn -> nil end)
     |> assign_new(:readonly, fn -> false end)
     |> assign_new(:upload_handler, fn -> nil end)
     |> assign_new(:sync_input_name, fn -> nil end)
     |> assign_new(:loading_preset, fn -> :random end)
     |> assign_new(:loading_text, fn -> nil end)
     |> assign_new(:class, fn -> nil end)
     |> assign_new(:script_nonce, fn -> "" end)
     |> assign_new(:style_nonce, fn -> nil end)
     |> assign_new(:appearance, fn -> nil end)
     |> assign_new(:bundle_check, fn -> true end)}
  end

  @impl true
  def update(%{action: :insert_image, url: url} = assigns, socket) do
    alt = Map.get(assigns, :alt, "")

    {:ok,
     push_event(socket, "leaf-command:#{socket.assigns.id}", %{
       action: "insert_image",
       url: url,
       alt: alt
     })}
  end

  def update(%{action: :insert_video, url: url} = assigns, socket) do
    poster = Map.get(assigns, :poster, "")

    {:ok,
     push_event(socket, "leaf-command:#{socket.assigns.id}", %{
       action: "insert_video",
       url: url,
       poster: poster
     })}
  end

  # Replacing the content programmatically is not a user edit, so the
  # dirty snapshot is re-baselined alongside it — otherwise loading a
  # different version (or a collaborative sync) leaves `protect_navigation`
  # accusing the writer of unsaved work they never did. `mark_saved: false`
  # opts out, for the rare case where the new content really is a draft.
  def update(%{action: :set_content, content: content} = assigns, socket) do
    {:ok, replace_document(socket, content, Map.get(assigns, :mark_saved, true) != false)}
  end

  # Ask the editor for the text it is holding. Sent when its fingerprint does
  # not match the host's, so the host can report which character parted company
  # rather than only that something did.
  def update(%{action: :debug_snapshot}, socket) do
    {:ok, push_event(socket, "leaf-debug-snapshot:#{socket.assigns.id}", %{})}
  end

  # Tell the editor which version of the document it is now working from, so
  # the next edit it sends says what it was written against. Sent to the author
  # of an edit once the host has placed it; peers learn it from the operation.
  def update(%{action: :revision, revision: revision} = assigns, socket) do
    {:ok,
     socket
     |> assign(:collab_revision, revision)
     |> assign(:collab_settled_seq, Map.get(assigns, :seq))
     |> push_event("leaf-revision:#{socket.assigns.id}", %{
       revision: revision,
       # Which of this editor's own edits this settles. Until an edit is
       # settled it has to be counted when placing everybody else's.
       seq: Map.get(assigns, :seq)
     })}
  end

  # Show other people's carets in this editor. `cursors` is a list of
  # `%{id:, label:, color:, offset:}`, and an empty list clears them.
  #
  # The offset is a character position in the document's rendered text with
  # hybrid mode's markdown markers excluded — the coordinate system `awareness`
  # reports in, chosen because it is the same in every session viewing the
  # document, which a raw DOM offset is not: hybrid shows the markdown of
  # whichever block that session's own caret is in.
  def update(%{action: :peer_cursors, cursors: cursors}, socket) do
    {:ok,
     push_event(socket, "leaf-peer-cursors:#{socket.assigns.id}", %{
       cursors: Enum.map(cursors, &normalize_cursor/1)
     })}
  end

  @doc """
  Apply someone else's edit to this editor without disturbing the local caret.

  `content` is the full document after the edit and `op` is the splice that
  produced it (`%{at:, remove:, insert:}`), in markdown character offsets.
  Both are needed: the HTML is rendered from `content` because markdown→HTML
  only happens here on the server, while `op` is what lets the client work out
  where the caret should end up.

  Nothing about this is collaboration-specific — a host replaying an edit log
  or streaming a generated document can use it the same way. It is a sibling of
  `:set_content`, differing only in that it preserves the selection instead of
  resetting it, and does not reset the undo stack.
  """
  def update(%{action: :apply_operation, content: content, op: op}, socket) do
    deny = Map.get(socket.assigns, :deny, [])
    sanitized_markdown = sanitize_markdown(content, deny)

    html =
      sanitized_markdown
      |> markdown_to_html(render_opts(socket))
      |> sanitize_html(deny)

    resync? = Map.get(op, :resync, false) == true

    {:ok,
     socket
     |> put_live_content(sanitized_markdown)
     |> assign(:visual_html, html)
     # Not `assign_rendered/3` for an ordinary edit: the editor applies it
     # itself from the event below, and what the template draws from is
     # `phx-update="ignore"` in the browser. Assigning it sent the whole
     # document down the socket three more times per keystroke of every
     # peer — the surface's html and both textareas (Leaf #26). A wholesale
     # replacement still moves the template's copy along.
     |> then(&if(resync?, do: assign_rendered(&1, sanitized_markdown, html), else: &1))
     |> assign(:collab_revision, Map.get(op, :revision))
     |> push_event("leaf-remote-operation:#{socket.assigns.id}", %{
       content: sanitized_markdown,
       html: html,
       at: Map.get(op, :at, 0),
       remove: Map.get(op, :remove, 0),
       insert: Map.get(op, :insert, ""),
       rendered: normalize_rendered(Map.get(op, :rendered)),
       revision: Map.get(op, :revision),
       # Whose edit and which of theirs, when the host says (see
       # `Leaf.Collab`): lets the editor leave that person's caret alone if
       # it was reported with this edit already in it.
       by: op |> Map.get(:by) |> then(&if(&1, do: to_string(&1))),
       seq: Map.get(op, :seq),
       # A wholesale settle-up rather than one edit: the editor drops whatever
       # it still had in the air instead of trying to place this against it.
       resync: Map.get(op, :resync, false) == true
     })}
  end

  # A denied mode is ignored outright rather than redirected: the deny list
  # is one rule, not a default the host can talk its way past. (The client
  # resolves `[data-mode-tab="…"]` to perform the switch, and that button
  # does not exist for a denied mode, so it degrades quietly there too.)
  def update(%{action: :set_mode, mode: mode}, socket)
      when mode in [:visual, :hybrid, :markdown, :html] do
    deny = effective_deny(socket.assigns)

    if mode_denied?(mode, deny) do
      {:ok, socket}
    else
      {:ok,
       socket
       |> assign(:mode, mode)
       |> push_event("leaf-command:#{socket.assigns.id}", %{
         action: "set_mode",
         mode: to_string(mode)
       })}
    end
  end

  def update(%{action: :insert_markdown} = assigns, socket) do
    text = Map.get(assigns, :text, "")

    payload = %{action: "insert_markdown", text: text}

    # A text that is exactly one preserved tag goes in as the finished chip,
    # drawn here with the same code (and the host's `:media_url`) as when the
    # document loads. The browser can only draw a bare approximation: no
    # markdown renderer, no way to turn a `file_uuid` into a picture.
    payload =
      case inserted_chip(text, socket) do
        nil -> payload
        extra -> Map.merge(payload, extra)
      end

    {:ok, push_event(socket, "leaf-command:#{socket.assigns.id}", payload)}
  end

  # Bookmarks (#15): replace the passage a `toolbar_extra` action bookmarked,
  # or forget it. The answer comes back as `{:leaf_bookmark, …}`.
  def update(%{action: :apply_bookmark, bookmark: bookmark} = assigns, socket)
      when is_binary(bookmark) do
    {:ok,
     push_event(socket, "leaf-command:#{socket.assigns.id}", %{
       action: "apply_bookmark",
       bookmark: bookmark,
       markdown: to_string(Map.get(assigns, :markdown, ""))
     })}
  end

  # To a plugin in the browser (`Leaf.push_plugin/4`).
  def update(%{action: :plugin_push, plugin: plugin, event: event} = assigns, socket) do
    {:ok,
     push_event(socket, "leaf-command:#{socket.assigns.id}", %{
       action: "plugin",
       plugin: to_string(plugin),
       event: to_string(event),
       payload: Map.get(assigns, :payload) || %{}
     })}
  end

  # `error:` (optional) is shown on a passage the AI writing helper locked.
  def update(%{action: :discard_bookmark, bookmark: bookmark} = assigns, socket)
      when is_binary(bookmark) do
    payload = %{action: "discard_bookmark", bookmark: bookmark}

    payload =
      if is_binary(assigns[:error]), do: Map.put(payload, :error, assigns[:error]), else: payload

    {:ok, push_event(socket, "leaf-command:#{socket.assigns.id}", payload)}
  end

  # Reply to a `{:leaf_suggest, …}` request. `trigger`, `query` and `seq` are
  # echoed straight back so the client can drop replies that a later keystroke
  # already superseded — keystrokes routinely outrun a server round trip.
  def update(%{action: :suggestions} = assigns, socket) do
    {:ok,
     push_event(socket, "leaf-suggestions:#{socket.assigns.id}", %{
       trigger: to_string(Map.get(assigns, :trigger, "")),
       query: to_string(Map.get(assigns, :query, "")),
       seq: Map.get(assigns, :seq),
       results: normalize_suggestion_results(Map.get(assigns, :results, []))
     })}
  end

  # Reply to a `{:leaf_resolve_links, …}` request. `seq` is echoed back so the
  # client can drop an answer a later edit already superseded — the same guard
  # the suggestion round trip uses, and for the same reason: typing routinely
  # outruns a server round trip.
  def update(%{action: :link_targets} = assigns, socket) do
    {:ok,
     push_event(socket, "leaf-link-targets:#{socket.assigns.id}", %{
       seq: Map.get(assigns, :seq),
       targets: normalize_link_targets(Map.get(assigns, :targets, %{}))
     })}
  end

  # A bare flush produces an ordinary `{:leaf_changed, …}` and nothing
  # else — the historical behaviour. Passing `ref:` opts into a second,
  # identifiable `{:leaf_flushed, %{ref: …}}` so a host can *await* the
  # flush (save-before-navigate) instead of guessing which `:leaf_changed`
  # was the answer. The ref is echoed verbatim; keep it JSON-encodable.
  # The host's answer to `{:leaf_tag_edit, …}` (`tag_edit`, Leaf #28).
  #
  # `:replace_tag` swaps the block for `markdown` (the tag's new source) as
  # one Undo step, with an ordinary `{:leaf_changed, …}` after it; the
  # outcome comes back as `{:leaf_tag_replaced, %{ref:, status:}}` —
  # `:applied`, `:conflict` (the block was edited or deleted meanwhile) or
  # `:unknown` (no such ref). `:release_tag` forgets the ref.
  # `:edit_tag_source` opens Leaf's own source editor on the block after all.
  def update(%{action: action, ref: ref} = assigns, socket)
      when action in [:replace_tag, :release_tag, :edit_tag_source] do
    {:ok,
     push_event(socket, "leaf-command:#{socket.assigns.id}", %{
       action: Atom.to_string(action),
       ref: to_string(ref),
       markdown: if(action == :replace_tag, do: to_string(Map.get(assigns, :markdown, "")))
     })}
  end

  def update(%{action: :flush} = assigns, socket) do
    {:ok,
     push_event(socket, "leaf-command:#{socket.assigns.id}", %{
       action: "flush",
       ref: Map.get(assigns, :ref)
     })}
  end

  # Focus the editor, caret at the end (default) or the start. For a focus
  # that must happen inside a user gesture (a phone raising its keyboard),
  # call `el.leafFocus({at: "end"})` on the editor's element from host JS
  # instead: a server round trip arrives too late.
  # The AI writing helper: an action started from the server
  # (`Leaf.AI.run_action/2`) on the writer's current paragraph.
  def update(%{action: :ai_run, ai_action: ai_action}, socket) when is_binary(ai_action) do
    {:ok,
     push_event(socket, "leaf-command:#{socket.assigns.id}", %{
       action: "ai_run",
       ai_action: ai_action
     })}
  end

  def update(%{action: :focus} = assigns, socket) do
    at = if Map.get(assigns, :at) in [:start, "start"], do: "start", else: "end"
    {:ok, push_event(socket, "leaf-command:#{socket.assigns.id}", %{action: "focus", at: at})}
  end

  # With `content`, the client takes that text as its saved baseline, not
  # whatever the editor holds when the command arrives — so an edit made
  # while the host was writing stays unsaved.
  def update(%{action: :mark_saved} = assigns, socket) do
    payload =
      case Map.get(assigns, :content) do
        content when is_binary(content) -> %{action: "mark_saved", content: content}
        _ -> %{action: "mark_saved"}
      end

    {:ok, push_event(socket, "leaf-command:#{socket.assigns.id}", payload)}
  end

  def update(assigns, socket) do
    {parent_mode, assigns} = Map.pop(assigns, :mode, :hybrid)
    new_document = new_document(assigns, socket)
    assigns = keep_live_content(assigns, socket)

    socket =
      socket
      |> assign(assigns)
      |> assign_new(:mode, fn -> parent_mode end)
      # Read by the hook once, when it mounts. Rendered from the live content
      # it would ride the whole document down in every diff after every edit.
      |> then(&assign_new(&1, :initial_markdown, fn -> &1.assigns.content end))

    deny = effective_deny(socket.assigns)
    validate_deny!(deny)
    validate_notify!(Map.get(socket.assigns, :notify))
    chrome = validate_chrome!(Map.get(socket.assigns, :chrome, :full), deny)

    mode =
      if chrome == :minimal, do: :hybrid, else: normalize_mode(socket.assigns.mode, deny)

    socket =
      socket
      |> assign(:mode, mode)
      |> assign(:height, socket.assigns[:height] || default_height(chrome))

    socket =
      assign_new(socket, :visual_html, fn ->
        warn_unpreserved_tags(socket.assigns.content, preserve_tags(socket))

        socket.assigns.content
        |> sanitize_markdown(deny)
        |> markdown_to_html(render_opts(socket))
        |> sanitize_html(deny)
      end)

    socket =
      socket
      |> assign_new(:rendered_markdown, fn -> socket.assigns.content end)
      |> assign_new(:rendered_html, fn -> socket.assigns.visual_html end)

    {:ok, if(new_document, do: replace_document(socket, new_document, true), else: socket)}
  end

  # What the template draws the document from: the content as it was when
  # the editor was mounted, or last replaced by the host (`set_content`, a
  # collaborator's operation). Not the live `:content` / `:visual_html`, which
  # every keystroke updates: rendered from those, each keystroke re-rendered
  # the component, and LiveView's patch put back everything the hook had
  # changed on the server's markup (the toolbar's overflow state, the sticky
  # placeholder) — the toolbar wrapped and unwrapped as you typed. The parts
  # that draw the document are `phx-update="ignore"` anyway: the browser
  # holds the text.
  defp assign_rendered(socket, markdown, html) do
    socket
    |> assign(:rendered_markdown, markdown)
    |> assign(:rendered_html, html)
  end

  # A parent that re-renders passes `content` again. Unchanged, it is the
  # document the editor started from, not the one it holds now — taking it
  # would make the next `{:leaf_changed, …}` report text the writer has long
  # since typed over. A text the editor held a moment ago (a save reloaded
  # while the writer typed on) is not taken either. Any other value is kept
  # as the server's copy, but the browser is told only when `document_key`
  # changes (`new_document/2`).
  defp keep_live_content(%{content: content} = assigns, socket) do
    cond do
      match?(%{host_content: ^content}, socket.assigns) -> Map.delete(assigns, :content)
      echo?(content, socket) -> assigns |> Map.delete(:content) |> Map.put(:host_content, content)
      true -> Map.put(assigns, :host_content, content)
    end
  end

  defp keep_live_content(assigns, _socket), do: assigns

  # The document in the editor, the server's copies of it and the one the
  # template draws from, all replaced; the browser is told in the same diff.
  defp replace_document(socket, content, mark_saved?) do
    deny = Map.get(socket.assigns, :deny, [])
    sanitized_markdown = sanitize_markdown(content, deny)

    html =
      sanitized_markdown
      |> markdown_to_html(render_opts(socket))
      |> sanitize_html(deny)

    # A new document: what the editor held before it is no echo any more
    # (going back to the record opened a moment ago replaces again).
    socket
    |> assign(:content, sanitized_markdown)
    |> assign(:recent_texts, [text_key(sanitized_markdown)])
    |> assign(:visual_html, html)
    |> assign_rendered(sanitized_markdown, html)
    |> push_event("leaf-command:#{socket.assigns.id}", %{
      action: "set_content",
      content: sanitized_markdown,
      html: html,
      mark_saved: mark_saved?
    })
  end

  # Another record opened under the same `id`, which the host says by
  # changing `document_key`: its `content` replaces the document, as with
  # `set_content`. Storing it was not enough: the browser part of the editor
  # is `phx-update="ignore"`, so it went on showing the old document and the
  # next keystroke sent that back as the content.
  #
  # Only the key decides. In 0.18.1 and 0.18.2 any changed `content` did,
  # and hosts hand the text back in forms the editor never held: comments
  # rewrites a mention token (and the document was replaced under the
  # writer's caret); publishing assigns a restored text while sending its own
  # `set_content` with `mark_saved: false` (and the replacement marked it
  # saved first).
  defp new_document(assigns, %{assigns: %{host_content: host} = current})
       when is_map_key(assigns, :document_key) do
    if Map.get(current, :document_key) != assigns.document_key do
      case Map.get(assigns, :content, host) do
        content when is_binary(content) -> content
        _ -> nil
      end
    end
  end

  defp new_document(_assigns, _socket), do: nil

  # A text this editor held since its document was last replaced. Kept as the
  # live content's own: taking it would set the server's copy back to text the
  # browser no longer shows.
  defp echo?(content, %{assigns: %{host_content: _} = current}),
    do: text_key(content) in Map.get(current, :recent_texts, [])

  defp echo?(_content, _socket), do: false

  @recent_texts 32

  # Every text the editor comes to hold goes through here, so a parent
  # handing one back is known for an echo (`new_document/2`).
  defp put_live_content(socket, text) do
    recent = [text_key(text) | Map.get(socket.assigns, :recent_texts, [])]

    socket
    |> assign(:content, text)
    |> assign(:recent_texts, Enum.take(Enum.uniq(recent), @recent_texts))
  end

  defp text_key(text) when is_binary(text), do: :erlang.phash2(String.trim(text))
  defp text_key(_text), do: nil

  @doc false
  def strip_denied(markdown, deny) when is_binary(markdown) and is_list(deny),
    do: sanitize_markdown(markdown, deny)

  @impl true
  def render(assigns) do
    Process.put(:leaf_gettext_backend, assigns[:gettext_backend])
    Process.put(:leaf_locale, assigns[:locale])

    deny = effective_deny(assigns)
    validate_deny!(deny)
    minimal = assigns[:chrome] == :minimal

    allowed_modes =
      if minimal, do: [:hybrid], else: Enum.reject(@mode_order, &mode_denied?(&1, deny))

    {pinned_extra, overflow_extra} =
      Enum.split_with(assigns[:toolbar_extra] || [], &(efetch(&1, :collapse) == false))

    assigns =
      assigns
      |> assign(:ai_items, normalize_ai_actions(assigns[:ai_actions]))
      |> assign(:effective_deny, deny)
      |> assign(:suggest_configs, normalized_suggestions(assigns[:suggestions] || []))
      |> assign(:allowed_modes, allowed_modes)
      # A lone tab is a dead affordance — nothing to switch to. Hide the
      # switcher entirely rather than render it.
      |> assign(:show_mode_switcher, length(allowed_modes) > 1)
      |> assign(:minimal, minimal)
      |> assign(:submit_on_enter?, submit_on_enter?(assigns))
      |> assign(:height, assigns[:height] || default_height(assigns[:chrome]))
      |> assign(:min_height, assigns[:min_height] || minimal_min_height(minimal, assigns[:inset]))
      |> assign(:badge_shown, minimal and assigns[:badge] not in [nil, ""])
      |> assign(:strict_styles, assigns[:style_nonce] not in [nil, ""])
      |> assign(:pinned_extra, pinned_extra)
      |> assign(:overflow_extra, overflow_extra)

    ~H"""
    <div
      id={@id}
      phx-hook="Leaf"
      class={["min-w-0", @class]}
      {inline_style(@strict_styles, "container-type: inline-size; container-name: leaf-editor;")}
      data-leaf-mount-state="loading"
      data-editor-id={@id}
      data-leaf-plugins={plugins_json(@plugins)}
      data-mode={to_string(@mode)}
      data-leaf-i18n={client_strings_json()}
      data-placeholder={@placeholder}
      data-initial-markdown={@initial_markdown}
      data-debounce={@debounce}
      data-flush-on-blur={to_string(@flush_on_blur)}
      data-autofocus={to_string(@autofocus)}
      data-emit-events={to_string(@emit_events)}
      data-preserve-tags={
        Enum.map_join(preserve_tags_for(assigns), ",", &String.downcase(to_string(&1)))
      }
      data-leaf-preset={to_string(@preset)}
      data-leaf-variables={variables_json(@variables)}
      data-tag-edit={tag_edit_attr(@tag_edit)}
      data-toolbar-layout={if @minimal, do: "fixed", else: to_string(@toolbar_layout)}
      data-leaf-chrome={if @minimal, do: "minimal", else: "full"}
      data-leaf-inset={to_string(@inset != false)}
      data-leaf-badge-shown={to_string(@badge_shown)}
      data-submit-on-enter={to_string(@submit_on_enter?)}
      data-leaf-slash-menu={to_string(slash_menu?(assigns))}
      data-leaf-table-controls={to_string(@table_controls != false)}
      data-readonly={@readonly}
      data-height={@height}
      data-min-height={@min_height}
      data-max-height={@max_height}
      data-maxlength={@maxlength}
      data-smart-typography={to_string(@smart_typography)}
      data-protect-navigation={to_string(@protect_navigation)}
      data-has-upload={to_string(@upload_handler != nil)}
      data-sync-input-name={@sync_input_name}
      data-leaf-js-version={js_version()}
      data-hashtags={to_string(hashtag_trigger?(@suggest_configs))}
      data-collab-operations={to_string(collab_operations?(@collaboration))}
      data-collab-awareness={to_string(collab_awareness?(@collaboration))}
      data-collab-debug={to_string(collab_debug?(@collaboration))}
      data-collab-interval={collab_interval(@collaboration)}
      data-debug-typing={to_string(@debug_typing == true)}
      data-collab-revision={collab_revision(@collaboration)}
      data-wikilinks={to_string(wiki_links_enabled?(@wiki_links))}
      data-mentions={to_string(@mentions == true)}
      data-wikilinks-resolve={to_string(wiki_links_resolve?(@wiki_links))}
      data-wikilinks-follow={wiki_links_follow(@wiki_links)}
      data-deny-links={to_string(:links in @deny)}
      data-deny-images={to_string(:images in @deny)}
      data-deny-video={to_string(:video in @deny)}
      data-deny-visual-mode={to_string(:visual_mode in @deny)}
      data-deny-hybrid-mode={to_string(:hybrid_mode in @deny)}
      data-deny-markdown-mode={to_string(:markdown_mode in @deny)}
      data-deny-html-mode={to_string(:html_mode in @effective_deny)}
      data-fallback-mode={to_string(List.first(@allowed_modes))}
      data-appearance={Leaf.Appearance.to_json(@appearance)}
    >
      {loading_state_style_tag(@height, @style_nonce || @script_nonce)}
      <%= if @bundle_check do %>{bundle_check_script_tag(@script_nonce)}<% end %>

      <%!-- Inline-suggestion trigger configs. Rendered only when the host
           passes `suggestions`, so an editor without them gets exactly the
           markup (and exactly the listeners) it got before this existed. --%>
      <div
        :if={@suggest_configs != []}
        hidden
        data-leaf-suggestions
        data-t-searching={t("Searching…")}
        data-t-no-matches={t("No matches")}
        data-t-create={t("Create")}
        data-t-results={t("results")}
      >
        <span
          :for={s <- @suggest_configs}
          data-leaf-suggest
          data-trigger={s.trigger}
          data-boundary={s.boundary}
          data-token={s.token}
          data-first-char={s.first_char}
          data-min-chars={s.min_chars}
          data-max-length={s.max_length}
          data-debounce={s.debounce}
          data-max-results={s.max_results}
          data-allow-create={s.allow_create}
          data-keep-trigger={s.keep_trigger}
          data-insert-suffix={s.insert_suffix}
          data-label={s.label}
          data-exclude={s.exclude}
        >
        </span>
      </div>

      <%!-- Toolbar --%>
      <div
        :if={!@minimal}
        id={"#{@id}-toolbar"}
        phx-update="ignore"
        class="flex flex-wrap items-center gap-1 mb-2 p-2 bg-base-200 rounded-lg min-w-0"
        data-visual-toolbar
        data-toolbar-preset={to_string(@preset)}
        leaf-toolbar-pending
      >
        <%= unless @readonly do %>
          <div class="hidden items-center gap-1.5" data-reading-mode-bar>
            <span class="inline-flex items-center gap-1.5 text-xs font-medium opacity-75 px-1.5">
              <.tool_icon name="book-open" />
              <span>{t("Reading mode")}</span>
            </span>
            <button
              type="button"
              data-toolbar-action="readingMode"
              class="btn btn-xs btn-ghost px-2"
              title={t("Exit reading mode")}
              aria-label={t("Exit reading mode")}
            >
              {t("Edit")}
            </button>
          </div>
          <div data-visual-toolbar-buttons class="contents">
            <%!-- Undo/Redo --%>
            <div class="flex items-center gap-0.5 mr-2">
              <button
                type="button"
                data-toolbar-action="undo"
                class="btn btn-xs btn-ghost px-1.5"
                title={t("Undo")}
                aria-label={t("Undo")}
              >
                <.tool_icon name="undo" />
              </button>
              <button
                type="button"
                data-toolbar-action="redo"
                class="btn btn-xs btn-ghost px-1.5"
                title={t("Redo")}
                aria-label={t("Redo")}
              >
                <.tool_icon name="redo" />
              </button>
            </div>

            <div class="divider divider-horizontal mx-0.5 h-6"></div>

            <%!-- Inline Formatting --%>
            <div class="flex items-center gap-0.5 mr-2">
              <%!-- Headings dropdown --%>
              <%= if @preset in [:advanced, :email] do %><div class="relative" data-heading-dropdown>
                <button
                  type="button"
                  class="btn btn-xs btn-ghost px-1.5"
                  title={t("Headings")}
                  aria-label={t("Headings")}
                  data-heading-trigger
                >
                  <span data-heading-trigger-icon><.tool_icon name="heading" /></span>
                  <span
                    data-heading-trigger-label
                    class="hidden text-[11px] font-semibold tracking-tight leading-none"
                  >
                    H
                  </span>
                </button>
                <ul
                  class={leaf_menu_class("hidden left-0")}
                  data-leaf-menu
                  data-heading-menu
                >
                  <li>
                    <button type="button" data-toolbar-action="paragraph">
                      {t("Normal text")}
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      data-toolbar-action="heading1"
                      class="font-bold text-lg"
                    >
                      H1
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      data-toolbar-action="heading2"
                      class="font-bold text-base"
                    >
                      H2
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      data-toolbar-action="heading3"
                      class="font-bold text-sm"
                    >
                      H3
                    </button>
                  </li>
                  <li :if={@preset != :email}>
                    <button
                      type="button"
                      data-toolbar-action="heading4"
                      class="font-bold text-xs"
                    >
                      H4
                    </button>
                  </li>
                  <li :if={@preset != :email}>
                    <button
                      type="button"
                      data-toolbar-action="heading5"
                      class="font-bold text-xs"
                    >
                      H5
                    </button>
                  </li>
                  <li :if={@preset != :email}>
                    <button
                      type="button"
                      data-toolbar-action="heading6"
                      class="font-bold text-xs"
                    >
                      H6
                    </button>
                  </li>
                </ul>
              </div><% end %>
              <button
                type="button"
                data-toolbar-action="bold"
                class="btn btn-xs btn-ghost px-1.5"
                title={t("Bold")}
                aria-label={t("Bold")}
              >
                <.tool_icon name="bold" />
              </button>
              <button
                type="button"
                data-toolbar-action="italic"
                class="btn btn-xs btn-ghost px-1.5"
                title={t("Italic")}
                aria-label={t("Italic")}
              >
                <.tool_icon name="italic" />
              </button>
              <button
                :if={@preset != :email}
                type="button"
                data-toolbar-action="strike"
                class="btn btn-xs btn-ghost px-1.5"
                title={t("Strikethrough")}
                aria-label={t("Strikethrough")}
              >
                <.tool_icon name="strike" />
              </button>
              <%= if @preset == :advanced do %>
                <%!-- More inline formatting (Sup, Sub, Code, Spoiler only — overflowing tools go to the right-edge overflow menu) --%>
                <div class="relative" data-inline-more-dropdown>
                  <button
                    type="button"
                    class="btn btn-xs btn-ghost px-1 opacity-70 hover:opacity-100"
                    title={t("More formatting")}
                    aria-label={t("More formatting")}
                    data-inline-more-trigger
                  >
                    <.tool_icon name="format-more" class="w-3 h-3" />
                  </button>
                  <ul
                    class={leaf_menu_class("hidden left-0")}
                    data-leaf-menu
                    data-inline-more-menu
                  >
                    <li>
                      <button type="button" data-toolbar-action="superscript">
                        <.tool_icon name="superscript" /><span>{t("Superscript")}</span>
                      </button>
                    </li>
                    <li>
                      <button type="button" data-toolbar-action="subscript">
                        <.tool_icon name="subscript" /><span>{t("Subscript")}</span>
                      </button>
                    </li>
                    <li>
                      <button type="button" data-toolbar-action="code">
                        <.tool_icon name="code" /><span>{t("Inline Code")}</span>
                      </button>
                    </li>
                    <li>
                      <button type="button" data-toolbar-action="spoiler">
                        <.tool_icon name="spoiler" /><span>{t("Spoiler")}</span>
                      </button>
                    </li>
                  </ul>
                </div>
              <% else %>
                <button
                  :if={@preset != :email}
                  type="button"
                  data-toolbar-action="code"
                  class="btn btn-xs btn-ghost px-1.5"
                  title={t("Inline Code")}
                  aria-label={t("Inline Code")}
                >
                  <.tool_icon name="code" />
                </button>
              <% end %>
            </div>

            <div class="divider divider-horizontal mx-0.5 h-6" data-toolbar-divider="lists"></div>

            <%!-- Lists --%>
            <div class="flex items-center gap-0.5 mr-2" data-toolbar-section="lists">
              <button
                type="button"
                data-toolbar-action="bulletList"
                data-toolbar-overflow="list-bullet"
                class="btn btn-xs btn-ghost px-1.5"
                title={t("Bullet List")}
                aria-label={t("Bullet List")}
              >
                <.tool_icon name="bullet-list" />
              </button>
              <button
                type="button"
                data-toolbar-action="orderedList"
                data-toolbar-overflow="list-ordered"
                class="btn btn-xs btn-ghost px-1.5"
                title={t("Numbered List")}
                aria-label={t("Numbered List")}
              >
                <.tool_icon name="ordered-list" />
              </button>
              <%= if @preset == :advanced do %><button
                type="button"
                data-toolbar-action="indent"
                data-toolbar-overflow="list-indent"
                class="btn btn-xs btn-ghost px-1.5"
                title={t("Increase Indent")}
                aria-label={t("Increase Indent")}
              >
                <.tool_icon name="indent" />
              </button>
              <button
                type="button"
                data-toolbar-action="outdent"
                data-toolbar-overflow="list-outdent"
                class="btn btn-xs btn-ghost px-1.5"
                title={t("Decrease Indent")}
                aria-label={t("Decrease Indent")}
              >
                <.tool_icon name="outdent" />
              </button><% end %>
            </div>

            <div class="divider divider-horizontal mx-0.5 h-6" data-toolbar-divider="insert"></div>

            <%!-- Insert --%>
            <div class="flex items-center gap-0.5 mr-2" data-toolbar-section="insert">
              <%= unless :links in @deny do %>
                <button
                  type="button"
                  data-toolbar-action="link"
                  data-toolbar-overflow="insert-link"
                  class="btn btn-xs btn-ghost px-1.5"
                  title={t("Insert Link")}
                  aria-label={t("Insert Link")}
                >
                  <.tool_icon name="link" />
                </button>
              <% end %>
              <button
                :if={@preset != :email}
                type="button"
                data-toolbar-action="emoji"
                data-toolbar-overflow="insert-emoji"
                class="btn btn-xs btn-ghost px-1.5"
                title={t("Insert Emoji")}
                aria-label={t("Insert Emoji")}
              >
                <.tool_icon name="emoji" />
              </button>
              <%= if ((@preset == :advanced and :image in @toolbar) or @preset == :email) and :images not in @deny do %>
                <div class="relative inline-flex" data-image-split-btn data-toolbar-overflow="insert-image">
                  <button
                    type="button"
                    class="btn btn-xs btn-ghost px-1.5"
                    title={t("Insert Image")}
                    aria-label={t("Insert Image")}
                    data-image-dropdown-trigger
                  >
                    <.tool_icon name="image" />
                  </button>
                  <ul
                    class={leaf_menu_class("hidden left-0 !z-[10000]")}
                    data-leaf-menu
                    data-image-dropdown-menu
                  >
                    <li>
                      <button type="button" data-toolbar-action="insert-image-upload">
                        <.tool_icon name="upload" />
                        <span>{t("Upload")}</span>
                      </button>
                    </li>
                    <li>
                      <button type="button" data-toolbar-action="insert-image-url">
                        <.tool_icon name="link" />
                        <span>{t("By URL")}</span>
                      </button>
                    </li>
                  </ul>
                </div>
              <% end %>
              <%= if @preset == :email do %>
                <button
                  :if={:links not in @deny}
                  type="button"
                  data-toolbar-action="emailButton"
                  data-toolbar-overflow="insert-button"
                  class="btn btn-xs btn-ghost px-1.5"
                  title={t("Insert Button")}
                  aria-label={t("Insert Button")}
                >
                  <.tool_icon name="email-button" />
                </button>
                <button
                  type="button"
                  data-toolbar-action="horizontalRule"
                  data-toolbar-overflow="insert-divider"
                  class="btn btn-xs btn-ghost px-1.5"
                  title={t("Divider")}
                  aria-label={t("Divider")}
                >
                  <.tool_icon name="horizontal-rule" />
                </button>
                <button
                  :if={@variables != []}
                  type="button"
                  data-toolbar-action="variables"
                  data-toolbar-overflow="insert-variable"
                  class="btn btn-xs btn-ghost px-1.5"
                  title={t("Insert Variable")}
                  aria-label={t("Insert Variable")}
                >
                  <.tool_icon name="variable" />
                </button>
              <% end %>
              <%= if @preset == :advanced and :video in @toolbar and :video not in @deny do %>
                <div class="relative inline-flex" data-video-split-btn data-toolbar-overflow="insert-video">
                  <button
                    type="button"
                    class="btn btn-xs btn-ghost px-1.5"
                    title={t("Insert Video")}
                    aria-label={t("Insert Video")}
                    data-video-dropdown-trigger
                  >
                    <.tool_icon name="video" />
                  </button>
                  <ul
                    class={leaf_menu_class("hidden left-0 !z-[10000]")}
                    data-leaf-menu
                    data-video-dropdown-menu
                  >
                    <li>
                      <button type="button" data-toolbar-action="insert-video-upload">
                        <.tool_icon name="upload" />
                        <span>{t("Upload")}</span>
                      </button>
                    </li>
                    <li>
                      <button type="button" data-toolbar-action="insert-video-url">
                        <.tool_icon name="link" />
                        <span>{t("By URL")}</span>
                      </button>
                    </li>
                  </ul>
                </div>
              <% end %>
              <%= if @preset == :advanced do %><%!-- Table dropdown --%>
              <div class="relative" data-table-dropdown data-toolbar-overflow="insert-table">
                <button
                  type="button"
                  class="btn btn-xs btn-ghost px-1.5"
                  title={t("Table")}
                  aria-label={t("Table")}
                  data-table-trigger
                >
                  <.tool_icon name="table" />
                </button>
                <ul
                  class={leaf_menu_class("hidden left-0")}
                  data-leaf-menu
                  data-table-menu
                >
                  <li>
                    <button type="button" data-toolbar-action="table">
                      <.tool_icon name="table" /><span>{t("Insert Table")}</span>
                    </button>
                  </li>
                  <%!-- The rest act on the table the caret is in, and are
                       shown only while it is in one (`data-table-only`). --%>
                  <li class="menu-title text-xs px-2 pt-1 hidden" data-table-only>{t("Rows")}</li>
                  <li class="hidden" data-table-only>
                    <button type="button" data-toolbar-action="tableAddRow">
                      <.tool_icon name="plus" /><span>{t("Add Row Below")}</span>
                    </button>
                  </li>
                  <li class="hidden" data-table-only>
                    <button type="button" data-toolbar-action="tableRemoveRow">
                      <.tool_icon name="minus" /><span>{t("Remove Row")}</span>
                    </button>
                  </li>
                  <li class="menu-title text-xs px-2 pt-1 hidden" data-table-only>{t("Columns")}</li>
                  <li class="hidden" data-table-only>
                    <button type="button" data-toolbar-action="tableAddCol">
                      <.tool_icon name="plus" /><span>{t("Add Column Right")}</span>
                    </button>
                  </li>
                  <li class="hidden" data-table-only>
                    <button type="button" data-toolbar-action="tableRemoveCol">
                      <.tool_icon name="minus" /><span>{t("Remove Column")}</span>
                    </button>
                  </li>
                  <li class="menu-title text-xs px-2 pt-1 hidden" data-table-only>{t("Column align")}</li>
                  <li class="hidden" data-table-only>
                    <button type="button" data-toolbar-action="tableAlignLeft">
                      <.tool_icon name="align-left" /><span>{t("Align Left")}</span>
                    </button>
                  </li>
                  <li class="hidden" data-table-only>
                    <button type="button" data-toolbar-action="tableAlignCenter">
                      <.tool_icon name="align-center" /><span>{t("Align Center")}</span>
                    </button>
                  </li>
                  <li class="hidden" data-table-only>
                    <button type="button" data-toolbar-action="tableAlignRight">
                      <.tool_icon name="align-right" /><span>{t("Align Right")}</span>
                    </button>
                  </li>
                  <li class="hidden" data-table-only>
                    <button type="button" data-toolbar-action="tableToggleHeader">
                      <.tool_icon name="table-header" /><span>{t("Toggle Header Row")}</span>
                    </button>
                  </li>
                </ul>
              </div>
              <%!-- More inserts --%>
              <div class="relative" data-insert-more-dropdown data-toolbar-overflow="insert-more">
                <button
                  type="button"
                  class="btn btn-xs btn-ghost px-1 opacity-70 hover:opacity-100"
                  title={t("More inserts")}
                  aria-label={t("More inserts")}
                  data-insert-more-trigger
                >
                  <.tool_icon name="insert-more" class="w-3 h-3" />
                </button>
                <ul
                  class={leaf_menu_class("hidden left-0")}
                  data-leaf-menu
                  data-insert-more-menu
                >
                  <li>
                    <button type="button" data-toolbar-action="blockquote">
                      <.tool_icon name="blockquote" /><span>{t("Blockquote")}</span>
                    </button>
                  </li>
                  <li>
                    <button type="button" data-toolbar-action="codeBlock">
                      <.tool_icon name="code-block" /><span>{t("Code Block")}</span>
                    </button>
                  </li>
                  <li>
                    <button type="button" data-toolbar-action="horizontalRule">
                      <.tool_icon name="horizontal-rule" /><span>{t("Horizontal Rule")}</span>
                    </button>
                  </li>
                  <li>
                    <button type="button" data-toolbar-action="detailsBlock">
                      <.tool_icon name="details" /><span>{t("Details / Accordion")}</span>
                    </button>
                  </li>
                  <li>
                    <button type="button" data-toolbar-action="taskList">
                      <.tool_icon name="task-list" /><span>{t("Task List")}</span>
                    </button>
                  </li>
                  <li>
                    <button type="button" data-toolbar-action="callout">
                      <.tool_icon name="callout" /><span>{t("Callout")}</span>
                    </button>
                  </li>
                  <li>
                    <button type="button" data-toolbar-action="symbols">
                      <.tool_icon name="symbols" /><span>{t("Symbols / Date")}</span>
                    </button>
                  </li>
                </ul>
              </div>
              <% end %>
            </div>

            <div class="divider divider-horizontal mx-0.5 h-6" data-toolbar-divider="remove-format"></div>

            <%!-- Clear Formatting --%>
            <div class="flex items-center gap-0.5" data-toolbar-section="remove-format">
              <button
                type="button"
                data-toolbar-action="removeFormat"
                data-toolbar-overflow="remove-format"
                class="btn btn-xs btn-ghost px-2"
                title={t("Remove Formatting")}
                aria-label={t("Remove Formatting")}
              >
                <.tool_icon name="remove-format" />
              </button>
            </div>
          </div>
        <% end %>

        <%!-- Host-defined toolbar buttons (toolbar_extra). Rendered as a
             sibling of the formatting buttons so they stay visible across
             every mode (including HTML, where the formatting buttons hide).
             Each click pushes "toolbar_action" with the button id + the
             current selection; the host LiveView receives
             {:leaf_toolbar_action, %{editor_id, id, selection}}. --%>
        <%!-- Buttons marked `collapse: false` are the host's primary
             actions — the components its documents are built from — so
             they render in a group with no `data-toolbar-overflow` key and
             the compact CSS never folds them into the "More" menu. The
             rest keep the original collapse-on-narrow behaviour. --%>
        <%= if @pinned_extra != [] and not @readonly do %>
          <div class="divider divider-horizontal mx-0.5 h-6" data-toolbar-divider="extra-pinned"></div>
          <div class="flex items-center gap-0.5" data-toolbar-extra data-toolbar-extra-pinned>
            <.toolbar_extra_button :for={btn <- @pinned_extra} btn={btn} />
          </div>
        <% end %>
        <%= if @overflow_extra != [] and not @readonly do %>
          <div class="divider divider-horizontal mx-0.5 h-6" data-toolbar-divider="extra"></div>
          <div class="flex items-center gap-0.5" data-toolbar-extra data-toolbar-overflow="extra">
            <.toolbar_extra_button :for={btn <- @overflow_extra} btn={btn} />
          </div>
        <% end %>

        <%!-- AI writing helper (`ai_actions`). Each item locks the caret's
             paragraphs and asks the host; see "AI writing helper". --%>
        <%= if @ai_items != [] and not @readonly do %>
          <div class="divider divider-horizontal mx-0.5 h-6" data-toolbar-divider="ai"></div>
          <div class="relative" data-leaf-ai-dropdown>
            <button
              type="button"
              class="btn btn-xs btn-ghost px-1.5"
              title={t("AI writing helper") <> " (Ctrl+J)"}
              aria-label={t("AI writing helper")}
              data-leaf-ai-trigger
            >
              <.tool_icon name="sparkles" />
            </button>
            <ul class={leaf_menu_class("hidden right-0")} data-leaf-menu data-leaf-ai-menu>
              <li :for={item <- @ai_items}>
                <button type="button" data-leaf-ai-action={item.id}>
                  <.tool_icon name="sparkles" /><span>{item.label}</span>
                </button>
              </li>
            </ul>
          </div>
        <% end %>

        <%!-- Export / copy (opt-in via export={true}). Client-side actions
             reading the current markdown/HTML; no server round-trip. --%>
        <%= if @export and not @readonly do %>
          <div class="divider divider-horizontal mx-0.5 h-6" data-toolbar-divider="export"></div>
          <div class="flex items-center gap-0.5" data-toolbar-export data-toolbar-overflow="export">
            <button type="button" data-toolbar-action="copyMarkdown" class="btn btn-xs btn-ghost px-2" title={t("Copy as Markdown")} aria-label={t("Copy as Markdown")}>
              <span class="text-xs font-semibold">MD</span>
            </button>
            <button type="button" data-toolbar-action="copyHtml" class="btn btn-xs btn-ghost px-2" title={t("Copy as HTML")} aria-label={t("Copy as HTML")}>
              <span class="text-xs font-semibold">HTML</span>
            </button>
            <button type="button" data-toolbar-action="downloadMarkdown" class="btn btn-xs btn-ghost px-1.5" title={t("Download .md")} aria-label={t("Download .md")}>
              <.tool_icon name="download" />
            </button>
          </div>
        <% end %>

        <%!-- Dedicated right-edge overflow menu: hidden while everything fits,
             appears automatically at the exact edge where tools collapse from. --%>
        <%= if @preset == :advanced and not @readonly do %>
          <div class="relative hidden" data-overflow-more-dropdown>
            <button
              type="button"
              class="btn btn-xs btn-ghost px-1.5"
              title={t("More tools")}
              aria-label={t("More tools")}
              data-overflow-more-trigger
            >
              <.tool_icon name="ellipsis" />
            </button>
            <ul
              class={leaf_menu_class("hidden right-0")}
              data-leaf-menu
              data-overflow-more-menu
            >
              <li class="menu-title text-xs px-2 pt-1 hidden" data-compact-overflow="lists-title">
                {t("Lists")}
              </li>
              <li class="hidden" data-compact-overflow="list-bullet">
                <button type="button" data-toolbar-action="bulletList">
                  <.tool_icon name="bullet-list" /><span>{t("Bullet List")}</span>
                </button>
              </li>
              <li class="hidden" data-compact-overflow="list-ordered">
                <button type="button" data-toolbar-action="orderedList">
                  <.tool_icon name="ordered-list" /><span>{t("Numbered List")}</span>
                </button>
              </li>
              <li class="hidden" data-compact-overflow="list-indent">
                <button type="button" data-toolbar-action="indent">
                  <.tool_icon name="indent" /><span>{t("Increase Indent")}</span>
                </button>
              </li>
              <li class="hidden" data-compact-overflow="list-outdent">
                <button type="button" data-toolbar-action="outdent">
                  <.tool_icon name="outdent" /><span>{t("Decrease Indent")}</span>
                </button>
              </li>
              <li class="menu-title text-xs px-2 pt-1 hidden" data-compact-overflow="insert-title">
                {t("Insert")}
              </li>
              <%= unless :links in @deny do %>
                <li class="hidden" data-compact-overflow="insert-link">
                  <button type="button" data-toolbar-action="link">
                    <.tool_icon name="link" /><span>{t("Link")}</span>
                  </button>
                </li>
              <% end %>
              <li class="hidden" data-compact-overflow="insert-emoji">
                <button type="button" data-toolbar-action="emoji">
                  <.tool_icon name="emoji" /><span>{t("Emoji")}</span>
                </button>
              </li>
              <%= if :image in @toolbar and :images not in @deny do %>
                <li class="hidden" data-compact-overflow="insert-image">
                  <button type="button" data-toolbar-action="insert-image">
                    <.tool_icon name="image" /><span>{t("Image")}</span>
                  </button>
                </li>
              <% end %>
              <%= if :video in @toolbar and :video not in @deny do %>
                <li class="hidden" data-compact-overflow="insert-video">
                  <button type="button" data-toolbar-action="insert-video">
                    <.tool_icon name="video" /><span>{t("Video")}</span>
                  </button>
                </li>
              <% end %>
              <li class="hidden" data-compact-overflow="insert-table">
                <button type="button" data-toolbar-action="table">
                  <.tool_icon name="table" /><span>{t("Table")}</span>
                </button>
              </li>
              <li class="hidden" data-compact-overflow="insert-blockquote">
                <button type="button" data-toolbar-action="blockquote">
                  <.tool_icon name="blockquote" /><span>{t("Blockquote")}</span>
                </button>
              </li>
              <li class="hidden" data-compact-overflow="insert-codeblock">
                <button type="button" data-toolbar-action="codeBlock">
                  <.tool_icon name="code-block" /><span>{t("Code Block")}</span>
                </button>
              </li>
              <li class="hidden" data-compact-overflow="insert-hr">
                <button type="button" data-toolbar-action="horizontalRule">
                  <.tool_icon name="horizontal-rule" /><span>{t("Horizontal Rule")}</span>
                </button>
              </li>
              <li class="hidden" data-compact-overflow="insert-more-extra">
                <button type="button" data-toolbar-action="taskList">
                  <.tool_icon name="task-list" /><span>{t("Task List")}</span>
                </button>
              </li>
              <li class="hidden" data-compact-overflow="insert-more-extra">
                <button type="button" data-toolbar-action="callout">
                  <.tool_icon name="callout" /><span>{t("Callout")}</span>
                </button>
              </li>
              <li class="hidden" data-compact-overflow="insert-more-extra">
                <button type="button" data-toolbar-action="detailsBlock">
                  <.tool_icon name="details" /><span>{t("Details / Accordion")}</span>
                </button>
              </li>
              <li class="hidden" data-compact-overflow="insert-more-extra">
                <button type="button" data-toolbar-action="symbols">
                  <.tool_icon name="symbols" /><span>{t("Symbols / Date")}</span>
                </button>
              </li>
              <li class="hidden" data-compact-overflow="remove-format">
                <button type="button" data-toolbar-action="removeFormat">
                  <.tool_icon name="remove-format" /><span>{t("Remove Formatting")}</span>
                </button>
              </li>
              <%= if @overflow_extra != [] do %>
                <li class="menu-title text-xs px-2 pt-1 hidden" data-compact-overflow="extra">
                  {t("Components")}
                </li>
                <%= for btn <- @overflow_extra do %>
                  <li class="hidden" data-compact-overflow="extra">
                    <button type="button" {extra_action_attrs(btn)}>
                      <.tool_icon name={efetch(btn, :glyph) || "squares-plus"} />
                      <span>{efetch(btn, :label) || efetch(btn, :title) || efetch(btn, :id)}</span>
                    </button>
                  </li>
                <% end %>
              <% end %>
              <%= if @export do %>
                <li class="menu-title text-xs px-2 pt-1 hidden" data-compact-overflow="export">
                  {t("Export")}
                </li>
                <li class="hidden" data-compact-overflow="export">
                  <button type="button" data-toolbar-action="copyMarkdown">
                    <.tool_icon name="clipboard" /><span>{t("Copy as Markdown")}</span>
                  </button>
                </li>
                <li class="hidden" data-compact-overflow="export">
                  <button type="button" data-toolbar-action="copyHtml">
                    <.tool_icon name="clipboard" /><span>{t("Copy as HTML")}</span>
                  </button>
                </li>
                <li class="hidden" data-compact-overflow="export">
                  <button type="button" data-toolbar-action="downloadMarkdown">
                    <.tool_icon name="download" /><span>{t("Download .md")}</span>
                  </button>
                </li>
              <% end %>
            </ul>
          </div>
        <% end %>

        <%!-- Spacer --%>
        <div class="flex-1"></div>

        <details
          class={["relative", @preset != :advanced && !@show_mode_switcher && "hidden"]}
          data-mode-switcher-compact
          data-leaf-options-menu
        >
          <summary
            class="btn btn-xs btn-ghost px-1.5 cursor-pointer"
            title={t("More editor options")}
            aria-label={t("More editor options")}
          >
            <.tool_icon name="vertical-ellipsis" />
          </summary>
          <ul
            class={leaf_menu_class("right-0")}
            data-leaf-menu
            data-mode-menu
          >
            <%= if @show_mode_switcher do %>
              <li class="menu-title text-xs px-2 pt-1">{t("Mode")}</li>
              <.mode_tiles mode={@mode} allowed_modes={@allowed_modes} />
            <% end %>
            <%= if @preset == :advanced do %>
              <li class="menu-title text-xs px-2 pt-1">{t("View")}</li>
              <%= unless @readonly do %>
                <li>
                  <button
                    type="button"
                    data-toolbar-action="readingMode"
                    data-leaf-view-toggle
                    aria-pressed="false"
                  >
                    <.tool_icon name="book-open" /><span>{t("Reading mode")}</span>
                    <span data-leaf-view-switch aria-hidden="true"></span>
                  </button>
                </li>
              <% end %>
              <li>
                <button
                  type="button"
                  data-toolbar-action="typewriterMode"
                  data-leaf-view-toggle
                  aria-pressed="false"
                >
                  <.tool_icon name="typewriter" /><span>{t("Typewriter mode")}</span>
                  <span data-leaf-view-switch aria-hidden="true"></span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  data-toolbar-action="focusMode"
                  data-leaf-view-toggle
                  aria-pressed="false"
                >
                  <.tool_icon name="focus" /><span>{t("Paragraph focus")}</span>
                  <span data-leaf-view-switch aria-hidden="true"></span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  data-toolbar-action="fullscreen"
                  data-leaf-view-toggle
                  aria-pressed="false"
                >
                  <.tool_icon name="fullscreen" /><span>{t("Fullscreen")}</span>
                  <span data-leaf-view-switch aria-hidden="true"></span>
                </button>
              </li>
              <li class="menu-title text-xs px-2 pt-1">{t("Text width")}</li>
              <li data-leaf-measure-item>
                <div
                  role="group"
                  aria-label={t("Text width")}
                  data-leaf-measure-group
                >
                  <button
                    type="button"
                    data-toolbar-action="measureNarrow"
                    data-leaf-measure-btn="narrow"
                    aria-pressed="false"
                    class="btn btn-xs btn-ghost"
                  >
                    {t("Narrow")}
                  </button>
                  <button
                    type="button"
                    data-toolbar-action="measureMedium"
                    data-leaf-measure-btn="medium"
                    aria-pressed="false"
                    class="btn btn-xs btn-ghost"
                  >
                    {t("Medium")}
                  </button>
                  <button
                    type="button"
                    data-toolbar-action="measureWide"
                    data-leaf-measure-btn="wide"
                    aria-pressed="false"
                    class="btn btn-xs btn-ghost"
                  >
                    {t("Wide")}
                  </button>
                  <button
                    type="button"
                    data-toolbar-action="measureFull"
                    data-leaf-measure-btn="full"
                    aria-pressed="true"
                    class="btn btn-xs btn-active"
                  >
                    {t("Full")}
                  </button>
                </div>
              </li>
            <% end %>
          </ul>
        </details>
      </div>

      <%= unless @readonly or @minimal do %>
        <%!-- Mobile writing toolbar --%>
        <div
          id={"#{@id}-mobile-toolbar"}
          phx-update="ignore"
          class="hidden items-center gap-1 mb-2 p-1.5 bg-base-200 rounded-lg min-w-0"
          data-mobile-toolbar
          data-toolbar-preset={to_string(@preset)}
        >
          <div class="hidden items-center gap-1.5" data-reading-mode-bar>
            <span class="inline-flex items-center gap-1.5 text-xs font-medium opacity-75 px-1.5">
              <.tool_icon name="book-open" />
              <span>{t("Reading mode")}</span>
            </span>
            <button
              type="button"
              data-toolbar-action="readingMode"
              class="btn btn-xs btn-ghost px-2"
              title={t("Exit reading mode")}
              aria-label={t("Exit reading mode")}
            >
              {t("Edit")}
            </button>
          </div>
          <div data-mobile-toolbar-buttons class="contents">
          <button
            type="button"
            data-toolbar-action="bold"
            class="btn btn-sm btn-ghost px-2.5"
            title={t("Bold")}
            aria-label={t("Bold")}
          >
            <.tool_icon name="bold" class="w-4 h-4" />
          </button>
          <button
            type="button"
            data-toolbar-action="italic"
            class="btn btn-sm btn-ghost px-2.5"
            title={t("Italic")}
            aria-label={t("Italic")}
          >
            <.tool_icon name="italic" class="w-4 h-4" />
          </button>
          <%= unless :links in @deny do %>
            <button
              type="button"
              data-toolbar-action="link"
              class="btn btn-sm btn-ghost px-2.5"
              title={t("Link")}
              aria-label={t("Link")}
            >
              <.tool_icon name="link" class="w-4 h-4" />
            </button>
          <% end %>
          <button
            type="button"
            data-toolbar-action="bulletList"
            class="btn btn-sm btn-ghost px-2.5"
            title={t("Bullet List")}
            aria-label={t("Bullet List")}
          >
            <.tool_icon name="bullet-list" class="w-4 h-4" />
          </button>

          <%!-- A host button marked `collapse: false` is one the documents are
               built from. It stays a button here too, before the menu, rather
               than disappearing with the desktop row at this width. --%>
          <%= if @pinned_extra != [] and not @readonly do %>
            <div class="flex items-center gap-0.5" data-toolbar-extra data-toolbar-extra-pinned>
              <.toolbar_extra_button :for={btn <- @pinned_extra} btn={btn} class="btn-sm px-2.5" />
            </div>
          <% end %>

          <%!-- The AI writing helper's actions (`ai_actions`): a phone has
               no Ctrl+J and the desktop row is hidden at this width. --%>
          <details :if={@ai_items != []} class="relative" data-mobile-ai-menu>
            <summary
              class="btn btn-sm btn-ghost px-2.5 cursor-pointer"
              title={t("AI writing helper")}
              aria-label={t("AI writing helper")}
            >
              <.tool_icon name="sparkles" class="w-4 h-4" />
            </summary>
            <ul class={leaf_menu_class("left-0")} data-leaf-menu>
              <li :for={item <- @ai_items}>
                <button type="button" data-leaf-ai-action={item.id}>
                  <.tool_icon name="sparkles" /><span>{item.label}</span>
                </button>
              </li>
            </ul>
          </details>

          <details class="relative" data-mobile-tools-menu>
            <summary
              class="btn btn-sm btn-ghost px-2.5 cursor-pointer"
              title={t("More formatting")}
              aria-label={t("More formatting")}
            >
              <.tool_icon name="ellipsis" class="w-4 h-4" />
            </summary>
            <ul class={leaf_menu_class("left-0")} data-leaf-menu>
              <li data-mobile-history-menu>
                <button type="button" data-toolbar-action="undo">
                  <.tool_icon name="undo" /><span>{t("Undo")}</span>
                </button>
              </li>
              <li data-mobile-history-menu>
                <button type="button" data-toolbar-action="redo">
                  <.tool_icon name="redo" /><span>{t("Redo")}</span>
                </button>
              </li>
              <li class="menu-title text-xs px-2 pt-1">{t("Format")}</li>
              <li>
                <button type="button" data-toolbar-action="heading2">
                  <.tool_icon name="heading" /><span>{t("Heading")}</span>
                </button>
              </li>
              <li :if={@preset != :email}>
                <button type="button" data-toolbar-action="strike">
                  <.tool_icon name="strike" /><span>{t("Strikethrough")}</span>
                </button>
              </li>
              <li>
                <button type="button" data-toolbar-action="orderedList">
                  <.tool_icon name="ordered-list" /><span>{t("Numbered List")}</span>
                </button>
              </li>
              <li :if={@preset != :email}>
                <button type="button" data-toolbar-action="code">
                  <.tool_icon name="code" /><span>{t("Inline Code")}</span>
                </button>
              </li>
              <%= if @preset == :email do %>
                <li class="menu-title text-xs px-2 pt-1">{t("Insert")}</li>
                <li :if={:images not in @deny}>
                  <button type="button" data-toolbar-action="insert-image">
                    <.tool_icon name="image" /><span>{t("Insert Image")}</span>
                  </button>
                </li>
                <li :if={:links not in @deny}>
                  <button type="button" data-toolbar-action="emailButton">
                    <.tool_icon name="email-button" /><span>{t("Insert Button")}</span>
                  </button>
                </li>
                <li>
                  <button type="button" data-toolbar-action="horizontalRule">
                    <.tool_icon name="horizontal-rule" /><span>{t("Divider")}</span>
                  </button>
                </li>
                <li :if={@variables != []}>
                  <button type="button" data-toolbar-action="variables">
                    <.tool_icon name="variable" /><span>{t("Insert Variable")}</span>
                  </button>
                </li>
              <% end %>
              <%= if @preset == :advanced do %>
                <li>
                  <button type="button" data-toolbar-action="blockquote">
                    <.tool_icon name="blockquote" /><span>{t("Blockquote")}</span>
                  </button>
                </li>
                <li>
                  <button type="button" data-toolbar-action="codeBlock">
                    <.tool_icon name="code-block" /><span>{t("Code Block")}</span>
                  </button>
                </li>
                <li class="menu-title text-xs px-2 pt-1">{t("Insert")}</li>
                <li>
                  <button type="button" data-toolbar-action="emoji">
                    <.tool_icon name="emoji" /><span>{t("Insert Emoji")}</span>
                  </button>
                </li>
                <li>
                  <button type="button" data-toolbar-action="table">
                    <.tool_icon name="table" /><span>{t("Insert Table")}</span>
                  </button>
                </li>
                <li class="hidden" data-table-only>
                  <button type="button" data-toolbar-action="tableAddRow">
                    <.tool_icon name="plus" /><span>{t("Add Row Below")}</span>
                  </button>
                </li>
                <li class="hidden" data-table-only>
                  <button type="button" data-toolbar-action="tableRemoveRow">
                    <.tool_icon name="minus" /><span>{t("Remove Row")}</span>
                  </button>
                </li>
                <li class="hidden" data-table-only>
                  <button type="button" data-toolbar-action="tableAddCol">
                    <.tool_icon name="plus" /><span>{t("Add Column Right")}</span>
                  </button>
                </li>
                <li class="hidden" data-table-only>
                  <button type="button" data-toolbar-action="tableRemoveCol">
                    <.tool_icon name="minus" /><span>{t("Remove Column")}</span>
                  </button>
                </li>
                <li>
                  <button type="button" data-toolbar-action="horizontalRule">
                    <.tool_icon name="horizontal-rule" /><span>{t("Horizontal Rule")}</span>
                  </button>
                </li>
                <li>
                  <button type="button" data-toolbar-action="taskList">
                    <.tool_icon name="task-list" /><span>{t("Task List")}</span>
                  </button>
                </li>
                <li>
                  <button type="button" data-toolbar-action="callout">
                    <.tool_icon name="callout" /><span>{t("Callout")}</span>
                  </button>
                </li>
                <li>
                  <button type="button" data-toolbar-action="detailsBlock">
                    <.tool_icon name="details" /><span>{t("Details / Accordion")}</span>
                  </button>
                </li>
                <li>
                  <button type="button" data-toolbar-action="symbols">
                    <.tool_icon name="symbols" /><span>{t("Symbols / Date")}</span>
                  </button>
                </li>
                <%= if :image in @toolbar and :images not in @deny do %>
                  <li>
                    <button type="button" data-toolbar-action="insert-image">
                      <.tool_icon name="image" /><span>{t("Image")}</span>
                    </button>
                  </li>
                <% end %>
                <%= if :video in @toolbar and :video not in @deny do %>
                  <li>
                    <button type="button" data-toolbar-action="insert-video">
                      <.tool_icon name="video" /><span>{t("Video")}</span>
                    </button>
                  </li>
                <% end %>
              <% end %>
              <%!-- Only the collapsible buttons: the pinned ones are on the row. --%>
              <%= if @overflow_extra != [] and not @readonly do %>
                <li class="menu-title text-xs px-2 pt-1">{t("Components")}</li>
                <%= for btn <- @overflow_extra do %>
                  <li>
                    <button type="button" {extra_action_attrs(btn)}>
                      <.tool_icon name={efetch(btn, :glyph) || "squares-plus"} />
                      <span>{efetch(btn, :label) || efetch(btn, :title) || efetch(btn, :id)}</span>
                    </button>
                  </li>
                <% end %>
              <% end %>
              <%= if @export and not @readonly do %>
                <li class="menu-title text-xs px-2 pt-1">{t("Export")}</li>
                <li>
                  <button type="button" data-toolbar-action="copyMarkdown">
                    <.tool_icon name="clipboard" /><span>{t("Copy as Markdown")}</span>
                  </button>
                </li>
                <li>
                  <button type="button" data-toolbar-action="copyHtml">
                    <.tool_icon name="clipboard" /><span>{t("Copy as HTML")}</span>
                  </button>
                </li>
                <li>
                  <button type="button" data-toolbar-action="downloadMarkdown">
                    <.tool_icon name="download" /><span>{t("Download .md")}</span>
                  </button>
                </li>
              <% end %>
              <li class="menu-title text-xs px-2 pt-1">{t("Clean up")}</li>
              <li>
                <button type="button" data-toolbar-action="removeFormat">
                  <.tool_icon name="remove-format" /><span>{t("Remove Formatting")}</span>
                </button>
              </li>
            </ul>
          </details>
          </div>

          <div class="flex-1"></div>

          <%!-- Undo / redo: a phone has no Ctrl+Z. On the row while the
               editor is wide enough for two more buttons; below that they
               are the first rows of the "…" menu instead (`styles.ex`). --%>
          <div class="flex items-center gap-1" data-mobile-history>
            <button
              type="button"
              data-toolbar-action="undo"
              class="btn btn-sm btn-ghost px-2"
              title={t("Undo")}
              aria-label={t("Undo")}
            >
              <.tool_icon name="undo" class="w-4 h-4" />
            </button>
            <button
              type="button"
              data-toolbar-action="redo"
              class="btn btn-sm btn-ghost px-2"
              title={t("Redo")}
              aria-label={t("Redo")}
            >
              <.tool_icon name="redo" class="w-4 h-4" />
            </button>
          </div>

          <details class="relative" data-mobile-options-menu>
            <summary
              class="btn btn-sm btn-ghost px-2.5 cursor-pointer"
              title={t("More editor options")}
              aria-label={t("More editor options")}
            >
              <.tool_icon name="vertical-ellipsis" class="w-4 h-4" />
            </summary>
            <ul class={leaf_menu_class("right-0")} data-leaf-menu>
              <%= if @show_mode_switcher do %>
                <li class="menu-title text-xs px-2 pt-1">{t("Mode")}</li>
                <.mode_tiles mode={@mode} allowed_modes={@allowed_modes} />
              <% end %>
              <%= if @preset == :advanced do %>
                <li class="menu-title text-xs px-2 pt-1">{t("View")}</li>
                <li>
                  <button
                    type="button"
                    data-toolbar-action="readingMode"
                    data-leaf-view-toggle
                    aria-pressed="false"
                  >
                    <.tool_icon name="book-open" /><span>{t("Reading mode")}</span>
                    <span data-leaf-view-switch aria-hidden="true"></span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    data-toolbar-action="typewriterMode"
                    data-leaf-view-toggle
                    aria-pressed="false"
                  >
                    <.tool_icon name="typewriter" /><span>{t("Typewriter mode")}</span>
                    <span data-leaf-view-switch aria-hidden="true"></span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    data-toolbar-action="focusMode"
                    data-leaf-view-toggle
                    aria-pressed="false"
                  >
                    <.tool_icon name="focus" /><span>{t("Paragraph focus")}</span>
                    <span data-leaf-view-switch aria-hidden="true"></span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    data-toolbar-action="fullscreen"
                    data-leaf-view-toggle
                    aria-pressed="false"
                  >
                    <.tool_icon name="fullscreen" /><span>{t("Fullscreen")}</span>
                    <span data-leaf-view-switch aria-hidden="true"></span>
                  </button>
                </li>
                <li class="menu-title text-xs px-2 pt-1">{t("Text width")}</li>
                <li data-leaf-measure-item>
                  <div
                    role="group"
                    aria-label={t("Text width")}
                    data-leaf-measure-group
                  >
                    <button
                      type="button"
                      data-toolbar-action="measureNarrow"
                      data-leaf-measure-btn="narrow"
                      aria-pressed="false"
                      class="btn btn-xs btn-ghost"
                    >
                      {t("Narrow")}
                    </button>
                    <button
                      type="button"
                      data-toolbar-action="measureMedium"
                      data-leaf-measure-btn="medium"
                      aria-pressed="false"
                      class="btn btn-xs btn-ghost"
                    >
                      {t("Medium")}
                    </button>
                    <button
                      type="button"
                      data-toolbar-action="measureWide"
                      data-leaf-measure-btn="wide"
                      aria-pressed="false"
                      class="btn btn-xs btn-ghost"
                    >
                      {t("Wide")}
                    </button>
                    <button
                      type="button"
                      data-toolbar-action="measureFull"
                      data-leaf-measure-btn="full"
                      aria-pressed="true"
                      class="btn btn-xs btn-active"
                    >
                      {t("Full")}
                    </button>
                  </div>
                </li>
              <% end %>
            </ul>
          </details>
        </div>
      <% end %>

      <div
        class={[
          "overflow-hidden",
          (@minimal && "relative") || "border border-base-300"
        ]}
        {inline_style(@strict_styles, "border-radius: 0.5rem")}
        data-leaf-body-wrapper
      >
        <div data-leaf-loading>
          <span>{@loading_text || loading_preset_text(resolve_loading_preset(@loading_preset))}</span>
        </div>

        <div data-leaf-content>
        <%!-- Visual Editor (contenteditable) --%>
        <div data-visual-wrapper class={["relative", @mode not in [:visual, :hybrid] && "hidden"]}>
          <%!-- Block drag handle (positioned by JS) --%>
          <div data-drag-handle class="leaf-drag-handle" {inline_style(@strict_styles, "display:none")}>
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor">
              <circle cx="5.5" cy="3.5" r="1.5" /><circle cx="10.5" cy="3.5" r="1.5" />
              <circle cx="5.5" cy="8" r="1.5" /><circle cx="10.5" cy="8" r="1.5" />
              <circle cx="5.5" cy="12.5" r="1.5" /><circle cx="10.5" cy="12.5" r="1.5" />
            </svg>
          </div>
          <div
            id={"#{@id}-visual"}
            data-editor-visual
            data-placeholder={@placeholder}
            phx-update="ignore"
            contenteditable={if @readonly, do: "false", else: "true"}
            autocapitalize="sentences"
            autocorrect="on"
            dir={@dir}
            spellcheck={to_string(@spellcheck)}
            class={[
              "content-editor-visual",
              (@minimal && "overflow-auto") || "overflow-auto p-4 pl-10",
              "focus:outline-none",
              @readonly && "opacity-70 cursor-not-allowed"
            ]}
            {inline_style(@strict_styles, surface_style(@height, @min_height, @max_height))}
          >
            {raw(@rendered_html)}
          </div>
        </div>

        <%!-- Markdown Mode: Plain textarea --%>
        <div data-markdown-wrapper class={[@mode != :markdown && "hidden"]}>
          <textarea
            id={"#{@id}-markdown-textarea"}
            phx-update="ignore"
            class={[
              "textarea w-full font-mono text-sm leading-relaxed border-0 rounded-none focus:outline-none focus:ring-0",
              @readonly && "opacity-70 cursor-not-allowed"
            ]}
            {inline_style(@strict_styles, surface_style(@height, @min_height, @max_height))}
            placeholder={@placeholder}
            readonly={@readonly}
            maxlength={@maxlength}
            spellcheck={to_string(@spellcheck)}
            dir={@dir}
            phx-debounce={@debounce}
          ><%= @rendered_markdown %></textarea>
        </div>

        <%!-- HTML Mode: Plain textarea --%>
        <div data-html-wrapper class={[@mode != :html && "hidden"]}>
          <textarea
            id={"#{@id}-html-textarea"}
            phx-update="ignore"
            class={[
              "textarea w-full font-mono text-sm leading-relaxed border-0 rounded-none focus:outline-none focus:ring-0",
              @readonly && "opacity-70 cursor-not-allowed"
            ]}
            {inline_style(@strict_styles, surface_style(@height, @min_height, @max_height))}
            placeholder="<p>Write HTML here...</p>"
            readonly={@readonly}
            phx-debounce={@debounce}
          ><%= @rendered_html %></textarea>
        </div>
        </div>

        <span
          :if={@badge_shown}
          data-leaf-badge
          class="pointer-events-none select-none"
          {inline_style(
            @strict_styles,
            "position: absolute; right: 0.5rem; bottom: 0.3rem; font-size: 10px; line-height: 1; opacity: 0.45;"
          )}
        >{@badge}</span>

        <div
          :if={!@minimal}
          class="flex items-center justify-between gap-4 px-3 py-1 text-xs text-base-content/50 border-t border-base-300"
        >
          <%!-- Save-status badge: server-driven (NOT inside the ignored
               counts block), so updating the save_status assign re-renders it. --%>
          <span :if={@save_status} class="flex items-center gap-1">
            <span
              class="inline-block w-1.5 h-1.5 rounded-full"
              {inline_style(@strict_styles, save_status_dot(@save_status))}
            >
            </span>
            {save_status_label(@save_status)}
          </span>
          <span :if={!@save_status}></span>
          <div id={"#{@id}-footer"} phx-update="ignore" data-editor-footer class="flex gap-4">
            <span data-word-count>{String.replace(t("{count} words"), "{count}", "0")}</span>
            <span data-char-count>{String.replace(t("{count} chars"), "{count}", "0")}</span>
            <span data-reading-time>{String.replace(t("{count} min read"), "{count}", "0")}</span>
            <span data-maxlength-count></span>
          </div>
        </div>
      </div>
    </div>
    """
  end

  # Editor-surface sizing. `height="auto"` enables auto-grow: the surface
  # sizes to its content between min_height and max_height (the textareas
  # also get a JS resize-to-content hook). A fixed height keeps the classic
  # user-resizable box.
  # The few inline styles the template renders. Under a strict style policy
  # (a `style_nonce` is given) a `style` attribute is blocked, so they go out
  # as `data-leaf-style` instead and the hook applies them through
  # `el.style`, which such a policy allows. Without a `style_nonce` the
  # markup is the plain `style` attribute it always was.
  defp inline_style(true, css), do: [{"data-leaf-style", css}]
  defp inline_style(_, css), do: [style: css]

  defp surface_style("auto", min_h, max_h) do
    [
      "min-height: ",
      min_h || "8rem",
      "; height: auto;",
      if(max_h, do: " max-height: #{max_h}; overflow: auto;", else: "")
    ]
    |> Enum.join()
  end

  defp surface_style(height, _min_h, _max_h) do
    "min-height: #{height}; height: #{height}; resize: vertical;"
  end

  defp save_status_label(:saved), do: t("Saved")
  defp save_status_label(:saving), do: t("Saving…")
  defp save_status_label(:unsaved), do: t("Unsaved changes")
  defp save_status_label(_), do: ""

  defp save_status_dot(:saved), do: "background:#22c55e;"
  defp save_status_dot(:saving), do: "background:#eab308;"
  defp save_status_dot(:unsaved), do: "background:#9ca3af;"
  defp save_status_dot(_), do: "background:transparent;"

  # Shared geometry for every toolbar dropdown.
  #
  # `min-w-max` lets the widest row size the menu, instead of the old fixed
  # `w-40`/`w-44` that clipped or wrapped labels like "Details / Accordion"
  # once they gained a leading icon. The max-width clamps to the viewport on
  # a phone, and the max-height keeps a twenty-row menu scrollable instead
  # of running off the bottom of the screen.
  #
  # Row height, nowrap and the flip/clamp behaviour live in the injected CSS
  # + the `data-leaf-menu` handling in the hook, so they don't depend on the
  # host's Tailwind picking up arbitrary variants from this file.
  defp leaf_menu_class(extra) do
    [
      "absolute top-full menu bg-base-200 rounded-box z-50 p-1 shadow-lg",
      "min-w-max max-w-[min(20rem,calc(100vw-1.5rem))]",
      # `flex-nowrap` is load-bearing: daisyUI's `.menu` sets `flex-wrap:
      # wrap`, so capping the height below the content height makes rows
      # spill into a SECOND COLUMN instead of scrolling.
      "flex-col flex-nowrap max-h-[min(70vh,28rem)] overflow-y-auto",
      extra
    ]
  end

  # The editing modes as one row of tiles (icon over label) in the "⋮"
  # menus: the current one raised, like the Text width picker below it.
  attr(:mode, :atom, required: true)
  attr(:allowed_modes, :list, required: true)

  defp mode_tiles(assigns) do
    assigns =
      assign(
        assigns,
        :tiles,
        for(
          {mode, icon, label} <- [
            {:hybrid, "sparkles", t("Hybrid")},
            {:visual, "eye", t("Visual")},
            {:markdown, "markdown", t("Markdown")},
            {:html, "html", t("HTML")}
          ],
          mode in assigns.allowed_modes,
          do: %{mode: mode, icon: icon, label: label}
        )
      )

    ~H"""
    <li data-leaf-mode-item>
      <div role="group" aria-label={t("Mode")} data-leaf-mode-group>
        <button
          :for={tile <- @tiles}
          type="button"
          data-mode-tab={tile.mode}
          class={(@mode == tile.mode && "btn-active") || "btn-ghost"}
        >
          <.tool_icon name={tile.icon} /><span>{tile.label}</span>
        </button>
      </div>
    </li>
    """
  end

  # -- Toolbar icons --

  # One fixed-size slot for every menu row and compact button, so a menu
  # mixing icon rows with text-glyph rows (Ω, X², H) still has a straight
  # left edge. Rows with no icon at all pass an unknown name and get an
  # empty slot of the same width rather than shifting their label left.
  #
  # Glyphs are either a list of SVG path `d` strings or a short string
  # rendered as text. Framed icons (code block, details) put the frame and
  # its contents in a SINGLE `d` so `fill-rule="evenodd"` punches the inner
  # shape out — separate `<path>` elements would each fill independently
  # and the frame would come out solid.
  attr(:name, :string, required: true)
  attr(:class, :string, default: "w-3.5 h-3.5")

  defp tool_icon(assigns) do
    assigns = assign(assigns, :glyph, tool_glyph(assigns.name))

    ~H"""
    <span
      class="inline-flex w-4 h-4 shrink-0 items-center justify-center"
      aria-hidden="true"
    >
      <svg
        :if={is_list(@glyph)}
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 20 20"
        fill="currentColor"
        class={@class}
      >
        <path :for={d <- @glyph} fill-rule="evenodd" clip-rule="evenodd" d={d} />
      </svg>
      <%!-- A glyph with a box or a drawing style of its own: an outline
           icon, or one that is not square. --%>
      <svg
        :if={is_map(@glyph) and @glyph[:stroke]}
        xmlns="http://www.w3.org/2000/svg"
        viewBox={@glyph.view_box}
        fill="none"
        stroke="currentColor"
        stroke-width={@glyph[:stroke_width] || "1.85"}
        stroke-linecap="round"
        stroke-linejoin="round"
        class={@glyph[:class] || @class}
      >
        <path
          :for={seg <- @glyph.paths}
          d={if is_tuple(seg), do: elem(seg, 0), else: seg}
          stroke-opacity={if is_tuple(seg), do: elem(seg, 1), else: nil}
        />
      </svg>
      <svg
        :if={is_map(@glyph) and !@glyph[:stroke]}
        xmlns="http://www.w3.org/2000/svg"
        viewBox={@glyph.view_box}
        fill="currentColor"
        class={@glyph[:class] || @class}
      >
        <path
          :for={seg <- @glyph.paths}
          d={if is_tuple(seg), do: elem(seg, 0), else: seg}
          stroke-opacity={if is_tuple(seg), do: elem(seg, 1), else: nil}
        />
      </svg>
      <span :if={is_binary(@glyph)} class="text-[0.7rem] font-semibold leading-none">
        {@glyph}
      </span>
    </span>
    """
  end

  # One host-defined toolbar button. `:icon` is rendered raw so hosts can
  # pass an inline `<svg>` — see the `toolbar_extra` attr docs; that makes
  # it trusted markup and never safe to build from user input.
  attr(:btn, :map, required: true)
  attr(:class, :string, default: "btn-xs px-2")

  defp toolbar_extra_button(assigns) do
    ~H"""
    <button
      type="button"
      {extra_action_attrs(@btn)}
      class={["btn btn-ghost", @class, efetch(@btn, :class)]}
      title={efetch(@btn, :title)}
      aria-label={efetch(@btn, :title)}
    >
      <%= if icon = efetch(@btn, :icon) do %>{raw(icon)}<% end %>
      <%= if label = efetch(@btn, :label) do %><span>{label}</span><% end %>
    </button>
    """
  end

  # Text glyphs — conventional enough that a drawn icon would be worse.
  defp tool_glyph("superscript"), do: "X²"
  defp tool_glyph("subscript"), do: "X₂"
  defp tool_glyph("symbols"), do: "Ω"
  defp tool_glyph("paragraph"), do: "¶"

  # Markdown M↓ mark drawn on the same 24x24 1.85px stroke grid as every other icon.
  defp tool_glyph("markdown"),
    do:
      stroke_icon([
        "M2.5 16.5v-9l4.75 5.25L12 7.5v9",
        "M18.25 7.5v9",
        "m15.25 13.5 3 3 3-3"
      ])

  # Unified crisp Lucide-style 24x24 outline stroke icon set.
  defp tool_glyph("html"), do: stroke_icon(["m7 8-4 4 4 4", "m17 8 4 4-4 4", "m14 4-4 16"])

  defp tool_glyph("align-left"), do: stroke_icon(["M3 6h18", "M3 12h12", "M3 18h15"])
  defp tool_glyph("align-center"), do: stroke_icon(["M3 6h18", "M6 12h12", "M4.5 18h15"])
  defp tool_glyph("align-right"), do: stroke_icon(["M3 6h18", "M9 12h12", "M6 18h15"])

  defp tool_glyph("table-header"),
    do:
      stroke_icon([
        "M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5Z",
        "M3 9h18",
        "M7 6h10"
      ])

  defp tool_glyph("plus"), do: stroke_icon(["M12 5v14", "M5 12h14"])
  defp tool_glyph("minus"), do: stroke_icon(["M5 12h14"])

  defp tool_glyph("undo"),
    do: stroke_icon(["M9 14 4 9l5-5", "M4 9h10.5a5.5 5.5 0 0 1 0 11H11"])

  defp tool_glyph("redo"),
    do: stroke_icon(["m15 14 5-5-5-5", "M20 9H9.5a5.5 5.5 0 0 0 0 11H13"])

  defp tool_glyph("heading"),
    do: stroke_icon(["M6 12h12", "M6 4v16", "M18 4v16"])

  defp tool_glyph("bold"),
    do: stroke_icon(["M6 4h8a4 4 0 0 1 0 8H6Z", "M6 12h9a4 4 0 0 1 0 8H6Z"], "2.1")

  defp tool_glyph("italic"),
    do: stroke_icon(["M19 4h-9", "M14 20H5", "M15 4 9 20"])

  defp tool_glyph("strike"),
    do: stroke_icon(["M16 4H9a3 3 0 0 0-2.83 4", "M14 12a4 4 0 0 1 0 8H6", "M4 12h16"])

  defp tool_glyph("format-more"),
    do: stroke_icon(["m6 9 6 6 6-6"])

  defp tool_glyph("insert-more"),
    do: stroke_icon(["m6 9 6 6 6-6"])

  defp tool_glyph("code"), do: stroke_icon(["m8 6-6 6 6 6", "m16 6 6 6-6 6"])

  defp tool_glyph("code-block"),
    do:
      stroke_icon([
        "M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z",
        "m10 9-3 3 3 3",
        "m14 9 3 3-3 3"
      ])

  defp tool_glyph("task-list"),
    do: stroke_icon(["m3 7 2 2 4-4", "m3 17 2 2 4-4", "M13 7h8", "M13 17h8"])

  defp tool_glyph("remove-format"),
    do: stroke_icon(["M4 7V4h16v3", "M5 20h6", "M13 4 8 20", "m15 14 6 6", "m21 14-6 6"])

  defp tool_glyph("blockquote"),
    do: stroke_icon(["M3 5v14", "M8 7h13", "M8 12h13", "M8 17h9"])

  defp tool_glyph("details"),
    do:
      stroke_icon([
        "M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z",
        "m9 10 3 3 3-3"
      ])

  defp tool_glyph("horizontal-rule"), do: stroke_icon(["M3 12h18"])

  # The email preset's Button: a rounded button with its label line.
  defp tool_glyph("email-button"),
    do:
      stroke_icon([
        "M5 8h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z",
        "M8 12h8"
      ])

  # A placeholder: braces, as it is written ({{first_name}}).
  defp tool_glyph("variable"),
    do:
      stroke_icon([
        "M8 4H7a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h1",
        "M16 4h1a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-1"
      ])

  defp tool_glyph("spoiler"),
    do:
      stroke_icon([
        "M9.88 9.88a3 3 0 1 0 4.24 4.24",
        "M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68",
        "M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61",
        "M2 2l20 20"
      ])

  defp tool_glyph("bullet-list"),
    do:
      stroke_icon(["M8 6h13", "M8 12h13", "M8 18h13", "M3.5 6h.01", "M3.5 12h.01", "M3.5 18h.01"])

  defp tool_glyph("ordered-list"),
    do:
      stroke_icon([
        "M10 6h11",
        "M10 12h11",
        "M10 18h11",
        "M4 6h1v4",
        "M4 10h2",
        "M6 18H4c0-1 2-2 2-3s-1-1.5-2-1"
      ])

  defp tool_glyph("indent"),
    do: stroke_icon(["M3 5h18", "M11 10h10", "M11 14h10", "M3 19h18", "m3 9 4 3-4 3"])

  defp tool_glyph("outdent"),
    do: stroke_icon(["M3 5h18", "M11 10h10", "M11 14h10", "M3 19h18", "m7 9-4 3 4 3"])

  defp tool_glyph("link"),
    do:
      stroke_icon([
        "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71",
        "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"
      ])

  defp tool_glyph("emoji"),
    do:
      stroke_icon([
        "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z",
        "M8 14s1.5 2 4 2 4-2 4-2",
        "M9 9h.01",
        "M15 9h.01"
      ])

  defp tool_glyph("image"),
    do:
      stroke_icon([
        "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z",
        "M9 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z",
        "m21 15-4.5-4.5a2 2 0 0 0-2.83 0L6 18"
      ])

  defp tool_glyph("upload"),
    do: stroke_icon(["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "m17 8-5-5-5 5", "M12 3v12"])

  defp tool_glyph("video"),
    do:
      stroke_icon([
        "M4 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z",
        "m16 10 5-3v10l-5-3"
      ])

  defp tool_glyph("table"),
    do:
      stroke_icon([
        "M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5Z",
        "M3 9h18",
        "M3 15h18",
        "M9 3v18",
        "M15 3v18"
      ])

  defp tool_glyph("callout"),
    do: stroke_icon(["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z", "M12 16v-4", "M12 8h.01"])

  defp tool_glyph("clipboard"),
    do:
      stroke_icon([
        "M9 4h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z",
        "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"
      ])

  defp tool_glyph("download"),
    do: stroke_icon(["M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "m7 10 5 5 5-5", "M12 15V3"])

  defp tool_glyph("book-open"),
    do:
      stroke_icon([
        "M12 7v14",
        "M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3Z"
      ])

  defp tool_glyph("typewriter"),
    do:
      stroke_icon([
        "M4 12h16",
        "M12 3.5v4",
        "m9.5 5.5 2.5 2.5 2.5-2.5",
        "M12 20.5v-4",
        "m9.5 18.5 2.5-2.5 2.5 2.5"
      ])

  defp tool_glyph("focus"),
    do: stroke_icon([{"M5 6h14", "0.35"}, "M3 12h18", {"M5 18h14", "0.35"}])

  # The arrows of the bar's own fullscreen button.
  defp tool_glyph("fullscreen"),
    do:
      stroke_icon([
        "M3.75 3.75v4.5m0-4.5h4.5m-4.5 0L9 9M3.75 20.25v-4.5m0 4.5h4.5m-4.5 0L9 15M20.25 3.75h-4.5m4.5 0v4.5m0-4.5L15 9m5.25 11.25h-4.5m4.5 0v-4.5m0 4.5L15 15"
      ])

  defp tool_glyph("eye"),
    do:
      stroke_icon([
        "M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12Z",
        "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"
      ])

  defp tool_glyph("sparkles"),
    do:
      stroke_icon([
        "M12 3q1 8 9 9-8 1-9 9-1-8-9-9 8-1 9-9Z"
      ])

  defp tool_glyph("ellipsis"),
    do: stroke_icon(["M5 12h.01", "M12 12h.01", "M19 12h.01"], "2.6")

  defp tool_glyph("vertical-ellipsis"),
    do: stroke_icon(["M12 5h.01", "M12 12h.01", "M12 19h.01"], "2.6")

  defp tool_glyph("squares-plus"),
    do: stroke_icon(["M4 4h6v6H4Z", "M14 4h6v6h-6Z", "M4 14h6v6H4Z", "M17 14v6", "M14 17h6"])

  # Unknown name → an empty slot of the same width, so a row without an
  # icon still lines its label up with the rest.
  defp tool_glyph(_), do: nil

  defp stroke_icon(paths, stroke_width \\ "1.85") do
    %{stroke: true, view_box: "0 0 24 24", stroke_width: stroke_width, paths: paths}
  end

  # -- Events from JS Hook --

  @impl true
  def handle_event("content_changed", %{"markdown" => markdown, "html" => html} = params, socket) do
    sanitized_markdown = sanitize_markdown(markdown, socket.assigns.deny)
    sanitized_html = sanitize_html(html, socket.assigns.deny)

    notify(
      socket,
      {:leaf_changed,
       %{
         editor_id: socket.assigns.id,
         markdown: sanitized_markdown,
         html: sanitized_html,
         dirty: Map.get(params, "dirty", true)
       }}
    )

    socket =
      socket
      |> put_live_content(sanitized_markdown)
      |> assign(:visual_html, sanitized_html)

    # If a denied element was stripped from the HTML, push the clean version
    # back to the client so the hybrid contenteditable doesn't keep showing it.
    socket =
      if sanitized_html != html do
        push_event(socket, "leaf-set-html:#{socket.assigns.id}", %{html: sanitized_html})
      else
        socket
      end

    {:noreply, socket}
  end

  # Reply to an explicit `send_update(action: :flush, ref: …)`. Pushed by
  # the client right after the matching content event, so the host's
  # `{:leaf_changed, …}` has already landed and this only has to say
  # "that one was yours". No ref, no message — see the "Flushing" section.
  def handle_event("flushed", %{"ref" => ref} = params, socket) do
    markdown = sanitize_markdown(Map.get(params, "markdown", ""), socket.assigns.deny)
    html = sanitize_html(Map.get(params, "html", ""), socket.assigns.deny)

    notify(
      socket,
      {:leaf_flushed,
       %{
         editor_id: socket.assigns.id,
         ref: ref,
         markdown: markdown,
         html: html
       }}
    )

    {:noreply, socket}
  end

  # Enter in an editor with `submit_on_enter`. The client pushes the
  # matching content event first, so the host's `{:leaf_changed, …}` has
  # already landed when this one arrives.
  def handle_event("submit", params, socket) do
    markdown = sanitize_markdown(Map.get(params, "markdown", ""), socket.assigns.deny)
    html = sanitize_html(Map.get(params, "html", ""), socket.assigns.deny)

    notify(
      socket,
      {:leaf_submit, %{editor_id: socket.assigns.id, markdown: markdown, html: html}}
    )

    {:noreply, socket}
  end

  # Double-clicking an atomic preserved block opens a raw-source editor for
  # just that block. On save the client sends the new source here so the
  # preview (attributes, thumbnail, rendered children) can be rebuilt by
  # the same code that built it on first render — the client has no
  # markdown renderer of its own.
  # Plain text pasted into the visual or hybrid surface that has markdown
  # block structure (a list, headings, a quote). The browser has no markdown
  # renderer, so it is drawn here, the same way as a loaded document.
  def handle_event("render_paste", %{"text" => text}, socket) when is_binary(text) do
    deny = socket.assigns.deny

    html =
      text
      |> sanitize_markdown(deny)
      |> markdown_to_html(render_opts(socket))
      |> sanitize_html(deny)

    {:reply, %{html: html}, socket}
  end

  # A double-click (or Enter) on a preserved tag the host edits itself.
  def handle_event("tag_edit", %{"raw" => raw, "ref" => ref}, socket)
      when is_binary(raw) and is_binary(ref) do
    parsed = Leaf.PreservedTags.parse_tag(raw)

    notify(
      socket,
      {:leaf_tag_edit,
       %{
         editor_id: socket.assigns.id,
         tag: parsed.tag,
         attrs: parsed.attrs,
         attr_order: parsed.attr_order,
         inner: parsed.inner,
         raw: raw,
         ref: ref
       }}
    )

    {:noreply, socket}
  end

  def handle_event("tag_replaced", %{"ref" => ref, "status" => status}, socket)
      when is_binary(ref) do
    status =
      case status do
        "applied" -> :applied
        "conflict" -> :conflict
        _ -> :unknown
      end

    notify(
      socket,
      {:leaf_tag_replaced, %{editor_id: socket.assigns.id, ref: ref, status: status}}
    )

    {:noreply, socket}
  end

  def handle_event("render_preserved", %{"raw" => raw, "token" => token}, socket) do
    {:noreply,
     push_event(socket, "leaf-preserved-html:#{socket.assigns.id}", %{
       token: token,
       html: preserved_chip(raw, :block, render_opts(socket))
     })}
  end

  def handle_event("markdown_content_changed", %{"content" => content} = params, socket) do
    sanitized_markdown = sanitize_markdown(content, socket.assigns.deny)

    html =
      sanitized_markdown
      |> markdown_to_html(render_opts(socket))
      |> sanitize_html(socket.assigns.deny)

    notify(
      socket,
      {:leaf_changed,
       %{
         editor_id: socket.assigns.id,
         markdown: sanitized_markdown,
         html: html,
         dirty: Map.get(params, "dirty", true)
       }}
    )

    {:noreply, put_live_content(socket, sanitized_markdown)}
  end

  def handle_event("mode_changed", %{"mode" => mode} = params, socket)
      when mode in ["visual", "hybrid", "markdown", "html"] do
    deny = effective_deny(socket.assigns)
    mode_atom = normalize_mode(String.to_existing_atom(mode), deny)

    content =
      case Map.get(params, "content") do
        content when is_binary(content) -> sanitize_markdown(content, deny)
        _ -> socket.assigns.content
      end

    notify(
      socket,
      {:leaf_mode_changed,
       %{
         editor_id: socket.assigns.id,
         mode: mode_atom
       }}
    )

    {:noreply, socket |> assign(:mode, mode_atom) |> put_live_content(content)}
  end

  # Anything but one of the four modes is a client that is not ours.
  def handle_event("mode_changed", _params, socket), do: {:noreply, socket}

  # One splice against the state the host last heard about. `remove` characters
  # at `at` are replaced by `insert`.
  #
  # This is the operation-shaped counterpart to `content_changed`, which stays
  # exactly as it was — a host that wants snapshots is unaffected. `base_length`
  # is the length of the text the splice applies to, so a host holding a
  # document of a different length can tell it has diverged instead of applying
  # an offset that no longer means what it meant.
  def handle_event("ready", params, socket) do
    notify(
      socket,
      {:leaf_ready,
       %{
         editor_id: socket.assigns.id,
         markdown: to_string(Map.get(params, "markdown", "")),
         revision: Map.get(params, "revision")
       }}
    )

    {:noreply, socket}
  end

  def handle_event("debug_state", params, socket) do
    notify(socket, {:leaf_debug_state, atomize_debug(params)})
    {:noreply, socket}
  end

  def handle_event("resync", _params, socket) do
    notify(socket, {:leaf_resync, %{editor_id: socket.assigns.id}})
    {:noreply, socket}
  end

  def handle_event("awareness", params, socket) do
    notify(
      socket,
      {:leaf_awareness,
       %{
         editor_id: socket.assigns.id,
         offset: Map.get(params, "offset"),
         # Where the selection began. Equal to the caret when nothing is
         # selected; the pair is what a peer needs to draw the range and put
         # the caret on the end being moved.
         anchor: Map.get(params, "anchor"),
         focused: Map.get(params, "focused", true) == true,
         # What the caret was measured against: the document version this
         # editor held and how many of its own operations it had sent.
         revision: Map.get(params, "revision"),
         seq: Map.get(params, "seq"),
         # On a blur (`offset` nil, `focused` false): where the caret last
         # stood, for a host that keeps a blurred person's caret on show.
         last_offset: Map.get(params, "last_offset"),
         last_anchor: Map.get(params, "last_anchor"),
         # A caret on an empty line: which one, counted down from the text
         # at `offset` (an empty line has no offset of its own).
         gap: Map.get(params, "gap"),
         debug: atomize_debug(Map.get(params, "debug"))
       }}
    )

    {:noreply, socket}
  end

  def handle_event("operation", %{"at" => at, "remove" => remove} = params, socket)
      when is_integer(at) and is_integer(remove) do
    notify(
      socket,
      {:leaf_operation,
       %{
         editor_id: socket.assigns.id,
         at: at,
         remove: remove,
         insert: to_string(Map.get(params, "insert", "")),
         # The same edit in rendered coordinates, when the editor could work it
         # out. Lets a peer apply plain typing straight into its text rather
         # than rebuilding its document; nil simply means the slow path.
         rendered: normalize_rendered(Map.get(params, "rendered")),
         debug: atomize_debug(Map.get(params, "debug")),
         # Which version of the document this edit was written against, so a
         # host can rebase it over anything that landed in the meantime.
         revision: Map.get(params, "revision"),
         seq: Map.get(params, "seq"),
         base_length: Map.get(params, "base_length")
       }}
    )

    {:noreply, socket}
  end

  # The client has found `[[…]]` targets it has no answer for yet. Only the host
  # knows which notes exist, so it does the resolving and replies with
  # `action: :link_targets`.
  def handle_event("resolve_links", %{"targets" => targets} = params, socket)
      when is_list(targets) do
    notify(
      socket,
      {:leaf_resolve_links,
       %{
         editor_id: socket.assigns.id,
         targets: Enum.filter(targets, &is_binary/1),
         seq: Map.get(params, "seq")
       }}
    )

    {:noreply, socket}
  end

  # A wiki link was clicked. Leaf does not navigate: where a target lives is the
  # host's question, and it may want a modal, a new tab or a "create this note"
  # flow instead of a plain navigation.
  def handle_event("link_clicked", %{"target" => target} = params, socket)
      when is_binary(target) do
    notify(
      socket,
      {:leaf_link_clicked,
       %{
         editor_id: socket.assigns.id,
         target: target,
         heading: params["heading"],
         href: params["href"],
         modifier: params["modifier"] == true
       }}
    )

    {:noreply, socket}
  end

  def handle_event("suggest", %{"trigger" => trigger, "query" => query} = params, socket) do
    notify(
      socket,
      {:leaf_suggest,
       %{
         editor_id: socket.assigns.id,
         trigger: trigger,
         query: query,
         seq: Map.get(params, "seq")
       }}
    )

    {:noreply, socket}
  end

  def handle_event("insert_request", %{"type" => type}, socket) when type in ["image", "video"] do
    notify(
      socket,
      {:leaf_insert_request,
       %{
         editor_id: socket.assigns.id,
         type: String.to_existing_atom(type)
       }}
    )

    {:noreply, socket}
  end

  def handle_event("insert_request", _params, socket), do: {:noreply, socket}

  def handle_event("html_content_changed", %{"content" => html} = params, socket) do
    sanitized_html = sanitize_html(html, socket.assigns.deny)

    notify(
      socket,
      {:leaf_changed,
       %{
         editor_id: socket.assigns.id,
         markdown: socket.assigns.content,
         html: sanitized_html,
         dirty: Map.get(params, "dirty", true)
       }}
    )

    {:noreply, assign(socket, :visual_html, sanitized_html)}
  end

  def handle_event("sync_markdown_to_visual", %{"markdown" => markdown}, socket) do
    html =
      markdown
      |> sanitize_markdown(socket.assigns.deny)
      |> markdown_to_html(render_opts(socket))
      |> sanitize_html(socket.assigns.deny)

    {:noreply, push_event(socket, "leaf-set-html:#{socket.assigns.id}", %{html: html})}
  end

  def handle_event("sync_html_to_visual", %{"html" => html}, socket) do
    sanitized_html = sanitize_html(html, socket.assigns.deny)

    {:noreply, push_event(socket, "leaf-set-html:#{socket.assigns.id}", %{html: sanitized_html})}
  end

  def handle_event("convert_markdown_to_html", %{"markdown" => markdown}, socket) do
    html =
      markdown
      |> sanitize_markdown(socket.assigns.deny)
      |> markdown_to_html(render_opts(socket))
      |> sanitize_html(socket.assigns.deny)

    {:noreply, push_event(socket, "leaf-set-html-textarea:#{socket.assigns.id}", %{html: html})}
  end

  def handle_event("focus", _params, socket) do
    notify(socket, {:leaf_focus, %{editor_id: socket.assigns.id}})
    {:noreply, socket}
  end

  def handle_event("blur", _params, socket) do
    notify(socket, {:leaf_blur, %{editor_id: socket.assigns.id}})
    {:noreply, socket}
  end

  def handle_event("selection_changed", params, socket) do
    notify(
      socket,
      {:leaf_selection_changed,
       %{
         editor_id: socket.assigns.id,
         text: Map.get(params, "text", ""),
         range: Map.get(params, "range")
       }}
    )

    {:noreply, socket}
  end

  def handle_event("paste_image", params, socket) do
    notify(
      socket,
      {:leaf_paste_image,
       %{
         editor_id: socket.assigns.id,
         data_url: Map.get(params, "data_url"),
         name: Map.get(params, "name"),
         mime: Map.get(params, "mime")
       }}
    )

    {:noreply, socket}
  end

  def handle_event("toolbar_action", %{"id" => id} = params, socket) do
    notify(
      socket,
      {:leaf_toolbar_action,
       %{
         editor_id: socket.assigns.id,
         id: id,
         selection: %{
           text: Map.get(params, "text", ""),
           range: Map.get(params, "range"),
           markdown: Map.get(params, "markdown"),
           bookmark: Map.get(params, "bookmark")
         }
       }}
    )

    {:noreply, socket}
  end

  # `apply_bookmark` in visual/hybrid mode: the client has spliced the
  # replacement into its markdown and needs the document drawn, which only
  # the server can do. Rendered like a loaded document.
  def handle_event("bookmark_render", %{"markdown" => markdown}, socket)
      when is_binary(markdown) do
    deny = socket.assigns.deny

    html =
      markdown
      |> sanitize_markdown(deny)
      |> markdown_to_html(render_opts(socket))
      |> sanitize_html(deny)

    {:reply, %{html: html}, socket}
  end

  # AI writing helper: the client has locked the passage and bookmarked it.
  def handle_event("ai_request", %{"action" => action, "bookmark" => bookmark} = params, socket)
      when is_binary(action) and is_binary(bookmark) do
    if Enum.any?(normalize_ai_actions(socket.assigns[:ai_actions]), &(&1.id == action)) do
      notify(
        socket,
        {:leaf_ai_request,
         %{
           editor_id: socket.assigns.id,
           action: action,
           bookmark: bookmark,
           markdown: string_param(params["markdown"]),
           context: %{
             before: string_param(params["before"]),
             after: string_param(params["after"])
           }
         }}
      )
    end

    {:noreply, socket}
  end

  def handle_event("ai_request", _params, socket), do: {:noreply, socket}

  def handle_event("ai_cancel", %{"bookmark" => bookmark}, socket) when is_binary(bookmark) do
    notify(socket, {:leaf_ai_cancel, %{editor_id: socket.assigns.id, bookmark: bookmark}})
    {:noreply, socket}
  end

  def handle_event("ai_cancel", _params, socket), do: {:noreply, socket}

  def handle_event("plugin_event", %{"plugin" => plugin, "event" => event} = params, socket)
      when is_binary(plugin) and is_binary(event) do
    if plugin_named?(socket, plugin) do
      notify(
        socket,
        {:leaf_plugin,
         %{
           editor_id: socket.assigns.id,
           plugin: plugin,
           event: event,
           payload: Map.get(params, "payload") || %{}
         }}
      )
    end

    {:noreply, socket}
  end

  def handle_event("plugin_event", _params, socket), do: {:noreply, socket}

  def handle_event("bookmark_result", %{"bookmark" => bookmark, "status" => status}, socket) do
    status =
      case status do
        "applied" -> :applied
        "conflict" -> :conflict
        "unsupported" -> :unsupported
        _ -> :unknown
      end

    notify(
      socket,
      {:leaf_bookmark, %{editor_id: socket.assigns.id, bookmark: bookmark, status: status}}
    )

    {:noreply, socket}
  end

  # The image-URL dialog (and other media popovers) push these to signal the
  # server that a modal UI is active. Currently no-op on the server side —
  # they exist so a future hook can react (suspend autosave, freeze the
  # component, etc.) without the LiveView crashing on an unmatched event.
  def handle_event("media_ui_opened", _params, socket), do: {:noreply, socket}
  def handle_event("media_ui_closed", _params, socket), do: {:noreply, socket}

  # -- AI writing helper --

  @doc false
  def normalize_ai_actions(list) when is_list(list) do
    list
    |> Enum.flat_map(fn
      spec when is_map(spec) ->
        id = efetch(spec, :id)
        label = efetch(spec, :label) || id

        if is_nil(id) or to_string(id) == "",
          do: [],
          else: [%{id: to_string(id), label: to_string(label)}]

      _ ->
        []
    end)
    |> Enum.uniq_by(& &1.id)
  end

  def normalize_ai_actions(_), do: []

  defp string_param(v) when is_binary(v), do: v
  defp string_param(_), do: ""

  # -- Inline suggestions --

  @default_suggestion_token "[\\p{L}\\p{N}_-]"
  @suggestion_boundaries ~w(word_start line_start not_line_start any)

  @doc false
  # Turn the host's `suggestions` list into the flat string map the template
  # writes out as data attributes. Everything is optional but `:trigger`;
  # entries without one are dropped rather than shipped half-configured.
  #
  # Keys may be atoms or strings, and `:token` / `:first_char` accept either a
  # `Regex` (whose source is extracted) or a raw character-class string, so
  # `token: ~r/[\p{L}\p{N}_-]/u` and `token: "[a-z]"` both work.
  def normalized_suggestions(list) when is_list(list) do
    list
    |> Enum.map(&normalize_suggestion/1)
    |> Enum.reject(&is_nil/1)
  end

  def normalized_suggestions(_), do: []

  defp normalize_suggestion(spec) when is_map(spec) do
    case to_string(efetch(spec, :trigger) || "") do
      "" ->
        nil

      trigger ->
        %{
          trigger: trigger,
          boundary: suggestion_boundary(efetch(spec, :boundary)),
          token: char_class(efetch(spec, :token), @default_suggestion_token),
          first_char: char_class(efetch(spec, :first_char), nil),
          min_chars: non_neg_int(efetch(spec, :min_chars), 0),
          max_length: non_neg_int(efetch(spec, :max_length), 0),
          debounce: non_neg_int(efetch(spec, :debounce), 150),
          max_results: non_neg_int(efetch(spec, :max_results), 10),
          allow_create: to_string(efetch(spec, :allow_create) == true),
          keep_trigger: to_string(efetch(spec, :keep_trigger) != false),
          insert_suffix: suggestion_suffix(efetch(spec, :insert_suffix)),
          label: to_string(efetch(spec, :label) || ""),
          exclude: suggestion_exclusions(efetch(spec, :exclude))
        }
    end
  end

  defp normalize_suggestion(_), do: nil

  defp suggestion_boundary(nil), do: "word_start"

  defp suggestion_boundary(value) do
    string = to_string(value)
    if string in @suggestion_boundaries, do: string, else: "word_start"
  end

  # `nil` means "not configured"; an explicit "" means "no suffix".
  defp suggestion_suffix(nil), do: " "
  defp suggestion_suffix(value), do: to_string(value)

  # Default exclusions match what a markdown parser would ignore anyway:
  # fenced/inline code and markdown link/image destinations. URL fragments
  # (`…/page#section`) are already excluded by the `:word_start` boundary.
  defp suggestion_exclusions(nil), do: "code,link"

  defp suggestion_exclusions(list) when is_list(list),
    do: Enum.map_join(list, ",", &to_string/1)

  defp suggestion_exclusions(value), do: to_string(value)

  defp char_class(nil, default), do: default
  defp char_class(%Regex{} = regex, _default), do: Regex.source(regex)
  defp char_class(value, _default) when is_binary(value), do: value
  defp char_class(_, default), do: default

  defp non_neg_int(value, _default) when is_integer(value) and value >= 0, do: value
  defp non_neg_int(_, default), do: default

  # Host replies may be plain strings (`["elixir"]`) or maps with any mix of
  # atom/string keys. Normalize to the shape the client renders, dropping
  # anything without a usable value.
  defp normalize_suggestion_results(results) when is_list(results) do
    results
    |> Enum.map(&normalize_suggestion_result/1)
    |> Enum.reject(&is_nil/1)
  end

  defp normalize_suggestion_results(_), do: []

  defp normalize_suggestion_result(value) when is_binary(value) do
    %{value: value, label: value, sublabel: "", icon: ""}
  end

  defp normalize_suggestion_result(result) when is_map(result) do
    case suggestion_value(result) do
      nil -> nil
      value -> build_suggestion_row(value, result)
    end
  end

  defp normalize_suggestion_result(_), do: nil

  defp suggestion_value(result) do
    with raw when not is_nil(raw) <- efetch(result, :value) || efetch(result, :label),
         value when value != "" <- to_string(raw) do
      value
    else
      _ -> nil
    end
  end

  defp build_suggestion_row(value, result) do
    row = %{
      value: value,
      label: to_string(efetch(result, :label) || value),
      sublabel: to_string(efetch(result, :sublabel) || ""),
      icon: to_string(efetch(result, :icon) || "")
    }

    case normalize_suggestion_avatar(efetch(result, :avatar)) do
      nil -> row
      avatar -> Map.put(row, :avatar, avatar)
    end
  end

  # `avatar: %{url: "…"}` and/or `%{initials: "AK"}` (a bare string is a URL).
  # Only strings go to the client, which checks the URL before using it.
  # Also `style`, CSS that places a cropped photo in the circle (phoenix_kit's
  # `UserInfo.avatar_brief/2`), applied by the client one property at a time
  # through the style API (so a CSP without `unsafe-inline` allows it), and
  # `gradient`, the CSS classes of the initials' background (`from-… to-…`).
  # Each is sent only when given, so other results keep their shape.
  defp normalize_suggestion_avatar(url) when is_binary(url) and url != "",
    do: %{url: url, initials: ""}

  defp normalize_suggestion_avatar(avatar) when is_map(avatar) do
    url = efetch(avatar, :url)
    initials = efetch(avatar, :initials)
    url = if is_binary(url), do: url, else: ""
    initials = if is_binary(initials), do: String.slice(initials, 0, 3), else: ""

    if url == "" and initials == "" do
      nil
    else
      %{url: url, initials: initials}
      |> put_present(:style, avatar_style(efetch(avatar, :style)))
      |> put_present(:gradient, avatar_classes(efetch(avatar, :gradient)))
    end
  end

  defp normalize_suggestion_avatar(_), do: nil

  # No `url(…)` (nothing loaded through it), no markup or escapes; the client
  # also applies only the properties that place a picture.
  defp avatar_style(style) when is_binary(style) do
    style = String.slice(style, 0, 500)
    if style =~ ~r/url\s*\(|expression|@import|[<>\\]/i, do: "", else: style
  end

  defp avatar_style(_), do: ""

  # Class names only (Tailwind's included: `from-sky-400`, `to-[#123]`).
  defp avatar_classes(classes) when is_binary(classes) do
    classes
    |> String.split()
    |> Enum.filter(&Regex.match?(~r/\A[A-Za-z0-9_:\/.\-\[\]#%]{1,60}\z/, &1))
    |> Enum.take(8)
    |> Enum.join(" ")
  end

  defp avatar_classes(_), do: ""

  defp put_present(map, _key, ""), do: map
  defp put_present(map, key, value), do: Map.put(map, key, value)

  # -- Helpers --

  defp preserve_tags(socket), do: preserve_tags_for(socket.assigns)

  # The email preset's Button is a raw `<a href class="leaf-button">` in the
  # markdown, kept whole as a chip like a host's own components.
  defp preserve_tags_for(assigns) do
    tags = Map.get(assigns, :preserve_tags) || []
    if Map.get(assigns, :preset) == :email, do: Enum.uniq(tags ++ ["a"]), else: tags
  end

  defp tag_previews_for(assigns) do
    previews = normalize_tag_previews(Map.get(assigns, :tag_previews))

    if Map.get(assigns, :preset) == :email,
      do: Map.put_new(previews, "a", :button),
      else: previews
  end

  # `[%{"key" => "first_name", "label" => "First name"}]` for the client, from
  # strings or maps with atom or string keys.
  @doc false
  def variables_json(variables) when is_list(variables) do
    variables
    |> Enum.flat_map(fn
      v when is_binary(v) or is_atom(v) ->
        [%{"key" => to_string(v), "label" => to_string(v)}]

      %{} = v ->
        key = v[:key] || v["key"]
        label = v[:label] || v["label"] || key

        if key in [nil, ""],
          do: [],
          else: [%{"key" => to_string(key), "label" => to_string(label)}]

      _ ->
        []
    end)
    |> Enum.filter(&Regex.match?(~r/^[A-Za-z0-9_.\-]+$/, &1["key"]))
    |> JSON.encode!()
  end

  def variables_json(_), do: "[]"

  # A `toolbar_extra` button's click target: the LiveView, or (`:plugin`)
  # a plugin in the browser.
  defp extra_action_attrs(btn) do
    id = efetch(btn, :id)

    case efetch(btn, :plugin) do
      plugin when is_binary(plugin) and plugin != "" ->
        data =
          case efetch(btn, :data) do
            nil -> nil
            value -> JSON.encode!(value)
          end

        ["data-leaf-plugin-action": id, "data-leaf-plugin": plugin, "data-leaf-plugin-data": data]

      _ ->
        ["data-host-action": id]
    end
  end

  # The `plugins` attribute as the root's `data-leaf-plugins` (none: no
  # attribute).
  @doc false
  def plugins_json(plugins) when is_map(plugins) and map_size(plugins) > 0 do
    plugins
    |> Map.new(fn {name, config} -> {to_string(name), config || %{}} end)
    |> JSON.encode!()
  end

  def plugins_json(_), do: nil

  defp plugin_named?(socket, name) when is_binary(name) do
    plugins = socket.assigns[:plugins] || %{}
    is_map(plugins) and Enum.any?(Map.keys(plugins), &(to_string(&1) == name))
  end

  # Fetch a key from a host-supplied map, tolerating either atom or string
  # keys (so `%{id: "hero"}` and `%{"id" => "hero"}` both work).
  defp efetch(map, key) when is_map(map) and is_atom(key) do
    case Map.fetch(map, key) do
      {:ok, value} -> value
      :error -> Map.get(map, Atom.to_string(key))
    end
  end

  # The strings leaf.js draws itself — dialogs, popovers, the block menu —
  # translated here and handed over as `data-leaf-i18n`, keyed by the English
  # the client falls back to. Literal `t/1` calls so `mix leaf.gettext.extract`
  # puts them in the catalog template. Only translations that differ are sent;
  # an editor with no backend gets no attribute at all.
  defp client_strings do
    %{
      "Align center" => t("Align center"),
      "Align left" => t("Align left"),
      "Align right" => t("Align right"),
      "Alt text (optional)" => t("Alt text (optional)"),
      "Alt text..." => t("Alt text..."),
      "Button" => t("Button"),
      "Button text" => t("Button text"),
      "Cancel" => t("Cancel"),
      "Keep" => t("Keep"),
      "Revert" => t("Revert"),
      "Working…" => t("Working…"),
      "The text changed, so the answer was not applied." =>
        t("The text changed, so the answer was not applied."),
      "No answer came back." => t("No answer came back."),
      "Caption..." => t("Caption..."),
      "Code block" => t("Code block"),
      "Code language" => t("Code language"),
      "Copied" => t("Copied"),
      "Copy" => t("Copy"),
      "Delete" => t("Delete"),
      "Describe the image" => t("Describe the image"),
      "Drag to resize · Double-click to fit content" =>
        t("Drag to resize · Double-click to fit content"),
      "Duplicate" => t("Duplicate"),
      "Double-click to edit" => t("Double-click to edit"),
      "Edit" => t("Edit"),
      "Edit <{tag}> source" => t("Edit <{tag}> source"),
      "Edit button" => t("Edit button"),
      "Insert Button" => t("Insert Button"),
      "Save" => t("Save"),
      "Shop now" => t("Shop now"),
      "Variables" => t("Variables"),
      "Edit image URL" => t("Edit image URL"),
      "Edit link" => t("Edit link"),
      "Edit link URL" => t("Edit link URL"),
      "Exit focus mode" => t("Exit focus mode"),
      "Exit fullscreen" => t("Exit fullscreen"),
      "Exit reading mode" => t("Exit reading mode"),
      "List number" => t("List number"),
      "Set" => t("Set"),
      "Focus paragraph" => t("Focus paragraph"),
      "Paragraph focus" => t("Paragraph focus"),
      "Reading mode" => t("Reading mode"),
      "Typewriter mode" => t("Typewriter mode"),
      "Heading 1" => t("Heading 1"),
      "Heading 2" => t("Heading 2"),
      "Heading 3" => t("Heading 3"),
      "Image URL" => t("Image URL"),
      "Image alt text" => t("Image alt text"),
      "Image caption" => t("Image caption"),
      "Insert" => t("Insert"),
      "Insert date" => t("Insert date"),
      "Insert time" => t("Insert time"),
      "Link URL" => t("Link URL"),
      "Open image" => t("Open image"),
      "Poster URL (optional)" => t("Poster URL (optional)"),
      "Quote" => t("Quote"),
      "Remove image" => t("Remove image"),
      "Remove link" => t("Remove link"),
      "Search emoji..." => t("Search emoji..."),
      "Set language" => t("Set language"),
      "Summary" => t("Summary"),
      "Text" => t("Text"),
      "Toggle fullscreen" => t("Toggle fullscreen"),
      "Video URL" => t("Video URL"),
      # The counters under the editor. `{count}`, not gettext's `%{count}`: the
      # browser fills it, and a translation words it so one form fits every
      # number ("Слов: {count}").
      "{count} word" => t("{count} word"),
      "{count} words" => t("{count} words"),
      "{count} char" => t("{count} char"),
      "{count} chars" => t("{count} chars"),
      "{count} min read" => t("{count} min read"),
      # Table controls and the slash menu.
      "Add column left" => t("Add column left"),
      "Add column on right" => t("Add column on right"),
      "Add column right" => t("Add column right"),
      "Add row above" => t("Add row above"),
      "Add row at bottom" => t("Add row at bottom"),
      "Add row below" => t("Add row below"),
      "Blockquote" => t("Blockquote"),
      "Blocks" => t("Blocks"),
      "Bold" => t("Bold"),
      "Bullet list" => t("Bullet list"),
      "Callout" => t("Callout"),
      "Choose table size" => t("Choose table size"),
      "Click or Enter" => t("Click or Enter"),
      "Delete column" => t("Delete column"),
      "Delete row" => t("Delete row"),
      "Delete table" => t("Delete table"),
      "Divider" => t("Divider"),
      "Duplicate column" => t("Duplicate column"),
      "Duplicate row" => t("Duplicate row"),
      "Emoji" => t("Emoji"),
      "Format" => t("Format"),
      "Header row" => t("Header row"),
      "Heading 4" => t("Heading 4"),
      "Heading 5" => t("Heading 5"),
      "Heading 6" => t("Heading 6"),
      "Headings" => t("Headings"),
      "Image" => t("Image"),
      "Image from URL" => t("Image from URL"),
      "Inline code" => t("Inline code"),
      "Insert column here" => t("Insert column here"),
      "Insert column left" => t("Insert column left"),
      "Insert column right" => t("Insert column right"),
      "Insert row above" => t("Insert row above"),
      "Insert row below" => t("Insert row below"),
      "Insert row here" => t("Insert row here"),
      "Italic" => t("Italic"),
      "Link" => t("Link"),
      "Lists" => t("Lists"),
      "Move column left" => t("Move column left"),
      "Move column right" => t("Move column right"),
      "Move row down" => t("Move row down"),
      "Move row up" => t("Move row up"),
      "Numbered list" => t("Numbered list"),
      "Row and column options" => t("Row and column options"),
      "Select all cells" => t("Select all cells"),
      "Spoiler" => t("Spoiler"),
      "Strikethrough" => t("Strikethrough"),
      "Subscript" => t("Subscript"),
      "Superscript" => t("Superscript"),
      "Symbol" => t("Symbol"),
      "Table" => t("Table"),
      "Table controls" => t("Table controls"),
      "Task list" => t("Task list"),
      "Toggle / Details" => t("Toggle / Details"),
      "Video" => t("Video"),
      "Video from URL" => t("Video from URL"),
      "Type to filter…" => t("Type to filter…"),
      "No commands matching \"{query}\"" => t("No commands matching \"{query}\""),
      "{columns} × {rows} table" => t("{columns} × {rows} table"),
      "{columns} by {rows} table" => t("{columns} by {rows} table")
    }
  end

  @doc false
  def client_strings_json do
    case client_strings() |> Enum.reject(fn {english, shown} -> english == shown end) do
      [] -> nil
      changed -> changed |> Map.new() |> JSON.encode!()
    end
  end

  @bundled_random_loading_presets [
    :unpuzzling,
    :brewing,
    :polishing,
    :composing,
    :crafting,
    :tidying
  ]

  defp loading_preset_text(:default), do: "Loading…"
  defp loading_preset_text(:unpuzzling), do: "Unpuzzling…"
  defp loading_preset_text(:brewing), do: "Brewing…"
  defp loading_preset_text(:polishing), do: "Polishing…"
  defp loading_preset_text(:composing), do: "Composing…"
  defp loading_preset_text(:crafting), do: "Crafting…"
  defp loading_preset_text(:tidying), do: "Tidying…"

  defp resolve_loading_preset(:random), do: Enum.random(@bundled_random_loading_presets)
  defp resolve_loading_preset(other), do: other

  # Inline <style> tag for the loading state. HEEx treats <style> bodies as
  # opaque text, so we build the tag as a safe HTML iolist outside the
  # template and let the {...} interpolation dump it.
  defp loading_state_style_tag(height, nonce) do
    nonce_str = nonce |> Phoenix.HTML.html_escape() |> Phoenix.HTML.safe_to_string()

    raw([
      ~s(<style nonce="),
      nonce_str,
      ~s(">),
      loading_state_css(height),
      ~s(</style>)
    ])
  end

  # Bundle-presence check. Leaf does not bundle its JS into the host, and
  # an editor whose hook never attached is indistinguishable from a working
  # one at a glance — it renders, it looks ordinary, it silently captures
  # nothing. This is the only place the check can live: if the bundle is
  # absent there is no Leaf JS around to notice its own absence.
  #
  # Guarded so exactly one timer runs per page however many editors are on
  # it, and it only ever writes to the console. Hosts under a CSP that
  # forbids inline scripts and cannot pass a `script_nonce` turn it off
  # with `bundle_check={false}` — it is a diagnostic, nothing depends on it.
  defp bundle_check_script_tag(nonce) do
    nonce_str = nonce |> Phoenix.HTML.html_escape() |> Phoenix.HTML.safe_to_string()

    raw([
      ~s(<script nonce="),
      nonce_str,
      ~s(">),
      bundle_check_js(),
      ~s(</script>)
    ])
  end

  defp bundle_check_js do
    """
    (function(){
      if (window.__leafBundleCheck) return;
      window.__leafBundleCheck = 1;
      setTimeout(function(){
        var stuck = document.querySelector('[phx-hook="Leaf"][data-leaf-mount-state="loading"]');
        if (!stuck) return;
        var missing = !(window.LeafHooks && window.LeafHooks.Leaf);
        console.error(
          '[leaf] editor "' + (stuck.id || '?') + '" never attached its JS hook, so it ' +
          'captures nothing you type. ' +
          (missing
            ? 'window.LeafHooks.Leaf is not defined: leaf.js was never loaded.'
            : 'leaf.js IS loaded, so the hook is most likely not registered with the LiveSocket.') +
          '\\n  1. import "../../../deps/leaf/priv/static/assets/leaf.js" in app.js' +
          '\\n  2. spread window.LeafHooks into the LiveSocket `hooks` option' +
          '\\n  3. check that the LiveView connected at all (earlier console errors)' +
          '\\nSee the "JS Setup" section of the Leaf docs.'
        );
      }, 5000);
    })();
    """
  end

  # The per-render knobs the markdown→HTML pass needs, read off the
  # component's own assigns rather than threaded through every call site.
  defp render_opts(socket) do
    %{
      preserve_tags: preserve_tags(socket),
      media_url: Map.get(socket.assigns, :media_url),
      tag_previews: tag_previews_for(socket.assigns),
      hashtags:
        socket.assigns
        |> Map.get(:suggestions, [])
        |> normalized_suggestions()
        |> hashtag_trigger?(),
      wiki_links: wiki_links_enabled?(socket.assigns[:wiki_links]),
      mentions: socket.assigns[:mentions] == true
    }
  end

  # `[[…]]` is only a link if the host said so. Without the opt-in, the
  # brackets are left as literal text — a document using them for something
  # else should not sprout links.
  #
  # Decorating and RESOLVING are separate capabilities. A host that only wants
  # the brackets to read as links — a viewer, or one whose targets are known to
  # exist — sets `resolve: false` and is never asked to answer anything. Tying
  # the two together would have made "render these as links" impossible without
  # also implementing a resolver.
  defp wiki_links_enabled?(nil), do: false
  defp wiki_links_enabled?(false), do: false
  defp wiki_links_enabled?(_), do: true

  defp collab_operations?(%{} = config), do: Map.get(config, :operations, false) == true
  defp collab_operations?(true), do: true
  defp collab_operations?(_), do: false

  defp collab_awareness?(%{} = config), do: Map.get(config, :awareness, false) == true
  defp collab_awareness?(_), do: false

  # Diagnostics: the editor reports a fingerprint of what it holds with every
  # operation, and hands over the text itself when the host asks. Off unless
  # a host turns it on — it is for finding a disagreement, not for running with.
  defp collab_debug?(%{} = config), do: Map.get(config, :debug, false) == true
  defp collab_debug?(_), do: false

  # The version of the document the editor is being handed. A freshly loaded
  # editor otherwise has no idea, and an edit that claims to be written against
  # the beginning of time gets rebased over the entire history — far enough to
  # point outside the document, so the first thing the writer types is refused.
  defp collab_revision(%{} = config) do
    case Map.get(config, :revision) do
      revision when is_integer(revision) -> to_string(revision)
      _ -> nil
    end
  end

  defp collab_revision(_), do: nil

  # How long the editor gathers keystrokes into one operation, in ms
  # (`collaboration: %{interval: 80}`). Nil leaves the editor's own default.
  defp collab_interval(%{} = config) do
    case Map.get(config, :interval) do
      ms when is_integer(ms) and ms >= 0 -> to_string(ms)
      _ -> nil
    end
  end

  defp collab_interval(_), do: nil

  # `tag_edit` for the editor: "*" for every preserved tag, a comma list of
  # lower-cased names for some, nothing when Leaf keeps its own editor.
  defp tag_edit_attr(:host), do: "*"
  defp tag_edit_attr(true), do: "*"

  defp tag_edit_attr(tags) when is_list(tags) and tags != [],
    do: Enum.map_join(tags, ",", &String.downcase(to_string(&1)))

  defp tag_edit_attr(_), do: nil

  # Diagnostics arrive with string keys like any other client payload; the host
  # reads them as a map, so they are converted once here rather than at every
  # use. Unknown keys are dropped — this is a debug channel, not an open door.
  @debug_keys ~w(digest length visible_digest visible_length caret pending revision markdown visible editor_id)

  defp atomize_debug(%{} = debug) do
    Map.new(@debug_keys, fn key -> {String.to_atom(key), Map.get(debug, key)} end)
  end

  defp atomize_debug(_), do: nil

  defp normalize_rendered(%{} = rendered) do
    %{
      at: Map.get(rendered, "at", Map.get(rendered, :at, 0)),
      remove: Map.get(rendered, "remove", Map.get(rendered, :remove, 0)),
      insert: to_string(Map.get(rendered, "insert", Map.get(rendered, :insert, "")))
    }
  end

  defp normalize_rendered(_), do: nil

  defp normalize_cursor(cursor) do
    offset = Map.get(cursor, :offset) || 0

    %{
      id: to_string(Map.get(cursor, :id, "")),
      # Whatever the host calls this person. A session id is a reasonable
      # fallback and a poor label; hosts with real users pass their names.
      label: to_string(Map.get(cursor, :label, "")),
      color: to_string(Map.get(cursor, :color, "#888")),
      offset: offset,
      # Defaults to the caret, which draws nothing: no selection.
      anchor: Map.get(cursor, :anchor) || offset,
      # Optional, from `Leaf.Collab.Room.cursors/2`: what the caret was
      # measured against, whether its editor has the focus, and for a
      # blurred one how long until it should be dropped.
      revision: Map.get(cursor, :revision),
      seq: Map.get(cursor, :seq),
      focused: Map.get(cursor, :focused, true) != false,
      hide_in_ms: Map.get(cursor, :hide_in_ms),
      gap: Map.get(cursor, :gap)
    }
  end

  defp wiki_links_resolve?(%{} = config), do: Map.get(config, :resolve, true) != false
  defp wiki_links_resolve?(other), do: wiki_links_enabled?(other)

  # How a link is followed. `:click` (the default) is Obsidian's live-preview
  # gesture: a bare click on the rendered link follows it and never places the
  # caret — editing is entered by arrowing in, shift+clicking, or
  # double-clicking, any of which reveals the raw `[[target]]`. `:modifier`
  # keeps a bare click for the caret and asks Ctrl/Cmd to follow, for a host
  # whose links are decoration first.
  defp wiki_links_follow(%{} = config), do: to_string(Map.get(config, :follow, :click))
  defp wiki_links_follow(_), do: "click"

  # `#` is only a tag sigil if the host said so by configuring a `#`
  # suggestion trigger. Without that, `#` is left alone — a document using
  # it for issue numbers or CSS ids should not sprout tag chips.
  defp hashtag_trigger?(suggest_configs) when is_list(suggest_configs) do
    Enum.any?(suggest_configs, &(Map.get(&1, :trigger) == "#"))
  end

  defp hashtag_trigger?(_), do: false

  # `%{"target" => %{href: …, exists: bool}}`, tolerant of string or atom keys
  # and of a bare href string, so a host can answer in whichever shape is
  # natural without the client having to guess.
  defp normalize_link_targets(targets) when is_map(targets) do
    Map.new(targets, fn {target, info} ->
      {to_string(target), normalize_link_target(info)}
    end)
  end

  defp normalize_link_targets(_), do: %{}

  defp normalize_link_target(%{} = info) do
    href = Map.get(info, :href) || Map.get(info, "href")

    title = Map.get(info, :title) || Map.get(info, "title")

    %{
      href: if(is_binary(href), do: href, else: nil),
      exists: Map.get(info, :exists, Map.get(info, "exists", is_binary(href))) == true,
      # Optional tooltip. Leaf ships no wording of its own for this: a label
      # like "Not found" is the host's to write, in the host's language, about
      # the host's own idea of what a target is.
      title: if(is_binary(title), do: title, else: nil)
    }
  end

  defp normalize_link_target(href) when is_binary(href),
    do: %{href: href, exists: true, title: nil}

  defp normalize_link_target(_), do: %{href: nil, exists: false, title: nil}

  # `%{chip:, raw:, layout:}` for a text that is exactly one preserved tag,
  # else nil. The layout follows how the host wrote it: a tag with a line
  # break before or after is a block of its own (`"<Headline>…</Headline>\n\n"`);
  # one without (`"<Note>the phrase</Note>"`) goes in at the caret.
  defp inserted_chip(text, socket) do
    preserve = preserve_tags(socket)
    trimmed = String.trim(text)

    with true <- preserve != [] and trimmed != "",
         {protected, store} = extract_preserved_tags(trimmed, preserve),
         {token, [{token, raw}]} <- {String.trim(protected), Map.to_list(store)} do
      block? = String.starts_with?(text, "\n") or String.ends_with?(text, "\n")
      layout = if block?, do: :block, else: :inline

      %{
        chip: preserved_chip(raw, layout, render_opts(socket)),
        raw: raw,
        layout: Atom.to_string(layout)
      }
    else
      _ -> nil
    end
  end

  # Custom component tags that the host forgot to declare in
  # `preserve_tags` are the single most expensive mistake this library
  # allows: the visual surfaces flatten them into loose paragraphs and
  # autosave writes that back over the only copy. Nothing here can fix
  # that — only the declaration can — but a named warning turns silent
  # irreversible content loss into a one-line diagnosis.
  #
  # Warned once per tag name per editor process (the LiveView owning it),
  # so a re-render storm doesn't flood the log.
  @unpreserved_tag_re ~r/<([A-Z][A-Za-z0-9]*)\b/

  defp warn_unpreserved_tags(content, preserve_tags) when is_binary(content) do
    if Application.get_env(:leaf, :warn_unpreserved_tags, true) do
      declared = MapSet.new(preserve_tags, &String.downcase(to_string(&1)))
      already_warned = Process.get(:leaf_warned_tags, MapSet.new())

      undeclared =
        content
        # A tag inside a code fence or inline code is a code sample, not
        # content the editor will mangle.
        |> String.replace(~r/```.*?```/s, "")
        |> String.replace(~r/`[^`\n]*`/, "")
        |> then(&Regex.scan(@unpreserved_tag_re, &1, capture: :all_but_first))
        |> Enum.map(&hd/1)
        |> Enum.uniq()
        |> Enum.reject(&(String.downcase(&1) in declared or &1 in already_warned))

      if undeclared != [] do
        Process.put(:leaf_warned_tags, MapSet.union(already_warned, MapSet.new(undeclared)))
        Logger.warning(unpreserved_tags_message(undeclared))
      end
    end

    :ok
  end

  defp warn_unpreserved_tags(_content, _preserve_tags), do: :ok

  defp unpreserved_tags_message(tags) do
    named = Enum.map_join(tags, ", ", &"<#{&1}>")
    declaration = Enum.map_join(tags, ", ", &~s("#{&1}"))

    """
    [leaf] content contains custom tag(s) #{named} that are not declared in `preserve_tags`.

    The visual and hybrid surfaces flatten undeclared tags into loose paragraphs on the \
    first keystroke, and autosave then writes that back over the original — the tag and \
    everything it wrapped are gone. Declare them:

        <.leaf_editor … preserve_tags={[#{declaration}]} />

    Silence this warning with: config :leaf, warn_unpreserved_tags: false
    """
  end

  # Every message to the host goes through here. A LiveComponent shares its
  # LiveView's process, so `send(self(), …)` from an editor inside one lands in
  # the host page — which never asked for it, and crashes on it without a
  # catch-all `handle_info`. `notify: {module, id}` routes it to the component.
  defp notify(socket, message) do
    case socket.assigns[:notify] do
      {module, id} -> Phoenix.LiveView.send_update(module, id: id, leaf: message)
      _ -> send(self(), message)
    end
  end

  defp validate_notify!(nil), do: :ok
  defp validate_notify!({module, _id}) when is_atom(module) and not is_nil(module), do: :ok

  defp validate_notify!(other) do
    raise ArgumentError,
          "Leaf `notify` must be nil or {LiveComponentModule, id}, got: #{inspect(other)}"
  end

  defp validate_deny!(deny) when is_list(deny) do
    if Enum.all?(@mode_order, &mode_denied?(&1, deny)) do
      raise ArgumentError, """
      Leaf: `deny` removes every editing mode, leaving nothing to render.

      Got: #{inspect(deny)}

      At least one of :visual_mode, :hybrid_mode, :markdown_mode, :html_mode \
      must stay allowed.
      """
    end

    :ok
  end

  defp validate_deny!(_deny), do: :ok

  # A denied mode falls back to the first allowed one in @mode_order rather
  # than to a hardcoded :visual — which stopped being a safe default the
  # moment :visual itself became deniable.
  defp normalize_mode(mode, deny)
       when mode in [:visual, :hybrid, :markdown, :html] and is_list(deny) do
    if mode_denied?(mode, deny) do
      validate_deny!(deny)
      Enum.find(@mode_order, &(not mode_denied?(&1, deny)))
    else
      mode
    end
  end

  defp minimal_min_height(false, _inset), do: nil
  defp minimal_min_height(true, false), do: "1lh"
  defp minimal_min_height(true, _inset), do: "2.5rem"

  defp default_height(:minimal), do: "auto"
  defp default_height(_), do: "480px"

  defp slash_menu?(assigns) do
    case assigns[:slash_menu] do
      nil -> assigns[:chrome] != :minimal
      value -> value != false
    end
  end

  defp submit_on_enter?(assigns) do
    case assigns[:submit_on_enter] do
      nil -> assigns[:chrome] == :minimal
      value -> value == true
    end
  end

  defp validate_chrome!(:minimal, deny) do
    if :hybrid_mode in deny do
      raise ArgumentError,
            "Leaf: chrome={:minimal} is a hybrid editor, so it cannot deny :hybrid_mode"
    end

    :minimal
  end

  defp validate_chrome!(chrome, _deny), do: chrome

  defp effective_deny(assigns) do
    deny = Map.get(assigns, :deny, []) || []

    html_opted_in? =
      Map.get(assigns, :html_mode, false) == true or Map.get(assigns, :mode) == :html

    if html_opted_in? or :html_mode in deny do
      deny
    else
      [:html_mode | deny]
    end
  end

  defp mode_denied?(:hybrid, deny), do: :hybrid_mode in deny
  defp mode_denied?(:visual, deny), do: :visual_mode in deny
  defp mode_denied?(:markdown, deny), do: :markdown_mode in deny
  defp mode_denied?(:html, deny), do: :html_mode in deny
end
