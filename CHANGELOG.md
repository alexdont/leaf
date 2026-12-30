# Changelog

## 0.18.3 — 2026-12-30

### Fixed

- **A changed `content` no longer replaces the document by itself.** Since
  0.18.1 any `content` the editor did not hold replaced what the writer saw.
  Hosts hand their text back in forms the editor never held, so the
  editor was rebuilt under people's hands:
  - phoenix_kit_comments rewrites a mention token and passes it back: the
    comment being typed was replaced (and the caret thrown) on every change;
  - phoenix_kit_publishing assigns a restored text while sending its own
    `set_content` with `mark_saved: false`: the replacement marked the text
    saved first, so it was dropped at the next blur.

  `content` is the starting document again, as in 0.17. A page that opens
  another record under the same `id` says so with the new **`document_key`**
  attribute: when it changes, `content` replaces the document (saved
  baseline and undo history with it). A page whose `id` changes per record
  needs nothing.

### Added

- **Suggestion avatars:** the initials stay under the picture, so a
  transparent one (Gravatar's answer for someone without a photo) shows
  them instead of an empty circle. Two more keys: `style`, CSS that places
  a cropped picture (phoenix_kit's avatar crop), applied through the style
  API so a Content-Security-Policy allows it, only the properties that
  place a picture and nothing that loads one; and `gradient`, classes for
  the initials' background (`from-… to-…`).
- **A suggestion's `sublabel` goes under the label on a phone**, where the
  row is too narrow for both side by side.

## 0.18.2 — 2026-12-29

### Added

- **A plugin whose script never loaded is named in the console.** An
  editor whose `plugins` attribute names a plugin that no script
  registered (`LeafHooks.plugin`) used to show its buttons doing nothing,
  with no word why. A few seconds after the page has loaded, Leaf now
  warns in the browser console, once per plugin name, with the editor's
  id. A plugin registered later than Leaf, as usual, is not warned about.

## 0.18.1 — 2026-12-29

### Fixed

- **Another record opened under the same editor `id` kept the old
  document.** A page that patches to another record (or shows a record's
  fields in several editors beside a list) passes the new text as
  `content`. The server took it, but the browser part of the editor was
  never told: it went on showing the old document, and the next keystroke
  sent that back as the content, so saving wrote the old record's text into
  the new one. A changed `content` now replaces the document as
  `action: :set_content` does. The editor's own text handed back changes
  nothing: an echo of `{:leaf_changed, …}` (`content={@body}`), or a text
  it held since its document was last replaced, such as a save reloaded
  while the writer typed on (that one used to set the server's copy back
  to the older text).
- **A toolbar button pressed after the focus went elsewhere** (the page,
  or another editor on the same page) formatted the start of the document:
  Italic on a selected word wrote a stray `**` before the first line, Bold
  `****`. It now acts on what the editor had selected, or where its caret
  was, when it lost focus.

### Documentation

- **Several editors on one page** (README): what the page has to do (an `id`
  of its own for each, telling the messages apart by `editor_id`) and that a
  new `content` opens another record.

## 0.18.0 — 2026-12-28

### Added

- **Plugins.** A script can add a feature to the editor without changing
  Leaf (the new `leaf_ai` package is the first). `LeafHooks.plugin(name,
  setup)` registers one; an editor runs the plugins its new `plugins`
  attribute names, with each one's settings, whether the script loaded
  before or after it mounted. A plugin gets the editor's handle, its
  settings and `push(event, payload)`, which reaches the host LiveView as
  `{:leaf_plugin, %{editor_id, plugin, event, payload}}`; the LiveView
  answers with the new `Leaf.push_plugin/4`. A `toolbar_extra` button with
  `plugin:` (and optional `data:`) goes to the plugin instead of the
  LiveView.
- **Held passages on the editor's handle** (`LeafHooks.editor(id)`), the
  engine of the AI helper, for any plugin or page: `hold()` locks the
  writer's paragraph (or the selected blocks, or, with the focus on the
  page, the ones last written in) and moves the caret on to a fresh line,
  `replace(id, markdown, done)` puts text in its place as one undo step,
  `release(id, message)` lets it go, `mark()` highlights what was put in,
  `badge()` puts buttons under a passage, `note()` shows a message; also
  `held()`, `unmark()`, `surface()` and `readonly()`.
- **Underlined words on the editor's handle**, for a checker (the
  `leaf_ai` grammar check is the first): `textBlocks()` reads the
  paragraphs as plain text; `decorate(name, items, {onClick, onDrop})`
  underlines words in them, drawn with the CSS Custom Highlight API
  (`::highlight(leaf-<name>-<kind>)`), so the document and the host's HTML
  never change. Each underline is kept by its words through typing, undo
  and redraws, and dropped when its words are edited away.
  `replaceDecorated(name, id, text)` puts new words in its place as one
  undo step, keeping their formatting; also `decorations(name)` and
  `undecorate(name, id)`.

### Changed

- The AI menu (`ai_actions`) runs on the held passages above and works as
  before. The marks it puts on the writing surface are now named for
  holds: `data-leaf-hold`, `data-leaf-marked`, `data-leaf-noted`, and the
  badges `.leaf-hold-badge` in `.leaf-hold-layer` (they were
  `data-leaf-ai-*` and `.leaf-ai-*`). They never reach the host's HTML.
- `Leaf.AI.prompt/2`'s system prompt names the formatting a model must
  keep on the words it covers (bold, italic, strikethrough, underline,
  inline code, links), and lets the task override it.

### Fixed

- **A click in a held paragraph no longer unlocks it** in hybrid mode:
  opening it as source drew the block again without its lock, so it
  became editable while it waited.

- **One line copied as several paragraphs pastes as one line.** Some
  apps put a `<p>` or `<div>` around each piece of a single line, so a
  pasted sentence came in on several lines. When the clipboard's plain
  text has no line break, the pieces are joined back into one line, with
  their formatting.

## 0.17.2 — 2026-12-27

### Changed

- **Elixir's built-in `JSON` instead of Jason.** Leaf's own code (the
  appearance, variables and client strings it hands the browser) encodes
  with `JSON` (Elixir 1.18+). Leaf called Jason without declaring it, so
  it compiled only where something else brought Jason in. The Elixir
  requirement is now `~> 1.18`, as phoenix_kit's already is.

## 0.17.1 — 2026-12-27

### Fixed

- **Rendering on mdex 0.16.** mdex 0.16 moved its parser into a package
  of its own (`mdex_native`) and depends on none, so a host that resolved
  mdex 0.16 with nothing else naming a parser raised "MDEx needs a parser"
  on the first render. Leaf now asks for `mdex_native` itself (`>= 0.3.4
  and < 1.0.0`: mdex 0.15's own floor, so hosts on 0.15 resolve as before).
  Tested on mdex 0.15 with mdex_native 0.3 and 0.5, and on mdex 0.16 with
  0.5.

## 0.17.0 — 2026-12-21

An AI writing helper that locks the paragraphs a model is working on while
the writer keeps writing, the pieces a host needs to answer it (`Leaf.AI`
on the server, `LeafHooks.editor(id)` and DOM events in the browser), and
two hybrid formatting fixes. Additive: nothing changes until `ai_actions`
is set.

### Added

- **AI writing helper (`ai_actions`).** With `ai_actions={[%{id: "fix",
  label: "Fix spelling and grammar"}, …]}` the toolbar gets an AI menu
  (Ctrl+J runs the first action). An action works on whole paragraphs, the
  caret's or every one the selection touches, and **locks** them while the
  host works: not editable, marked as working, with a Cancel button. The
  caret goes on to a fresh paragraph below, so the writer keeps writing,
  and several passages can wait at once. The host gets `{:leaf_ai_request,
  %{action, bookmark, markdown, context: %{before, after}}}` and answers
  through the bookmark commands: `:apply_bookmark` replaces the passage
  (one Undo, then Revert / Keep on it), `:discard_bookmark` with an
  optional `error:` unlocks it and shows the message. A passage left
  unanswered for two minutes unlocks itself. Leaf calls no model and holds
  no key. Visual and hybrid modes; on a phone the actions are on the
  writing toolbar.
- **`Leaf.AI`, the host's side of it in a few lines.** `Leaf.AI.run(request,
  fun)` works on a passage in a process of its own and answers the editor
  with what `fun` returns (`{:ok, markdown}` / `{:error, message}`; a crash,
  an empty answer or a timeout unlock it with a general message), and stops
  on `Leaf.AI.cancel/1` or when the LiveView goes. `answer/2`, `fail/2` and
  `run_action/2` (start an action from the server) for hosts with their own
  jobs; `prompt/2` and `clean/1` for any model.
- **A browser API, `window.LeafHooks.editor(id)`.** Its `ai` has
  `actions()`, `run(action)`, `answer`, `fail`, `cancel`, `pending()`,
  `revert` and `keep`; the editor's element dispatches `leaf:ai-request`
  (cancelable: a page answers it itself, without the server),
  `leaf:ai-settled`, `leaf:ai-kept` and `leaf:ai-reverted`.

### Fixed

- **Ctrl+B / Ctrl+I to stop a format after typing a word** (hybrid). The
  second press put a new empty pair at the caret, so what was typed next
  landed in stray markers (`**bold** after****`). At a run's end the caret
  now steps past its closing markers (and back in from just outside); in
  the middle of a run, the run is split.
- **Enter at the end of a bold run** (hybrid) left `**bold end` on the line
  and the closing `**` at the start of the next one. The split now keeps
  every run whole: off its edges, or closed and reopened on the next line
  with the caret inside it.

## 0.16.0 — 2026-12-15

An editor for email templates (`preset={:email}`) with `Leaf.Email.to_html/2`
for what it writes, Leaf's own translations in nine languages, and fixes.

### Added

- **`preset={:email}`, an editor for email templates.** Headings 1-3, bold,
  italic, bullet and numbered lists, links, images, a divider, and:
  - **Button**: a link drawn as a button, inserted and changed in one
    dialog (text and link; double-click to edit). Written as
    `<a href="…" class="leaf-button">Text</a>`, so it is still a working
    link wherever the markdown is rendered. The link may be a
    `{{variable}}`.
  - **Variables**: `variables={["first_name", %{key: "order_id", label:
    "Order"}]}` puts an Insert Variable menu in the toolbar and the
    variables in the slash menu; each goes in as `{{key}}`.
  - The slash menu and the phone toolbar offer the same tools, nothing
    else.
- **`Leaf.Email.to_html/2`**: email-ready HTML from what that editor
  writes. Leaf's renderer and allow-list, plus inline styles email clients
  keep: the Button solid and rounded (`button_color:`,
  `button_text_color:`), images no wider than the email, a thin divider.
  `{{placeholders}}` stay as written, also inside link and image addresses.

- **Leaf ships its translations** (#42): German, Spanish, Estonian, French,
  Italian, Polish, Russian, Ukrainian and Chinese, in
  `priv/gettext/<locale>/LC_MESSAGES/leaf.po`, read by a Gettext backend of
  Leaf's own (`Leaf.Gettext.Backend`, compiled only when `:gettext` is
  present). A host no longer copies and translates the catalog: with
  `:gettext` in the app, the editor is translated. A host's own backend is
  still asked first and can override any string; Leaf's catalog fills in
  what it does not translate, then English. Catalogs from
  `phoenix_kit_publishing`, with thanks.
- **`locale` attr**: the language of Leaf's own strings for one editor.
  Without it, the locale of the host's gettext backend, else Gettext's
  global one. `"pt-BR"` tries `pt_BR`, then `pt`.

### Changed

- A host backend with no translation for a string now shows Leaf's
  translation instead of English. A host that wants English everywhere
  uses `locale="en"`.

### Fixed

- **Enter after a code block's closing fence** (```` ```| ````, hybrid
  mode) makes a new line below the block, and Enter before the opening fence
  one above it. It was taken for a new line of code past the fence, and
  nothing happened.
