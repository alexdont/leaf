# Leaf

Visual WYSIWYG + Obsidian-style hybrid live preview + markdown editor for Phoenix LiveView.

**[Live Demo](https://sasha.don.ee/demo/leaf)**

![Leaf Editor](https://sasha.don.ee/phoenix_kit/file/019d0675-4bb1-7e02-8e51-17f02a37fafe/original/f2bd)

- **Visual mode**: contenteditable div with toolbar formatting (bold, italic, headings, lists, links, code blocks, tables, blockquotes, inline spoilers, etc.)
- **Hybrid mode** (Obsidian-style live preview): formatting renders inline (bold, italic, strike, code, spoiler, headings, horizontal rule, lists) while the source markers stay editable — typing `**word**`, `*word*`, `~~word~~`, `||word||`, `` `word` ``, `# heading`, `---`, `- item`, or `1. item` auto-formats on the closing delimiter, and the markers fade in/out as the cursor enters and leaves each formatted run
- **Markdown mode**: plain textarea with toolbar support
- **HTML mode**: raw HTML editing for power users
- **Responsive toolbar**: compact, stationary controls for narrow embeds and mobile comment editors; advanced tools progressively move into menus instead of requiring horizontal scrolling
- **Drag-and-drop reordering**: drag any block element (headings, paragraphs, lists, images, blockquotes, code blocks) to rearrange content
- **Resizable**: drag the bottom-right grip to change height; double-click the grip to auto-fit to content
- **Spoilers**: Discord-style `||hidden||` markdown that renders as a click-to-reveal censored block in published content
- **Live editing** (optional): several people in one document, each other's carets and selections visible, edits merged as they cross on the wire — one call to wire up, and nothing at all when unused
- Content syncs between modes via [MDEx](https://hex.pm/packages/mdex) and client-side HTML→Markdown conversion
- No npm dependencies — vendored JS bundle

## Installation

Add `leaf` to your dependencies in `mix.exs`:

```elixir
def deps do
  [
    {:leaf, "~> 0.18"}
  ]
end
```

### JavaScript Setup

In your `app.js`, import the JS and register the hook:

```javascript
import "../../../deps/leaf/priv/static/assets/leaf.js"

let liveSocket = new LiveSocket("/live", Socket, {
  hooks: {
    Leaf: window.LeafHooks.Leaf,
    // ... your other hooks
  }
})
```

#### CDN Alternative

If you prefer not to use the `deps/` import path (e.g., non-standard project structure), you can load the JS from CDN instead:

```javascript
// Load Leaf from CDN
const script = document.createElement("script");
script.src = "https://cdn.jsdelivr.net/gh/alexdont/leaf@v0.18.3/priv/static/assets/leaf.js";
script.onload = () => {
  // Leaf is now available at window.LeafHooks
};
document.head.appendChild(script);
```

> [!IMPORTANT]
> A CDN pin (or a vendored copy of `leaf.js`) has to move in lockstep with
> the hex dependency. The editor renders identically either way, so a bundle
> left behind is otherwise silent — it just quietly stops implementing things
> the server expects. Leaf compares `window.LeafHooks.version` against the
> library version on mount and warns in the console when they disagree.

### Peer Requirements

Leaf's toolbar uses [Tailwind CSS](https://tailwindcss.com/) + [daisyUI](https://daisyui.com/) classes (`btn`, `btn-xs`, `divider`, `textarea`, etc.) and [Heroicons](https://heroicons.com/) CSS classes (`hero-*`). Make sure these are available in your project.

## Usage

First, import the component in your view helpers (e.g., in `my_app_web.ex`):

```elixir
import Leaf, only: [leaf_editor: 1]
```

Then use it in your templates:

```heex
<.leaf_editor
  id="my-editor"
  content={@content}
  mode={:visual}
  toolbar={[:image, :video]}
  deny={[:links, :images, :markdown_mode]}
  placeholder="Write something..."
  readonly={false}
  height="480px"
  debounce={400}
/>
```

<details>
<summary>Alternative: direct LiveComponent syntax</summary>

```heex
<.live_component
  module={Leaf}
  id="my-editor"
  content={@content}
  mode={:visual}
  toolbar={[:image, :video]}
  deny={[:links, :images, :markdown_mode]}
  placeholder="Write something..."
  readonly={false}
  height="480px"
  debounce={400}
/>
```
</details>

### Assigns

| Assign | Type | Default | Description |
|---|---|---|---|
| `id` | string | required | Unique editor ID |
| `content` | string | `""` | Markdown content |
| `mode` | `:hybrid` \| `:visual` \| `:markdown` \| `:html` | `:hybrid` | Initial editor mode |
| `preset` | `:advanced` \| `:simple` \| `:email` | `:advanced` | Toolbar preset; `:simple` is a compact subset for comments and lightweight editing, `:email` the tools of an email template (see [Email templates](#email-templates)) |
| `ai_actions` | list | `[]` | `[%{id: "fix", label: "Fix spelling"}]`: the AI writing helper's actions (see [AI writing helper](#ai-writing-helper)) |
| `variables` | list | `[]` | With `preset={:email}`: placeholders to insert, `["first_name"]` or `[%{key: "first_name", label: "First name"}]`, written as `{{key}}` |
| `locale` | string | `nil` | Language of Leaf's own strings (`"et"`, `"pt-BR"`); default: the gettext backend's locale, else Gettext's global one |
| `toolbar` | list | `[]` | Extra toolbar buttons (`:image`, `:video`) |
| `deny` | list | `[]` | Disallowed features (`:links`, `:images`, `:video`, `:visual_mode`, `:hybrid_mode`, `:markdown_mode`, `:html_mode`); denied controls are hidden from the UI — see [Denying features](#denying-features) |
| `preserve_tags` | list | `[]` | Custom component tag names to protect from the HTML round-trip — **required** for content using them, see [Custom component tags](#custom-component-tags) |
| `tag_previews` | map | `%{}` | How a preserved tag is drawn: `%{"Headline" => :headline, "Showcase" => :split, "Cta" => :button, "Embed" => :frame, "Track" => :audio}`. A tag with no entry keeps the generic box |
| `media_url` | function | `nil` | `(tag_name, attrs) -> url \| nil`: which picture a preserved tag stands for (`<Image file_uuid=…/>`, a `<Gallery>` of them). Asked while the document is drawn and when a tag is inserted, so keep it cheap; a raise counts as `nil` |
| `chrome` | `:full` \| `:minimal` | `:full` | `:minimal` is a bare hybrid input: no toolbar, switcher, bubble, counters or border — see [Minimal input](#minimal-input) |
| `badge` | string | `nil` | Small text in the bottom-right corner of a minimal editor saying what the input is (`"task"`); none by default |
| `inset` | boolean | `true` | Minimal chrome only: `false` drops the surface padding and makes the editor one line tall |
| `submit_on_enter` | boolean | `nil` | Enter sends `{:leaf_submit, …}` instead of a new paragraph; Shift+Enter breaks the line. `nil` means on with `chrome={:minimal}`, off otherwise |
| `slash_menu` | boolean | `nil` | Typing `/` at the start of a line (or after a space) opens a menu of blocks and formats to insert. `nil` means on, and off with `chrome={:minimal}` |
| `table_controls` | boolean | `true` | Hovering a table cell shows a small button whose menu inserts, moves, duplicates, aligns and deletes rows and columns (also on right-click; Shift+right-click keeps the browser's menu), and a `+` on the line between two rows or columns inserts one there. `false` leaves tables with the toolbar's table menu |
| `toolbar_layout` | `:fixed` \| `:floating` \| `:both` | `:fixed` | The toolbar above the editor, a bubble over the selection, or both |
| `maxlength` | integer | `nil` | Character cap, enforced while typing and pasting |
| `toolbar_extra` | list | `[]` | Host-defined toolbar buttons — see [Host toolbar buttons](#host-toolbar-buttons) |
| `placeholder` | string | `"Write something..."` | Placeholder text shown when the editor is empty |
| `readonly` | boolean | `false` | Read-only mode |
| `height` | string | `nil` | Editor height (the body resizes from this baseline); `nil` is `"480px"`, or `"auto"` for a minimal editor. `"auto"` grows with the content |
| `min_height`, `max_height` | string | `nil` | Bounds for that resizing |
| `debounce` | integer | `400` | Debounce interval in ms for content-change events |
| `flush_on_blur` | boolean | `true` | Push the pending keystrokes when the editor loses focus, not only when the debounce fires |
| `emit_events` | boolean | `false` | Also send `{:leaf_focus, …}`, `{:leaf_blur, …}`, `{:leaf_selection_changed, …}` and, with `upload_handler`, `{:leaf_paste_image, …}` |
| `notify` | `{module, id}` \| `nil` | `nil` | Send Leaf's messages to that LiveComponent instead of the LiveView — see "An editor inside a component" |
| `sync_input_name` | string | `nil` | Name of a hidden `<input>` kept equal to the markdown, for a plain form submit |
| `export` | boolean | `false` | A toolbar button that downloads the document as a `.md` file |
| `tag_edit` | `:host` \| list \| `nil` | `nil` | Preserved tags the host edits with its own form instead of Leaf's source editor — see "Editing a preserved tag with your own form" |
| `protect_navigation` | boolean | `false` | Ask before the page is left with unsaved changes (`action: :mark_saved` and `:set_content` re-baseline) |
| `save_status` | `:saved` \| `:saving` \| `:unsaved` \| `nil` | `nil` | An indicator in the toolbar, set by the host as it saves |
| `smart_typography` | boolean | `false` | Straight quotes and `--` become typographic as you type |
| `spellcheck` | boolean | `true` | The browser's spell checker on the visual surface |
| `dir` | `"ltr"` \| `"rtl"` \| `"auto"` | `"ltr"` | Text direction |
| `wiki_links` | map | `nil` | `%{resolve: true}` decorates `[[Target]]` links and asks the host which exist (`{:leaf_resolve_links, …}`, answered with `action: :link_targets`); `follow: :click \| :modifier` picks how they open |
| `collaboration` | map | `nil` | `%{operations: true, awareness: true}` — live editing; see [Live editing](#live-editing) |
| `gettext_backend` | module | `nil` | Per-editor override of `config :leaf, :gettext_backend` |
| `debug_typing` | boolean | `false` | Diagnostics panel for dead keystrokes; a debugging aid, not a switch to ship |
| `loading_preset` | atom | `:random` | Pre-mount loading label preset: `:random` picks from `:unpuzzling`, `:brewing`, `:polishing`, `:composing`, `:crafting`, `:tidying`. `:default` shows plain `"Loading…"` |
| `loading_text` | string | `nil` | Custom loading label; takes precedence over `loading_preset` when set |
| `upload_handler` | any | `nil` | Hint that the consumer supports uploads. When set, the main image button asks the parent for an upload via `:leaf_insert_request`; when `nil`, it opens the by-URL dialog directly |
| `suggestions` | list | `[]` | Inline-suggestion trigger configs — see [Inline suggestions](#inline-suggestions) |
| `class` | string | `nil` | Extra classes for the wrapper |
| `script_nonce` | string | `""` | CSP nonce for the bundle-check `<script>`, and for the inline `<style>` block unless `style_nonce` is given |
| `style_nonce` | string | `nil` | CSP nonce for the inline `<style>` block, under a policy that allows only nonced styles. Also moves the editor's inline `style` attributes to `data-leaf-style`. See [Content-Security-Policy](#content-security-policy) |
| `appearance` | map | `nil` | The writer's font, text size, line spacing and column width — see [Writing appearance](#writing-appearance) |
| `bundle_check` | boolean | `true` | Emit the inline `<script>` that reports a JS hook that never attached. Set `false` under a CSP that forbids inline scripts and cannot supply a nonce — it is a diagnostic, nothing depends on it |

### Writing appearance

For a host that lets each writer choose how prose looks while they work:

```heex
<.live_component module={Leaf} id="chapter" content={@content}
  appearance={%{font_family: :serif, font_size: 18, line_height: 1.7, column_width: "68ch"}} />
```

| Key | Takes |
|---|---|
| `font_family` | `:serif`, `:sans`, `:mono`, or a CSS font-family list (`"Georgia, serif"`) |
| `font_size` | pixels (`18`) or a CSS length (`"1.125rem"`) |
| `line_height` | a unitless number (`1.7`) or a CSS length |
| `column_width` | the widest the text column gets: pixels or a CSS length (`"68ch"`) |

Leave a key out for Leaf's default; `nil` or `%{}` is all defaults (a reset).
Values that are not one of these are ignored. Change the assign whenever the
writer does: the text reflows in place, the caret, selection and unsaved
edits stay, the markdown and the dirty state do not change, and nothing is
sent back. The column narrows the text, not the editor — the toolbar keeps
its width — and never widens it past the screen, so a wide preference on a
phone just fills the phone. Applied through CSSOM, so a strict
`style-src` allows it.

### Footnotes and reference-style links

Visual and hybrid mode keep both as they were written. `[^label]` shows as a
small superscript chip and `[^label]: text` as a chip before its text;
`[text][label]`, `[text][]` and `[label]` are links, and their
`[label]: url` definitions stay in the document as chips. All of them go
back to the markdown in the same form. A link whose address is edited goes
back as an inline link.

### Custom component tags

> [!IMPORTANT]
> Content that uses custom tags — `<Hero />`, `<Showcase>…</Showcase>` —
> **must** declare them in `preserve_tags`. Without it the visual and hybrid
> surfaces flatten each one into loose paragraphs on the first keystroke, and
> autosave writes that back over the original. Leaf logs a warning naming any
> undeclared PascalCase tag it sees, but only the declaration protects the
> content.

```heex
<.leaf_editor
  id="post-editor"
  content={@content}
  preserve_tags={["Hero", "Showcase", "Note", "Audio", "EntityForm"]}
/>
```

A declared tag is pulled out before the markdown parser runs, rendered as a
non-editable **atomic block** and restored verbatim on the way back, so the
source round-trips byte for byte.

The block reads as a preview of the component, not as its source. Known
attribute names map to typographic roles:

| Role | Attribute names |
|---|---|
| Eyebrow | `kicker`, `eyebrow`, `overline`, `badge`, `category` |
| Title | `title`, `heading`, `headline`, `name`, and `label` with no link |
| Supporting text | `subtitle`, `subheading`, `tagline`, `description`, `summary`, `caption`, `blurb`, `text`, `body`, `alt` |
| Banner | `image`, `img`, `poster`, `thumbnail`, `cover`, `background`, `avatar`, `photo`, `banner`, and an image-shaped `src` |
| Call to action | `label`/`cta`/`button` next to `href`/`url`/`link`/`to` |

Children render as formatted text, so bold and links inside
`<Header>…</Header>` are visible while you write. Anything with no role falls
through to a small, faint source line — for those there is nothing better to
say. A tag with nothing to show collapses to its nameplate.

This is a convention, not a contract: Leaf has never seen your `<Hero>`, so
getting it wrong costs nothing beyond an attribute appearing on the source line.
The scale stays close to prose on purpose — a placeholder that reads like a
document, not an imitation of the published component.

**Double-click** a block to edit its raw source in place; ⌘/Ctrl+Enter or Save
commits, Escape cancels.

#### Editing a preserved tag with your own form

The raw source is a code editor: a writer has to know the attribute names and
keep the tag well-formed. A host that knows its components can show a proper
form instead. Say which tags are yours to edit:

```heex
<.leaf_editor id="content-editor" preserve_tags={~w(Video Image CTA)}
  tag_edit={:host} />            <%!-- or a list: ["Video", "Image"] --%>
```

A double-click on such a block (or Enter on a selected one) then opens nothing
in Leaf and tells you instead:

```elixir
def handle_info({:leaf_tag_edit, %{ref: ref, tag: "Video", attrs: attrs} = edit}, socket) do
  # edit.attrs       %{"url" => "https://…", "caption" => "…"}
  # edit.attr_order  ["url", "caption"]   the order they were written in
  # edit.inner       nil for a self-closing tag, else its body
  # edit.raw         the tag's source as it stands
  {:noreply, open_video_form(socket, ref, attrs)}
end
```

Answer with one of:

```elixir
# Replace the block: one Undo step, and an ordinary {:leaf_changed, …} follows
send_update(Leaf, id: "content-editor", action: :replace_tag, ref: ref,
  markdown: ~s(<Video url="…" caption="…" />))

# Leave it as it is
send_update(Leaf, id: "content-editor", action: :release_tag, ref: ref)

# Hand it back to Leaf's own source editor
send_update(Leaf, id: "content-editor", action: :edit_tag_source, ref: ref)
```

A replacement reports how it went, like a bookmark:
`{:leaf_tag_replaced, %{ref: ref, status: :applied | :conflict | :unknown}}`.
`:conflict` means the block was edited or deleted while your form was open
(by the writer, or by someone else in a live room) and nothing was changed.
A tag not named in `tag_edit` keeps the source editor.

Silence the warning (e.g. for content that legitimately contains prose like
`<Not A Tag>`) with `config :leaf, warn_unpreserved_tags: false`.

### Empty lines

A line left empty with Enter is kept. In the markdown it is one more newline
than the blank line that separates two blocks anyway:

```
"First.\n\nSecond."          no empty line
"First.\n\n\nSecond."        one
"First.\n\n\n\nSecond."      two
"First.\n\n\n"               one below the last line
```

Markdown itself reads any number of blank lines as one, so another renderer
shows no gap for these. `Leaf.Markdown.to_html/2` draws each as an empty
paragraph, the way the editor shows it:

```elixir
{:ok, html} =
  Leaf.Markdown.to_html(markdown, render: [unsafe: true], sanitize: Leaf.Sanitizer.options())
```

Blank lines inside a code block are the code's own and are left alone. Empty
lines above the first line of a document are not kept. If your host trims the
markdown before storing it, empty lines at the end go with the trim.

### Minimal input

`chrome={:minimal}` is the hybrid editor with nothing drawn around it, for a
one-line input such as "add a task". No toolbar, mode switcher, selection
bubble, counters or border (wrap it in your own); the height grows with the
text; markdown shortcuts and Ctrl/⌘+B-style keys still work. Pass `badge`
("task", "note") for a small label in the bottom-right corner; there is none
by default.

Enter submits, Shift+Enter breaks the line, Enter in an open suggestion list
picks the item, and an empty editor sends nothing:

```heex
<.leaf_editor id="new-task" chrome={:minimal} badge="task" placeholder="Add a task…" />
```

```elixir
def handle_info({:leaf_submit, %{editor_id: "new-task", markdown: md}}, socket) do
  send_update(Leaf, id: "new-task", action: :set_content, content: "")
  {:noreply, create_task(socket, md)}
end
```

Leaf does not clear itself, so a host can keep the text when saving fails.
`submit_on_enter` works with the full chrome too.

The minimal surface's padding has zero specificity, so a rule of yours wins
without `!important`; `--leaf-minimal-padding` sets it outright, and
`inset={false}` drops it (one line tall) for an editor inside your own
padded box. Without a badge there is no right gutter.

### Email templates

`preset={:email}` is the editor for an email: headings 1-3, bold, italic,
lists, links, images, a divider, a **Button** and **variables**. Nothing
else, in the toolbar, the slash menu or the phone toolbar.

```heex
<.leaf_editor
  id="order-shipped"
  content={@template.markdown}
  preset={:email}
  variables={[%{key: "first_name", label: "First name"}, %{key: "order_id", label: "Order"}]}
/>
```

- A **Button** is a link drawn as a button. One dialog asks for its text and
  link (a double-click on it changes them); the link may be a variable. It
  is written as `<a href="https://…" class="leaf-button">Shop now</a>`, so it
  is still a working link wherever the markdown is rendered.
- A **variable** goes in as `{{first_name}}`, from the toolbar's Insert
  Variable menu or the slash menu (type `/first`).

To send it, render the markdown with `Leaf.Email.to_html/2`:

```elixir
html = Leaf.Email.to_html(markdown, button_color: "#16a34a")
```

It uses Leaf's renderer and allow-list, then adds the inline styles email
clients keep (many drop a `<style>` block): the Button solid and rounded,
images no wider than the email, a thin divider. `{{placeholders}}` are left
as written, also inside link and image addresses, for your own
substitution. The result is the body's content; put it in your layout.

### Pasting

Rich content (from a web page, Word, another editor) is cleaned down to
plain markup. Plain text with markdown block structure on more than one line
— a list, headings, a quote, a fence — is rendered like a loaded document
and goes in as blocks: replacing an empty line, after or before the line the
caret ends or starts, or splitting the line around it. Inside code (a fenced
block, inline `` `code` ``) a paste is always text. **Ctrl/Cmd+Shift+V**
pastes plain text anywhere, unrendered.

### Denying features

`deny` removes affordances entirely — the markup is never rendered and the
matching client paths refuse to act, so it is one rule rather than a default a
stray click can talk its way past.

| Atom | Effect |
|---|---|
| `:links` | No link button; `<a>` / `[…](…)` stripped from content |
| `:images` | No image button; `<img>` / `![…](…)` stripped from content |
| `:video` | No video button |
| `:visual_mode` / `:hybrid_mode` / `:markdown_mode` / `:html_mode` | That mode loses its tab in **every** switcher and refuses a `:set_mode` command |

A host whose documents are built from custom component tags typically wants the
markdown surface only — the visual surfaces can't edit an atomic block's source
anyway:

```heex
<.leaf_editor id="content-editor" mode={:markdown}
              deny={[:visual_mode, :hybrid_mode]} … />
```

Denying the mode you also passed as `mode` falls back to the first allowed mode
(`:hybrid`, `:visual`, `:markdown`, `:html` order). Denying *every* mode raises.
When only one mode survives, the switcher is hidden rather than rendered as a
single dead tab.

### What reaches the page

Raw HTML in the markdown is rendered (Leaf writes figures, details and sized
images that way itself), then passed through an allow-list before it is put
on the page: the tags and attributes Leaf's own markup uses, and URLs that
are relative or `http`, `https`, `mailto`, `tel`. A `<script>`, an `on*`
handler or a `javascript:` link is dropped whoever typed it — with live
editing, that is a collaborator's browser. The link and image dialogs refuse
the same URLs, and pasted markup is stripped of them.

The markdown you save is still the writer's text. Render it on a public page
through a sanitizer of your own, as you would any user content.

### Host toolbar buttons

`toolbar_extra` adds your own buttons; each click sends
`{:leaf_toolbar_action, %{editor_id, id, selection}}`.

```heex
<.leaf_editor
  id="post-editor"
  content={@content}
  toolbar_extra={[
    %{id: "showcase", label: "Showcase", title: "Insert a showcase", collapse: false},
    %{id: "footnote", label: "Footnote"}
  ]}
/>
```

| Key | Meaning |
|---|---|
| `:id` | Required; echoed back in the message |
| `:label` / `:title` | Button text / tooltip |
| `:icon` | **Rendered as raw markup** so an inline `<svg>` works. That makes it trusted HTML — never build it from user-influenced input |
| `:glyph` | Name of a bundled icon, used in the overflow menus |
| `:class` | Extra classes on the button |
| `:collapse` | `false` pins the button to the main toolbar row instead of letting it fold into the "More" menu when the toolbar gets narrow |

Use `collapse: false` for the actions your documents are actually built from —
buried under "More" they are barely more discoverable than typing the tag by
hand, which is the problem they existed to solve.

#### Answering later: bookmarks

`selection` is `%{text, range, markdown, bookmark}`. `markdown` is the selected
passage as markdown, and `bookmark` an id for it (for a caret, an empty
passage). An action that takes a while to answer — a proofreading or rewrite
proposal — can let the writer keep working, then apply its answer to that
passage, wherever the caret has gone since:

```elixir
def handle_info({:leaf_toolbar_action, %{id: "proofread", selection: sel}}, socket) do
  start_proposal(sel.markdown, sel.bookmark)
  {:noreply, socket}
end

# The writer pressed Apply:
send_update(Leaf, id: "post-editor", action: :apply_bookmark,
  bookmark: bookmark, markdown: proposal)

# … or Discard:
send_update(Leaf, id: "post-editor", action: :discard_bookmark, bookmark: bookmark)

def handle_info({:leaf_bookmark, %{bookmark: b, status: status}}, socket) do
  # :applied | :conflict | :unknown | :unsupported
end
```

The replacement goes through the editor like an edit: one Undo reverses it and
the host gets the usual `{:leaf_changed, …}`. Edits elsewhere in the document
move the bookmark with its text. An edit to the passage itself, or its
deletion, makes `:apply_bookmark` change nothing and answer `:conflict`, so
the writer can be asked to review again. `:unknown` means the bookmark was
discarded, or the document was replaced (`:set_content`) since. Visual, hybrid
and markdown modes; HTML mode answers `:unsupported`.

### AI writing helper

Give the editor actions and the toolbar gets an AI menu (on a phone, on the
writing toolbar; `Ctrl+J` runs the first):

```heex
<.live_component module={Leaf} id="notes" ai_actions={[
  %{id: "fix", label: "Fix spelling and grammar"},
  %{id: "shorter", label: "Make shorter"}
]} />
```

An action locks the caret's paragraph (or every one the selection touches)
while your code works on it, and the writer carries on below. Leaf calls no
model and holds no key; answer with any service through `Leaf.AI`:

```elixir
def handle_info({:leaf_ai_request, request}, socket) do
  Leaf.AI.run(request, fn request ->
    %{system: system, prompt: prompt} = Leaf.AI.prompt(request, instruction(request.action))
    with {:ok, text} <- MyApp.LLM.complete(system, prompt), do: {:ok, Leaf.AI.clean(text)}
  end)

  {:noreply, socket}
end

def handle_info({:leaf_ai_cancel, request}, socket) do
  Leaf.AI.cancel(request)
  {:noreply, socket}
end
```

The answer replaces the passage as one Undo, with Revert / Keep on it; an
`{:error, message}` unlocks it with the message shown. `Leaf.AI.answer/2`,
`fail/2` and `run_action/2` are there for your own job system.

In the browser, `window.LeafHooks.editor("notes").ai` has `actions()`,
`run(action)`, `answer`, `fail`, `cancel`, `pending()`, `revert` and
`keep`, and the editor's element dispatches `leaf:ai-request`,
`leaf:ai-settled`, `leaf:ai-kept` and `leaf:ai-reverted`.
`preventDefault()` on `leaf:ai-request` lets the page answer it itself,
without the server. The full reference is in `Leaf`'s documentation.

### Plugins

A script can add a feature to the editor without changing Leaf. The
[`leaf_ai`](https://github.com/alexdont/leaf_ai) package is one: an AI
writing helper and a grammar check, with connectors for OpenAI-compatible
APIs and phoenix_kit_ai. Register a plugin in the browser, after or before
`leaf.js` loads:

```javascript
window.LeafHooks.plugin("counter", function (ctx) {
  // ctx.editor: the handle (LeafHooks.editor(id)); ctx.config(): settings;
  // ctx.push(event, payload): a message to the LiveView.
  return {
    action: function (id, data, button) { ctx.push("count", { words: ctx.editor.markdown().split(/\s+/).length }); },
    server: function (event, payload) { ctx.editor.note(null, payload.text); },
    destroy: function () {}
  };
});
```

An editor runs the plugins its `plugins` attribute names, with each one's
settings; a `toolbar_extra` button with `plugin:` goes to it. A plugin
named there whose script never registered it is named in the browser
console (once, a few seconds after the page loads), since its buttons do
nothing:

```heex
<.live_component module={Leaf} id="notes"
  plugins={%{"counter" => %{"limit" => 500}}}
  toolbar_extra={[%{id: "count", label: "Count", plugin: "counter"}]} />
```

```elixir
def handle_info({:leaf_plugin, %{plugin: "counter", editor_id: id, payload: %{"words" => n}}}, socket) do
  Leaf.push_plugin(id, "counter", "said", %{"text" => "#{n} words"})
  {:noreply, socket}
end
```

The handle gives a plugin what the AI helper is built on: `hold()` locks
the writer's paragraph while it works (the writer goes on below),
`replace(id, markdown)` puts an answer in as one undo step, `release`,
`mark`, `badge` and `note`; and for a checker, `textBlocks()` reads the
text and `decorate(name, items, {onClick})` underlines words without
changing the document, with `replaceDecorated` for a fix. The full
reference is in `Leaf`'s documentation.

### Inline suggestions

The editor can offer a popup as the writer types a trigger character — `#` for
tags, `@` for people, `/` for components, `:` for emoji. It knows nothing about
any of those: it detects a configured trigger, asks the host what matches,
renders the list and inserts the pick. Works in all four modes.

```heex
<.leaf_editor
  id="post-editor"
  content={@content}
  suggestions={[
    %{
      trigger: "#",
      boundary: :word_start,
      token: ~r/[\p{L}\p{N}_-]/u,
      first_char: ~r/\p{L}/u,
      max_length: 30,
      allow_create: true,
      insert_suffix: " ",
      label: "Tags"
    }
  ]}
/>
```

```elixir
def handle_info({:leaf_suggest, %{editor_id: id, trigger: "#", query: q, seq: seq}}, socket) do
  results =
    Enum.map(my_tag_source(q), fn tag ->
      %{value: tag.name, label: "##{tag.name}", sublabel: "#{tag.count} posts", icon: "hero-hashtag"}
    end)

  send_update(Leaf, id: id, action: :suggestions, trigger: "#", query: q, seq: seq, results: results)
  {:noreply, socket}
end
```

A result can also show a person's face: `avatar: %{url: "/u/anna.jpg",
initials: "AK"}` (either key, or a bare URL string) draws a round 20px picture
before the label, over the initials (they show while it loads, if it fails, and
through a transparent one). It takes the place of `icon`. Two more keys, as
phoenix_kit's `UserInfo.avatar_brief/2` gives them: `style`, CSS that places a
cropped picture in the circle (`position:absolute;width:180%;left:-40%;…`; only
the properties that place a picture are applied, through the style API, so a
Content-Security-Policy needs nothing for it), and `gradient`, CSS classes for
the initials' background (`"from-sky-400 to-indigo-500"`). A `sublabel` goes
under the label on a phone.

With `mentions={true}`, a picked mention token (`@[user:<id>|Ada]`,
`#[project:<id>|Q3]`) shows as an "@Ada" chip. The chip carries
`data-leaf-mention-type` and `data-leaf-mention-id`, so a host can style or
decorate it with its own CSS or JS; the stored markdown keeps the token.

Every config key but `:trigger` is optional; keys may be atoms or strings.
`:boundary` (`:word_start` / `:line_start` / `:not_line_start` / `:any`),
`:token`, `:first_char`, `:min_chars`, `:max_length`, `:debounce`,
`:max_results`, `:allow_create`, `:keep_trigger`, `:insert_suffix`, `:label`
and `:exclude` are documented in full in the `Leaf` moduledoc.

`:not_line_start` exists for `#`, where the first column is already spoken for:
`# ` opens a heading and `#tag` mid-line opens the popup, with no keystroke
where both are live.

Configuring a `#` trigger also tells Leaf that `#` means "tag" here, so
hashtags render as tinted, slightly-italic tokens in the visual and hybrid
surfaces instead of reading as ordinary prose. It is purely a decoration — the
markdown stays `#tag`. An editor with no `#` trigger gets no hashtag styling,
so a document using `#` for issue numbers is left alone.

Two rules matter more than the shape: **echo `trigger`, `query` and `seq` back
unchanged** so the client can drop replies a later keystroke superseded, and
know that **typing is never blocked** — a host that never answers gets a short
spinner and then the popup closes on its own.

By default the popup stays shut inside fenced/inline code, inside a markdown
link destination (`[jump](#section)`) and after a non-space character (URL
fragments like `/page#section`). ↑/↓ move, Enter and Tab accept, Escape
dismisses; while it is open Enter neither inserts a newline, nor continues a
list, nor submits the surrounding form.

A runnable two-trigger example (`#` tags and `/` components) lives in the
demo app's `HomeLive`.

### Messages to Parent

Handle these in your LiveView's `handle_info/2`:

```elixir
def handle_info({:leaf_changed, %{editor_id: id, markdown: md, html: html}}, socket) do
  # Content was updated
  {:noreply, assign(socket, :content, md)}
end

def handle_info({:leaf_submit, %{editor_id: id, markdown: md, html: html}}, socket) do
  # Enter in an editor with `submit_on_enter` (minimal chrome)
  {:noreply, socket}
end

def handle_info({:leaf_insert_request, %{editor_id: id, type: :image}}, socket) do
  # User clicked the image toolbar button — show your image picker
  {:noreply, socket}
end

def handle_info({:leaf_mode_changed, %{editor_id: id, mode: mode}}, socket) do
  # Mode switched between :visual and :markdown
  {:noreply, socket}
end

def handle_info({:leaf_suggest, %{editor_id: id, trigger: t, query: q, seq: seq}}, socket) do
  # Only sent when `suggestions` is configured — see "Inline suggestions"
  {:noreply, socket}
end

def handle_info({:leaf_flushed, %{editor_id: id, ref: ref, markdown: md}}, socket) do
  # Only sent in answer to `action: :flush, ref: …` — see "Flushing"
  {:noreply, socket}
end
```

Other messages, each with `editor_id`:

| Message | When |
|---|---|
| `{:leaf_toolbar_action, %{id, selection: %{text, range, markdown, bookmark}}}` | A `toolbar_extra` button was pressed |
| `{:leaf_bookmark, %{bookmark, status}}` | The outcome of `action: :apply_bookmark` — see [Answering later](#answering-later-bookmarks) |
| `{:leaf_ai_request, %{action, bookmark, markdown, context}}` | With `ai_actions`: a passage is locked for the action — see [AI writing helper](#ai-writing-helper) |
| `{:leaf_ai_cancel, %{bookmark}}` | The writer cancelled a locked passage, or two minutes passed with no answer |
| `{:leaf_plugin, %{plugin, event, payload}}` | A plugin the editor names pushed a message — see [Plugins](#plugins) |
| `{:leaf_tag_edit, %{ref, tag, attrs, attr_order, inner, raw}}` | With `tag_edit`: the writer asked to edit a preserved tag — see [Editing a preserved tag with your own form](#editing-a-preserved-tag-with-your-own-form) |
| `{:leaf_tag_replaced, %{ref, status}}` | The outcome of `action: :replace_tag` |
| `{:leaf_paste_image, %{data_url, name, mime}}` | A picture was pasted or dropped, with `upload_handler` and `emit_events` set — store it and answer with `action: :insert_image` |
| `{:leaf_focus, …}`, `{:leaf_blur, …}` | With `emit_events` |
| `{:leaf_selection_changed, %{text, range}}` | With `emit_events` |
| `{:leaf_resolve_links, %{targets, seq}}` | With `wiki_links`; answer with `action: :link_targets` |
| `{:leaf_link_clicked, %{target, heading, href, modifier}}` | A wiki link was followed |

Live editing adds `{:leaf_operation, …}`, `{:leaf_awareness, …}`,
`{:leaf_ready, …}` and `{:leaf_resync, …}`, answered with the `:apply_operation`,
`:peer_cursors` and `:revision` commands. `Leaf.Collab.join/2` handles all of
them — see "Live editing". Handle them yourself only if you are replacing that
wholesale; placing edits that crossed on the wire is harder than it looks, and
getting it slightly wrong shows up as somebody's typing landing a character or
two from where they put it.

### An editor inside a component

A LiveComponent shares its LiveView's process, so the messages above would go to
the page hosting it — which never asked for them, and crashes on them unless it
has a catch-all `handle_info`. Name the component instead:

```heex
<.live_component module={Leaf} id={"note-#{@note.id}"} content={@note.body}
  notify={{__MODULE__, @id}} />
```

Each message then arrives in that component's `update/2`, under `:leaf`:

```elixir
def update(%{leaf: {:leaf_changed, %{markdown: md}}}, socket) do
  {:ok, save(socket, md)}
end

def update(%{leaf: _other}, socket), do: {:ok, socket}

def update(assigns, socket), do: {:ok, assign(socket, assigns)}
```

The messages are the same ones, unchanged. Commands still go to the editor with
`send_update(Leaf, id: …, action: …)`. Live editing (`Leaf.Collab.join/2`) runs in a
LiveView and is not available to an editor that notifies a component.

### Several editors on one page

As many editors as you like can share a page: side by side, in a loop, inside
LiveComponents or child LiveViews, in a modal, or added and removed later. Each
keeps its own document, toolbar, menus, undo history and selection. Two things
are the page's to get right:

- **Every editor needs its own `id`**, and it must stay the same while the editor
  is on the page: the browser part of the editor is found by it.
- **Tell the editors apart by `editor_id`.** Every message carries the `id` of the
  editor it came from, and they all arrive in the same `handle_info/2` (or the same
  component's `update/2`). A clause that ignores it writes one editor's text into
  the other's field:

```elixir
def handle_info({:leaf_changed, %{editor_id: "post-title", markdown: md}}, socket),
  do: {:noreply, assign(socket, :title, md)}

def handle_info({:leaf_changed, %{editor_id: "post-body", markdown: md}}, socket),
  do: {:noreply, assign(socket, :body, md)}
```

Commands go to one editor too: `send_update(Leaf, id: "post-body", action: …)`.

**Opening another record** under the same `id` (a patch to `?post=2`): name the
record in `document_key`. When it changes, `content` replaces the document, as
`action: :set_content` does:

```heex
<.leaf_editor id="post-body" document_key={@post.id} content={@post.body} />
```

A `content` that changes while the key stays the same (your own copy of the
text, rewritten or handed back) never touches what the writer sees. Without
`document_key`, give each record its own `id`, or send `set_content`.

### Flushing (save before navigate)

`action: :flush` tells the client to push its pending keystrokes immediately.
On its own that reply arrives as an ordinary `{:leaf_changed, …}` —
indistinguishable from the debounce firing — so a host that needs to *await*
the flush (version switch, language switch, translation enqueue) passes a
correlation `ref`:

```elixir
send_update(Leaf, id: "content-editor", action: :flush, ref: "save-42")

def handle_info({:leaf_flushed, %{ref: "save-42", markdown: md}}, socket) do
  # every keystroke is in; safe to persist and navigate
end
```

Without a `ref` no `{:leaf_flushed, …}` is sent at all, so existing hosts keep
their exact behaviour.

### Commands from Parent

```elixir
# Insert an image at the cursor position
send_update(Leaf, id: "my-editor", action: :insert_image, url: "https://...", alt: "description")

# Replace all content. Re-baselines the dirty snapshot by default — replacing
# content programmatically is not a user edit, so `protect_navigation` does not
# prompt about work the writer never did. `mark_saved: false` opts out.
send_update(Leaf, id: "my-editor", action: :set_content, content: "# New content")

# Switch mode programmatically (ignored when that mode is denied)
send_update(Leaf, id: "my-editor", action: :set_mode, mode: :markdown)

# Push pending keystrokes; `ref` makes the reply identifiable
send_update(Leaf, id: "my-editor", action: :flush, ref: "save-42")

# Mark the current content as the clean baseline
send_update(Leaf, id: "my-editor", action: :mark_saved)

# Or mark the text you actually stored — the markdown of the `:leaf_flushed`
# / `:leaf_changed` you persisted, unmodified. Anything typed since that
# snapshot stays unsaved, so `protect_navigation` still prompts for it.
send_update(Leaf, id: "my-editor", action: :mark_saved, content: markdown)

# Focus the editor, caret inside the last block's text (`at: :start` for the
# first). For a focus that must happen inside a tap — a phone only raises its
# keyboard then — call `el.leafFocus({at: "end"})` on the editor's element
# from your own JS instead; a server round trip is too late.
send_update(Leaf, id: "my-editor", action: :focus, at: :end)

# Insert markdown at the caret (a block when the text ends in a line break; a
# preserved tag arrives as its finished chip)
send_update(Leaf, id: "my-editor", action: :insert_markdown, text: "<Note>…</Note>\n\n")

# Answer an inline-suggestion request
send_update(Leaf, id: "my-editor", action: :suggestions, trigger: "#", query: q, seq: seq, results: results)

# Answer a wiki-link resolution request
send_update(Leaf, id: "my-editor", action: :link_targets, targets: %{"Ideas" => "/notes/ideas"}, seq: seq)

# Answer a {:leaf_suggest, …} request (echo trigger/query/seq back unchanged)
send_update(Leaf,
  id: "my-editor",
  action: :suggestions,
  trigger: "#",
  query: "eli",
  seq: 7,
  results: [%{value: "elixir", label: "#elixir", sublabel: "12 posts", icon: "hero-hashtag"}]
)
```

## Live editing

Several people in one document at once. Off unless you ask for it: an editor
that has not been told to collaborate measures nothing, sends nothing, and
listens for nothing.

### Wiring it up

Start a room for the document. One room per document — a note, a page, a draft:

```elixir
# In your application supervisor, or wherever you supervise per-document
# processes. A vault would start one per note, on demand.
{Leaf.Collab.Room,
 name: MyApp.Notes.room_name(id),
 pubsub: MyApp.PubSub,
 document_id: id,
 initial_content: File.read!(path),
 store: MyApp.NoteStore}
```

Then join it from the LiveView:

```elixir
def mount(%{"id" => id}, _session, socket) do
  {:ok,
   Leaf.Collab.join(socket,
     room: MyApp.Notes.room_name(id),
     editor_id: "note-editor",
     identity: %{name: socket.assigns.current_user.name}
   )}
end
```

If the editor has a `deny` list, give `join/2` the same list as `deny:` — an
editor that shows the document without its links holds a different text from
the room's, and without it that would be taken for a rewrite and adopted.

Then hand the editor what `join/2` gave you:

```heex
<.leaf_editor
  id="note-editor"
  content={@leaf_collab.content}
  collaboration={@leaf_collab.collaboration}
/>
```

That is the whole integration. `join/2` attaches a `handle_info` hook, so you
write no message handling of your own.

Be precise about what that hook consumes, because it changes how you read
content. It handles — and stops — `{:leaf_operation, …}`, `{:leaf_awareness, …}`,
`{:leaf_ready, …}`, `{:leaf_resync, …}`, `{:leaf_debug_state, …}` and
`{:leaf_changed, …}`. That last one matters: **a collaborating LiveView does
not receive `{:leaf_changed, …}`**. Read the document from
`@leaf_collab.content` instead — it is kept current on every edit, local or
remote. Messages the hook does not recognise pass through to your own
`handle_info` clauses untouched.

One collaborative editor per LiveView: `join/2` owns the `@leaf_collab` assign
and the hook name. Two documents on one page need two LiveViews (or a
LiveComponent per document).

### What `join/2` puts in your assigns

| | |
|---|---|
| `@leaf_collab.content` | the document as it stands |
| `@leaf_collab.collaboration` | what the editor needs; pass it straight through |
| `@leaf_collab.people` | everyone with a caret in the document — `%{id, label, color, offset, anchor}` |
| `@leaf_collab.activity` | recent edits, newest first, if you want to show a feed |
| `@leaf_collab.revision` | which version the document is on |
| `@leaf_collab.diverged` | true while this session is being reconciled — a moment, not a state; useful for a subtle indicator |

`Leaf.Collab.reset(socket)` puts the document back to its starting text for
every session, not only this one — it handles telling the others, which is the
part a bare `Room.reset/1` would leave undone.

### Who is editing

`identity` is `%{name:, color:}` and both are optional, because you may
genuinely not know who is editing — a public page, a draft nobody has signed
in for. Give a name and everyone sees it on that person's caret and in
`@leaf_collab.people`; give nothing and a short identifier and a colour from a
palette stand in.

### Carets and selections

Everyone's caret is drawn in the text in their colour, with their name on it.
So is whatever they have selected, which is the more useful thing to know
before somebody changes it. Both move with the text as edits arrive, rather
than pointing at whatever has since taken their place.

Nothing is added to the editable content: the carets are drawn on a layer of
their own, so they cannot end up in the document.

A person's caret goes when their editor loses the focus, which includes
switching to another window. To keep it on show, dimmed, for a while:

```elixir
Leaf.Collab.join(socket,
  room: room, editor_id: "note-editor",
  awareness: [keep_on_blur: true, idle_after: 60_000]
)
```

`idle_after` (ms) is how long a blurred caret stays; without it, until the
person leaves. `awareness: true` / `false` still mean on and off. Leaving the
room, or the process going down, removes the caret either way.

`interval: 80` on `join/2` sets how long the editor gathers keystrokes into
one operation (ms; 40 by default) — fewer, larger operations for a room with
many people in a long document.

### Where documents live

A room holds a document while people are editing it and dies with the process.
Anything worth keeping needs somewhere to go, and where is your decision:

```elixir
defmodule MyApp.NoteStore do
  @behaviour Leaf.Collab.Store

  @impl true
  def load(id), do: MyApp.Notes.read(id)

  # Called on every change. For a store cheap enough to write to constantly,
  # so a crash costs seconds rather than a session. Make it a no-op if you
  # have no such store.
  @impl true
  def save(id, snapshot), do: MyApp.Notes.record(id, snapshot)

  # Called when the writing pauses, at a bounded interval while it continues,
  # and once more on the way down. For the expensive, canonical copy.
  @impl true
  def flush(id, snapshot), do: MyApp.Notes.write(id, snapshot)
end
```

`Leaf.Collab.Store.File` ships as a working implementation for a vault of
markdown files: with nobody editing, the `.md` file is the document. It records
the hash it read and checks it before writing, so a note edited outside the
session is answered with `{:error, :conflict}` rather than overwritten. A room
that gets that keeps the document and stops flushing rather than destroying
somebody's work.

`Leaf.Collab.Store.None` is the default and keeps nothing — right for a scratch
pad, and an honest answer for a host that has not said where documents live.

For a vault, start rooms on demand rather than at boot — a `DynamicSupervisor`
plus a `Registry` keyed by note id is the usual shape, with the room stopped
(not killed — it flushes on the way down) when the last person leaves.

One behaviour to know about: markdown is normalised by the editor. Opening a
hand-written file whose formatting is not what the editor would itself produce
(say `-   item` for `- item`) makes the first session adopt the normalised
form, and the flush writes it back. Content is never changed — only its
spelling. If byte-identical files matter to you, canonicalise them once before
turning live editing on.

### What it costs when you are not using it

Nothing. No coordinates measured, no fingerprints taken, no selection listener
attached. On an 18,000-character document, collaboration adds about 1.5ms per
keystroke to the ~15ms the editor already spent converting to markdown.

### When something looks wrong

`debug: true` on `join/2` turns on a running account of what every session
believes it is holding — see `Leaf.Collab.Log`. It fingerprints the whole
document on every keystroke, so it is for finding a problem rather than for
running with.

Two sessions can hold the same document and still disagree about how many
characters are in it, which is what misplaces a caret and is invisible from
either side alone. The log notices that, asks both for the text they are
counting, and names the character they stop agreeing on.

### What it does not do

Edits are text operations rebased against each other, not a CRDT. Two people
typing in different places, or different words, merge exactly. Two people
changing *the same characters* at the same instant have no answer that keeps
both intentions: everyone converges on the same text, but somebody's keystroke
loses.

Starting and supervising rooms is yours, as is deciding there is only one per
document across a cluster. Leaf has no opinion about how many nodes you run.

## Gettext (optional)

Leaf ships its own translations: German, Spanish, Estonian, French, Italian,
Polish, Russian, Ukrainian and Chinese. With `:gettext` in your app the
editor is translated, nothing to copy. The language is the editor's `locale`
attr, else your gettext backend's locale, else Gettext's global one
(`Gettext.put_locale/1`); `"pt-BR"` tries `pt_BR`, then `pt`. A language Leaf
has no catalog for shows English.

To change some of the wording, or add a language, give Leaf your backend:

```elixir
# config/config.exs (or the gettext_backend attr, per editor)
config :leaf, :gettext_backend, MyApp.Gettext
```

Your backend is asked first (the `"leaf"` domain, then `"default"`), and
Leaf's catalog fills in whatever it does not translate. Leaf's msgids live in
a dependency's source, which your `mix gettext.extract` cannot see, so copy
the template in and merge:

```bash
cp deps/leaf/priv/gettext/leaf.pot priv/gettext/leaf.pot
mix gettext.merge priv/gettext
```

Then translate what you want in `priv/gettext/<locale>/LC_MESSAGES/leaf.po`.

The catalog covers the strings the browser draws too — the link and image
popovers, the image-URL dialog, the block menu, the emoji search. The server
sends their translations to the editor as `data-leaf-i18n`; a string with no
translation shows in English. One `{tag}` placeholder (`Edit <{tag}> source`)
is filled in by the browser, so keep it as written.

## Content-Security-Policy

Leaf works under a nonce-based policy with no `'unsafe-inline'`, for
example:

```
script-src 'self' 'nonce-…'; style-src 'self' 'nonce-…'
```

Pass the request's nonces to the editor:

```heex
<.live_component module={Leaf} id="editor" content={@content}
  script_nonce={@script_nonce} style_nonce={@style_nonce} />
```

Use the same value for both if your policy has one nonce. What each covers:

- **The inline `<style>`** the editor renders (its look before the JS hook
  runs) takes `style_nonce`, falling back to `script_nonce`.
- **The inline `<script>`** (the bundle check) takes `script_nonce`.
- **The stylesheet `leaf.js` adds** takes the page's nonce by itself, read
  from the nonced `<style>` above, or else from the `<script>` that loaded
  the bundle. To set it yourself, put `window.LeafHooks.styleNonce = "…"`
  before the editor mounts.
- **Inline `style` attributes.** Once `style-src` lists a nonce, browsers
  block `style="…"` attributes too. With a `style_nonce`, the editor renders
  its few inline styles as `data-leaf-style` instead, and the hook applies
  them. Without one, they stay plain `style` attributes, and a policy with a
  style nonce then needs `style-src-attr 'unsafe-inline'`, or the editor
  loses its height.

## Checking the JS bundle is present and current

Leaf does not bundle its JS into the host, and an editor whose hook never
attached is indistinguishable from a working one at a glance — it renders, it
looks ordinary, it captures nothing. Two guards:

- If the hook has not attached shortly after paint, the editor logs a console
  error naming the likely causes and stays on its loading shimmer rather than
  pretending to be an editor. This is Leaf's only inline `<script>`; it takes
  `script_nonce`, and `bundle_check={false}` turns it off entirely for hosts
  whose CSP allows neither.
- `window.LeafHooks.version` reports the loaded bundle's version. Leaf compares
  it against the library version on mount and warns on a mismatch — which is
  what catches a **vendored** copy of `leaf.js` that stayed behind after
  `mix deps.update leaf`. `Leaf.js_version/0` exposes the same value server-side.

## Running the tests

```bash
mix test          # Elixir suite, then the JS suite
```

The JS half covers logic that lives in `priv/static/assets/leaf.js` — the undo
stack, list editing, HTML→markdown — and comes in two kinds:

- `test/js/*.test.cjs` stub the DOM and cover the parts that are pure state.
  They need nothing beyond Node.
- `test/js/*_dom.test.cjs` drive the editor against a real DOM via jsdom, and
  cover the parts a stub cannot reach: keydown handlers, `Range` splitting,
  and the HTML parsing `htmlToMarkdown` is built on.

jsdom is a test-only dependency and is **not** required to use leaf — the
shipped bundle has none. Install it once to run the DOM tests:

```bash
npm install
```

Without it those tests skip with a message rather than failing, so a fresh
clone still passes `mix test`. They are worth installing for, though: several
list and undo defects shipped past a green stubbed suite, because a stub cannot
tell "has a child node" from "has text", and cannot run a keydown handler at
all.

## License

MIT — see [LICENSE](LICENSE).