- **The slash menu typed mid-line or in a table cell** (#41) offered Link
  under `deny={[:links]}` and showed English labels in a translated editor.
  Only the menu at the start of a paragraph did both right.

## 0.15.0 — 2026-12-11

A slash menu, controls on tables, a View menu with reading, typewriter and
paragraph-focus modes, and a round of editing fixes for lists, code blocks
and formatting.

### Added

- **Slash menu.** Typing `/` at the start of a line (or after a space)
  opens a menu of headings, formats, lists, blocks and inserts; typing
  filters it. On by default; `slash_menu={false}` turns it off, and a
  `chrome={:minimal}` editor has none unless it sets `slash_menu={true}`.
- **Table controls.** Hovering a cell shows a small ⋯ button; it and a
  right-click in any cell open one menu: insert a row above or below or a
  column left or right, move and duplicate rows and columns, align a
  column, delete a row, a column or the table. Shift+right-click keeps the
  browser's menu. A `+` on the line between two rows or columns, in the
  margin, inserts one right there. Hovering a menu item previews it
  quietly: a tint on what it takes, a blue line with a `+` where a new row
  or column goes, one small arrow for a move. Nothing moves until you
  click. The table's block handle has Header row and Select all cells.
  On by default; `table_controls={false}` turns them off.
- **View menu.** The "⋮" menu holds the editing modes as tiles, View
  switches (Reading mode, Typewriter mode, Paragraph focus, Fullscreen) and
  a Text width picker (Narrow, Medium, Wide, Full). Reading mode is
  read-only with an Edit pill; Typewriter mode keeps the caret's line in
  the middle of the editor.
- **Editable list numbers.** Retype an item's number in hybrid mode, or
  double-click it in visual mode. The first item sets where the list
  starts; any other item starts a new list there.
- **Code block fences in hybrid mode.** With the caret in a code block its
  ```` ```lang ```` and ```` ``` ```` lines show and can be edited: change the
  language, or delete a backtick to turn the block back into text.
- **Format buttons with no selection** put an empty pair at the caret with
  the caret inside (`**|**`), for every inline format in the toolbar and
  its overflow, as the slash menu does. A pair left empty goes away.
- `update(%{action: :insert_video, url: …})`.
- New labels (table controls, slash menu, table size picker) are in
  `leaf.pot`.

### Changed

- **The HTML tab is opt-in.** An editor shows it only with
  `html_mode={true}` (or `mode={:html}`); before, every editor had one.
  Without it, `:set_mode` to `:html` is refused, as for a denied mode.
- The inline mode buttons and the toolbar's fullscreen button moved into
  the "⋮" menu. Narrow toolbars fold their tools into "•••" strictly from
  the right.
- Toolbar icons are one stroke style, and the toolbar sits seamlessly on
  the editor.
- Bullet and Numbered convert only the selected items, and keep the empty
  lines between lists. Task List on a bullet or numbered item makes it a
  task item where it is (it added an empty task list under the line);
  Bullet or Numbered on a task item make it a plain item again. Task List
  lights up on a task item, not Bullet.
- Plain text with blank lines pastes as separate paragraphs (it was one
  paragraph joined by line breaks), as written: `<word>` and `2*3*4` are
  kept as text.

### Fixed

- Clear formatting (Tx) did nothing in hybrid mode; it now takes the
  markers off the selected text, and unwraps strikethrough, highlight,
  keyboard, inline code and spoiler in visual mode. Stars inside inline
  code stay.
- A space typed at the end of a bold, italic or strikethrough run
  (`**test |**`) no longer ends the run: it stays bold while the line is
  edited, and the space is saved after the closer (`**test** `). Backspace
  at a run's end keeps the caret inside it.
- Backspace at the start of a line joins it to the paragraph or heading
  above as markdown: its `**` were saved escaped (`\*\*bold\*\*`).
- Lists: the indent button and Tab do the same thing; Enter then Tab
  indents the new item, not the next one, and no longer turns the end of a
  list into a blockquote. The caret is no longer left in a hidden list
  marker (Firefox jumped to the end of the document on the next arrow).
- Code blocks: Enter is a new line (it left the block), Enter on an empty
  last line leaves it, Tab and Shift+Tab indent, arrow keys leave at either
  end of the document and enter at the fence they came from, and Backspace
  on an empty first line removes only that line. The code-block button
  over several lines makes one block. Code saved keeps its first line's
  indentation and a fence longer than any fence inside it. Remove
  Formatting turns code back into text rendered as markdown. A double click
  in a code block selects the word under the pointer (the fences appeared
  between the two clicks and moved the text), and the caret or selection
  stays where it was when code is turned back into text.
- Paragraph focus no longer drops when LiveView patches the editor, and an
  open menu no longer fades with the toolbar.
- Firefox: deleting a selection to the end of the document left the caret
  outside any paragraph.
- Pasting paragraphs into a table cell no longer splits the table.

## 0.14.2 — 2026-12-06

Nine issues (#31 to #39) found on 0.14.1 in PhoenixKit Publishing.

### Fixed

- **Hybrid mode no longer deletes inline HTML and images from a paragraph
  you edit (#31).** With the caret in a paragraph, `<sup>`, `<sub>`, `<u>`,
  `<mark>`, `<kbd>` and inline images were missing from its source view,
  and the next keystroke stored the paragraph without them, for everyone.
  The tags are now runs like bold (their tags shown as markers while the
  caret is in them), and an image stands in the line as itself: Backspace
  next to it removes it whole. Sized images (`<img … width>`) and linked
  ones (`[![alt](src)](href)`) are kept too. An image inserted by URL
  survives the next edit of its line.
- **Superscript / Subscript from the toolbar, and inline preserved tags, are
  no longer stored escaped in hybrid mode (#32).** `\<sup>word\</sup>` and
  `\<Note …>` could never render again. A preserved tag inside a line is an
  inline chip while the line is edited and after, including one put there
  with `action: :insert_markdown`, whose surrounding spaces are now kept. A
  tag alone on its line still becomes a block when the caret leaves.
- **Backspace at the start of the line after a block component selects the
  component (#33)** instead of deleting it and joining the lines around it.
  A second Backspace deletes it, as after a click. Delete at the end of the
  line before one does the same. An empty line next to the component is
  removed by the key, and the component selected.
- **A hand-written table is no longer rewritten when the document is opened
  (#35).** `|---|---|` came back as `| --- | --- |`, so with live editing
  the first operation was refused and the editor's text adopted. The server
  now keeps each table's source on it (`data-leaf-src`) and an unchanged
  table is written back as it was. A table that is edited is written in the
  editor's form, as before. This also removes the mismatch behind #34,
  which could not be reproduced on its own: Clear formatting over a table
  sends its change and the peer applies it, on 0.14.1 too.
- **Blank lines inside a fenced code block are kept (#35).**
- **A rule or table from the toolbar no longer stores an empty line after
  it (#35).** The line it comes with for the caret is not written unless
  something is typed in it, and is removed when the caret leaves it unused.
- **An empty quote or callout has height for the other people (#35)**: it
  renders with an empty line in it instead of as an empty element.
- **Undo returns the caret to where the undone edit was made (#35)**, not
  to where the edit before it was.
- **A space before a Shift+Enter line break is not stored (#35).** Its
  writer had `Hello \n`, everyone else `Hello\n`, and carets were drawn one
  character apart.
- **Backspace at the start of a list item's text, in hybrid mode (#35)**
  takes a nested item out one level and a top-level item out of the list.
  It used to delete the space of the hidden marker, leaving `-three` as
  text, moved above the items it had been below.
- **A code span's text is not read as markdown in hybrid mode.**
  `` `**x**` `` and `` `[a](b)` `` lost their characters to bold and a link
  when the caret left the line.
- **A `toolbar_extra` button gets the selected block again (#36).** Chromium
  drops the selection around a clicked component on the next mouse move, so
  the host was sent `markdown: nil, bookmark: nil`.
- **A `toolbar_extra` item chosen from a toolbar dropdown closes the
  dropdown (#37)**, so the first Escape goes to the dialog the host opened.
- **`Leaf.Collab.leave/1` clears the other people's carets from the editor
  that left (#38).**

### Added

- **The `:button` tag preview shows the tag's own look (#39).** A `style`
  or `variant` attribute becomes a class (`leaf-kind-button--outline`), and
  `size` another (`leaf-kind-button--size-lg`); `secondary`, `accent`,
  `outline`, `soft`, `ghost`, `link`, `banner`, `sm` and `lg` have built-in
  looks, and the line under the button names them (`→ /signup · outline ·
  lg`). A button with neither attribute is drawn as before.

## 0.14.1 — 2026-12-04

0.14.0 was tagged but not published; this is the first release with its
changes.

### Fixed

- **`Leaf.Markdown.to_html/2` and `Leaf.Markdown.extensions/0` are documented.**
  The README pointed hosts at `to_html/2` to draw empty lines, but the
  module was hidden from the docs.

## 0.14.0 — 2026-12-04

Thirteen issues (#17 to #29) from live editing in PhoenixKit Publishing.

### Added

- **A host can edit a preserved tag with its own form (#28).** `tag_edit`
  (`:host`, or a list of tag names) turns a double-click on such a block, or
  Enter on a selected one, into `{:leaf_tag_edit, %{ref, tag, attrs,
  attr_order, inner, raw}}` instead of Leaf's raw source editor. The host
  answers with `action: :replace_tag` (one Undo step; the outcome comes back
  as `{:leaf_tag_replaced, %{ref, status}}`), `:release_tag` or
  `:edit_tag_source`. Off by default.
- **A blurred person's caret can be kept, dimmed (#27).**
  `Leaf.Collab.join(…, awareness: [keep_on_blur: true, idle_after: ms])`.
  `Room.cursors/2` and `@leaf_collab.people` now also carry `focused`,
  `idle_ms`, `revision` and `seq`. Default behaviour is unchanged.
- **`interval:` on `Leaf.Collab.join/2`** (and `collaboration: %{interval: ms}`):
  how long the editor gathers keystrokes into one operation. The editor
  always read `data-collab-interval`; nothing rendered it (#26).
- `Leaf.Markdown.to_html/2` and `extensions/0`,
  `Leaf.Collab.Room.put_cursor/5`. The
  editor's `awareness` event also carries `revision`, `seq`, `last_offset`
  and `last_anchor`; `offset` is still nil on a blur.

### Fixed

- **Stored `~~strikethrough~~` is no longer rewritten to `\~\~…\~\~` (#17).**
  The server now renders strikethrough and tables, as the editor's own
  toolbar writes them, so what loads is what was stored. A single tilde
  stays a tilde, wherever it stands (a link's address, raw html, code).
  Tables load as tables (they were a paragraph of pipes, in which a peer's
  edits landed in the wrong place) and keep their column alignment. A table
  that would lose text as one — a row with more cells than its header, a
  pipe inside inline code — is left as the paragraph of pipes it was.
- **Live editing: the first edit after a page load is sent (#20).** It used
  to become the baseline instead, so the next operation was refused and the
  room adopted that editor's whole document, replacing everyone's.
- **Live editing: toolbar formats in hybrid mode no longer reach peers as
  literal `**` (#21)**, and **text typed right after inline code, bold, a
  link or a spoiler no longer lands inside it on the peer (#22).**
- **Empty lines are part of the document (#18).** Pressing Enter on an
  empty line left a gap on the writer's own screen that was not in the
  markdown: nobody else saw it, it was gone on the next load, and in live
  editing it shifted a peer's edits into the wrong paragraph. An empty line
  is now written as one more newline than the blank line that separates two
  blocks anyway (`A`, two empty lines, `B` is `"A\n\n\n\nB"`; one below
  the last line is `"A\n\n\n"`), and the server draws it back as an empty
  paragraph, so it reaches peers and survives a reload. Blank lines inside
  code blocks are untouched; empty lines above the first line of the
  document are not kept. **A host that renders the stored markdown with
  another renderer will see ordinary markdown, where extra blank lines do
  not show** — use `Leaf.Markdown.to_html/2` to draw them, or leave them
  out.
- **Live editing: other people's carets no longer blink, and show on empty
  lines.** The layer they are drawn on is not in the server's markup, so
  every patch of the editor removed them until the next caret report: they
  flickered on each keystroke by anyone. And a caret moved onto an empty
  line was not reported at all (an empty line has no offset of its own, so
  it looked unmoved); it now says which empty line it is on, and peers draw
  it there.
- **Live editing: carets and edits stay where they belong (#23).** A line
  ended with Shift+Enter no longer puts the author's caret a line out. A
  caret report now says which version it was measured against, so an edit
  arriving after it does not move it a second time. And an edit written
  straight into a peer's text is now checked against the room's document:
  if the two differ, the room's rendering replaces it before it is shown.
  (Only against a version newer than any the editor has heard of, and
  never over a key struck but not yet sent.)
- **Hybrid mode: Blockquote (and the list buttons) on an empty line take
  that line (#19).** Since 0.13.9 they took the next paragraph instead.
- **Clear formatting over a task list no longer removes the checkboxes from
  the screen while leaving the document unchanged (#24).** Over a list, a
  table or a code block it now clears inline formats and leaves the
  structure; a heading or a quote still goes back to a paragraph.
- **A picker or prompt no longer unsticks the toolbar (#25).** Opening the
  emoji picker, the symbol picker or a link prompt left `position: relative`
  on the toolbar for good, so it stopped following the scroll and later
  pickers opened off screen. The emoji and symbol pickers also open under
  the button that is on screen; they were placed against its hidden twin in
  the overflow menu, over the toolbar's corner.
- **An image inserted by URL goes where the caret was (#29).** When the
  surface was re-rendered while the dialog was open (a peer's edit), the
  saved caret was silently moved to the first character of the document and
  the image landed there, inside the first block. In hybrid mode an image
  put into a line that was not showing its source disappeared again a
  moment later, and one inserted at the very end of a line was left between
  two blocks; both are fixed.

### Changed

- **A peer's keystroke costs less (#26).** An ordinary remote edit no longer
  re-sends the document through the component's template (the surface's
  html and both textareas, per keystroke, per peer); hashtag and wiki-link
  decoration is skipped where the text has no `#` or `[[`; the room is read
  once per operation instead of twice; and caret moves are gathered for 40 ms
  before peers redraw.

## 0.13.10 — 2026-12-02

### Fixed

- **A paste from a web page no longer brings the page's indentation in.**
  A site's markup is indented and wrapped, and the clipboard carries it as
  written, so paragraphs copied from an article pasted with an empty line and
  an indent in front of each one. Pasted HTML is now collapsed the way the
  page it came from showed it. Code blocks, and text whose own style keeps
  its whitespace (Google Docs), are left as they are.
- **Bold in one pasted paragraph no longer runs on into the next ones.**
  Pasting several paragraphs where one ended in bold, italic or a link made
  every paragraph after it come out the same way; in hybrid mode a `**` was
  left at the start or end of a line.
- **A triple click selects the whole paragraph, in every browser.** Firefox
  selected only one line of a paragraph with a line break in it while the
  paragraph showed its source, and nothing at all on an empty line. Chrome
  ran on to the start of the next block, so a copy carried that break with
  it. A list item is selected without the lists nested in it, a table cell
  without its row; code blocks keep the browser's own triple click.
- **Italic inside bold, and bold inside italic, in hybrid mode.**
  `**this is a *test* of a sentence**` is bold with an italic word in it,
  and visual mode wrote and read it that way. Hybrid mode did not: typed
  there, only the inner `*test*` took, and putting the caret in such a line
  and leaving it turned its bold into literal `\*\*`.
- **An unclosed `**` stays as typed.** Type `**test` in hybrid mode and
  move to another line: the line was written back as `\*\*test`, the
  backslashes showed when the caret returned, and a `**` typed at the end
  later closed nothing. Emphasis takes two runs of asterisks, so a block
  with only one is no longer escaped, and closing it later makes it bold.
  Asterisks that could pair up, or would start a list item or a rule, are
  escaped as before.
- **A double click in the empty space after a paragraph selects a word, and
  dragging on selects word by word.** Firefox selected the whole paragraph
  there, and the drag then moved in whole paragraphs; Chrome selected the
  line break. The last word is selected with the full stop after it.
- **Bold and italic over a line break, in hybrid mode.** Bold that ran over
  a soft line break was turned into literal `\*\*` by putting the caret in
  the paragraph and leaving it.
- **`2 * 3 * 4` typed in hybrid mode stays arithmetic.** The 3 came out
  italic. An asterisk with a space on its inside opens or closes nothing,
  as in markdown.
- **Bold, italic and strikethrough pasted from Google Docs are kept.** They
  are carried in styles there, which the paste cleaner removed, and the
  wrapper Google Docs puts around a copy pasted as a stray `****` line in
  visual mode.
- **A fourth click selects everything.** Word, paragraph, then the whole
  text, as text editors do; before, further clicks stayed on the paragraph.
- **Typing or pasting over everything replaces everything.** With the whole
  text selected, a typed character landed among the empty remains of the
  task items, quotes and headings, most of the text staying where it was.
  And Chrome's own select-all was not always recognised as covering
  everything, so Backspace over it left an empty heading behind.
- **Pasting several paragraphs in hybrid mode leaves one line showing its
  source,** the one the caret is in. Each pasted line but the first was left
  marked as source.

## 0.13.9 — 2026-12-01

### Added

- **The caret keeps its place across a mode switch.** Switching between
  visual, hybrid, markdown and HTML left the caret behind, and the new
  surface started at the very beginning. It now lands at the same spot in
  the text, with a selection kept as a selection, and the new surface takes
  focus. That includes a hybrid block open as source and the round trip
  through the server from markdown. Nothing is carried over (and nothing is
  focused) when the caret was not in the editor: never placed, or focus
  has since moved to another field on the page.

- **"Normal text" in the headings menu**, which also marks the level the
  caret is in (in hybrid too, where the button used to show a bare "H" on a
  heading).
- **Phone toolbar: Undo and Redo** (on the row from 400px, in the "…" menu
  below that), **Strikethrough, Emoji and Table**.
- **Escape closes the toolbar's menus.** Menu buttons say they open a menu
  and whether it is open; every icon button has an `aria-label`; toggle
  buttons carry `aria-pressed`.
- **Shortcuts in the tooltips**: "Bold (Ctrl+B)", or "(⌘B)" on Apple's.
- **Table tools appear only while the caret is in a table.** They used to
  be offered everywhere and do nothing.

### Changed

- **Icons.** The table menu's align and header-row entries were
  placeholder characters (`⌑`, `▤`) and are drawn icons now. The mode
  menu shows Markdown and HTML as the bar does (`M↓`, `</>`). One
  fullscreen icon is used everywhere. Indent and Outdent are easier to
  tell apart.
- **One document listener for all the toolbar's menus**, where each menu
  had its own.

### Fixed

- **Code and Spoiler toggle.** A second press wrapped the word again
  (`` `` `word` `` ``, `||||word||||`). **Superscript and Subscript come
  off** on a second press. All four now light up on formatted text, and
  with only a caret inside a run they take the whole run off.
- **Numbered List no longer builds the list inside its paragraph**
  (`<p><ol>…`), and **turning a list off no longer leaves bare text** in
  the editor with no paragraph around it.
- **Hybrid: Bullet, Numbered and Task List keep the line's formatting.**
  With the caret in a paragraph, its bold was saved as literal text
  (`\*\*word\*\*`).
- **Hybrid: a list made and unmade no longer ruins the line's
  formatting.** Bullet (or number, or task) a line with bold in it, take
  the list off again, and the word showed as `******word******`: the
  line's source markers were carried into the list as text, and marker
  decorations were added on top at every press and never removed. The line
  is rendered before the list command runs, and decorations are cleared
  from a line once the caret leaves it.
- **The caret stays on its letter when a line becomes a list item, a
  quote or a code block, and back.** Bullet, Numbered, Task List and Code
  Block left it at the end of the line; Blockquote in hybrid moved it a
  few characters.
- **Hybrid: undo puts the caret back where it was.** It landed late by
  the number of marker characters (`**`) before it on the line: the
  history kept the caret offset of the line's source form with the markup
  of its rendered form.
- **Code Block turns off again**, back to paragraphs, and no longer keeps
  bold or link tags inside the block. **Task List on a task item turns it
  off** where it used to add an empty item.
- **Markdown mode: blocks go on their own lines.** A rule, callout, table
  or details block went into the middle of the line: `---` under text
  made that text a heading, a callout swallowed the rest of the
  paragraph. They are placed after the paragraph, with a blank line on
  each side. Code Block fences whole lines and takes the fences off on a
  second press.
- **Markdown mode: Indent only indents list lines.** On a paragraph, two
  presses made it a code block.
- **Hybrid: a caret at the start of a task item stays there.** Clicking
  just before the first letter of a checklist item put the caret after it
  ("T|ick"), so the first keystroke landed one letter in.

## 0.13.8 — 2026-12-01

### Fixed

- **Bold, Italic and Strike toggle in markdown mode.** The toolbar wrapped
  the selection every time, so Bold on `**word**` gave `****word****`, and
  Ctrl+B did nothing in the textarea. Bold, Italic, Strike, Code,
  Superscript, Subscript and Spoiler now add and remove their markers, alone
  or stacked, and the selection stays on the text. Ctrl/Cmd+B, +I and
  +Shift+X work in the textarea too. A line's block markers (`# `, `- `,
  `> `, `1. `, `- [ ] `) are never wrapped; a selection over several lines
  is toggled on each of them, off when all of them carry the format; a
  caret with no selection gets an empty pair to type into, and an empty
  pair comes back out.
- **Taking one format off a word that carries another**, in every mode:
  Bold, Strike, then Bold again gave `**~~**word**~~**` instead of
  `~~word~~`. The other format is kept whole.
- **Ctrl+Shift+X (strikethrough) in visual and hybrid mode** never fired:
  with Shift held the key is reported as "X".
- **The "⋮" mode menu** listed the modes without their icons, and the inline
  `</>` tab's sizing rule (12px, centred) also matched the menu's HTML entry,
  pushing it right as if after a missing icon. Each mode has its icon now,
  as in the phone menu.
- **The toolbar jumped while the page loaded.** The server-rendered toolbar
  showed every tool over two rows until the editor connected and folded it
  into the compact one. It is now one row until measured, and measured as
  soon as leaf.js runs (and again when fonts load), so a page that imports
  leaf.js settles before LiveView connects. The compact toolbar moves only as
  many tool groups into "⋮" as it needs to fit on one row: after a page load
  it left the "⋮" alone on a second row, and while shrinking it shed one
  group per 30px lost whether it needed to or not.

## 0.13.7 — 2026-11-30

0.13.6 was tagged but never published to Hex; this release contains all of
it, plus:

### Fixed

- **Unbolding a word inside link text** in hybrid mode wrapped it again
  (`[link ****word****](…)`) instead of unwrapping it: the toggle saw only
  the outermost runs. Runs inside links, strikethrough and other runs are
  found too now.
- **Bold/Italic on a selection of only whitespace** wrapped the space
  (`* *`). It now does nothing.

### Changed

- Leaf's own lock moves to mdex 0.15.0, past four advisories in MDEx's Slack
  and Quill Delta converters (which Leaf does not use). Hosts are unaffected
  by the lock; Leaf still accepts `mdex ~> 0.13`, so a host on an older MDEx
  should update it itself.

## 0.13.6 — 2026-11-30

### Added

- **`mark_saved` takes the text that was saved** (#10, patch from the issue):
  `send_update(Leaf, action: :mark_saved, content: markdown)` baselines on
  the markdown the host stored, so whatever was typed while the host was
  writing stays unsaved and `protect_navigation` keeps prompting for it.
  Without `content` it behaves as before.
- **Writing appearance** (#12): an `appearance` attribute —
  `%{font_family:, font_size:, line_height:, column_width:}` — for a
  writer's own font, text size, line spacing and column width. Changing it
  reflows the text in place: caret, selection, unsaved edits and the dirty
  state stay, and nothing is sent back. The column never widens past the
  screen. See `Leaf.Appearance` and "Writing appearance" in the README.
- **Bookmarks: apply a delayed edit to the passage the writer chose** (#15).
  A `toolbar_extra` action now reports the selection as `markdown` plus a
  `bookmark`. `action: :apply_bookmark, bookmark:, markdown:` later replaces
  exactly that passage — after the caret moved, after edits elsewhere — as
  one edit that one Undo reverses, through the ordinary change push. If the
  passage was edited or deleted it changes nothing and reports `:conflict`.
  Answers arrive as `{:leaf_bookmark, %{bookmark, status}}`;
  `:discard_bookmark` forgets one. Visual, hybrid and markdown modes.

### Fixed

- **Bold, Italic and Strikethrough toggle cleanly in hybrid mode.** Ctrl+B
  on a selection bolded it but dropped the selection, and Ctrl+B again on
  the reselected word left it bold: the browser split the `<strong>` around
  its own `**` marker spans. A selection in a source block now toggles the
  markers in the markdown itself, keeps the selection on the same text, and
  unbolds part of a run (`**one two**` → `**one** two`). The toolbar buttons
  and the selection bubble take the same path.
- **Unbolding a double-clicked word** (#11). A selection whose ends sit just
  outside the `<strong>` (at the end of the text before it, the start of the
  text after) could read as "not all bold", so Bold bolded again instead of
  unbolding — the pattern of the Safari report. Leaf now pulls the ends in
  and, when the whole selection is in one bold/italic/strike wrapper, splits
  that wrapper itself instead of leaving it to the browser.
- **Footnotes survive visual and hybrid mode** (#13). `[^label]` and
  `[^label]: text` came back escaped (`\[^label]`), so a footnote-aware
  renderer read them as text. They now show as small chips and go back
  verbatim; an escaped `\[^label]` stays literal.
- **Reference-style links keep their form** (#16). `[text][label]`,
  `[text][]` and `[label]` came back as inline links and the `[label]: url`
  definitions were dropped. Both are now kept as written; a link whose
  address is edited goes back inline.
- **Fullscreen survives a LiveView update** (#14). A patch — an autosave,
  any re-render — removed `data-leaf-fullscreen` while the browser stayed
  fullscreen, so the editor shrank back to its configured height. The hook
  re-reads the state after every patch.
- **Undo in hybrid mode takes one press.** Moving the caret into a block
  redraws it in source form; history counted that redraw as an edit, so
  the first Undo after a toolbar action or a bookmark apply restored the
  same text. History now compares documents, not their markup.

## 0.13.5 — 2026-11-28

### Added

- **`style_nonce`** (#9), for a host that issues separate nonces for
  `script-src` and `style-src`: it nonces the inline `<style>`, which used
  to take `script_nonce`. Without it the `<style>` still takes
  `script_nonce`. Giving it also moves the editor's inline `style`
  attributes, which a policy with a style nonce blocks (so the editor lost
  its height and showed its drag handle), to `data-leaf-style`, applied by
  the hook. Without a `style_nonce` the markup is unchanged.

### Fixed

- **The stylesheet `leaf.js` adds now carries the page's nonce** (#9). Under
  a nonce-based `style-src` the browser dropped it, and the editor lost all
  its CSS. The nonce comes from a nonced `<style>` on the page, else the
  `<script>` that loaded the bundle, else any nonced script, or from
  `window.LeafHooks.styleNonce`. See "Content-Security-Policy" in the README.

## 0.13.4 — 2026-11-27

### Added

- **Avatars in suggestion rows** (#6). A result may carry
  `avatar: %{url: …, initials: …}` (or a bare URL): a round 20px picture
  before the label, the initials while it loads, when it fails or when there
  is no URL. Unsafe URLs are not used; initials are text only.
- **Mention chips carry their token's parts** (#7):
  `data-leaf-mention-type` and `data-leaf-mention-id` beside
  `data-leaf-mention-raw`, in the visual chip, the hybrid source form and
  the server's render, so a host can style or decorate mentions.

### Fixed

- **The toolbar no longer wraps and unwraps on every keystroke** (#8). Each
  keystroke re-rendered the component (the template drew the document from
  the live `content`), and LiveView's patch put back the server's markup —
  undoing the toolbar's overflow state, so a narrow editor grew a line and
  shrank back as you typed. The template now draws from a copy only the host
  changes (`set_content`, a collaborative operation), so a keystroke sends
  no patch; and the hook keeps the toolbar's overflow and sticky state across
  any patch that does come.
- **The sticky toolbar no longer flickers at the editor's bottom edge** (#5).
  The placeholder now takes the toolbar's whole box (margins included),
  scroll anchoring is off inside the editor (it "corrected" the scroll by the
  toolbar's height on every switch, which flipped it back), unsticking has a
  few pixels of slack, the check runs once per frame, and a toolbar the
  layout hides never sticks.
- **Enter keeps the caret in view** (#4). Most Enter branches build the new
  block and move the selection themselves, which scrolls nothing: Enter on
  the last visible line of a scrolling editor left the new line out of sight.
  The editor (or the page) now scrolls just enough after Enter.

## 0.13.3 — 2026-11-24

### Fixed

- **Pasting from a chat app (Telegram Desktop) in visual and hybrid mode.**
  Telegram Desktop copies a message as text/plain and as HTML that is only
  lines (`<html><body>line<br>line…</body></html>`). Leaf took the HTML, and
  its rich path inserted the text as-is: a list or heading written in the
  message stayed plain text (Firefox showed it as one block), unlike the same
  text pasted from a plain-text clipboard or in markdown mode. HTML that is
  only text and `<br>` (spans that style nothing included) is now pasted as
  its plain text — markdown becomes blocks, other text goes in line by line.
  HTML with real formatting (bold, links, lists, tables) keeps the rich path.
- **Arrowing into a list item with a nested list no longer flattens it.**
  In hybrid mode the item the caret enters becomes its markdown source; that
  serialized the whole item, nested list included, into its one line and
  dropped the nested list — the nested items came back glued onto the parent
  line, and were saved that way. The nested lists now stay in place (drawn
  indented, saved as nested) while the parent's own line is source, and go
  back inside it when the caret leaves.

## 0.13.2 — 2026-11-13

### Fixed

- **Pasting into code stays code.** 0.13.1 rendered a markdown-looking
  plain-text paste (`- a`, `# not a heading`) as blocks even inside a fenced
  code block or inline code, dropping them after the block. Inside code a
  paste is text again.
- **A markdown paste in the middle of a line splits it.** "Hello |world" +
  a list is "Hello", the list, "world"; the blocks used to go in through the
  browser's insertHTML, which could land them before the line.

### Changed

- **No badge by default.** `chrome={:minimal}` shows a badge only when the
  host passes `badge`; it used to show "leaf". Pass `badge="leaf"` to keep it.

## 0.13.1 — 2026-11-13

### Added

- **`inset={false}`** for `chrome={:minimal}`: no surface padding and a
  one-line minimum height, for an editor inside the host's own padded box.
- **`--leaf-minimal-padding`**: set the minimal surface's padding outright.
- **`action: :focus`** (`at: :end` or `:start`) and **`el.leafFocus({at})`**
  on the editor's element, for focusing from a shortcut or a button. The JS
  handle is synchronous, so a phone raises its keyboard. The caret goes
  inside the last (first) block's text.

### Fixed

- **A pasted markdown list kept its nesting.** Plain text with block
  syntax on more than one line (a list, headings, a quote, a fence) went
  into one block as text, and every line after the first read as its
  continuation: a nested list came back with its siblings re-indented under
  the first item. It is now rendered by the server, as a loaded document
  is, and goes in as blocks: replacing an empty line, or after (before) the
  line the caret ends (starts).
- **`autofocus` put the caret after the last block** when that block was a
  list with a nested list (after the nested list); it now uses the same
  placement as `:focus`.
- **`set_content` kept a trailing space.** "Project: " came back as
  "Project:" and the next word typed ran into it; the trailing spaces are
  now kept (as no-break spaces, which both serializers read as spaces). The
  initial `content` too.
- **The minimal surface's padding no longer fights the host.** It was set
  with `!important`; Leaf's padding rules now have zero specificity
  (`:where`), so any host rule wins. Without a badge there is no right
  gutter, and the first and last blocks have no outer margin, so one line
  is one line tall.

## 0.13.0 — 2026-11-13

### Added

- **`chrome={:minimal}`: a bare input.** The hybrid surface with no
  toolbar, mode switcher, selection bubble, counters or border, growing
  with its text — for a one-line input such as "add a task". A small
  `badge` ("leaf" by default, `nil` for none) sits in the bottom-right
  corner to say what the input is.
- **`submit_on_enter`.** Enter sends `{:leaf_submit, %{editor_id, markdown,
  html}}` to the parent instead of starting a paragraph; Shift+Enter still
  breaks the line, Enter in an open suggestion list still picks the item,
  and an empty editor sends nothing. On by default with the minimal
  chrome, off otherwise.

### Fixed

- **Shift+Enter in hybrid mode put the break after the next word.**
  "one", Shift+Enter, "two" came out as `onetwo⏎`: the `<br>` it inserted
  into a source block was turned back into a newline with the caret left
  in front of it. The break is now a newline in the block's text with the
  caret after it, at the end of a block too, and in a block Chromium had
  not opened as source yet.

- **The `placeholder` never showed.** Its CSS read `data-placeholder` from
  the editing surface, which did not carry it, and waited for `:empty`,
  which an empty editor (`<p><br></p>`) never is. Empty visual and hybrid
  editors now show it.

### Changed

- `height` now defaults to `nil`, which means `"480px"` as before (or
  `"auto"` with the minimal chrome).

## 0.12.0 — 2026-11-11

### Added

- **`mentions`: mention tokens shown as chips.** A host that inserts mention
  tokens — `@[user:<id>|Ada]`, `#[project:<id>|Q3]`, phoenix_kit's grammar —
  turns on `mentions` and the editor shows each one as "@Ada" / "#Q3" instead
  of its source. The chip is drawn the same by the server render and the
  browser (`.leaf-mention`, not editable from inside, the whole token in
  `data-leaf-mention-raw`); in hybrid source form the `[type:id|` and `]`
  hide until the caret enters the token, as a wiki link's do; a pick from the
  suggestion popup becomes its chip where it lands. Off by default.

### Fixed

- **Visual mode no longer breaks a mention token.** It escaped the token's
  `[` on the way back to markdown (`@\[user:…]`), which turned a mention into
  plain text. The token is written back byte for byte.

## 0.11.1 — 2026-11-06

### Fixed

- **The counters under the editor were always English.** "3 words · 12 chars
  · 1 min read" was put together in the browser from fixed English, outside
  the translated strings. They are in the catalogue now (`{count} words` and
  the rest), rendered translated from the server and kept translated as you
  type. A translation words them so one form fits every number ("Слов: 3"),
  since the browser's strings carry no plural rules; English keeps "1 word".

## 0.11.0 — 2026-11-06

### Added

- **`autofocus`.** The caret goes into the editor, at the end of its text, as
  soon as it mounts — for an editor opened to be written in straight away (a
  note just created). Never in a readonly editor.

- **`notify`: an editor inside a LiveComponent.** Leaf sent every message
  (`{:leaf_changed, …}` and the rest) to `self()`, which inside a component is the
  LiveView hosting it — the component never saw its own editor's changes, and a
  host page without a catch-all `handle_info` crashed on the first keystroke.
  `notify: {module, id}` sends them to that component instead, as
  `send_update(module, id: id, leaf: message)`; without it nothing changes. A
  malformed value is refused when the editor is set up. Live editing still needs a
  LiveView.

## 0.10.1 — 2026-11-05

### Added

- **The editor's own UI strings are translatable.** The link and image
  popovers, the image-URL dialog, the block menu, the emoji search and the
  code-block copy button were English whatever the host's locale. They are in
  `priv/gettext/leaf.pot` now and reach the browser translated, as
  `data-leaf-i18n`, through the same `gettext_backend` the rest of Leaf uses.

### Fixed

- **Text typed right after a wiki link was lost.** Closing a link with `]]`
  in hybrid mode left the caret at the end of the closing marker, inside the
  link's span, so the next characters went into the span — and both
  serializers wrote a link out from the source it was built with, not from
  what it held. `A [[B]] C` was saved as `A [[B]]`; editing an open link's
  target or alias was dropped the same way. A link in source form is now
  serialized from its text, and a caret inside its alias stays where it was
  put instead of jumping to the start of the link.
- **Fixing the end of a bold word or a link threw the caret out.** Typing just
  before a closing `**` or `]]` moved the caret past the run after the first
  character, so the second landed outside it: `[[Boe]]` came out `[[Bo]]e`. The
  snap that steps an arrow-key caret over hidden markers mistook the edit for
  the caret arriving, and now runs only when the caret moved.
- **Clicking into a paragraph with literal `*`, `[`, `#`… put the caret short
  of where it was clicked.** Since 0.10.0 such characters get a backslash when
  the paragraph turns into source, and the caret was placed by the text before
  the backslashes went in: one character early for each one in front of it,
  so typing at the end of `price *is* 5 [x]` went in three characters early.
- **Markdown inserted into a hybrid line that had not opened yet was escaped.**
  A line switches to source form when the caret reports in; text that landed
  before that — `insert_markdown` right after the editor took the focus, or
  any script writing into it — was read as rendered content and escaped on the
  switch, so a host inserting `[[A]] x` got `\[\[A]] x`. The line now switches
  before anything is inserted into it.
- **A collapsible (`<details>`) block could not be dragged.** It never showed
  the drag handle and was never a drop target.
- **Opening the image-URL dialog told the host `media_ui_closed` first.** The
  dialog dismisses any earlier one before opening, and that sent "closed" even
  when nothing was open.

## 0.10.0 — 2026-11-04

### Fixed

- **A `toolbar_extra` button marked `collapse: false` was gone on a phone.**
  Under 480px the desktop row is replaced by the mobile toolbar, which never
  drew the pinned buttons, so the one button a host wanted always in reach
  was only in the ⋯ menu. Pinned buttons are on the mobile toolbar now,
  before the menu, and the menu lists only the collapsible ones.
- **Typed text came back as formatting.** `price *is* 5` written in visual
  mode was italic after a reload; `# todo` at the start of a line became a
  heading, `- note` a list, `[x]` the start of a link. The serializers now
  escape what markdown would read as syntax, and the hybrid editor hides the
  backslashes again: a faded marker while a block shows its source, nothing
  at all once it is rendered. Code, a block being edited as source, chips
  and wiki links are untouched.
- **Enter inside bold, italic or a link left the line behind.** It opened an
  empty paragraph below; now it divides the paragraph at the caret, the
  formatting split along with the text. In a list the new block is an item.
- **Delete at the end of a list item being edited as source flattened the
  next one** — `- a` + Delete before `**b** c` gave `- ab c`. The next item
  is merged as source now, formatting intact. The same for a quoted paragraph.
- **A picture dropped from the desktop was swallowed.** The drop was
  cancelled and nothing happened; it now goes the way a pasted picture does —
  to the host's upload flow, or inline — at the point it was let go.
- **"Insert image by URL" did nothing in hybrid (the default) and HTML
  modes**, and the host's `insert_image` always wrote into the hidden visual
  surface. Both now follow the mode, like `insert_markdown` does.
- **The block menu poured a list into a paragraph** (`<p><li>…`). A list
  converts to one block per item, nested lists kept; a table, figure or rule
  offers only Duplicate and Delete.
- **Underline, mark and kbd were dropped on save**; a line break inside a
  table cell broke the table; a backtick inside inline code, a parenthesis in
  a link, a bracket in link text or alt text came out as broken syntax; a
  second paragraph in a list item left the list.
- **A `>` inside a preserved tag's attribute ended the tag** (`<Hero
  title="a > b"/>`), so the tag was declared, not warned about, and
  flattened to prose. A tag inside a code span or fence is now a sample and
  left as code rather than turned into a chip.
- README: the assigns table now lists `tag_previews`, `media_url` and the
  other assigns it had skipped; the messages and commands are complete.
- **Live editing: the caret drifted after a peer's edit** in a document of
  more than one paragraph — one character per paragraph before it, because
  the caret was measured with line breaks and put back without them.
- **Live editing with `deny`: the links vanished for everyone.** An editor
  that shows the document without its links holds a different text from the
  room's, and on arrival the room took that for a rewrite and adopted it.
  `Leaf.Collab.join/2` takes `deny:` and tells the two apart.
- **A parent re-render passed the original `content` back** and the editor
  took it, so the next `{:leaf_changed, …}` could report text the writer had
  long since typed over. Unchanged content is now left alone; a changed value
  is still a new document.
- **A tag inside a tag of the same name** (`<Note><Note>…</Note></Note>`) was
  cut at the inner close and the rest handed to the markdown parser.
- **A deferred resync could wait forever** behind an edit a host never
  acknowledged; after two seconds the host's copy is asked for regardless.
- **A wiki link the host did not answer for was asked about on every
  render.** It is remembered as unknown until the next answer.
- **The whole document was serialized to markdown on every keystroke** even
  with nothing to put it in; it now is only with `sync_input_name` set. The
  markdown no longer rides down in every LiveView diff either.
- **Safari before 16.4 refused the whole bundle** over two regex lookbehinds
  in the auto-format patterns.
- A session joining a room again no longer stacks a monitor per join;
  `mix test.js` says loudly when the DOM tests were skipped for want of jsdom.
- **Raw HTML in a document reached the page unfiltered.** Markdown may
  carry HTML, and Leaf writes some itself, so it was rendered with raw HTML
  allowed — and nothing was removed afterwards. A `<script>`, an `onerror`
  or a `javascript:` link typed into a document ran on reload, and with live
  editing in every collaborator's browser. Rendered HTML now passes an
  allow-list (`Leaf.Sanitizer`) of the tags, attributes and URL schemes
  Leaf's own markup uses. The link prompts, the link popover, the image URL
  dialog and `insert_image` refuse `javascript:`, `data:` pages and the like;
  pasted markup is stripped of event handlers, embeds and such URLs; image
  markup written into the markdown has its attribute values escaped.
- **One emoji broke live editing.** The editor counts offsets in UTF-16
  code units, the room counted graphemes, so every offset after an emoji
  (or a combining mark) was off by one: the room refused the edit, the
  editor was told to resync, and every keystroke replaced the whole document
  for everyone. The room now measures and cuts in the editor's unit
  (`Leaf.Collab.Text`), and the debug digest matches the client's.
- **Half an emoji could be sent.** Backspace or Delete over an emoji in a
  hybrid source block removed one code unit of its two, and a change from
  one emoji to a near twin was diffed down to the second unit alone. The
  resulting string is not valid JSON, so the push was refused and the edit
  lost. Deletes step over the whole character; a splice never cuts a pair.
- **A LiveView patch forgot the edits still in flight.** `updated()` reset
  the unacknowledged-edit list and re-read the revision from the markup on
  every patch — a host answering a suggestion request was enough — so the
  next incoming operation was rebased against the wrong document.
- **`mode_changed` or `insert_request` with an unexpected value crashed the
  LiveView** (`String.to_existing_atom` on a client string, then a function
  clause). Both now accept only the values Leaf's own client sends and
  ignore anything else. `mode_changed` also sanitizes the content it carries
  under `deny`, like every other client path.
- **`deny: [:links]` was bypassed by paste** — a bare URL and a copied
  single line were inserted without the deny applied.
- **Four `document` listeners were never removed.** Every mount of an editor
  (every `live_patch` onto a page with one) left the toolbar menu closers
  and the source-block tracker running against a detached editor.

## 0.9.0 — 2026-11-01

### Added

- **`tag_previews` — preserved tags drawn like the components they are.**
  `tag_previews={%{"Showcase" => :split, "Headline" => :headline, …}}`. A
  generic box (nameplate, title, a faint line of attributes) tells a writer
  little about a `<Showcase>` or an `<Embed>`. Five kinds: `:headline` (the
  text, set large), `:split` (a picture beside its text on the side the
  `side` attribute names, with a placeholder when there is no picture),
  `:button` (a CTA with its destination), `:frame` (an embedded page's
  title, address and height) and `:audio` (a player bar). Tags with no
  entry keep the generic box.
- **`media_url` — the host says which picture a preserved tag is.** A
  function `(tag_name, attrs) -> url | nil`. Leaf cannot tell that a
  `file_uuid` is an image or turn it into a URL, so `<Image file_uuid=…/>`
  previewed as a line of text. With it, the tag draws its picture as the
  banner, and a tag's nested tags draw as thumbnails. Asked again when a
  tag is inserted from the host, so a freshly inserted block looks like
  the one that loads with the document.
- **A tag inserted with `send_update(…, action: :insert_markdown)` arrives
  as the finished chip** drawn by the server, instead of the browser's
  approximation (no rendered children, no pictures).
- **Tags inside tags are shown.** `<Gallery><Image …/>…</Gallery>` previews
  as a row of thumbnails (or small labelled chiplets without `media_url`)
  instead of an empty box.

### Changed

- **Toolbar glyphs match the icons.** The letter buttons (H, B, I, S, `</>`)
  were 11px text beside 14px icons, and the overflow dots and the Markdown
  mark were drawn small in their boxes. They are now sized so every control
  reads the same size as the undo/redo icons, centered in its button.

### Fixed

- **New previews drawn with no styling in a tab holding an older script.** The
  preview CSS lived in the JS bundle, which the browser caches apart from
  the page, so markup from a newer server was drawn bare ("HeadlineDouble-click
  to editHeadline text…"). The CSS for preserved-tag previews now ships
  with the markup, in the editor's inline stylesheet.
- **A component button saved its own preview as text.** Inserted through the
  browser's `insertHTML`, a chip's result depended on where the caret was:
  inside a line showing its source, or an empty line, it was serialised as its
  visible text ("HeadlineDouble-click to editHeadline text…" ended up in the
  post); mid-line it split the paragraph; next to another chip it did
  nothing. Leaf now places it itself: a block component goes after the
  caret's line (in place of it when that line is empty or only whitespace),
  followed by a line to keep typing in; an inline one (a note on a phrase)
  goes in at the caret, replacing the selection, or as source text on a line
  that is showing its source. The server says which by how the host wrote the
  text: a line break before or after means a block.
- **A button that inserts a block could do nothing.** With the caret next
  to another block chip, or outside the editor, the browser refuses
  `insertHTML` and the host's toolbar button appeared dead. The block now
  lands after the caret's block (or at the end), with a paragraph after it
  to keep typing in.
- **A preserved tag inside another was lost.** `<Gallery>` wrapping
  `<Image/>` tags: the inner tags were swapped out first, the Gallery's own
  source then no longer matched, and its tags were handed to the markdown
  parser, which swallowed them. Only the outermost tag is extracted now; a
  nested tag is part of its parent's source and round-trips with it.
- **A heading, list or quote in a tag's body broke the chip apart.** The
  chip is phrasing content inside a `<p>`; a block element closed the `<p>`
  and threw the nameplate and attribute line out below the box, with the
  body spilling into the document as loose paragraphs. Block children are
  drawn as inline elements, one per line.
- **Pasted lines go in at the caret, like typed ones.** Triple-clicking a
  line and copying it puts `<p>text</p>` plus Chrome's trailing
  `<br class="Apple-interchange-newline">` on the clipboard, and every
  paste opened a new paragraph and left a stray `<br>`; a copy ending in
  an empty paragraph (the line and its Enter) left empty lines behind
  that the next paste did not fill. A payload of plain paragraphs now
  pastes its first line at the caret and adds one paragraph break per
  further line, so repeated pastes of one line stay on the line and
  `[text][empty]` fills the empty line and leaves exactly one below.
  The interchange `<br>` is dropped. Headings, lists and tables still
  paste as blocks.

## 0.8.0

Atomic chips grow up — typed tags chip live, chips can be selected,
deleted and stepped past — and three editing papercuts around them go
away.

### Added

- **A hand-typed preserved tag chips the moment the cursor leaves the
  line.** The toolbar's insert path already built the atomic chip at
  insert time, but a `<Hero ... />` typed by hand sat as raw text until
  a full page reload re-rendered the document. The exit render now
  consults the same chip builder, so typing a component and clicking
  away produces the pretty block immediately.

- **Atomic chips are click-selectable.** A single click puts a ring on
  the chip and hands it the keyboard: Backspace/Delete removes it (a
  lone chip's host collapses to an empty caretable paragraph — deleting
  a component no longer requires the markdown tab), Enter opens a
  paragraph after its block, ArrowRight/Down steps to the next block
  (creating one when the chip ends the document), ArrowLeft/Up steps
  back symmetrically, Escape deselects. Any other key drops the
  selection instead of letting typing silently replace a component.
  Clicking a lone chip's host paragraph counts as clicking the chip,
  clicking the editor's padding below the last block opens a fresh
  paragraph there, and double-click still opens the source editor.

- **Word deletion in hybrid source blocks.** Ctrl+Backspace /
  Ctrl+Delete (Option on mac) did nothing: Chrome's native word-delete
  runs its selection through hidden marker spans and non-editable
  chrome and silently refuses the edit. The word variants now go
  through the same source-string surgery single-char deletes use, with
  editor-standard semantics — the whitespace touching the caret, then
  one run of word characters or one run of symbols.

### Fixed

- **A wiki link can be typed in a row that already holds a link.** The
  link pattern's text part allowed `[`, so typing `[[` earlier in a row
  containing `[text](url)` matched from the typed bracket through the
  existing link's `](url)` — one bogus link swallowing the row, whose
  `<a>` wrapper also suppressed the `[[` suggestion popup. The text
  part rejects `[` now, anchoring the match at the last bracket before
  its close — the reading MDEx has of the same row.

- **The toolbar heading button survives leaving the line in hybrid
  mode.** It ran formatBlock, which restyles the DOM while the active
  block's truth — its source text — still read as a paragraph; the next
  exit re-rendered from text and silently undid the click. The button
  now toggles the `##` marker in the source, exactly the path typing
  takes.

## 0.7.0

Two hybrid-mode typing fixes and a voice for the collaboration layer's
one unrecoverable error.

### Added

- **Wiki links chip down in hybrid source mode.** Opening a source block
  used to reveal every `[[Target|Alias]]` as raw text — tolerable for
  `[[Ideas]]`, but a target carrying an id (a downstream host's
  `[[post:UUID|Title]]` mentions run 50+ chars) swamped the line the
  moment the caret entered the block. Source-mode tokens now render the
  same alias chip visual mode shows, with the `[[`, target and `|` in
  hidden marker spans; the caret inside the token reveals the raw form
  for editing — the reveal grammar `**bold**` already follows. A caret
  landing inside a chip maps to the token start, and chips inside the
  open source block never follow on click — the press seats the caret.

- **A conflicted flush is announced, and rooms can stop.** The room
  broadcasts `{:leaf_conflict, …}` once per conflict and
  `{:leaf_conflict_cleared, …}` when a later flush lands; the Collab
  hook surfaces it as `@leaf_collab.conflict`, `flush_now/1` returns the
  honest answer instead of a hardcoded `:ok`, and `terminate` logs what
  it discards. Rooms gained an idle timeout and a public stop.

### Fixed

- **Long lines wrap again while typing in hybrid mode.** Chrome writes a
  typed trailing space as NBSP and the per-keystroke rebuild preserved
  it forever — once typing continued past it the NBSP sat interior, and
  an interior NBSP is exactly the space a browser refuses to wrap at. A
  typed line collected one unbreakable space per word, grew a horizontal
  scrollbar, and broke at whichever rare real space survived, until blur
  or a mode switch re-rendered the block. The rebuild now normalizes
  interior NBSPs to regular spaces and re-pins only the trailing run —
  the one place Chrome genuinely needs an NBSP.

## 0.6.1

The checkbox-and-lists review release: everything here came out of one
maintainer's pass over 0.6.0, reported one issue at a time and fixed the
same way.

### Fixed

- **The list buttons start a list from nothing.** The bullet and numbered
  toolbar buttons did nothing without a selection to convert; like the task
  button before them, they now create one empty item ready to type into.

- **Typing over a selection in a checklist row works.** A whole family of
  silent failures with one root: when a selection contained the row's
  non-editable checkbox — a double-clicked lone word, a selected row, some
  drag shapes — the browser's editing engine abandoned the edit without a
  word. Leaf now takes the edit over at `beforeinput`: the selection is
  shrunk past the chrome (or the whole row replaced, see below) and the text
  placed by hand. Along the way: the caret-home placeholder is no longer
  counted as content by Enter and Backspace, and the source machinery no
  longer mutates the DOM mid-command from `selectionchange`, which was the
  abort's other trigger.

- **A rendered `[[wiki-link]]` can be followed in hybrid mode.** The press
  seated the caret, the source swap that followed detached the link's span,
  and the click handler then held a dead node — so no gesture followed, in
  either follow mode, and it read as broken. The mousedown now captures the
  link before the caret moves, and the click acts on the capture when the
  swap has taken the span.

- **Freshly typed wiki links resolve.** Mount and server pushes already
  asked the host which targets exist; a link typed mid-edit — the one the
  person is looking at — was exactly the one both missed.

- **`Leaf.Collab.Room`'s moduledoc caught up with its code.** It still
  described mismatches as "recorded rather than resolved", text from its
  testbed era that `rebase_over/2` and the refusal path in the same file
  contradict.

### Added

- **Selecting a row selects its markdown.** Sweeping a selection across
  list rows reveals each row's source marker under it — `- [ ]`, `- `,
  `3. ` — the way Obsidian shows what a selection really holds, and copy
  and cut carry those markers so a row pasted elsewhere is still a task,
  a bullet, a numbered item. Pasted GFM checkboxes (`li > input`) are
  adopted on the way in.

- **Selecting the whole row means the whole row.** With the row's revealed
  marker inside the selection — the triple-click shape — typing replaces
  the entire row, checkbox or bullet or number gone with it, leaving the
  typed text as a plain line. Anything less keeps the row and replaces
  only what was selected. One rule for all three list kinds.

- **Numbered lists divide and rejoin.** Enter on an empty item leaves the
  list wherever it happens; mid-list, the items below become a fresh list
  that restarts at 1, so a divided 1–6 reads 1–3, text, 1–3. Delete the
  divider and the halves merge back into one list — adjacent lists of the
  same kind are one list that something used to separate, which is how
  markdown already reads them.

- **Checklist rows have a face, a way in, and a way out.** A new task row
  shows the clickable checkbox rather than raw `- [ ]`; clicking beside
  the box (or arrowing in) opens the source for editing; leaving closes it.

- **A click on a wiki link is an action; the caret edits it.**
  `follow: :click` is now the default — Obsidian's live-preview gesture. A
  bare click on a rendered link reports `{:leaf_link_clicked, …}` to the
  host and never places the caret; arrow keys, shift+click and double-click
  still open the raw `[[target]]` for editing. The payload now carries
  `modifier: boolean` so a host can mean something extra by Ctrl-click.
  The old behaviour remains as `follow: :modifier`.

- **A refused flush is no longer silent.** The store contract already
  stopped a conflicting flush from overwriting work edited outside the
  session — vim, git, another process — but nobody was told: the flag went
  on the room's state, nothing read it, and the room eventually went down
  discarding the only copy of what was typed. Now the room broadcasts
  `{:leaf_conflict, %{document_id:}}` once per conflict (and
  `{:leaf_conflict_cleared, …}` when a later flush lands), the
  `Leaf.Collab` hook surfaces it as `@leaf_collab.conflict` for a banner,
  `Room.flush_now/1` returns `{:error, :conflict}` / `{:error, :store}`
  instead of a hardcoded `:ok` — making save-before-navigate honest — and
  a room going down holding refused or unwritten work logs a warning
  naming the document.

- **Rooms can stop.** A room used to run for the life of the node, so
  browsing a large vault left a process per visited note. `Room.stop/1`
  is the graceful way down by hand (it flushes first), and a host that
  wants rooms to tidy themselves away passes `idle_after:` — the room
  stops itself, writing first, once it has stood empty that long, with a
  return during the linger cancelling the stop. Staying up remains the
  default (it keeps the operation log warm for a reconnect), and
  `start_link/1`'s docs now say which behaviour you have — they used to
  describe the host's duty in words that read as the room's behaviour.

- **`Leaf.Collab.leave/1`** undoes what `join/2` did, for a LiveView that
  switches documents without remounting: the session leaves the room (its
  caret disappears for everyone now, not at tab close), the topic is
  unsubscribed, the hook detached, `@leaf_collab` cleared. Idempotent, so
  `socket |> leave() |> join(room: next)` needs no first-mount special
  case. Before this, the next `join/2` raised on the hook it could not
  attach twice and the person lingered as a ghost caret.

- **`debug_typing` attribute.** Mirrors the typing-diagnostics trace into
  a panel on the page, so a reporter can reproduce and paste without
  opening devtools. The panel is click-through except for its copy button
  — it floats over the page, and a click meant for a row underneath must
  reach that row.

## 0.6.0

### Fixed

- **Undo now works, in every mode.** Leaf had no history of its own and
  delegated to the browser's, which could not survive how the editor works.
  The button in markdown mode was a literal no-op (`case "undo": break;`)
  while Ctrl+Z still worked there, so the two disagreed. In visual and hybrid
  mode `document.execCommand("undo")` only ever saw edits execCommand itself
  made — never Leaf's own DOM work — and the native stack was discarded
  outright by every wholesale `innerHTML` write: markdown→visual sync, mode
  switches, `set_content`, and select-all-then-delete during ordinary typing.
  That last one was the most visible: select all, delete, Ctrl+Z, and nothing
  came back.

- **Undo survives a mode switch.** The markdown textarea and the visual
  contenteditable kept separate native stacks, so undo silently meant
  different things per tab and could never step across a switch.

- **Undo and redo buttons reflect availability.** They were always clickable,
  including with nothing to undo.

- **The undo button no longer stays greyed out while Ctrl+Z works.** The
  visual editor's history listener referenced a `self` its enclosing scope
  never bound, so every keystroke threw inside the event handler and nothing
  was captured. Ctrl+Z still appeared to work — the undo path captures for
  itself before restoring — so a single undo jumped all the way back to the
  state at mount rather than stepping.

- **Enter on an empty bullet only leaves the list at the end of one.** With
  further items below, that gesture used to delete the blank item and cut the
  list in two around it. Mid-list it now continues the list — the blank item
  stays and a fresh one opens under it — because leaving is not a sensible
  reading of Enter when there is still list below the cursor. At the end of a
  list, where exiting is the only thing it can reasonably mean, the behaviour
  is unchanged.

- **Ordered lists no longer renumber themselves from 1.** A list can start at
  19 — continuing one interrupted by a paragraph, or numbering steps on from an
  earlier section — and CommonMark preserves that as `<ol start="19">`. The
  serializer counted from 1 regardless, so every trip out to markdown silently
  rewrote the numbering; switching modes was where it showed. The start is now
  read from the list, hybrid reveals the number an item actually displays
  rather than its position, and typing a number on the FIRST item renumbers the
  list. Later items are left alone: their numbers carry no meaning in markdown,
  and renumbering from one of them would move everything above it.

- **A blank row survives at the end of a list that another list follows.**
  Editing produces adjacent lists more readily than it looks: deleting an
  item's `- ` marker breaks that item out to a paragraph and moves everything
  below it into a second list, and deleting the paragraph closes the two up
  against each other. They render as one continuous list, but a blank row at
  the end of the first had no next item, so it was tidied away while bullets
  were plainly visible underneath. A directly adjacent list now counts as a
  continuation; anything else between them still means the list ended.

- **Deleting an empty row no longer leaves the editor tracking a removed
  block.** The Backspace merge detached the item without clearing
  `_sourceBlock`, so the editor went on believing it was editing a node that
  had left the document — which is why list handling misbehaved specifically
  after deleting a row.

- **An empty bullet is visible after a page load.** The normaliser that gives
  an empty item a caret home was wired into the three paths that assign content
  after mount, and not into mount itself — so content LiveView rendered into
  the page arrived as bare `<li></li>`: no height, nothing to click. After a
  reload a deliberately blank row was invisible, and a click aimed at it landed
  in a neighbouring item.

- **Enter on an empty bullet mid-list keeps it and opens another.** Hybrid mode
  has its own Enter handler for source-mode blocks, which exited the list
  whenever the item held nothing but its `- ` marker — wherever that item sat.
  It now exits only as the last item of a list, matching the blur rule below.
  The keyboard escape from a list is unchanged where it is the only sensible
  reading.

- **An empty bullet in the middle of a list survives the caret leaving it.**
  In hybrid mode, leaving a block re-renders it from its markdown source, and
  that path deleted an empty list item outright — reasonable for a trailing
  bullet somebody abandoned, wrong for a blank row deliberately left inside a
  list, which vanished the moment the caret moved away. The tidy-up now applies
  only at the end of a list, matching the Enter rule.

- **A bullet made by pressing Enter at the end of a line is no longer invisible
  from birth.** The new item's emptiness was decided by `firstChild`, but
  `Range.extractContents()` hands back a fragment holding an empty text node
  when the caret sat at the end of a line — so the item had a child, reported
  itself occupied, skipped the placeholder that gives it height, and rendered
  as nothing. Emptiness is now measured by text. This was the actual cause of
  bullets appearing to clear themselves; the sync-path fix below was real but
  addressed a later symptom of the same missing placeholder.

- **A deliberately empty list item no longer disappears.** An `<li>` with no
  content renders at zero height and gives the caret nowhere to sit, and the
  marker hides with it — so leaving a bullet blank and clicking away looked
  like the bullet had been deleted. It never was: the Enter-split path drops a
  zero-width placeholder into a new item for exactly this reason, but that
  placeholder is a client-side artifact stripped on the way out to markdown, so
  an item coming back from the server arrived bare. Every path that assigns
  content wholesale now normalises empty items the same way.

### Added

- **Live editing.** Several people in one document at once, opt in with
  `collaboration={%{operations: true, awareness: true}}`. The editor sends what
  changed rather than only what the document now is, applies somebody else's
  edit without moving the local caret, and shows everyone else's caret and
  selection in their own colour under the name the host gives them.

  `Leaf.Collab.join/2` is the whole integration on the host side — it attaches
  a `handle_info` hook, so a page writes no message handling of its own:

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

  Edits that cross on the wire are rebased against each other, so two people
  typing in different places both land where they meant to and the order they
  arrive in does not change what anybody ends up reading. An edit that cannot
  be placed is refused rather than applied at an offset that means something
  else, and that session is put back in step from its own next snapshot —
  losing nothing it had typed.

  A session whose socket drops keeps working and is reconciled when it comes
  back: whichever side is behind adopts the other, decided by version rather
  than guessed, and the editor is replaced without dropping the writer's caret.

  Not a CRDT. Two people changing the same characters at the same instant
  converge on the same text, but somebody's keystroke loses.

- **Persistence, as a callback.** `Leaf.Collab.Store` says where a document
  lives, with `save/2` on every change for a store cheap enough to write to
  constantly and `flush/2` when the writing pauses, at a bounded interval while
  it continues, and once more on the way down.

  `Leaf.Collab.Store.File` ships for a vault of markdown files: with nobody
  editing, the `.md` file is the document. It records the hash it read and
  checks it before writing, so a note edited outside the session is answered
  with a conflict rather than overwritten. `Leaf.Collab.Store.None` is the
  default and keeps nothing.

  A store that raises does not take the room with it. It is somebody else's
  code talking to somebody else's disk, and the document is still in memory
  with people editing it.

- **`Leaf.Collab.Log`**, opt in with `debug: true`. A running account of what
  every session believes it is holding. Two sessions can hold the same document
  and still disagree about how many characters are in it — which is what
  misplaces a caret, and is invisible from either side alone. It notices that,
  asks both for the text they are counting, and names the character they stop
  agreeing on. Off by default: it fingerprints the whole document on every
  keystroke.

- **Obsidian-style `[[wiki-links]]`.** Opt in with `wiki_links={%{resolve: true}}`
  and `[[Target]]`, `[[Target|Alias]]` and `[[Target#Heading]]` render as link
  tokens in the visual and hybrid surfaces while the markdown stays exactly as
  written. Only the host knows which notes exist, so Leaf asks:

      {:leaf_resolve_links, %{editor_id: id, targets: [...], seq: n}}
      send_update(Leaf, id: id, action: :link_targets, seq: n, targets: %{...})

  Unresolved targets are styled distinctly, as Obsidian mutes them. Clicking one
  emits `{:leaf_link_clicked, %{editor_id, target, heading, href}}` — Leaf never
  navigates, because where a target lives is the host's question, and it may
  want a modal or a "create this note" flow. Ctrl/Cmd-click follows while
  editing, a plain click follows in a read-only surface.

  Decorating and resolving are independent: `%{resolve: false}` renders the
  links without ever asking the host to answer, for a viewer or a host whose
  targets are known to exist. `%{follow: :click}` lets a bare click follow while
  editing, where the default keeps it for the caret. Leaf ships no wording for
  an unresolved target — a label like "Not found" is the host's to write, in
  the host's language, and rides along in the resolution reply.

  Off unless configured, so a document using `[[…]]` for something else is
  untouched.

- **Typing a bracket or quote with text selected wraps it.** Select `hello`,
  press `(`, get `(hello)` with `hello` still selected so the wrap can be
  stacked. Handles `(`, `[`, `{`, `"`, `'`, `` ` ``, `*` and `_`, in every
  mode — the last two wrap into markdown emphasis, and stacking `*` twice
  gives bold. Only
  openers: a closing character stays typeable, and pressing one after a wrap
  does not nest again. The characters are inserted AROUND the selection rather
  than replacing its text, so formatting inside it survives.

### Changed

- **`phoenix_pubsub` is now a declared dependency.** Leaf calls it directly for
  live editing. It arrived transitively through `phoenix_live_view` before,
  which was luck rather than a contract.

- **Toolbar actions no longer die on an empty row.** Measuring the caret
  recursed without end whenever it sat ON an element rather than in text —
  which is every empty block. The resulting "too much recursion" was thrown by
  the history capture that runs before each toolbar action, so the action never
  ran: on an empty row the buttons did nothing, while the same click on a row
  with text worked, because a caret in text returned before reaching that
  branch.

- **The Task List toolbar button works without selecting text first.** It
  appeared to do nothing on an empty line. The item WAS created — and then
  removed the instant the caret left it, by the tidy-up that clears an
  abandoned trailing bullet. An empty checkbox is not residue: it renders as a
  tickable box and is exactly what the button is for, so task items are now
  exempt from that tidy-up. Converting an empty line also leaves the item with
  somewhere to type, which it previously did not. Enter continues the checklist
  and, on an empty item, finishes it — as with bullets.

- **A completed task item is struck through, not just faded.** Checking one off
  now reads as done at a glance, the way Obsidian renders it. The line is drawn
  by the item and skips the checkbox — CSS does not propagate text-decoration
  into atomic inline-level boxes, and the box is `display: inline-block` — so
  the tick stays readable. It is suppressed while the item is being edited in
  hybrid mode, where the block under the cursor shows its markdown source and a
  line through `- [x] label` would only get in the way.

### Added

- DOM-level tests for the editor (`test/js/*_dom.test.cjs`), driving keydown
  handlers, `Range` splitting and `htmlToMarkdown` against jsdom. jsdom is a
  test-only dependency and is not required to use leaf; without it those tests
  skip rather than fail. Added because several list and undo defects in this
  release shipped past a green stubbed suite — a stub cannot tell "has a child
  node" from "has text", and cannot run a keydown handler at all.

- Leaf owns an undo stack: snapshots of the active surface plus caret, one
  array with a cursor so redo falls out of the same structure. Typing is
  coalesced on a 350 ms debounce so one undo removes a word rather than a
  character, and structural actions snapshot immediately so they are always a
  single step. `Ctrl/Cmd+Z`, `Ctrl/Cmd+Shift+Z` and `Ctrl+Y` are handled on
  every surface. The stack is capped at 200 entries; `set_content` starts a
  new one, since a replaced document's history is not reachable from it.

## 0.5.1

> `0.5.0` was tagged but never published to Hex — its atomic-block preview
> still read as an attribute dump. Everything below is the whole release.

### Upgrading

- **Re-copy the JS bundle.** Almost everything below is a server↔client
  contract. A vendored copy of `priv/static/assets/leaf.js`, or a CDN pin,
  must move with the dependency — pin `@v0.5.1`. A bundle left behind is
  otherwise silent: the editor renders identically and just stops
  implementing things the server now expects (no `{:leaf_flushed, …}`
  reply, no dirty re-baseline, atomic blocks with no styling for their
  preview). Leaf now warns in the console when the two disagree.
- **The fallback for a denied mode changed** from a hardcoded `:visual` to
  the first allowed mode. Only reachable when `mode:` names a mode the same
  editor denies.
- **Hosts that persist the `html` from `{:leaf_changed, …}`** (rather than
  the markdown) and configure a `#` suggestion trigger will see
  `<span class="leaf-hashtag">` in that HTML. The markdown is unchanged.

### Added

- **Atomic preserved blocks read as a preview, not as source.** A
  `preserve_tags` block used to render as an opaque `⧉ Hero` chip, hiding
  the text, links and images the tag wrapped — most of the reason to look
  at a document at all.

  Known attribute names are now mapped to typographic roles and typeset in
  the editor's own prose voice: `title`/`heading`/`headline` as a title,
  `subtitle`/`tagline`/`description`/`alt` as supporting text,
  `kicker`/`eyebrow`/`category` as an eyebrow, `image`/`cover`/`poster`
  (or an image-shaped `src`) as a banner, and `label` + `href` as a
  call-to-action with its destination. Children render as formatted text,
  so bold and links inside `<Header>…</Header>` are visible. Attributes
  with no role fall through to a small, faint source line — for those
  there is nothing better to say. A tag with nothing to show collapses to
  its nameplate instead of opening an empty box.

  The scale stays close to prose deliberately: this is a placeholder that
  reads like a document, not an imitation of the published component. Leaf
  has never seen the host's `<Hero>`, and a document with four of them
  still has to be readable.

  The serialized form is unchanged — `data-leaf-raw` still carries the
  verbatim source, so the round trip stays byte-for-byte identical.
- **Editing an atomic block in place.** Double-click one to open a raw
  source editor for just that block; ⌘/Ctrl+Enter or Save commits, Escape
  cancels. Previously the only way to change a `<Showcase>` was to switch
  to markdown mode and hunt for it by hand, which made the visual surfaces
  useless for component-heavy documents.
- **A flush you can await.** `send_update(Leaf, action: :flush, ref: "…")`
  now answers with `{:leaf_flushed, %{editor_id, ref, markdown, html}}`
  after the matching `{:leaf_changed, …}`. A bare flush produced a reply
  indistinguishable from the debounce firing, so save-before-navigate
  (version switch, language switch, translation enqueue) had nothing to
  wait for. Omitting `ref` sends no `{:leaf_flushed, …}` at all, so
  existing hosts are untouched.
- **`deny: [:visual_mode]` / `[:hybrid_mode]`.** The other two modes were
  already deniable; these complete the set. A denied mode loses its tab in
  every switcher and its `:set_mode` command is ignored, so the deny list
  is one rule rather than a default a stray click can talk its way past.
  Denying every mode raises; when only one survives, the switcher is hidden
  rather than rendered as a single dead tab.
- **A warning for undeclared custom tags.** Content holding `<Foo …>` tags
  that are not in `preserve_tags` now logs a one-off `Logger.warning`
  naming them and showing the declaration to paste. The visual surfaces
  flatten undeclared tags into loose paragraphs and autosave writes that
  back over the original — this turns silent, irreversible content loss
  into a one-line diagnosis. Silence with
  `config :leaf, warn_unpreserved_tags: false`.
- **Bundle-presence and staleness checks.** Leaf does not bundle its JS
  into the host, and an editor whose hook never attached is
  indistinguishable from a working one at a glance. A small inline script
  now logs a console error naming the likely causes when the hook has not
  attached shortly after paint, and `window.LeafHooks.version` (plus
  `Leaf.js_version/0`) catches a vendored or CDN-pinned copy that stayed
  behind. `bundle_check={false}` turns the inline script off for hosts
  under a CSP that allows neither it nor a `script_nonce`.
- **`priv/gettext/leaf.pot`.** `gettext_backend` worked, but Leaf shipped
  no catalogs and a host's `mix gettext.extract` cannot see msgids living
  in a dependency's source — so it was wired but untranslatable in
  practice. Copy the template in and `mix gettext.merge`. Lookups try the
  `"leaf"` domain first and fall back to `"default"`.
  `mix leaf.gettext.extract` regenerates it; a test fails when it drifts.
- **Hashtag styling.** Configuring a `#` suggestion trigger also tells Leaf
  that `#` means "tag" here, so hashtags render as tinted, slightly-italic
  tokens in the visual and hybrid surfaces instead of reading as ordinary
  prose. Purely a decoration — the markdown stays `#tag`. An editor with no
  `#` trigger is left alone, so a document using `#` for issue numbers is
  unaffected.
- **`boundary: :not_line_start`.** For `#`, where the first column is
  already spoken for: `# ` opens a heading and `#tag` mid-line opens the
  popup, with no keystroke where both are live.
- **`toolbar_extra` buttons can refuse to collapse.** `collapse: false`
  pins a button to the main toolbar row instead of letting it fold into the
  "More" menu, which at a two-column editor layout was essentially always.
  `toolbar_extra` is the only way a host adds a primary action, and buried
  under "More" those are barely more discoverable than typing the tag by
  hand — the problem they existed to solve.

### Changed

- **`set_content` re-baselines the dirty snapshot.** Replacing content
  programmatically — loading a different version, a collaborative sync, a
  reload — is not a user edit, but the old baseline stayed put, so with
  `protect_navigation` the writer got a prompt accusing them of unsaved
  work they never did. Pass `mark_saved: false` for the rare case where the
  new content really is a draft.
- **A denied mode falls back to the first allowed one** (`:hybrid`,
  `:visual`, `:markdown`, `:html` order) rather than to a hardcoded
  `:visual`, which stopped being a safe default once `:visual` itself
  became deniable.
- **`toolbar_extra`'s `:icon` is documented as trusted markup.** It goes
  through `raw/1` so an inline `<svg>` works, which means a host passing
  anything user-influenced there has an XSS. Use `:glyph` for a built-in
  icon when custom artwork isn't needed.

### Fixed

- **The compact and mobile mode switchers ignored the deny list.** Both
  rendered the markdown and HTML tabs unconditionally, so denying a mode
  only hid its inline tab — a narrow viewport was a way straight back into
  it.
- **Escape from the image alt-text popover left the caret nowhere.**
  Opening the popover moves focus into its alt-text input; dismissing it
  did not hand focus back, so keystrokes went to a detached input and
  typing appeared to do nothing. Focus now returns to the editing surface
  with the caret placed after the image.
- **A chip thumbnail that fails to load removes itself** rather than
  leaving a broken-image icon in the document — the thumbnail is a guess
  from an attribute name, and a wrong guess should cost nothing.

## 0.4.1

### Fixed

- **Toolbar icons that didn't match their tool.** Task List used a
  chevron-left-plus-bar (an outdent glyph, nothing to do with checkboxes);
  Remove Formatting used a bare ✕, which reads as "close this" rather than
  "strip the styling"; Code Block was near-identical to Inline Code at
  14px; Details/Accordion used the same bare chevron as the image-options
  dropdown; and Blockquote used a `bars-3` that was hard to tell apart from
  the list and indent glyphs. Spoiler moved from a filled bar to an
  eye-slash.
- **Dropdown menus could run off the screen.** They were plain
  `position: absolute` with no clamping, so near a right edge or the bottom
  of the viewport they overflowed — worst on a phone, where the tools menu
  is twenty rows tall. Menus now clamp horizontally and flip above their
  trigger when there's more room there, capping their height so they scroll
  instead of overflowing.
- **The mobile menus had no way to dismiss them.** Both are `<details>`
  elements and stayed open until the summary was tapped again, leaving a
  full-height menu covering the text. They now close on Escape, on an
  outside tap, and when an item is picked.

### Changed

- **Every dropdown row has an icon, and they line up.** The desktop "More
  formatting" menu had icons on 7 of its 25 rows and the mobile tools menu
  had none at all, so labels started at a different x on almost every row —
  most visible exactly when the responsive toolbar pushed the most items
  into the menu. All rows now render through a shared icon component with a
  fixed-width slot, so a row whose glyph is text (X², Ω, H) or absent still
  aligns with the rest.
- **Menus size to their content** (`min-w-max`) instead of the fixed
  `w-28`/`w-36`/`w-40`/`w-44` that truncated longer labels such as
  "Details / Accordion" once they gained a leading icon. Width is clamped
  to the viewport on small screens.
- **Larger touch targets on coarse pointers.** Menu rows and mobile toolbar
  buttons go to 44px under `@media (pointer: coarse)`; desktop keeps its
  compact rows.

## 0.4.0

### Added

- **Inline suggestions (`suggestions` assign).** The editor can offer a popup
  as the writer types a trigger character — `#` for tags, `@` for people, `/`
  for components, `:` for emoji. It knows nothing about any of those: it
  detects a configured trigger, asks the host what matches via
  `{:leaf_suggest, %{editor_id, trigger, query, seq}}`, and the host replies
  with `send_update(Leaf, action: :suggestions, ...)`. Works in all four
  modes. Per-trigger config covers `:boundary`, `:token`, `:first_char`,
  `:min_chars`, `:max_length`, `:debounce`, `:max_results`, `:allow_create`,
  `:keep_trigger`, `:insert_suffix`, `:label` and `:exclude`; several
  triggers can run in one editor, nearest-to-caret wins. Omitting
  `suggestions` adds no markup, no listeners and no event registration.

  Stale replies are dropped by matching trigger + query + seq, because
  keystrokes routinely outrun a round trip. Typing is never blocked: a host
  that never answers gets a short spinner and then the popup closes on its
  own. The popup is portaled to `<body>`, anchored to the caret (hidden
  mirror for the textareas, `Range` rects for the contenteditable), flips
  above when there is no room below, and never fires mid-IME-composition.
  ↑/↓ wrap, Enter and Tab accept, Escape dismisses; while it is open Enter
  neither inserts a newline, nor continues a list, nor submits the
  surrounding form. Full ARIA combobox wiring with a polite live region,
  applied only while the popup is open. By default it stays shut inside
  fenced and inline code, inside a markdown link destination, and after a
  non-space character.

### Fixed

- **Toolbar and programmatic edits no longer destroy the browser's undo
  stack.** The markdown-mode helpers assigned `textarea.value` directly,
  which clears undo history wholesale — after any toolbar action, Ctrl/Cmd+Z
  restored neither the action nor the typing that preceded it. They now go
  through `document.execCommand("insertText")` over a selected range, with
  the old assignment plus a synthetic `input` event as a fallback. Type,
  apply a toolbar action, undo: the action is reverted and the typed text
  survives.
- **`#hashtag` at the start of a line is no longer eaten by heading
  detection.** The hybrid engine treated the space after `#` as optional, so
  `#elixir` previewed as `<h1>elixir</h1>` while the server stored a plain
  paragraph — and leaving the block serialized it back out as a real
  `# elixir` heading, silently destroying the tag.

### Changed

- **Heading formatting now appears only once the space is typed.** `# Notes`
  is a heading; `#`, `##` and `#notes` are paragraphs. Previously a bare hash
  run retagged the block immediately, which made every hashtag flash into h1
  styling on its first keystroke and back out on the second. One consequence:
  a line holding nothing but hashes previews as a paragraph while MDEx still
  renders it as an (empty, invisible) heading.

## 0.3.2

### Fixed

- **Hybrid mode: Shift+Enter soft line breaks survive source mode.**
  Clicking into a formatted run inside a multi-line paragraph flattened it
  to one long line: the source view rendered "\n" as collapsing whitespace,
  Earmark's pretty-print text node after each `<br>` doubled the break into
  a paragraph-splitting "\n\n", and exiting source mode left "\n" as
  collapsed text instead of restoring `<br>`s — so the breaks were gone and
  new Shift+Enters showed up as "just a space". Source blocks now render
  `white-space: pre-wrap`, the block serializer skips the post-`<br>`
  pretty-print newline, and source→rendered conversion turns "\n" back into
  real `<br>` elements. Breaks survive enter/exit round-trips and new
  Shift+Enter breaks work inside source mode.
- **Hybrid mode: drag-selecting across formatted text no longer resets the
  selection.** When a selection endpoint entered a `**bold**` / `*italic*`
  / other formatted run, the source-mode markers popped in, and the DOM
  mutation collapsed the selection mid-drag. Source-mode transitions and
  delimiter decorations are now frozen while a non-collapsed selection is
  active — markers reveal only for a caret — so selecting, and applying
  toolbar formatting to the selection, work across any mix of formatted
  runs.

## 0.3.1

### Fixed

- **List indent no longer loses items.** Indent/outdent on a list item now
  builds valid `li > ol/ul` nesting instead of Chrome's `execCommand`
  structures (nested list as a sibling of the `li`, or a bare `<p>` inside
  the list) — and the markdown serializer handles all three shapes, emitting
  properly indented nested-list markdown instead of silently dropping the
  nested item.
- **Hybrid mode no longer emits corrupted markdown while the caret is inside
  a formatted run.** Serialization respects source-mode marker spans on
  bold/italic/strike/inline-code/spoiler wrappers (previously only links),
  so `{:leaf_changed}` payloads no longer double delimiters
  (`****bold****`, `~~~~str~~~~`, `||||spoil||||`) or duplicate list
  markers (`2. 2.`) when an autosave fires mid-edit.
- **Superscript/subscript survive saves.** `<sup>`/`<sub>` serialize to
  inline HTML in the markdown instead of being dropped.
- **Details/Accordion inserts correctly.** The `<summary>` is created inside
  the `<details>` element (previously Chrome's `insertHTML` stranded the
  "Summary" text in the adjacent paragraph and the block serialized without
  its summary).
- **Block inserts no longer split the current paragraph mid-word.** Task
  List converts the current line (matching the bullet/numbered list
  buttons); Callout and Details insert after the current block. Code Block
  with the caret in a list item converts the whole item — no more orphaned
  task checkbox.
- **Select-all + Delete fully clears the editor.** Previously empty shells
  of preserved custom-tag elements survived the deletion and polluted later
  edits.
- **`window.prompt` is gone.** Link insert/edit (visual, markdown, and
  selection toolbar), image URL edit, and code-block language now use a
  small inline dialog instead of the page-blocking native prompt. Link
  selections survive the dialog's focus steal, including across hybrid
  source-mode re-renders.
- **Emoji/symbol inserts can no longer replace unrelated content.** The
  saved selection is only captured when it lives inside the editor and is
  validated before restoring; a stale range falls back to a caret at the
  end instead of overwriting whatever the range used to cover.
- The floating code-block CODE/Copy bar rebuilds itself if a LiveView DOM
  patch wipes its buttons.
- **Drag-reorder indicator no longer suggests no-op drops.** Dragging a
  block slightly up or down used to move the drop line to the slot directly
  adjacent to the block — a drop there changes nothing. Adjacent slots now
  keep the line parked on the block's current position; it only jumps once
  the pointer crosses another block's midline (a drop that actually moves
  the block).

## 0.3.0

### Added

- **Deny-list controls — `:deny` attr (#1):** opt out of specific editor
  capabilities by passing a list of atoms: `:links`, `:images`, `:video`,
  `:markdown_mode`, `:html_mode`. Denied controls are hidden from every
  toolbar (advanced / simple / compact-overflow), the Ctrl/Cmd+K link
  shortcut is blocked, and a denied mode falls back to `:visual`. Denied
  content is stripped at both layers: server-side before every
  `{:leaf_changed}` payload and on the `:set_content` action (the security
  boundary), and client-side as paste-time DOM cleanup (UX). The regex/DOM
  sanitization is a UX-level guard, not a substitute for an allowlist HTML
  sanitizer at your persistence boundary. Thanks to @zoten.

### Changed

- **Markdown parser swapped from Earmark to MDEx (comrak).**
  `markdown_to_html/1,2` now renders via `MDEx.to_html/2`. Callout,
  task-list, custom-tag preservation, and link/image round-trips are
  unchanged. Consumers gain a precompiled Rust NIF dependency (`mdex` →
  `mdex_native` via `rustler_precompiled`); no application code changes are
  required.

### Fixed

- `<.live_component module={Leaf}>` invocations no longer crash with
  `KeyError: key :class not found` when the caller omits `class=` (see
  0.2.24 below for the full account). Rolled into this release.

## 0.2.24

### Fixed

- `<.live_component module={Leaf}>` invocations no longer crash with
  `KeyError: key :class not found` when the caller omits `class=`. 0.2.23
  added the `:class` attr and referenced `@class` in `render/1`, but the
  matching `mount/1` `assign_new` was missed, so the default only worked for
  function-component callers (`<.leaf_editor ... />`). Hosts that forward
  assigns through `live_component/1` (e.g. wrapping Leaf in their own
  LiveComponent) crashed on first render. Adding the seed in `mount/1`
  restores the documented default for both invocation forms.

## 0.2.23

A large feature release: GFM task lists & callouts, custom-tag round-trip
preservation, a host-integration/authoring API, RTL + symbol/date inserts,
and a full Obsidian-style hybrid live preview for list markers and
checkboxes. All additions are opt-in or default-preserving — stored
markdown and existing hosts are unchanged.

### Features

- **GFM task lists (#14):** `- [ ] ` / `- [x] ` render as clickable
  checkboxes (toolbar + markdown action, click-to-toggle) and round-trip
  via a server `apply_task_lists/1` transform + client `<li>` serializer.
  Loose checklists (a blank line between items makes CommonMark wrap each
  item's text in a `<p>`, breaking the checkbox match) are unwrapped back
  to `<li>[ ] x</li>` on both the server and the client, so they no longer
  round-trip as literal `[ ] ` text.
- **GFM callouts (#16):** `> [!NOTE|TIP|IMPORTANT|WARNING|CAUTION]`
  blockquotes render as colored admonition blocks with a derived,
  non-editable title and round-trip via `apply_callouts/1` + a
  `data-callout` serializer.
- **Custom / unknown tag preservation (#3):** a new `preserve_tags` attr
  (default `[]`). Listed tags (e.g. `<Hero/>`, `<CTA>`) are pulled out
  before Earmark, rendered in visual/hybrid as atomic, non-editable chips,
  and restored byte-for-byte; the client serializes the chip's
  `data-leaf-raw` straight back to source, so custom XML round-trips
  exactly. A single preserved tag inserted live via `:insert_markdown`
  becomes a chip on the spot.
- **Host-integration & authoring API (all backward-compatible):**
  `send_update` actions `:insert_markdown`, `:flush`, `:mark_saved`; new
  attrs `toolbar_extra` (+ `{:leaf_toolbar_action}`), `toolbar_layout`,
  `min_height`/`max_height` + `height="auto"`, `maxlength`,
  `smart_typography`, `export`, `protect_navigation`, `save_status`,
  per-instance `gettext_backend`, `class` (now actually applied),
  `emit_events`, `flush_on_blur`. `{:leaf_changed}` gains a `dirty`
  boolean. Lifecycle events (`{:leaf_focus}`, `{:leaf_blur}`,
  `{:leaf_selection_changed}`, `{:leaf_paste_image}`) are gated behind
  `emit_events` (default `false`) so existing hosts can't crash on an
  unhandled message. Authoring: autolink on URL paste, image
  caption/alignment, paste image→upload (with inline fallback) and
  paste-as-plain-text (Ctrl/Cmd+Shift+V), TSV/CSV→table, and code blocks
  with a language tag + copy button (` ```lang ` round-trip).
- **Symbols / date picker (#31)** in the insert menu (symbol grid + insert
  date/time), and **RTL support (#46)** via a new `dir` attr
  (`"ltr"|"rtl"|"auto"`, default `"ltr"`).
- **Spellcheck toggle (#55):** new `spellcheck` attr (default `true`).
- **Obsidian-style hybrid live preview for lists & checkboxes:** a list
  item's `- ` / `N. ` / `- [ ] ` marker now reveals as editable source
  *only while the cursor is on it* — exactly like the inline `**` / `*`
  markers — and shows the bullet / checkbox otherwise, instead of the
  whole row switching to source. The revealed marker is seated in the
  bullet/checkbox gutter so it lines up with sibling items; ArrowLeft from
  the body start steps into the hidden marker; deleting the marker breaks
  the item out to a paragraph immediately; and typing `- ` leaves a
  blinking caret at the end of the new item, ready to type.

### Fixes

- Hybrid: list editing no longer breaks after a markdown↔hybrid round-trip.
  The server's pretty-printed HTML left whitespace-only text nodes between
  block children — a cursor trap that resolved `_getCurrentBlock` to the
  `<ul>` so Enter/Backspace couldn't act on a list item — and loose lists
  wrapped each item in a `<p>` so Enter inserted a nested paragraph instead
  of a new item. Both are now stripped / unwrapped on init and on every
  markdown→hybrid sync.
- Hybrid: leading and repeated spaces typed inside list / checkbox content
  are preserved (pinned as NBSP) instead of collapsing when the line
  re-renders; single inter-word spaces stay regular so wrapping is
  unaffected.
- Task lists: don't destroy the checkbox when the cursor lands on a task
  item (excluded from source-mode swapping); toggle on mousedown so a tap
  reliably checks/unchecks; fix a stranded caret before the checkbox box.
- Custom-tag chips: blocks containing a `.leaf-atomic` chip are excluded
  from source-mode swapping, so clicking on or around a chip no longer
  collapses it to raw `<Hero/>` text that never came back.
- Serialization: list / paragraph spacing keeps a following paragraph from
  folding into the last list item (lists end with a blank line), and
  task-list Enter behavior matches the existing list UX (continue / split /
  exit). Auto-formatting `- ` re-focuses the editor and places the caret at
  the end of the new item.

## 0.2.22

- Hybrid: fix markdown links round-tripping into `[[label](url)](url)` (and compounding further on every edit). The `htmlToMarkdown` serializer's `<a>` case always synthesized `[...](url)` markers — even when the link was in hybrid source mode and already carried its `[` / `](url)` marker spans — doubling them. It now returns the inner text as-is when the `<a>` already has `leaf-source-marker` children (mirroring the inline serializer's existing guard), and only synthesizes markers for a bare `<a>` (rendered/visual mode, Earmark output, or `createLink`). Companion to the 0.2.20 builder-side fix that stopped `****bold****` compounding.

## 0.2.21

- Form integration: add a `sync_input_name` attribute. When set, the editor mirrors its current markdown into a hidden `<input>` (auto-created inside the surrounding `<form>`) on mount and on every visual/markdown/html change, so the editor's value submits as a normal form field without extra wiring. Also adds a `set_content` command (used for programmatic reset) that replaces the visual/markdown/html buffers, clears the drag-handle and source-block state, and re-syncs the hidden input.
- Editor gutter: the visual editor's left padding (the gutter the block drag handle sits in) and the wrapper's positioning context are now emitted inline by the server-rendered `<style>` instead of relying solely on the host app's Tailwind utilities (`p-4 pl-10`, `relative`). Fixes the drag handle ("grabber") overlapping the text when Leaf is embedded in a host whose Tailwind build does not scan the Leaf library files (e.g. inside another component library). No change where those utilities were already generated.

## 0.2.20

- Toolbar: keep overflow icon direction consistent across desktop and mobile layouts. Tool menus use horizontal dots, while mode/options menus use vertical dots.
- Hybrid: toolbar and keyboard formatting now refresh the active source block immediately, preventing duplicated markdown markers such as `****bold****` after applying formatting to a selection.
- Hybrid: Backspace/Delete now removes empty first list items and empty first blockquote lines, matching the existing Enter behavior for empty list/quote exits.

## 0.2.19

- Toolbar: mode switching and fullscreen now live in a right-side compact options menu on constrained layouts, with dropdown behavior that keeps only one toolbar menu open at a time.
- Toolbar: remove formatting and lower-priority tools now move into collapsible menus for cleaner narrow editor layouts.
- Mobile editing: add a dedicated mobile writing toolbar for very narrow editor containers. The mobile toolbar keeps core actions visible (`Bold`, `Italic`, `Link`, `Bullet List`) and moves formatting, insert tools, modes, and fullscreen into compact menus.

## 0.2.18

- Toolbar: narrow editor layouts now use the editor's own container width to compact the toolbar, not the viewport. The toolbar stays stationary and wraps instead of becoming a horizontally scrolling strip.
- Toolbar: mode switching collapses into a compact menu on narrow layouts, and fullscreen is hidden there for now to keep comment-editor toolbars focused.
- Toolbar: advanced list and insert tools progressively move into the inline More menu as space tightens, so the rightmost tools disappear one by one instead of whole sections abruptly wrapping into extra rows.
- Mobile editing: add touch-oriented editor tweaks, spellcheck/autocorrect attributes, and a visual-viewport caret scroll helper for soft keyboards. The selection toolbar implementation is included but remains disabled for now.
- Docs: include `LICENSE` in the generated ExDoc bundle so the README license link resolves.

## 0.2.17

- Hybrid: source-mode markers (`**`, `*`, `~~`, `||`, `` ` ``, `[…](url)`) now appear inside `<li>` body text. `<li>` joins `_isSourceModeBlock` and `_enterSourceMode` builds a `<li data-leaf-source="li">` (keeping the `<ul>` / `<ol>` parent intact); on exit `_buildFormattedFragment` rebuilds the inline body inside a fresh `<li>`. `_scanSource` is skipped for `<li>` source so block-level patterns (`# `, `> `, `1. `) don't mis-retag a list item.
- Hybrid: typing `> ` at the start of a paragraph auto-formats to a `<blockquote><p>…</p></blockquote>`, mirroring the `- ` / `1. ` list path. The marker is stripped from the body; each typed `> ` creates a fresh `<blockquote>` (no merging into the previous one).
- Hybrid: Enter inside a blockquote now mirrors list two-Enter UX. Non-empty line → split in place. Empty line in the middle of a quote → split the `<blockquote>` into two with a `<p>` between (mid-quote exit). Empty trailing line → exits to a `<p>` placed after the quote and drops the empty inner block. The same split-into-two-lists pattern applies to empty `<li>` Enter inside a multi-item list — first list + `<p>` + second list with the trailing items.
- Hybrid: Delete at the end of a source-mode `<li>` or `<p>` inside `<blockquote>` explicitly merges the next sibling of the same kind into the current block. Chrome's default forward-delete didn't always succeed for source-mode blocks (the marker spans and `data-leaf-source` attributes confused its merge path), so the keystroke could appear to do nothing.

## 0.2.16

- Rework hybrid mode around a per-block source/render toggle: the cursor's paragraph (or heading) is swapped for a `<p data-leaf-source="origTag">` carrying its markdown source as literal text; every other block stays rendered. Cursor-leave re-renders the source back to HTML via `_renderBlockFromSource`. Replaces the old whole-paragraph decoration-span approach, which suffered from Chrome caret-affinity issues and "markers stuck to plain text after switching modes" leaks.
- Source-mode inline matches (`**bold**`, `*italic*`, `~~strike~~`, `||spoiler||`, `` `code` ``, `***bold-italic***`) build the real formatted element (`<strong>`, `<em>`, etc.) wrapping `<span class="leaf-source-marker">` opening + body + closing marker. Markers fade in only for the wrapper the cursor is inside (`.leaf-source-active`) and fade out as soon as the cursor leaves, with all ancestor wrappers in the chain decorated together. Arrow-key entry into an inactive nest snaps the caret to just outside the outermost wrapper so the user can step through each marker char with one keypress.
- Add full Obsidian-style link support: `[text](url)` round-trips between `<a href="">text</a>` and faded `[` / `](url)` markers as the cursor moves in and out of the link's range. Works for typed links AND links inserted via the toolbar's Cmd+K (`execCommand("createLink")`) — `_refreshSourceBlock` derives the canonical source via `_serializeBlockInline` rather than `textContent`, so a bare `<a>` is recognized and rebuilt with markers. Click on a link in hybrid mode moves the caret into it for editing (no navigation); the floating-island popover stays visual-mode only.
- Bold-italic (`***body***`) markers are now split across `<strong>` (`**`) and `<em>` (`*`), each with its own marker spans. Fixes a feedback loop where the serializer synthesized extra `*`s around the inner em and the source grew `***body***` → `****body****` → `*****body*****` on every refresh.
- `_serializeBlockInline` preserves NBSPs verbatim (`_scanSource` and `_renderBlockFromSource` normalize them on the boundary instead), so Chrome's trailing-space NBSP doesn't get rewritten into a regular space and visually collapse — fixes the "spaces disappear until you make a link" bug.
- HR navigation: ArrowUp / ArrowDown adjacent to an `<hr>` now reliably swap it for `<p data-leaf-hr-source>---</p>` so the user can edit or delete the rule with the keyboard, not just the mouse. Falls back to a single-line-block-height fast path so the line-position guard doesn't refuse on empty `<p><br></p>` filler blocks.
- Lists: `- foo` / `1. foo` auto-format on the space (single-item `<ul>` / `<ol>` with native bullets / numbers, not faded markers). Enter inside a non-empty `<li>` reliably splits into a fresh sibling `<li>` (Chrome's default fell through to `<p>` after certain editing operations); Enter inside an empty `<li>` exits the list to a `<p>` below. Backspace inside an empty `<li>` consistently merges back into the previous item (no more "delete the new item, Enter to continue, get a `<p>` instead" cycle).
- Backspace at the very start of the editor's only block is swallowed so Chrome can't delete the anchor `<p>` (drag handle disappears, typing lands in a bare text node).
- Heading prefix (`# `, `## `, …) is now emitted exactly once on every refresh (the marker `<span class="leaf-source-marker">` is the single source of truth, no synthesized `_blockSourcePrefix` prepend).
- Footer word / char counter works in hybrid mode — strips marker spans from the count so the number doesn't jitter when the cursor moves in and out of a wrapper.

## 0.2.15

- Add a fullscreen toggle button to the toolbar. Clicking it puts the editor host into real OS-level fullscreen via the browser Fullscreen API (`element.requestFullscreen()`) — browser chrome (tabs, address bar, taskbar) hides and the editor fills the entire screen, the same immersive feel as Fresco's nav button. Escape exits natively (handled by the Fullscreen API, no custom keydown listener). Includes Safari webkit-prefix fallbacks. The hook listens to `fullscreenchange` and reflects browser state into a `data-leaf-fullscreen='true'` attribute on the host; an inline CSS rule keyed on that attribute flexes the inner toolbar/body/footer so the editor body absorbs the screen height instead of staying at its configured `:height`. The button uses heroicons arrows-pointing-out / arrows-pointing-in to signal current state. Sits to the right of the mode switcher in the `:advanced` preset only — `:simple` (comments / lightweight editing) skips it. Works in readonly mode too — fullscreen is a view feature, not an edit feature, so it bypasses the readonly guard. Cleanup detaches the `fullscreenchange` listener from `destroyed()` so it doesn't leak across LiveComponent re-mounts.

## 0.2.14

- Remove the unused `Leaf.Icon` heroicons-wrapper component (`lib/leaf/icon.ex`) and its smoke test. The module was orphan code referenced nowhere in Leaf's own templates, no external consumer, and never exposed through Leaf's public API moduledoc — keeping it was just noise on the public surface. Anyone who wants a heroicons helper has Phoenix's own `<.icon>` pattern, which is two lines to inline.

## 0.2.13

- Add **hybrid mode** — Obsidian-style live preview that renders formatting inline (bold, italic, strike, code, spoiler, headings, horizontal rule, ordered/unordered lists) while keeping the source markers editable. Markers (`**`, `*`, `~~`, `||`, `` ` ``, `# `…`###### `) appear as faded characters when the cursor is inside their wrapper and fade out as soon as the cursor leaves; arrowing into a wrapper from either side reveals them again. Hybrid is now the first tab in the mode switcher.
- Hybrid auto-format as you type: `**word**`, `*word*`, `~~word~~`, `||word||`, `` `word` ``, and `***word***` wrap on the closing delimiter; `# ` through `###### ` retag the current paragraph as a heading and live-retag when the user adds or removes leading `#`s; `---` on its own line becomes a real `<hr>`; `- ` / `* ` / `+ ` becomes a `<ul>`; `1. ` (or any `\d+. `) becomes an `<ol>` (with `start="N"` when N ≠ 1). Consecutive list paragraphs merge into one wrapper rather than producing one wrapper per item.
- Hybrid horizontal rule is cursor-aware: clicking the rule, or arrowing onto it from above / below, swaps it for an editable `<p data-leaf-hr-source>---</p>` so the dashes can be adjusted or deleted; moving the cursor away renders the rule again. Arrow detection uses bounding-rect line measurement so it fires from the first/last visual line of any block (empty, multi-line, or with a trailing `<br>` filler), not just from an empty paragraph.
- Hybrid handles nested formatting (`***bold-italic***`, `~~**within strike**~~`, etc.) by decorating the full chain of ancestors at once, deferring auto-format inside an unclosed outer delimiter, then recursively wrapping the inner pattern when the outer closes. Editing or deleting a delimiter span unwraps the formatting back to plain text.
- Hybrid keeps typing past the closing delimiter working reliably across browsers — the keystroke is intercepted in `keydown` and inserted outside the wrapper as a sibling, even when Chrome's caret affinity would otherwise pull the cursor back inside. Typing inside an already-formatted paragraph now lands at the cursor position instead of being silently redirected to the end of the line.
- After hybrid auto-formats a wrapper, the caret rests *just past* the closing delimiter (`**bold**|`, not `**bold|**`) while still anchored inside the wrapper so the markers stay visible without needing a click. Decoration markers also appear immediately for second / third / nested wrappers in the same paragraph (previously a click-in was needed).
- Stop the hybrid-only `**` / `*` / `~~` / `# ` decoration markers from leaking into pure visual mode: the deferred toolbar refresh and the heading-decoration listener are now mode-gated, and switching from hybrid to visual strips every existing decoration span (and the cursor-anchoring zero-width spaces heading decoration leaves behind) from the contenteditable.
- Replace the visual-mode HR toolbar handler. `document.execCommand("insertHorizontalRule")` produced inconsistent DOM that didn't round-trip through `htmlToMarkdown`, so the rule vanished on the next re-render and never appeared in markdown mode. The handler now builds the `<hr>` and trailing `<p>` manually (same shape hybrid mode uses), and the duplicate `<hr>` CSS that the JS hook was injecting on top of the inline `<style>` rule is gone — the line renders once, vertically centered inside an 18px hover-friendly hit area.
- Center the drag handle against blocks shorter than the handle itself (in particular hybrid-mode `<hr>`), so the grab icon aligns with the rule's line instead of hovering above the block.
- Fix `markdown → hybrid` and `html → hybrid` mode switches losing the latest edits. `_syncModes` only matched `to === "visual"` when copying content out of the markdown / html textareas, so switching to hybrid left the visual contenteditable showing its previous DOM. Both branches now fire for hybrid too (hybrid reuses the same contenteditable as visual).
- Wire hybrid mode into the footer word / char counter. Counts read 0 / 0 in hybrid before because `_updateCounts` had no branch for it; the new branch reads the contenteditable's text after stripping decoration spans and ZWSPs, so the numbers track user-perceived content and don't jitter when the cursor moves in / out of formatted runs.

## 0.2.12

- Add a vertical resize grip to the visual editor's bottom-right corner so users can drag to grow or shrink the editing area, mirroring the native grip the markdown and html textareas already had. Per-mode resize state (each mode keeps its own height — resizing in visual doesn't change markdown's height and vice versa).
- Double-click the resize grip to auto-fit the editor height to its content. Works for visual, markdown, and html modes. The auto-fit clamps to the configured `:height` as a floor — shorter content still respects the minimum.
- Show a small tooltip ("Drag to resize · Double-click to fit content") when the mouse hovers the resize-grip area, so the double-click gesture is discoverable.
- Fix the bold toolbar button lighting up for plain heading text. `document.queryCommandState("bold")` returns true for any text whose computed `font-weight` is bold, and the editor's own CSS sets `font-weight: 700` on `h1`–`h4`, so a heading without an explicit `<b>`/`<strong>` was misreported as bold. The button now probes for an actual `<b>`/`<strong>` ancestor; explicit bold inside a heading still lights up correctly.
- Add inline spoilers (Discord-style `||hidden text||` markdown) with a Spoiler entry in the More-formatting dropdown. Renders as a censored block (dark background, hidden text) anywhere on the page; click anywhere on the page to reveal. Inside the editor itself the spoiler text is always shown (with a subtle background hint) so writers can see what they're typing.
- Quality-of-life cursor escapes for any inline formatting (`<b>`, `<strong>`, `<i>`, `<em>`, `<s>`, `<del>`, `<code>`, `<u>`, `<sub>`, `<sup>`, `<mark>`, `<a>`, and the spoiler span). Pressing Enter inside any of them breaks out into a fresh paragraph instead of carrying the formatting into the new `<p>`. ArrowLeft at the start or ArrowRight at the end exits the wrapper on a single press; if there's no content on the target side, a non-breaking space is inserted so the cursor has a typeable home.
- Preserve the contenteditable's selection when the user miss-clicks anywhere on the editor's chrome (toolbar gaps, dividers, mode tabs, footer, border, background). `mousedown` is intercepted on the editor wrapper and `preventDefault` keeps focus in the contenteditable; clicks still register so buttons and dropdown triggers behave normally. Clicks on form controls and inside the contenteditable itself are unaffected.
- Make the main image toolbar button fall back to the URL dialog when the consumer hasn't configured an `upload_handler`. The wrapper's `data-has-upload` attribute now correctly reflects whether `upload_handler` is set (it previously misreported truthy whenever `:image` was in the toolbar list). Result: with `:image` in the toolbar but no upload handler, clicking the main image button opens the URL dialog directly instead of silently no-opping.
- Stop the LiveView from crashing on `media_ui_opened` / `media_ui_closed` events that the image-URL dialog (and other media popovers) push. Added no-op handlers; the events are kept on the wire so future server-side reactions to media UI being active can hook in without breaking existing consumers.
- Align toolbar icons on a consistent vertical centerline. SVG icons no longer drift from inline-baseline (`svg { display: block }`), text-glyph buttons (B/I/S/H) get a tighter `line-height: 1`, and the dropdown wrappers for heading, more-formatting, table, and more-inserts now use `inline-flex` so their buttons sit at the same height as direct flex-child buttons instead of being pushed up by the wrapper's line-height. Rules ship in the inline `<style>` block emitted server-side so the alignment is correct on first paint, not just after `mounted()` runs.
- Force Shift+Enter to always insert a soft break (`<br>`) inside the current block. Some browsers — notably Chromium contenteditables that have `defaultParagraphSeparator` set to `"p"` — otherwise treat Shift+Enter the same as plain Enter and start a new `<p>`. The editor now intercepts the key and inserts a `<br>` explicitly, so a single Shift+Enter always continues the current paragraph on a new line and any following `<p>` stays separate.
- Preserve `<br>` soft breaks across visual↔markdown↔html round-trips. Earmark's `breaks: true` HTML output puts a literal `\n` after every `<br>` as pretty-print whitespace, which `htmlToMarkdown` was reading and combining with the `<br>`'s own `\n` into `\n\n` — a markdown paragraph break — causing a single paragraph with internal soft breaks to split into multiple paragraphs after a round-trip. The walker now strips leading newlines from text nodes that follow a `<br>`. Same root cause for the cursor-visibility filler `<br>` that the Shift+Enter handler appends at end of block — it's now marked `data-leaf-filler` and skipped by the markdown walker so a Shift+Enter at end of paragraph doesn't get serialized as a paragraph break.

## 0.2.11

- Treat single newlines in markdown as line breaks when rendering to HTML for visual mode (`breaks: true` passed to Earmark). Content like emoji-prefixed lists or any line-by-line text without blank lines now renders line-by-line in visual mode, matching how the markdown source visually appears in markdown mode and how editors like GitHub, Slack, and Notion handle the same input. Round-trips through visual→markdown still preserve the original `\n`-separated source.

## 0.2.10

- Fix the editor expanding horizontally on mount and stealing space from sibling flex items. The outer wrapper and the toolbar now have `min-width: 0` so the editor's intrinsic min-content width can no longer push past its parent's allocated width. Pages with a `flex-[2] / flex-1` split (or similar) no longer redistribute when the editor finishes mounting.

## 0.2.9

- Loading placeholder now picks a random label per page load by default (`loading_preset` defaults to `:random`, drawing from the bundled set of `:unpuzzling`, `:brewing`, `:polishing`, `:composing`, `:crafting`, `:tidying`). Use `loading_preset={:default}` for the plain "Loading…" label, or `loading_text="…"` to fully customize.
- Fix layout jump on loading→ready: the toolbar, mode tabs, border wrapper, and footer now render as a real skeleton during loading, so the page no longer shifts when the editor finishes mounting.
- Pin `data-leaf-mount-state` to `"ready"` in the JS hook's `updated()` callback so a parent re-render can't briefly flicker the editor back through the loading state.

## 0.2.8

- Add a styled loading placeholder shown until the editor JS mounts, replacing the brief flash of unstyled content on cold page loads. Configurable via two new `leaf_editor/1` attrs:
  - `loading_preset` (`:default | :unpuzzling | :brewing | :polishing | :composing | :crafting | :tidying`) — pick a bundled label
  - `loading_text` — fully custom string, wins over the preset

## 0.2.7

- Fix excessive blank lines in markdown output when pressing Enter in visual mode
- Fix mode toggle reverting to visual and in-progress keystrokes being lost while typing in markdown or html mode
- Fix table column widths shifting while typing into cells

## 0.2.6

- Add edit image URL button (pencil icon) to image floating island
- Add simple/advanced toolbar presets for lightweight vs full editing
- Prevent bold toggling inside headings to keep visual-markdown sync
- Fix drag handle jumping to wrong block on large/resized images
- Fix image popover persistence through LiveView re-renders

## 0.2.5

- Add image insert by URL with split button toolbar (upload + by URL options)
- Add inline URL dialog with alt text support for both visual and markdown modes
- Bump sticky toolbar z-index for better stacking with fixed navbars

## 0.2.4

- Remove blue focus outline from contenteditable editor area

## 0.2.3

- Fix footer word/char counts resetting to zero on component re-render

## 0.2.2

- Add `leaf_editor/1` function component wrapper for cleaner `<.leaf_editor />` syntax

## 0.2.1

- Add editor footer with live word and character count

## 0.2.0

- Add drag-and-drop block reordering for images and any block element
- Add drag handles for easier block manipulation with margin hover activation
- Add image resize handles with persistent dimensions through save
- Add table support with insert, add/remove row and column operations
- Add More Inserts dropdown to toolbar for organized insert options
- Add superscript and subscript toolbar buttons
- Add indent/outdent toolbar buttons
- Add emoji picker toolbar button (keeps open for multiple inserts)
- Update toolbar icons to Heroicons
- Fix italic/bold/strikethrough lost on save due to whitespace in markers
- Add sticky toolbar navbar offset detection and morphdom resilience

## 0.1.0

- Initial release
- Dual-mode editor: visual (WYSIWYG) and markdown
- Toolbar with formatting, headings, lists, links, code blocks
- Content syncs between modes via Earmark
- Optional gettext support for i18n
- No npm dependencies — vendored JS bundle
