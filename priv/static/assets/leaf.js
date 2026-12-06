/**
 * Leaf — Dual Mode Content Editor (Visual + Markdown)
 *
 * Standalone vanilla JS. No build step, no npm dependencies.
 * Visual mode uses contenteditable + execCommand.
 * Markdown mode uses a plain textarea with toolbar support.
 * Content syncs between modes via server-side conversion (Earmark) and
 * client-side HTML→Markdown conversion.
 *
 * SETUP: Add the hook to your app.js:
 *
 *   import "../../../deps/leaf/priv/static/assets/leaf.js"
 *
 *   let Hooks = {
 *     Leaf: window.LeafHooks.Leaf,
 *     // ... your other hooks
 *   }
 */
(function () {
  "use strict";

  if (window.LeafEditorLoaded) return;
  window.LeafEditorLoaded = true;

  window.LeafHooks = window.LeafHooks || {};

  // Content-Security-Policy. A page whose `style-src` (or `script-src`)
  // allows only nonced elements drops a <style> or <script> this bundle
  // creates unless it carries the page's nonce. Where it comes from, first
  // match wins:
  //   1. `window.LeafHooks.styleNonce` / `.scriptNonce`, set by the host;
  //   2. for a style: a nonced <style> already on the page (the host's
  //      style nonce, when it issues separate ones);
  //   3. the <script> that loaded this file;
  //   4. any nonced <script>, then any nonced <style>.
  // Read through the `nonce` property: the attribute reads empty once the
  // page is parsed (nonce hiding). No nonce anywhere (a page without such a
  // policy) means nothing is set.
  var LOADER_NONCE = (typeof document !== "undefined" && document.currentScript &&
    document.currentScript.nonce) || "";
  function cspNonce(kind) {
    var cfg = window.LeafHooks || {};
    var own = kind === "script" ? cfg.scriptNonce : cfg.styleNonce;
    if (typeof own === "string" && own) return own;
    if (typeof document === "undefined" || !document.querySelectorAll) return LOADER_NONCE;
    var first = function(selector) {
      var list = document.querySelectorAll(selector);
      for (var i = 0; i < list.length; i++) if (list[i].nonce) return list[i].nonce;
      return "";
    };
    return (kind === "style" && first("style[nonce]")) || LOADER_NONCE ||
      first("script[nonce]") || first("style[nonce]");
  }

  // Version of this bundle. Kept in lockstep with mix.exs's @version by
  // test/js_version_test.exs, and compared against the server-rendered
  // `data-leaf-js-version` on mount — a host that VENDORS this file into
  // its own asset pipeline gets a copy that silently stays behind after
  // `mix deps.update leaf`, and a stale bundle looks exactly like a
  // current one until something it doesn't implement quietly no-ops.
  window.LeafHooks.version = "0.14.2";

  // =========================================================================
  // Reveal hidden spoilers on click (works for any .leaf-spoiler on the page,
  // not just inside an editor — so consumer-rendered output works too).
  // =========================================================================

  document.addEventListener("click", function (e) {
    var node = e.target;
    while (node && node !== document.body) {
      if (
        node.nodeType === 1 &&
        node.classList &&
        node.classList.contains("leaf-spoiler") &&
        !node.classList.contains("leaf-spoiler-revealed")
      ) {
        // Inside the editor, the spoiler is always shown for editing —
        // don't intercept clicks (let the cursor land normally).
        if (node.closest && node.closest("[data-editor-visual]")) return;
        e.preventDefault();
        node.classList.add("leaf-spoiler-revealed");
        return;
      }
      node = node.parentNode;
    }
  });

  // =========================================================================
  // Inject CSS styles for the visual editor
  // =========================================================================

  var EDITOR_CSS = [
    // Placeholder
    // `leaf-empty` is set by `_syncEmptyState`: an empty editor still holds
    // a `<p><br></p>`, which `:empty` never matches.
    ".content-editor-visual:empty::before, .content-editor-visual.leaf-empty::before {",
    "  content: attr(data-placeholder);",
    "  color: color-mix(in oklab, var(--color-base-content, #1f2937) 35%, transparent);",
    "  pointer-events: none;",
    "  position: absolute;",
    "}",
    ".content-editor-visual { position: relative; -webkit-user-select: text; user-select: text; }",

    // Typography
    ".content-editor-visual h1 { font-size: 2em; font-weight: 700; margin: 0.67em 0; line-height: 1.2; }",
    ".content-editor-visual h2 { font-size: 1.5em; font-weight: 600; margin: 0.6em 0; line-height: 1.3; }",
    ".content-editor-visual h3 { font-size: 1.25em; font-weight: 600; margin: 0.5em 0; line-height: 1.4; }",
    ".content-editor-visual h4 { font-size: 1.1em; font-weight: 600; margin: 0.4em 0; line-height: 1.4; }",
    ".content-editor-visual p { margin: 0.5em 0; }",
    ".content-editor-visual p:first-child, .content-editor-visual h1:first-child,",
    "  .content-editor-visual h2:first-child, .content-editor-visual h3:first-child { margin-top: 0; }",

    // Inline
    ".content-editor-visual strong, .content-editor-visual b { font-weight: 700; }",
    ".content-editor-visual em, .content-editor-visual i { font-style: italic; }",
    ".content-editor-visual s, .content-editor-visual del, .content-editor-visual strike { text-decoration: line-through; }",
    ".content-editor-visual u { text-decoration: underline; }",
    ".content-editor-visual code {",
    "  background: var(--color-base-200, #e5e7eb); border-radius: 0.25rem;",
    "  padding: 0.1em 0.35em; font-family: monospace; font-size: 0.9em;",
    "}",

    // Code blocks
    ".content-editor-visual pre {",
    "  background: var(--color-base-200, #e5e7eb); border-radius: 0.5rem;",
    "  padding: 0.75rem 1rem; margin: 0.75em 0; overflow-x: auto;",
    "  font-family: monospace; font-size: 0.875rem; line-height: 1.6;",
    "}",
    ".content-editor-visual pre code { background: none; padding: 0; border-radius: 0; font-size: inherit; }",

    // Blockquote
    ".content-editor-visual blockquote {",
    "  border-left: 3px solid color-mix(in oklab, var(--color-base-content, #1f2937) 25%, transparent);",
    "  padding-left: 1rem; margin: 0.75em 0;",
    "  color: color-mix(in oklab, var(--color-base-content, #1f2937) 70%, transparent);",
    "}",

    // Lists
    ".content-editor-visual ul { list-style-type: disc; padding-left: 1.5rem; margin: 0.5em 0; }",
    ".content-editor-visual ol { list-style-type: decimal; padding-left: 1.5rem; margin: 0.5em 0; }",
    ".content-editor-visual li { margin: 0.2em 0; }",
    ".content-editor-visual li > p { margin: 0; }",

    // Tables
    ".content-editor-visual table { border-collapse: collapse; table-layout: fixed; width: 100%; margin: 0.75em 0; }",
    ".content-editor-visual th, .content-editor-visual td {",
    "  border: 1px solid color-mix(in oklab, var(--color-base-content, #1f2937) 20%, transparent);",
    "  padding: 0.4rem 0.75rem; text-align: left;",
    "  overflow-wrap: anywhere;",
    "}",
    ".content-editor-visual th {",
    "  font-weight: 600;",
    "  background: color-mix(in oklab, var(--color-base-content, #1f2937) 5%, transparent);",
    "}",

    // Links
    ".content-editor-visual a { color: var(--color-primary, #3b82f6); text-decoration: underline; cursor: text; }",
    ".content-editor-visual a:hover { opacity: 0.8; }",

    // Images
    ".content-editor-visual img {",
    "  max-width: 100%; height: auto; border-radius: 0.5rem; margin: 0.75em 0;",
    "  cursor: pointer;",
    "}",
    ".content-editor-visual img.leaf-img-selected {",
    "  outline: 2px solid var(--color-primary, #3b82f6);",
    "  outline-offset: 2px;",
    "}",

    // Atomic preserved blocks (custom/unknown tags).
    //
    // Non-editable, so the underlying XML can't be corrupted in place — the
    // dashed outline is this editor's established "you can't type in here"
    // vocabulary and stays. What changed is the inside: known attributes
    // are typeset by role (title, subtitle, media, call-to-action) in the
    // editor's own prose voice instead of dumped as `title="…"` source.
    // Reading your own document should not mean reading code.
    //
    // Two deliberate restraints. The nameplate sits top-RIGHT, handing the
    // top-left landing spot to the writer's content. And the type scale
    // stays close to prose rather than imitating a real published hero —
    // Leaf has no idea what the host's Hero looks like, and a document with
    // four of them still has to be readable. Monospace survives in exactly
    // two places: the nameplate and the leftover-attribute line, i.e. the
    // machine facts.
    ".content-editor-visual .leaf-atomic {",
    "  user-select: all; cursor: default;",
    "  border-radius: 0.5rem;",
    "  border: 1px dashed color-mix(in oklab, var(--color-base-content, #1f2937) 22%, transparent);",
    "  background: color-mix(in oklab, var(--color-base-content, #1f2937) 3.5%, transparent);",
    "}",
    // Click-selected: the ring says the keyboard now talks to the chip —
    // Backspace deletes it, Enter opens a paragraph after it, arrows
    // step the caret out.
    ".content-editor-visual .leaf-atomic-selected {",
    "  outline: 2px solid var(--color-primary, #3b82f6);",
    "  outline-offset: 2px;",
    "}",

    // Inline: the size of a word, because it interrupts a sentence.
    ".content-editor-visual .leaf-atomic-inline {",
    "  display: inline-flex; align-items: baseline; gap: 0.35em;",
    "  vertical-align: baseline; padding: 0.05em 0.5em; margin: 0 0.05em;",
    "  border-radius: 0.35em;",
    "}",

    ".content-editor-visual .leaf-atomic-block {",
    "  display: block; position: relative; overflow: hidden;",
    "  padding: 0.85rem 1rem 0.9rem; margin: 0.85em 0;",
    "  transition: border-color 120ms ease, background-color 120ms ease;",
    "}",
    ".content-editor-visual .leaf-atomic-block:hover {",
    "  border-color: color-mix(in oklab, var(--color-primary, #3b82f6) 45%, transparent);",
    "  background: color-mix(in oklab, var(--color-primary, #3b82f6) 4%, transparent);",
    "}",

    // Nameplate — the tag's identity, and the only thing here that is a
    // fact about the machine rather than about the content.
    ".content-editor-visual .leaf-atomic-name {",
    "  font: 600 0.68rem/1 ui-monospace, SFMono-Regular, monospace;",
    "  letter-spacing: 0.08em; text-transform: uppercase;",
    "  color: color-mix(in oklab, var(--color-primary, #3b82f6) 75%, var(--color-base-content, #1f2937));",
    "}",
    ".content-editor-visual .leaf-atomic-block .leaf-atomic-name {",
    "  position: absolute; top: 0; right: 0; z-index: 1;",
    "  padding: 0.3rem 0.6rem 0.32rem;",
    "  border-radius: 0 0.5rem 0 0.5rem;",
    "  background: color-mix(in oklab, var(--color-base-100, #fff) 86%, var(--color-primary, #3b82f6));",
    "}",

    // Hover-only affordance: the block is editable, but saying so
    // permanently would be noise on every block in the document.
    ".content-editor-visual .leaf-atomic-hint {",
    "  position: absolute; right: 0.75rem; bottom: 0.5rem;",
    "  font: 400 0.68rem/1 ui-monospace, SFMono-Regular, monospace;",
    "  color: color-mix(in oklab, var(--color-base-content, #1f2937) 45%, transparent);",
    "  opacity: 0; transition: opacity 120ms ease; pointer-events: none;",
    "}",
    ".content-editor-visual .leaf-atomic-block:hover .leaf-atomic-hint { opacity: 1; }",
    "@media (prefers-reduced-motion: reduce) {",
    "  .content-editor-visual .leaf-atomic-block,",
    "  .content-editor-visual .leaf-atomic-hint { transition: none; }",
    "}",

    // Media reads as a banner, not a floating thumbnail: full width,
    // cropped to a calm letterbox so tall and wide art both behave.
    ".content-editor-visual .leaf-atomic-media {",
    "  display: block; width: 100%; height: 7.5rem; object-fit: cover;",
    "  border-radius: 0.3rem; margin: 0 0 0.7rem; cursor: default;",
    "  background: color-mix(in oklab, var(--color-base-content, #1f2937) 6%, transparent);",
    "}",

    ".content-editor-visual .leaf-atomic-preview { display: block; }",
    ".content-editor-visual .leaf-atomic-eyebrow {",
    "  display: block; font-size: 0.72em; font-weight: 600;",
    "  letter-spacing: 0.06em; text-transform: uppercase;",
    "  color: color-mix(in oklab, var(--color-base-content, #1f2937) 55%, transparent);",
    "  margin-bottom: 0.15em;",
    "}",
    ".content-editor-visual .leaf-atomic-title {",
    "  display: block; font-size: 1.15em; font-weight: 650; line-height: 1.25;",
    "}",
    // Reserve room for the nameplate on whatever lands on the first line —
    // which is the title, but only when there is no banner for the plate to
    // sit over instead.
    ".content-editor-visual .leaf-atomic-block:not(.leaf-atomic-has-media)",
    "  .leaf-atomic-preview > :first-child { padding-right: 5.5rem; }",
    ".content-editor-visual .leaf-atomic-subtitle {",
    "  display: block; margin-top: 0.2em; line-height: 1.45;",
    "  color: color-mix(in oklab, var(--color-base-content, #1f2937) 72%, transparent);",
    "}",
    ".content-editor-visual .leaf-atomic-body {",
    "  display: block; margin-top: 0.5em; line-height: 1.5;",
    "}",
    ".content-editor-visual .leaf-atomic-body a {",
    "  text-decoration: underline; text-underline-offset: 0.15em;",
    "  color: var(--color-primary, #3b82f6);",
    "}",
    ".content-editor-visual .leaf-atomic-body img {",
    "  max-height: 6rem; width: auto; margin: 0.4em 0 0; border-radius: 0.25rem;",
    "}",

    // A label with a destination is a button on the published page, so it
    // previews as one — with the destination alongside, since "where does
    // this go" is usually why you looked.
    ".content-editor-visual .leaf-atomic-cta {",
    "  display: inline-flex; align-items: baseline; gap: 0.5em;",
    "  margin-top: 0.65em;",
    "}",
    ".content-editor-visual .leaf-atomic-cta-label {",
    "  display: inline-block; padding: 0.2em 0.7em; border-radius: 999px;",
    "  font-size: 0.85em; font-weight: 600;",
    "  background: color-mix(in oklab, var(--color-primary, #3b82f6) 16%, transparent);",
    "  color: color-mix(in oklab, var(--color-primary, #3b82f6) 90%, var(--color-base-content, #1f2937));",
    "}",
    ".content-editor-visual .leaf-atomic-cta-label::after { content: ' →'; opacity: 0.55; }",
    ".content-editor-visual .leaf-atomic-cta-link {",
    "  font: 400 0.75em ui-monospace, SFMono-Regular, monospace;",
    "  color: color-mix(in oklab, var(--color-base-content, #1f2937) 50%, transparent);",
    "  word-break: break-all;",
    "}",

    // Whatever had no role. Shown as source because for these there is
    // nothing better to say — small and faint so they don't compete.
    ".content-editor-visual .leaf-atomic-rest {",
    "  display: block; margin-top: 0.6em;",
    "  font: 400 0.72em/1.5 ui-monospace, SFMono-Regular, monospace;",
    "  color: color-mix(in oklab, var(--color-base-content, #1f2937) 42%, transparent);",
    "  word-break: break-word;",
    "}",

    // Inline value: whichever single attribute best says which one this is.
    ".content-editor-visual .leaf-atomic-value {",
    "  font-size: 0.9em;",
    "  color: color-mix(in oklab, var(--color-base-content, #1f2937) 70%, transparent);",
    "}",
    // Hashtags. Opt-in — only rendered when the host configured a `#`
    // suggestion trigger, i.e. said that `#` means "tag" here.
    // Wiki links. `data-leaf-wikilink-exists="false"` is set by the host's
    // resolution reply; until an answer arrives a link is styled as ordinary,
    // so a slow round trip does not flash every link as broken.
    ".content-editor-visual .leaf-wikilink {",
    "  color: var(--color-primary, #3b82f6); cursor: pointer;",
    "  text-decoration: underline; text-decoration-style: dotted;",
    "  text-underline-offset: 0.15em;",
    "}",
    ".content-editor-visual .leaf-wikilink[data-leaf-wikilink-exists='false'] {",
    "  color: color-mix(in oklab, var(--color-base-content, #1f2937) 45%, transparent);",
    "  text-decoration-style: dashed;",
    "}",
    // Source-mode chips: the `[[`, target and `|` sit in marker spans that
    // hide while the token is inactive, so the chip shows only its alias.
    // `:not(.leaf-source-active)` rather than a bare hide + reveal pair:
    // the reveal rule lives in the server-emitted stylesheet and this one
    // in the injected sheet, so a specificity tie would resolve by sheet
    // order — fragile. (Lives HERE, not in the server CSS, on purpose:
    // the server-rendered markup must not contain the class name, or every
    // "brackets stay literal" refute in wiki_links_test trips on the
    // stylesheet instead of actual decoration.)
    ".content-editor-visual [data-leaf-source] .leaf-wikilink:not(.leaf-source-active) .leaf-source-marker {",
    "  display: none;",
    "}",
    // Mentions (`mentions` on): `@[type:id|Label]` reads as an "@Label" chip.
    // In source mode the `[type:id|` and `]` sit in marker spans hidden the
    // same way a wiki link's are, until the caret is inside.
    ".content-editor-visual .leaf-mention {",
    "  color: color-mix(in oklab, var(--color-primary, #3b82f6) 85%, var(--color-base-content, #1f2937));",
    "  background: color-mix(in oklab, var(--color-primary, #3b82f6) 12%, transparent);",
    "  border-radius: 0.35em; padding: 0 0.25em; font-weight: 500; white-space: nowrap;",
    "}",
    ".content-editor-visual [data-leaf-source] .leaf-mention:not(.leaf-source-active) .leaf-source-marker {",
    "  display: none;",
    "}",

    // Footnotes and link reference definitions (Leaf #13, #16): source the
    // editor carries verbatim (`data-leaf-md`), shown as small atomic chips.
    ".content-editor-visual .leaf-footnote-ref, .content-editor-visual .leaf-footnote-def {",
    "  color: color-mix(in oklab, var(--color-primary, #3b82f6) 85%, var(--color-base-content, #1f2937));",
    "  background: color-mix(in oklab, var(--color-primary, #3b82f6) 10%, transparent);",
    "  border-radius: 0.3em; padding: 0 0.2em; white-space: nowrap;",
    "}",
    ".content-editor-visual .leaf-footnote-ref { font-size: 0.75em; }",
    ".content-editor-visual .leaf-footnote-def { font-size: 0.85em; font-weight: 500; }",
    ".content-editor-visual .leaf-footnote-def::after { content: ':'; }",
    ".content-editor-visual .leaf-link-def {",
    "  font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.85em;",
    "  opacity: 0.7; overflow-wrap: anywhere;",
    "}",

    ".content-editor-visual .leaf-hashtag {",
    "  font-style: italic; font-weight: 500;",
    "  color: color-mix(in oklab, var(--color-primary, #3b82f6) 85%, var(--color-base-content, #1f2937));",
    "  background: color-mix(in oklab, var(--color-primary, #3b82f6) 10%, transparent);",
    "  border-radius: 0.25em; padding: 0 0.2em; margin: 0 -0.05em;",
    "}",

    // GFM callouts / admonitions
    ".content-editor-visual blockquote.leaf-callout {",
    "  border-left: 4px solid var(--cl, #3b82f6); border-radius: 0.375rem;",
    "  background: color-mix(in oklab, var(--cl, #3b82f6) 8%, transparent);",
    "  padding: 0.5rem 0.85rem; margin: 0.75em 0;",
    "}",
    ".content-editor-visual blockquote.leaf-callout .leaf-callout-title {",
    "  font-weight: 700; font-size: 0.85em; text-transform: uppercase;",
    "  letter-spacing: 0.03em; color: var(--cl, #3b82f6); margin: 0 0 0.25em;",
    "  user-select: none;",
    "}",
    ".content-editor-visual blockquote.leaf-callout-note { --cl: #3b82f6; }",
    ".content-editor-visual blockquote.leaf-callout-tip { --cl: #22c55e; }",
    ".content-editor-visual blockquote.leaf-callout-important { --cl: #a855f7; }",
    ".content-editor-visual blockquote.leaf-callout-warning { --cl: #f59e0b; }",
    ".content-editor-visual blockquote.leaf-callout-caution { --cl: #ef4444; }",

    // GFM task lists
    ".content-editor-visual li.leaf-task { list-style: none; margin-left: -1.25em; }",
    ".content-editor-visual .leaf-task-box {",
    "  display: inline-block; width: 1em; height: 1em; vertical-align: -0.15em;",
    "  margin-right: 0.45em; border: 1.5px solid currentColor; border-radius: 0.25em;",
    "  position: relative; cursor: pointer; opacity: 0.65; box-sizing: border-box;",
    "}",
    // A row wholly inside the selection reveals its source, the way
    // Obsidian does: the bullet / number / checkbox steps aside and the
    // literal "- " / "3. " / "- [x] " appears, painted in the selection
    // colours, so the sweep visibly takes the marker and not just the
    // label. The marker text rides in data-leaf-selmarker, computed by the
    // selection mirror — rebuilding the row into real source text mid-drag
    // would destroy the very selection being made. The clipboard writes the
    // same marker the eye sees, so the appearance keeps the promise.
    ".content-editor-visual li.leaf-row-in-selection:not([data-leaf-source]) {",
    "  list-style: none;",
    "}",
    ".content-editor-visual li.leaf-row-in-selection:not([data-leaf-source]) > .leaf-task-box {",
    "  display: none;",
    "}",
    ".content-editor-visual li.leaf-row-in-selection:not([data-leaf-source])::before {",
    "  content: attr(data-leaf-selmarker);",
    "  white-space: pre;",
    "  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;",
    "  font-size: 0.9em;",
    "  background-color: rgba(59, 130, 246, 0.35);",
    "  background-color: Highlight;",
    "  color: HighlightText;",
    "}",
    ".content-editor-visual li.leaf-task[data-checked='true'] .leaf-task-box {",
    "  background: currentColor; opacity: 0.85;",
    "}",
    ".content-editor-visual li.leaf-task[data-checked='true'] .leaf-task-box::after {",
    "  content: ''; position: absolute; left: 0.28em; top: 0.08em;",
    "  width: 0.28em; height: 0.55em; border: solid var(--color-base-100, #fff);",
    "  border-width: 0 2px 2px 0; transform: rotate(45deg);",
    "}",
    // A completed item reads as done at a glance: muted and struck through,
    // the way Obsidian and every other task list renders one.
    //
    // The line is drawn by the `<li>`, but does NOT cross the checkbox: CSS
    // does not propagate text-decoration into atomic inline-level boxes, and
    // `.leaf-task-box` is `display: inline-block`. Striking the box as well as
    // the label would make the tick unreadable.
    ".content-editor-visual li.leaf-task[data-checked='true'] {",
    "  opacity: 0.65; text-decoration: line-through;",
    "  text-decoration-thickness: from-font;",
    "}",
    // Not while the line is being edited. In hybrid the block under the cursor
    // shows its markdown source — `- [x] label` — and striking through the
    // syntax you are editing makes it hard to read.
    ".content-editor-visual li.leaf-task[data-checked='true'][data-leaf-source] {",
    "  text-decoration: none;",
    "}",

    // Collapsible details / accordion blocks
    ".content-editor-visual details {",
    "  border: 1px solid var(--color-base-300, #d1d5db); border-radius: 0.5rem;",
    "  padding: 0.5rem 0.75rem; margin: 0.75em 0;",
    "}",
    ".content-editor-visual summary {",
    "  cursor: pointer; font-weight: 600; outline: none;",
    "}",

    // Image / figure alignment + captions
    ".content-editor-visual figure { margin: 0.75em 0; }",
    ".content-editor-visual figure img { margin: 0; }",
    ".content-editor-visual figcaption {",
    "  font-size: 0.85em; opacity: 0.7; text-align: center; margin-top: 0.3em;",
    "}",
    ".content-editor-visual img[data-align='center'],",
    ".content-editor-visual figure[data-align='center'] {",
    "  display: block; margin-left: auto; margin-right: auto;",
    "}",
    ".content-editor-visual img[data-align='left'],",
    ".content-editor-visual figure[data-align='left'] {",
    "  float: left; margin-right: 1rem; max-width: 50%;",
    "}",
    ".content-editor-visual img[data-align='right'],",
    ".content-editor-visual figure[data-align='right'] {",
    "  float: right; margin-left: 1rem; max-width: 50%;",
    "}",

    // Image resize handles
    ".leaf-resize-handle {",
    "  position: absolute; width: 10px; height: 10px;",
    "  background: var(--color-base-100, #fff);",
    "  border: 2px solid var(--color-primary, #3b82f6);",
    "  border-radius: 2px; z-index: 51;",
    "}",
    ".leaf-resize-handle--nw { cursor: nw-resize; }",
    ".leaf-resize-handle--ne { cursor: ne-resize; }",
    ".leaf-resize-handle--sw { cursor: sw-resize; }",
    ".leaf-resize-handle--se { cursor: se-resize; }",

    // Drag-and-drop indicator
    ".leaf-drop-indicator {",
    "  position: absolute; left: 0; right: 0; height: 3px;",
    "  background: var(--color-primary, #3b82f6);",
    "  border-radius: 2px; pointer-events: none; z-index: 50;",
    "  transition: top 0.05s ease-out;",
    "}",
    ".leaf-dragging {",
    "  opacity: 0.35 !important;",
    "  outline: 2px dashed var(--color-primary, #3b82f6) !important;",
    "  outline-offset: 2px;",
    "}",

    // Block drag handle
    ".leaf-drag-handle {",
    "  position: absolute; z-index: 52;",
    "  display: flex; align-items: center; justify-content: center;",
    "  width: 28px; height: 28px;",
    "  cursor: grab; border-radius: 6px;",
    "  color: color-mix(in oklab, var(--color-base-content, #1f2937) 30%, transparent);",
    "  background: transparent;",
    "  transition: color 0.1s, background 0.1s;",
    "  user-select: none; -webkit-user-select: none;",
    "}",
    ".leaf-drag-handle:hover {",
    "  color: color-mix(in oklab, var(--color-base-content, #1f2937) 60%, transparent);",
    "  background: color-mix(in oklab, var(--color-base-content, #1f2937) 8%, transparent);",
    "}",
    ".leaf-drag-handle:active { cursor: grabbing; }",
    ".leaf-drag-handle svg { width: 18px; height: 18px; pointer-events: none; }",

    // Selection
    ".content-editor-visual ::selection { background-color: Highlight !important; color: HighlightText !important; }",
    ".content-editor-visual *::selection { background-color: Highlight !important; color: HighlightText !important; }",

    // Link popover — floating island
    ".leaf-link-popover {",
    "  position: absolute; z-index: 50;",
    "  display: flex; align-items: center; gap: 0.5rem;",
    "  background: var(--color-base-200, #e5e7eb); color: var(--color-base-content, #1f2937);",
    "  border: 1px solid var(--color-base-300, #d1d5db);",
    "  border-radius: 9999px; padding: 0.4rem 0.5rem 0.4rem 0.75rem;",
    "  box-shadow: 0 4px 16px rgba(0,0,0,0.12), 0 1px 4px rgba(0,0,0,0.08);",
    "  font-size: 0.8125rem; line-height: 1;",
    "  animation: leaf-popover-in 0.15s ease-out;",
    "  white-space: nowrap;",
    "}",
    "@keyframes leaf-popover-in { from { opacity: 0; transform: translateY(6px) scale(0.97); } to { opacity: 1; transform: translateY(0) scale(1); } }",
    ".leaf-link-popover a {",
    "  color: var(--color-primary, #3b82f6); text-decoration: none; max-width: 220px;",
    "  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer;",
    "}",
    ".leaf-link-popover a:hover { text-decoration: underline; }",
    ".leaf-link-popover .leaf-popover-actions {",
    "  display: flex; align-items: center; gap: 0.125rem;",
    "  background: color-mix(in oklab, var(--color-base-content, #1f2937) 8%, transparent);",
    "  border-radius: 9999px; padding: 0.125rem;",
    "}",
    ".leaf-link-popover button {",
    "  background: none; border: none; cursor: pointer; padding: 0.3rem;",
    "  border-radius: 9999px; color: color-mix(in oklab, var(--color-base-content, #1f2937) 50%, transparent);",
    "  display: flex; align-items: center;",
    "  transition: background 0.1s, color 0.1s;",
    "}",
    ".leaf-link-popover button:hover {",
    "  background: color-mix(in oklab, var(--color-base-content, #1f2937) 12%, transparent);",
    "  color: var(--color-base-content, #1f2937);",
    "}",
    ".leaf-link-popover .leaf-popover-divider {",
    "  width: 1px; height: 0.875rem;",
    "  background: color-mix(in oklab, var(--color-base-content, #1f2937) 15%, transparent);",
    "}",

    // Selection toolbar — floating bubble that appears above a non-
    // collapsed selection on touch devices. Bold / italic / code /
    // link, the four most common inline formats. Hidden by default;
    // positioned via JS, animated on entry.
    "[data-toolbar-layout='floating'] [data-visual-toolbar-buttons] { display: none !important; }",
    // chrome={:minimal}: a bare input, so no block grip either.
    "[data-leaf-chrome='minimal'] [data-drag-handle] { display: none !important; }",
    // Its padding lives here rather than in Tailwind classes, so
    // they don't depend on the host's build scanning leaf's lib/.
    // One line means one line: no paragraph margin above the first block or
    // below the last.
    "[data-leaf-chrome='minimal'] .content-editor-visual > :first-child { margin-top: 0; }",
    "[data-leaf-chrome='minimal'] .content-editor-visual > :last-child { margin-bottom: 0; }",
    "[data-leaf-chrome='minimal'] [data-leaf-body-wrapper] { position: relative; }",
    ".leaf-selection-toolbar {",
    "  position: absolute; z-index: 60;",
    "  display: flex; align-items: center; gap: 0.125rem;",
    "  background: var(--color-base-content, #1f2937); color: var(--color-base-100, #fff);",
    "  border-radius: 9999px; padding: 0.25rem;",
    "  box-shadow: 0 6px 20px rgba(0,0,0,0.18), 0 1px 4px rgba(0,0,0,0.10);",
    "  animation: leaf-popover-in 0.12s ease-out;",
    "  user-select: none; -webkit-user-select: none;",
    "}",
    ".leaf-selection-toolbar button {",
    "  background: none; border: none; cursor: pointer;",
    "  min-width: 36px; min-height: 36px; padding: 0.4rem 0.6rem;",
    "  border-radius: 9999px; color: inherit;",
    "  display: flex; align-items: center; justify-content: center;",
    "  font-size: 0.875rem; font-weight: 600; line-height: 1;",
    "  transition: background 0.1s;",
    "}",
    ".leaf-selection-toolbar button:hover,",
    ".leaf-selection-toolbar button:active {",
    "  background: rgba(255,255,255,0.15);",
    "}",
    ".leaf-selection-toolbar button.is-active {",
    "  background: rgba(255,255,255,0.22);",
    "}",
    ".leaf-selection-toolbar svg {",
    "  width: 1.05rem; height: 1.05rem;",
    "}",

    // Image URL dialog
    ".leaf-image-url-backdrop {",
    "  position: fixed; inset: 0; z-index: 99999;",
    "  background: rgba(0,0,0,0.15);",
    "}",
    ".leaf-image-url-dialog {",
    "  position: fixed; z-index: 100000;",
    "  background: var(--color-base-200, #e5e7eb); color: var(--color-base-content, #1f2937);",
    "  border: 1px solid var(--color-base-300, #d1d5db);",
    "  border-radius: 0.5rem; padding: 0.75rem;",
    "  box-shadow: 0 4px 16px rgba(0,0,0,0.12), 0 1px 4px rgba(0,0,0,0.08);",
    "  font-size: 0.8125rem; line-height: 1;",
    "  animation: leaf-popover-in 0.15s ease-out;",
    "  display: flex; flex-direction: column; gap: 0.5rem;",
    "  width: 300px;",
    "}",
    ".leaf-image-url-dialog input {",
    "  width: 100%; padding: 0.375rem 0.5rem; font-size: 0.8125rem;",
    "  border: 1px solid var(--color-base-300, #d1d5db); border-radius: 0.375rem;",
    "  background: var(--color-base-100, #fff); color: var(--color-base-content, #1f2937);",
    "  outline: none;",
    "}",
    ".leaf-image-url-dialog input:focus {",
    "  border-color: var(--color-primary, #3b82f6);",
    "  box-shadow: 0 0 0 1px var(--color-primary, #3b82f6);",
    "}",
    ".leaf-image-url-dialog label {",
    "  font-size: 0.75rem; font-weight: 500;",
    "  color: color-mix(in oklab, var(--color-base-content, #1f2937) 70%, transparent);",
    "}",
    ".leaf-image-url-dialog .leaf-image-url-actions {",
    "  display: flex; justify-content: flex-end; gap: 0.375rem; margin-top: 0.25rem;",
    "}",
    ".leaf-image-url-dialog .leaf-image-url-actions button {",
    "  padding: 0.375rem 0.75rem; font-size: 0.75rem; font-weight: 500;",
    "  border-radius: 0.375rem; border: none; cursor: pointer;",
    "  transition: background 0.1s, color 0.1s;",
    "}",
    ".leaf-image-url-dialog .leaf-image-url-cancel {",
    "  background: color-mix(in oklab, var(--color-base-content, #1f2937) 10%, transparent);",
    "  color: var(--color-base-content, #1f2937);",
    "}",
    ".leaf-image-url-dialog .leaf-image-url-cancel:hover {",
    "  background: color-mix(in oklab, var(--color-base-content, #1f2937) 18%, transparent);",
    "}",
    ".leaf-image-url-dialog .leaf-image-url-insert {",
    "  background: var(--color-primary, #3b82f6); color: #fff;",
    "}",
    ".leaf-image-url-dialog .leaf-image-url-insert:hover { opacity: 0.9; }",

    // Spoiler (||text||) — censored block; click to reveal. Hidden by default
    // wherever it's rendered (consumer output, preview panes, etc.).
    ".leaf-spoiler {",
    "  background: var(--color-base-content, #1f2937);",
    "  color: transparent;",
    "  border-radius: 3px;",
    "  padding: 0 2px;",
    "  cursor: pointer;",
    "  user-select: none;",
    "  transition: color 0.15s ease, background 0.15s ease;",
    "}",
    ".leaf-spoiler.leaf-spoiler-revealed {",
    "  color: inherit;",
    "  background: color-mix(in oklab, var(--color-base-content, #1f2937) 12%, transparent);",
    "  user-select: text;",
    "}",
    // Inside the editor, spoilers are always shown so the writer can see and
    // edit what they typed. A subtle background hint keeps the spoiler-ness
    // visible at a glance.
    "[data-editor-visual] .leaf-spoiler {",
    "  background: color-mix(in oklab, var(--color-base-content, #1f2937) 12%, transparent);",
    "  color: inherit;",
    "  user-select: text;",
    "  cursor: text;",
    "}",

    // (Toolbar alignment rules live in the server-side inline <style>
    // block — see loading_state_css/1 in lib/leaf.ex — so they apply on
    // first paint, before this CSS is injected by mounted().)

    // Hybrid source mode: the block's markdown source is plain text in
    // which soft line breaks are literal "\n" chars — pre-wrap renders
    // them as real line breaks (a normal <p> collapses them to a single
    // space, which visually destroyed every Shift+Enter break the moment
    // the block entered source mode).
    "[data-leaf-source] { white-space: pre-wrap; }",

    // Sticky toolbar
    "[data-visual-toolbar].leaf-toolbar-sticky {",
    "  position: fixed;",
    "  z-index: 10000;",
    "  box-sizing: border-box;",
    "}",
    // A popup opened from the toolbar (emoji, symbols, a prompt) is placed
    // against it. From the stylesheet and only while the toolbar is in the
    // flow: set inline, `position: relative` outlived the popup and beat
    // the rule above, so a toolbar that had ever shown a picker never
    // stuck again and later pickers opened off screen. A stuck toolbar is
    // `fixed`, which anchors its popups just as well.
    "[data-visual-toolbar].leaf-toolbar-anchor:not(.leaf-toolbar-sticky) { position: relative; }",
    ".leaf-toolbar-placeholder { visibility: hidden; }",
    // Scroll anchoring must never pick these: when the toolbar sticks or
    // unsticks, the browser would move the page to keep them in place, that
    // scroll would re-run the sticky check against the moved layout, and the
    // toolbar would flip back — a flicker that fights the scroll.
    "[data-visual-toolbar], .leaf-toolbar-placeholder { overflow-anchor: none; }",

    // Fullscreen mode — triggered via the browser Fullscreen API (see
    // `_toggleFullscreen` in the hook). The host element fills the screen
    // at OS level; these CSS rules then flex the inner layout (toolbar +
    // body + footer) so the editor body absorbs the new height instead of
    // staying at its configured `:height`. The `data-leaf-fullscreen='true'`
    // attribute is reflected from `fullscreenchange`, so F11/Escape/API
    // exit all keep the inner layout in sync.
    "[data-leaf-fullscreen='true'] {",
    "  position: fixed !important; inset: 0 !important;",
    "  width: 100vw !important; height: 100vh !important;",
    "  z-index: 9999;",
    "  background: var(--color-base-100, #ffffff);",
    "  padding: 0.75rem 1rem;",
    "  display: flex !important; flex-direction: column !important;",
    "  align-items: stretch !important;",
    "  overflow: hidden;",
    "  box-sizing: border-box;",
    "}",
    // Force every direct child to take the full row regardless of any
    // ancestor / Tailwind constraints (`min-w-0`, parent transforms, etc.)
    // that might have collapsed them to min-content width.
    "[data-leaf-fullscreen='true'] > * {",
    "  width: 100% !important;",
    "  max-width: 100% !important;",
    "  box-sizing: border-box;",
    "}",
    // Editor body: ignore the configured `:height` inline style and grow
    // to fill whatever the parent flex column hands it. `flex-basis: 0`
    // (instead of `auto`) starts the item at zero so subsequent
    // `flex-grow: 1` decides its size from the remaining space alone —
    // `auto` basis would re-introduce the inline `height: 480px` and
    // collapse the editor back to its baseline.
    "[data-leaf-fullscreen='true'] [data-editor-visual],",
    "[data-leaf-fullscreen='true'] [data-markdown-wrapper] textarea,",
    "[data-leaf-fullscreen='true'] [data-html-wrapper] textarea {",
    "  flex: 1 1 0 !important;",
    "  height: auto !important;",
    "  min-height: 0 !important;",
    "  resize: none !important;",
    "}",
    // The border-wrapper holds the editor body + footer. Tagged with a
    // data attribute so the selector survives template reshuffles and
    // doesn't break if a 4th top-level child gets added to the host.
    // Drop any `height: …` — flex-basis: 0 + flex-grow: 1 owns sizing
    // here, and an explicit height can fight the basis (especially in
    // Safari) and collapse the row.
    "[data-leaf-fullscreen='true'] [data-leaf-body-wrapper] {",
    "  flex: 1 1 0 !important;",
    "  min-height: 0 !important;",
    "  display: flex !important;",
    "  flex-direction: column !important;",
    "}",
    "[data-leaf-fullscreen='true'] [data-leaf-content] {",
    "  flex: 1 1 0 !important;",
    "  min-height: 0 !important;",
    "  display: flex !important;",
    "  flex-direction: column !important;",
    "}",
    "[data-leaf-fullscreen='true'] [data-visual-wrapper]:not(.hidden),",
    "[data-leaf-fullscreen='true'] [data-markdown-wrapper]:not(.hidden),",
    "[data-leaf-fullscreen='true'] [data-html-wrapper]:not(.hidden) {",
    "  flex: 1 1 0 !important;",
    "  min-height: 0 !important;",
    "  display: flex !important;",
    "  flex-direction: column !important;",
    "}",
    // The toolbar shouldn't grow at all — its content height is the
    // whole height it should ever take in fullscreen. Without this it
    // can absorb leftover space from the flex column instead of the
    // editor body.
    "[data-leaf-fullscreen='true'] [data-visual-toolbar] {",
    "  flex: 0 0 auto !important;",
    "}",

    // Resize-grip tooltip (shown when the mouse is over the bottom-right
    // resize grip; hint that double-click auto-fits height to content).
    ".leaf-grip-tooltip {",
    "  position: fixed; pointer-events: none; z-index: 100000;",
    "  background: rgba(17, 24, 39, 0.92); color: #f9fafb;",
    "  padding: 4px 8px; border-radius: 4px;",
    "  font: 500 11px/1.3 ui-sans-serif, system-ui, -apple-system, sans-serif;",
    "  white-space: nowrap;",
    "  opacity: 0; transform: translateY(2px);",
    "  transition: opacity 0.12s ease-out, transform 0.12s ease-out;",
    "  box-shadow: 0 2px 8px rgba(0,0,0,0.18);",
    "}",
    ".leaf-grip-tooltip.leaf-grip-tooltip-visible {",
    "  opacity: 1; transform: translateY(0);",
    "}",

    // Toolbar dropdown rows. Kept here rather than in Tailwind classes on
    // the markup so they don't depend on the host's build picking up
    // arbitrary variants from leaf's lib/ directory.
    //
    // `nowrap` pairs with the `min-w-max` on the menu: the widest row sizes
    // the menu instead of long labels ("Details / Accordion") wrapping to
    // two lines inside a fixed width.
    "[data-leaf-menu] li > * {",
    "  white-space: nowrap;",
    "  gap: 0.5rem;",
    "}",
    // Touch targets. Desktop keeps the compact rows; a coarse pointer gets
    // rows and toolbar buttons near the 44px guidance.
    "@media (pointer: coarse) {",
    "  [data-leaf-menu] li > * { min-height: 2.75rem; }",
    "  [data-mobile-toolbar] .btn,",
    "  [data-mobile-toolbar] summary.btn {",
    "    min-height: 2.75rem; min-width: 2.75rem;",
    "  }",
    "}",
    // The mobile menus are <details>; remove the default disclosure marker
    // so the summary renders as a plain button.
    // The current entry of a menu (the mode in use, the heading level the
    // caret is in) is marked; a toolbar button's own "on" look does not
    // reach a menu row.
    "[data-leaf-menu] li > .btn-active {",
    "  background-color: color-mix(in oklab, currentColor 14%, transparent);",
    "}",
    "[data-mobile-toolbar] summary { list-style: none; }",
    "[data-mobile-toolbar] summary::-webkit-details-marker { display: none; }",

    // Inline-suggestion popup (#tag / @user / :emoji / …). Portaled to
    // <body> while open, so it can't be clipped by a scrollable panel or
    // covered by a sticky admin header. Colors come from the daisyUI CSS
    // variables the rest of the editor uses, with plain-CSS fallbacks, so
    // it themes and dark-modes with the host without a Tailwind build.
    ".leaf-suggest-popup {",
    "  position: fixed; z-index: 100001;",
    "  min-width: 12rem; max-width: 22rem;",
    "  background: var(--color-base-100, #ffffff);",
    "  color: var(--color-base-content, #1f2937);",
    "  border: 1px solid var(--color-base-300, #d1d5db);",
    "  border-radius: 0.5rem;",
    "  box-shadow: 0 8px 24px rgba(0,0,0,0.16), 0 2px 6px rgba(0,0,0,0.08);",
    "  overflow: hidden;",
    "  font: 400 0.8125rem/1.4 ui-sans-serif, system-ui, -apple-system, sans-serif;",
    "}",
    ".leaf-suggest-list { max-height: 14rem; overflow-y: auto; }",
    ".leaf-suggest-heading {",
    "  padding: 0.3rem 0.6rem; font-size: 0.6875rem; font-weight: 600;",
    "  text-transform: uppercase; letter-spacing: 0.04em;",
    "  opacity: 0.55;",
    "  border-bottom: 1px solid var(--color-base-300, #d1d5db);",
    "}",
    ".leaf-suggest-row {",
    "  display: flex; align-items: center; gap: 0.45rem;",
    "  width: 100%; padding: 0.35rem 0.6rem;",
    "  cursor: pointer; text-align: left;",
    "}",
    ".leaf-suggest-row[aria-selected='true'] {",
    "  background: color-mix(in oklab, var(--color-base-content, #1f2937) 10%, transparent);",
    "}",
    ".leaf-suggest-row .leaf-suggest-text {",
    "  flex: 1 1 auto; min-width: 0;",
    "  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;",
    "}",
    ".leaf-suggest-row .leaf-suggest-sub {",
    "  flex: 0 0 auto; margin-left: 0.5rem;",
    "  font-size: 0.6875rem; opacity: 0.55;",
    "}",
    ".leaf-suggest-row .leaf-suggest-icon {",
    "  flex: 0 0 auto; width: 1em; height: 1em;",
    "  background-color: currentColor; opacity: 0.55;",
    "}",
    // A person's face (or initials) before the label: `avatar` on a result.
    ".leaf-suggest-row .leaf-suggest-avatar {",
    "  flex: 0 0 auto; width: 20px; height: 20px; border-radius: 9999px;",
    "  overflow: hidden; display: inline-flex; align-items: center; justify-content: center;",
    "  font-size: 0.5625rem; font-weight: 600; line-height: 1; letter-spacing: 0.02em;",
    "  background: color-mix(in oklab, var(--color-base-content, #1f2937) 14%, transparent);",
    "}",
    ".leaf-suggest-row .leaf-suggest-avatar img {",
    "  width: 100%; height: 100%; object-fit: cover; display: block;",
    "}",
    ".leaf-suggest-create { border-top: 1px solid var(--color-base-300, #d1d5db); }",
    ".leaf-suggest-note {",
    "  display: flex; align-items: center; gap: 0.4rem;",
    "  padding: 0.4rem 0.6rem; opacity: 0.6; font-size: 0.75rem;",
    "}",
    ".leaf-suggest-spinner {",
    "  width: 0.75rem; height: 0.75rem; border-radius: 50%;",
    "  border: 2px solid currentColor; border-right-color: transparent;",
    "  animation: leaf-suggest-spin 0.6s linear infinite;",
    "}",
    "@keyframes leaf-suggest-spin { to { transform: rotate(360deg); } }",
    ".leaf-suggest-sr {",
    "  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;",
    "  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;",
    "}",
    "@media (prefers-reduced-motion: reduce) {",
    "  .leaf-suggest-spinner { animation-duration: 2s; }",
    "}",
  ].join("\n");

  // Under a strict style policy (the editor got a `style_nonce`) the server
  // renders its few inline styles as `data-leaf-style`, because the policy
  // blocks a `style` attribute; they are applied here through `el.style`,
  // which it allows. An element that already has a `style` attribute is left
  // alone: that is this script having changed it since. A LiveView patch
  // that resets it removes the attribute, and the next call puts the
  // server's value back, as the patch would with a plain `style`.
  function applyDataStyles(root) {
    var list = Array.prototype.slice.call(root.querySelectorAll("[data-leaf-style]"));
    if (root.hasAttribute && root.hasAttribute("data-leaf-style")) list.unshift(root);
    for (var i = 0; i < list.length; i++) {
      if (!list[i].hasAttribute("style")) list[i].style.cssText = list[i].getAttribute("data-leaf-style");
    }
  }

  function injectStyles() {
    if (document.getElementById("leaf-content-editor-css")) return;
    var style = document.createElement("style");
    style.id = "leaf-content-editor-css";
    style.textContent = EDITOR_CSS;
    var nonce = cspNonce("style");
    if (nonce) style.nonce = nonce;
    document.head.appendChild(style);
  }

  // Whether the desktop toolbar does not fit on one row as it is laid out
  // now: the mode switcher or fullscreen toggle sits below the first row, or
  // ANY primary button (host `toolbar_extra` and export tools included) has
  // spilled onto a second one. The hook compacts the toolbar when it does.
  function toolbarWraps(toolbar) {
    var inlineModes = toolbar.querySelector('[data-mode-switcher="inline"]');
    var compactModes = toolbar.querySelector("[data-mode-switcher-compact]");
    var fullscreenSection = toolbar.querySelector('[data-toolbar-section="fullscreen"]');
    if (!inlineModes || !compactModes) return false;

    var rowTop = null;
    var maxTop = null;
    toolbar.querySelectorAll("button, summary").forEach(function (el) {
      // Skip buttons inside the toolbar's dropdown menus — an open menu
      // positions its items below the row and would otherwise read as a
      // wrap. The compact "⋮" counts while it is shown (a hidden one has
      // no offsetParent): it is the button that spills over first.
      var inMenu = el.closest("ul");
      if (
        // A popup open inside the toolbar (a picker's tabs, a prompt's
        // Cancel and Save) hangs below the row and is not part of it.
        el.closest(".leaf-emoji-picker, .leaf-symbol-picker, .leaf-text-prompt") ||
        inlineModes.contains(el) ||
        (fullscreenSection && fullscreenSection.contains(el)) ||
        (inMenu && toolbar.contains(inMenu)) ||
        el.offsetParent === null
      ) {
        return;
      }
      var top = el.getBoundingClientRect().top;
      if (rowTop === null || top < rowTop) rowTop = top;
      if (maxTop === null || top > maxTop) maxTop = top;
    });

    if (rowTop === null) rowTop = toolbar.getBoundingClientRect().top;

    var modeTop = inlineModes.getBoundingClientRect().top;
    var fullscreenTop =
      fullscreenSection && fullscreenSection.offsetParent !== null
        ? fullscreenSection.getBoundingClientRect().top
        : rowTop;

    return (
      modeTop > rowTop + 2 ||
      fullscreenTop > rowTop + 2 ||
      (maxTop !== null && maxTop > rowTop + 2)
    );
  }

  // Compact `toolbar`, moving at least `minLevel` overflow tiers into the
  // tools menu and then one more at a time until the row fits (at most 10).
  // Returns the level.
  function fitCompactToolbar(toolbar, minLevel) {
    toolbar.dataset.compactModes = "true";
    var level = Math.max(0, Math.min(minLevel || 0, 10));
    for (;;) {
      if (level > 0) {
        toolbar.dataset.toolbarOverflowLevel = String(level);
      } else {
        delete toolbar.dataset.toolbarOverflowLevel;
      }
      if (level >= 10 || !toolbarWraps(toolbar)) return level;
      level++;
    }
  }

  // The page as the server sent it, before LiveView connects: the toolbar
  // was the full one — every tool, wrapped over two rows — until the hook
  // mounted and folded it into the compact one, so the page jumped once
  // the editor connected (seconds, on a slow connection). The same decision
  // is made here as soon as this file runs, and again when web fonts and
  // the page have loaded (they change the widths), on every toolbar whose
  // hook has not mounted yet. The hook's own measure takes over from there;
  // on connect it runs before the next paint, so the toolbar keeps its
  // shape.
  function precompactToolbars() {
    var list = document.querySelectorAll("[data-visual-toolbar]");
    if (!list.length) return;
    injectStyles();
    for (var i = 0; i < list.length; i++) {
      var toolbar = list[i];
      if (toolbar.__leafLive) continue;
      // Until it is measured the toolbar is kept to one row (`styles.ex`);
      // it is measured as it lays out, wrapped.
      toolbar.removeAttribute("leaf-toolbar-pending");
      var width = toolbar.getBoundingClientRect().width;
      if (!width) continue;
      delete toolbar.dataset.compactModes;
      delete toolbar.dataset.toolbarOverflowLevel;
      if (width <= 640 || toolbarWraps(toolbar)) fitCompactToolbar(toolbar, 0);
    }
  }

  if (typeof document !== "undefined" && document.addEventListener) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", precompactToolbars);
    } else {
      precompactToolbars();
    }
    if (typeof window !== "undefined" && window.addEventListener) {
      window.addEventListener("load", precompactToolbars);
    }
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
      document.fonts.ready.then(precompactToolbars);
    }
  }

  // =========================================================================
  // The caret across a mode switch
  // =========================================================================
  //
  // The four surfaces hold the same document in three shapes: rendered DOM
  // (visual, hybrid), markdown source and HTML source. A caret is carried from
  // one to the next by the text it sits in. Each shape is reduced to its
  // "units", the characters a reader sees (no whitespace, no markup, entities
  // and escapes decoded), and the units of the source shape are lined up with
  // the plain ones. A position is `{ k, fwd }`: `k` units come before it, and
  // `fwd` says it belongs to the next unit rather than the last one (it sat
  // after whitespace or a block boundary, at the start of a word or a line).

  var CARET_SPACE = /[\s​﻿]/;
  var CARET_BLOCK = /^(P|DIV|H[1-6]|LI|UL|OL|BLOCKQUOTE|PRE|TABLE|TR|TD|TH|HR|BR|DT|DD|FIGURE|FIGCAPTION)$/;
  // How far ahead a source character may be looked for. Markup between two
  // letters is short; a letter the other side lacks is not looked for past
  // this, so it can never pull the alignment far off.
  var CARET_LOOKAHEAD = 64;

  var caretEntityEl = null;
  function caretDecodeEntity(entity) {
    if (!caretEntityEl) caretEntityEl = document.createElement("div");
    caretEntityEl.innerHTML = entity;
    return caretEntityEl.textContent;
  }

  function caretMatchAt(re, text, i) {
    re.lastIndex = i;
    var m = re.exec(text);
    return m ? m[0].length : 0;
  }

  var CARET_ENTITY = /&(?:#[0-9]+|#[xX][0-9A-Fa-f]+|[A-Za-z][A-Za-z0-9]*);/y;

  function caretPushEntity(units, text, i, len) {
    var ch = caretDecodeEntity(text.substr(i, len));
    if (ch.length === 1 && !CARET_SPACE.test(ch)) units.push({ i: i, e: i + len, ch: ch });
  }

  // Markdown source: syntax that never reaches the page is skipped outright
  // (link and image targets, fence lines, inline tags); the markers that are
  // left (`*`, `#`, `-`, …) simply find no partner when lined up.
  function caretMarkdownUnits(md) {
    var units = [];
    var n = md.length;
    var i = 0;
    var lineStart = true;
    var fence = /[ \t]*(?:`{3,}|~{3,})[^\n]*/y;
    var image = /!\[[^\]\n]*\]\([^)\n]*\)/y;
    var target = /\]\([^)\n]*\)/y;
    var autolink = /<[A-Za-z][A-Za-z0-9+.-]*:[^>\s]*>/y;
    var tag = /<!--[\s\S]*?-->|<\/?[A-Za-z][^>\n]*>/y;
    var len;

    while (i < n) {
      var c = md.charAt(i);
      if (c === "\n") {
        i++;
        lineStart = true;
        continue;
      }
      if (lineStart && (len = caretMatchAt(fence, md, i))) {
        i += len;
        continue;
      }
      lineStart = false;
      if (CARET_SPACE.test(c)) {
        i++;
      } else if (c === "\\" && i + 1 < n && /[!-\/:-@\[-`{-~]/.test(md.charAt(i + 1))) {
        units.push({ i: i, e: i + 2, ch: md.charAt(i + 1) });
        i += 2;
      } else if (c === "!" && (len = caretMatchAt(image, md, i))) {
        i += len;
      } else if (c === "]" && (len = caretMatchAt(target, md, i))) {
        i += len;
      } else if (c === "<" && (len = caretMatchAt(autolink, md, i))) {
        for (var a = i + 1; a < i + len - 1; a++) units.push({ i: a, e: a + 1, ch: md.charAt(a) });
        i += len;
      } else if (c === "<" && (len = caretMatchAt(tag, md, i))) {
        i += len;
      } else if (c === "&" && (len = caretMatchAt(CARET_ENTITY, md, i))) {
        caretPushEntity(units, md, i, len);
        i += len;
      } else {
        units.push({ i: i, e: i + 1, ch: c });
        i++;
      }
    }
    return units;
  }

  // HTML source: tags and comments are skipped, entities decoded.
  function caretHtmlUnits(html) {
    var units = [];
    var n = html.length;
    var i = 0;
    var tag = /<!--[\s\S]*?-->|<[A-Za-z\/!?](?:"[^"]*"|'[^']*'|[^'">])*>/y;
    var len;

    while (i < n) {
      var c = html.charAt(i);
      if (CARET_SPACE.test(c)) {
        i++;
      } else if (c === "<" && (len = caretMatchAt(tag, html, i))) {
        i += len;
      } else if (c === "&" && (len = caretMatchAt(CARET_ENTITY, html, i))) {
        caretPushEntity(units, html, i, len);
        i += len;
      } else {
        units.push({ i: i, e: i + 1, ch: c });
        i++;
      }
    }
    return units;
  }

  // Rendered text: marker decorations (hybrid) and atomic chips are not
  // places a caret goes, and are left out.
  var CARET_SKIP_SELECTOR = ".leaf-syntax-decoration, [contenteditable='false']";

  function caretWalker(root, whatToShow) {
    return document.createTreeWalker(root, whatToShow, {
      acceptNode: function (node) {
        if (node.nodeType === 1 && node.matches(CARET_SKIP_SELECTOR)) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
  }

  function caretVisualUnits(root) {
    var units = [];
    var walker = caretWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    var node;
    while ((node = walker.nextNode())) {
      if (node.nodeType !== 3) continue;
      var text = node.nodeValue;
      for (var o = 0; o < text.length; o++) {
        var ch = text.charAt(o);
        if (!CARET_SPACE.test(ch)) units.push({ node: node, o: o, ch: ch });
      }
    }
    return units;
  }

  // The `{ k, fwd }` of the point (`node`, `offset`) in rendered text.
  function caretVisualPos(root, node, offset) {
    var probe = document.createRange();
    probe.setStart(node, offset);
    probe.collapse(true);
    var k = 0;
    var gap = true;
    var walker = caretWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    var cur;

    while ((cur = walker.nextNode())) {
      if (cur !== node && probe.comparePoint(cur, 0) >= 0) break;
      if (cur.nodeType === 1) {
        if (CARET_BLOCK.test(cur.tagName)) gap = true;
        continue;
      }
      var text = cur.nodeValue;
      var end = cur === node ? Math.min(offset, text.length) : text.length;
      for (var j = 0; j < end; j++) {
        if (CARET_SPACE.test(text.charAt(j))) {
          gap = true;
        } else {
          k++;
          gap = false;
        }
      }
      if (cur === node) break;
    }
    return { k: k, fwd: gap };
  }

  // The rendered point for `pos`.
  function caretVisualPoint(root, units, pos) {
    if (pos.fwd && pos.k < units.length) {
      return { node: units[pos.k].node, offset: units[pos.k].o };
    }
    var u = Math.min(pos.k, units.length) - 1;
    if (u >= 0) return { node: units[u].node, offset: units[u].o + 1 };
    var first = root.firstElementChild;
    return { node: first || root, offset: 0 };
  }

  // Lines `rich` (source) units up with `plain` ones: map[r] is the plain
  // index unit r stands for, or -1 for markup.
  function caretAlign(rich, plain) {
    var map = [];
    var r = 0;
    for (var p = 0; p < plain.length && r < rich.length; p++) {
      var limit = Math.min(rich.length, r + CARET_LOOKAHEAD);
      var q = r;
      while (q < limit && rich[q].ch !== plain[p].ch) q++;
      if (q === limit) continue;
      while (r < q) map[r++] = -1;
      map[r++] = p;
    }
    while (r < rich.length) map[r++] = -1;
    return map;
  }

  function caretIdentity(units) {
    var map = [];
    for (var i = 0; i < units.length; i++) map.push(i);
    return map;
  }

  // Source offset `c` → `{ k, fwd }` in the plain units. `gapRe` is what
  // between the last unit and the caret marks it as the next word's.
  function caretTextPos(text, units, map, c, gapRe) {
    var last = -1;
    for (var u = 0; u < units.length && units[u].i < c; u++) {
      if (map[u] >= 0) last = u;
    }
    if (last < 0) return { k: 0, fwd: true };
    var from = Math.min(units[last].e, c);
    return { k: map[last] + 1, fwd: gapRe.test(text.slice(from, c)) };
  }

  // `{ k, fwd }` in the plain units → a source offset.
  function caretTextOffset(units, map, pos) {
    var u;
    if (pos.fwd) {
      for (u = 0; u < units.length; u++) {
        if (map[u] >= pos.k) return units[u].i;
      }
    }
    var best = -1;
    for (u = 0; u < units.length; u++) {
      if (map[u] < 0) continue;
      if (map[u] <= pos.k - 1) best = u;
      else break;
    }
    if (best >= 0) return units[best].e;
    for (u = 0; u < units.length; u++) {
      if (map[u] >= 0) return units[u].i;
    }
    return 0;
  }

  // =========================================================================
  // HTML → Markdown converter (pure DOM walking)
  // =========================================================================

  // Plain text that is markdown with block structure: more than one line,
  // and at least one of them a list item, heading, quote or fence.
  function looksLikeMarkdownBlocks(text) {
    if (!text || text.indexOf("\n") === -1) return false;
    return /^ {0,3}([-*+] |\d{1,9}[.)] |#{1,6} |> ?|```|~~~)/m.test(text) &&
      text.replace(/\r/g, "").trim().split("\n").length > 1;
  }

  function htmlToMarkdown(html) {
    var container = document.createElement("div");
    container.innerHTML = html;
    return keepEmptyLines(tidyLines(nodeToMarkdown(container)));
  }

  // Runs of blank lines are one blank line, and a line does not end in
  // spaces. Neither inside a fenced code block: there the blank lines are
  // the code's own (`a`, three blank lines, `b` came back with one,
  // Leaf #35), and so are its spaces.
  //
  // The spaces: a line break keeps what was typed before it, and markdown
  // does not, so `Hello ` + Shift+Enter was "Hello \n" for its writer and
  // "Hello\n" for everyone who received it, one character apart from then
  // on (Leaf #35).
  // A line that is only a list or quote marker: its space is the marker's.
  var BARE_MARKER_RE = /^[ \t>]*(?:[-*+]|\d+[.)])?(?: \[[ xX]?\])?[ \t]*$/;

  function tidyLines(markdown) {
    if (markdown.indexOf("\n") === -1) return markdown;
    var lines = markdown.split("\n");
    var out = [];
    var fence = null;
    var blanks = 0;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var m = line.match(/^[ \t>]*(`{3,}|~{3,})(.*)$/);
      if (fence) {
        out.push(line);
        if (m && m[1].charAt(0) === fence.charAt(0) && m[1].length >= fence.length && !/\S/.test(m[2])) {
          fence = null;
        }
        blanks = 0;
        continue;
      }
      if (line === "") {
        blanks++;
        if (blanks <= 1) out.push(line);
        continue;
      }
      blanks = 0;
      if (m) fence = m[1];
      else if (i < lines.length - 1 && !BARE_MARKER_RE.test(line)) {
        line = line.replace(/[ \t]+$/, "");
      }
      out.push(line);
    }
    return out.join("\n");
  }

  // An empty line (Enter pressed on an empty line) is part of the document:
  // one more newline than the blank line that separates two paragraphs
  // anyway, for each. `A`, two empty lines, `B` is "A\n\n\n\nB"; one at
  // the end of the document is "A\n\n\n". The server draws them back as
  // empty paragraphs (`Leaf.Markdown.to_html/2`).
  //
  // They used to be dropped: the writer saw a gap that nobody else did and
  // that was gone on the next load (Leaf #18). Empty lines above the first
  // line of the document are still not kept.
  //
  // `convertNode` writes each one as a marker paragraph, so they survive
  // the collapsing of blank lines above; here the markers become newlines.
  var EMPTY_LINE = "\uE002";

  function keepEmptyLines(markdown) {
    if (markdown.indexOf(EMPTY_LINE) === -1) return markdown.trim();

    // The text between markers, each piece a run of ordinary blocks.
    var parts = markdown.split(EMPTY_LINE);
    var out = "";
    var empties = 0;

    for (var i = 0; i < parts.length; i++) {
      if (i > 0) empties++;
      var text = parts[i].replace(/^\n+|\n+$/g, "");
      if (text.trim() === "") continue;
      // Above the first line nothing is kept.
      out = out === "" ? text.replace(/^\s+/, "") : out + "\n\n" + repeatNewline(empties) + text;
      empties = 0;
    }

    if (out === "") return "";
    out = out.replace(/\s+$/, "");
    // Empty lines below the last one.
    return empties ? out + "\n\n" + repeatNewline(empties) : out;
  }

  function repeatNewline(n) {
    var s = "";
    for (var i = 0; i < n; i++) s += "\n";
    return s;
  }

  function nodeToMarkdown(node) {
    var result = "";
    var prevWasBr = false;
    for (var i = 0; i < node.childNodes.length; i++) {
      var child = node.childNodes[i];
      var emit = convertNode(child);

      // Earmark's HTML output (with breaks: true) puts a literal "\n" after
      // every <br> as pretty-print whitespace. Without stripping, the
      // <br>'s "\n" plus the text node's leading "\n" become "\n\n" — a
      // markdown paragraph break — and the round-trip splits a single
      // paragraph into multiple.
      if (prevWasBr && child.nodeType === Node.TEXT_NODE) {
        emit = emit.replace(/^[\n\r\t]+/, "");
      }

      prevWasBr =
        child.nodeType === Node.ELEMENT_NODE &&
        child.tagName &&
        child.tagName.toLowerCase() === "br";

      result += emit;
    }
    return result;
  }

  // True when `node` holds hybrid source-mode marker spans
  // (`<span class="leaf-source-marker">`) as direct children. Such a node's
  // serialized `inner` already contains its own syntax markers (e.g. an
  // `<a>` whose children are `[` / body / `](url)`), so the wrapping cases
  // below must NOT synthesize the markers again — doing so doubles them
  // (`[[label](url)](url)`). Mirrors `_hasMarkerChildren` on the editor.
  function hasSourceMarkerChild(node) {
    if (!node || !node.childNodes) return false;
    for (var i = 0; i < node.childNodes.length; i++) {
      var c = node.childNodes[i];
      if (
        c.nodeType === Node.ELEMENT_NODE &&
        c.classList &&
        c.classList.contains("leaf-source-marker")
      ) {
        return true;
      }
    }
    return false;
  }

  // Move leading/trailing whitespace outside markers so markdown stays valid
  // e.g. <i>works </i> → "*works* " instead of "*works *"
  function wrapInline(text, marker) {
    if (!text) return marker + marker;
    var leading = text.match(/^(\s*)/)[0];
    var trailing = text.match(/(\s*)$/)[0];
    var trimmed = text.substring(leading.length, text.length - trailing.length);
    if (!trimmed) return leading + trailing;
    return leading + marker + trimmed + marker + trailing;
  }

  // A <br> is a line break only when something comes after it. The one that
  // sits at the end of a block is there so the caret has a visible line to
  // rest on, and an empty paragraph is written <p><br></p> — neither is a
  // break in the text, and treating them as one puts stray markers in the
  // markdown.
  function isHardBreak(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) return false;
    if (node.tagName.toLowerCase() !== "br") return false;
    if (node.hasAttribute && node.hasAttribute("data-leaf-filler")) return false;

    var sibling = node.nextSibling;

    while (sibling) {
      var text = sibling.nodeType === Node.TEXT_NODE ? sibling.nodeValue : sibling.textContent;
      if (text && text.replace(/[\s\u200B\uFEFF]/g, "") !== "") return true;
      sibling = sibling.nextSibling;
    }

    return false;
  }

  // A reference-style link (`[text][label]`, `[text][]`, `[label]`) the
  // server drew from a definition (#16) goes back in the form it came in,
  // while it still points where its definition does. `inner` is the link
  // text as markdown. Null for any other link, or one whose href was
  // changed — that one is written inline.
  function refLinkMarkdown(node, inner) {
    var label = node.getAttribute("data-leaf-ref");
    if (label === null) return null;
    if ((node.getAttribute("href") || "") !== (node.getAttribute("data-leaf-ref-href") || "")) {
      return null;
    }
    var form = node.getAttribute("data-leaf-ref-form") || "full";
    var norm = function (t) {
      return String(t).trim().replace(/\s+/g, " ").toLowerCase();
    };
    var sameText = norm(node.textContent) === norm(label);
    if (form === "shortcut" && sameText) return "[" + inner + "]";
    if (form === "collapsed" && sameText) return "[" + inner + "][]";
    return "[" + inner + "][" + label + "]";
  }

  // An image as markdown: `![alt](src)`, or an `<img>` tag when it carries
  // what markdown has no syntax for (a size, an alignment).
  function imageMarkdown(node) {
    var src = node.getAttribute("src") || "";
    var alt = node.getAttribute("alt") || "";
    var w = node.getAttribute("width");
    var h = node.getAttribute("height");
    var imgAlign = node.getAttribute("data-align");
    if (w || h || imgAlign) {
      var tag = '<img src="' + escapeAttr(src) + '" alt="' + escapeAttr(alt) + '"';
      if (w) tag += ' width="' + escapeAttr(w) + '"';
      if (h) tag += ' height="' + escapeAttr(h) + '"';
      if (imgAlign) tag += ' data-align="' + escapeAttr(imgAlign) + '"';
      tag += ' />';
      return tag;
    }
    return "![" + alt.replace(/[\[\]\\]/g, "\\$&") + "](" + linkDestination(src) + ")";
  }

  // Inline HTML that markdown has no syntax for and Leaf writes as tags.
  var INLINE_HTML_TAGS = { sup: true, sub: true, u: true, mark: true, kbd: true };

  function convertNode(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      // Hybrid-mode keystroke redirects insert U+00A0 for trailing spaces
      // (so HTML doesn't collapse them); normalize back to regular spaces
      // when serializing to markdown. Heading-decoration cursor anchoring
      // sometimes leaves U+200B (ZWSP) — strip those too.
      var text = node.textContent.replace(/​/g, "").replace(/\u00a0/g, " ");

      // Markup pretty-printing, not text: MDEx writes "<br />\n" and that
      // newline would otherwise serialize as a second break on the way back.
      if (isHardBreak(node.previousSibling)) text = text.replace(/^\n/, "");

      // Content, not syntax — see "Markdown escaping". Code, a block in
      // source form and the markup Leaf writes itself are left alone.
      if (!inRawContext(node)) {
        text = escapeInlineMarkdown(
          text,
          hasAncestorTag(node, "a"),
          text.indexOf("*") !== -1 && hasLoneAsteriskRun(closestBlock(node))
        );
        if (atLineStart(node)) text = escapeLineStart(text);
      }

      return text;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
      return "";
    }

    // Atomic preserved block (#3): a server-wrapped custom/unknown tag.
    // Emit the verbatim source it carries and ignore the placeholder label.
    if (node.classList && node.classList.contains("leaf-atomic")) {
      return node.getAttribute("data-leaf-raw") || "";
    }

    // A footnote marker or link reference definition (#13, #16): its source,
    // verbatim — escaping it would turn `[^1]` into the text `\[^1]`.
    if (node.hasAttribute && node.hasAttribute("data-leaf-md")) {
      return node.getAttribute("data-leaf-md");
    }

    var tag = node.tagName.toLowerCase();
    var inner = nodeToMarkdown(node);

    switch (tag) {
      case "h1":
        return "\n# " + inner.trim() + "\n\n";
      case "h2":
        return "\n## " + inner.trim() + "\n\n";
      case "h3":
        return "\n### " + inner.trim() + "\n\n";
      case "h4":
        return "\n#### " + inner.trim() + "\n\n";
      case "h5":
        return "\n##### " + inner.trim() + "\n\n";
      case "h6":
        return "\n###### " + inner.trim() + "\n\n";

      case "p":
        // An empty line of the document itself (not one inside a quote, a
        // list item or a cell): see `keepEmptyLines`.
        if (
          inner.replace(/[\s\u200B\uFEFF]/g, "") === "" &&
          node.parentNode && !node.parentNode.parentNode &&
          !node.querySelector("img, video, audio, iframe, hr, input, [contenteditable='false']")
        ) {
          // The line a rule or a table was inserted with, for the caret to
          // go to, is not a line the writer made (Leaf #35).
          var before = node.previousElementSibling;
          if (before && before.hasAttribute("data-leaf-seat")) return "";
          return EMPTY_LINE + "\n\n";
        }
        return inner.trim() + "\n\n";

      case "br":
        // The Shift+Enter handler appends a filler <br> at the end of a
        // block so the cursor has a visible empty line to sit on. That
        // filler is for visual presentation only — emitting "\n" for it
        // would cause "<br><br>" sequences to round-trip as paragraph
        // breaks, splitting a single paragraph into multiple.
        if (node.hasAttribute && node.hasAttribute("data-leaf-filler")) {
          return "";
        }

        // A newline, not a backslash-newline. The host renders with hardbreaks
        // on, so a newline already comes back as a <br> — writing an explicit
        // hard break instead would serialize the same document one character
        // longer than the one the host is holding, and the first keystroke
        // after loading would be refused as an edit to a document nobody has.
        return "\n";

      case "strong":
      case "b":
        // Hybrid source mode: the wrapper already contains its literal
        // `**` markers as `.leaf-source-marker` spans — wrapping again
        // would double them (`****bold****`). Same guard as <a> below.
        if (hasSourceMarkerChild(node)) return inner;
        return wrapInline(inner, "**");

      case "em":
      case "i":
        if (hasSourceMarkerChild(node)) return inner;
        return wrapInline(inner, "*");

      case "s":
      case "del":
      case "strike":
        if (hasSourceMarkerChild(node)) return inner;
        return wrapInline(inner, "~~");

      case "sup":
        // Markdown has no superscript syntax — pass through as inline
        // HTML (Earmark/MDEx keep it) so the formatting survives saves
        // and mode switches.
        //
        // In a hybrid source block the tags are already there as text, in
        // marker spans, like `**` in a `<strong>`.
        if (hasSourceMarkerChild(node)) return inner;
        return "<sup>" + inner + "</sup>";

      case "sub":
        if (hasSourceMarkerChild(node)) return inner;
        return "<sub>" + inner + "</sub>";

      case "u":
        if (hasSourceMarkerChild(node)) return inner;
        return "<u>" + inner + "</u>";

      case "mark":
        if (hasSourceMarkerChild(node)) return inner;
        return "<mark>" + inner + "</mark>";

      case "kbd":
        if (hasSourceMarkerChild(node)) return inner;
        return "<kbd>" + inner + "</kbd>";

      case "code":
        if (
          node.parentElement &&
          node.parentElement.tagName.toLowerCase() === "pre"
        ) {
          return inner;
        }
        if (hasSourceMarkerChild(node)) return inner;
        return codeSpan(inner);

      case "pre":
        var preLang = node.getAttribute("data-language") || "";
        if (!preLang) {
          var preCode = node.querySelector("code");
          if (preCode) {
            var langMatch = preCode.className.match(/language-(\S+)/);
            if (langMatch) preLang = langMatch[1];
          }
        }
        return "\n```" + preLang + "\n" + inner.trim() + "\n```\n\n";

      case "a":
        // Hybrid source-mode <a> already contains its `[` / `](url)` marker
        // spans, so `inner` is the full `[label](url)` — return it as-is.
        // Only a bare <a> (rendered/visual mode, Earmark, createLink) needs
        // the markers synthesized. Without this guard, editing a comment/
        // post round-trips `[label](url)` into `[[label](url)](url)`.
        if (hasSourceMarkerChild(node)) {
          return inner;
        }

        var refMd = refLinkMarkdown(node, inner);
        if (refMd !== null) return refMd;

        var href = node.getAttribute("href") || "";
        return "[" + inner + "](" + linkDestination(href) + ")";

      case "img":
        return imageMarkdown(node);

      case "figure":
        var fimg = node.querySelector("img");
        if (!fimg) return inner;
        var fAlign =
          node.getAttribute("data-align") || fimg.getAttribute("data-align");
        var fcap = node.querySelector("figcaption");
        var capText = fcap ? fcap.textContent : "";
        var out = "\n<figure" + (fAlign ? ' data-align="' + escapeAttr(fAlign) + '"' : "") + ">";
        out += '<img src="' + escapeAttr(fimg.getAttribute("src")) + '"';
        out += ' alt="' + escapeAttr(fimg.getAttribute("alt")) + '"';
        if (fimg.getAttribute("width")) out += ' width="' + escapeAttr(fimg.getAttribute("width")) + '"';
        if (fimg.getAttribute("height")) out += ' height="' + escapeAttr(fimg.getAttribute("height")) + '"';
        out += " />";
        if (capText) out += "<figcaption>" + escapeAttr(capText) + "</figcaption>";
        out += "</figure>\n\n";
        return out;

      case "details":
        // Collapsible block. Markdown has no syntax for it, so emit raw
        // HTML — Earmark passes block-level HTML through on the way back.
        return "\n" + node.outerHTML.replace(/\s*contenteditable="[^"]*"/gi, "") + "\n\n";

      case "blockquote":
        var callout = node.getAttribute("data-callout");
        var bqInner;
        if (callout) {
          // Serialize children except the derived title label, prefix the
          // GFM callout marker.
          var coParts = [];
          for (var coi = 0; coi < node.childNodes.length; coi++) {
            var coChild = node.childNodes[coi];
            if (
              coChild.nodeType === Node.ELEMENT_NODE &&
              coChild.classList &&
              coChild.classList.contains("leaf-callout-title")
            ) {
              continue;
            }
            coParts.push(convertNode(coChild));
          }
          bqInner = "[!" + callout.toUpperCase() + "]\n" + coParts.join("").trim();
        } else {
          bqInner = inner.trim();
        }
        return (
          "\n" +
          bqInner
            .split("\n")
            .map(function (line) {
              return "> " + line;
            })
            .join("\n") +
          "\n\n"
        );

      case "ul":
        // Trailing blank line so a following block (paragraph, another
        // list) is separated — otherwise markdown folds it into the last
        // list item as a lazy-continuation line.
        return "\n" + convertList(node, "ul") + "\n\n";

      case "ol":
        return "\n" + convertList(node, "ol") + "\n\n";

      case "li":
        return inner;

      case "hr":
        return "\n---\n\n";

      case "table":
        return "\n" + convertTable(node) + "\n";

      case "thead":
      case "tbody":
      case "tr":
      case "th":
      case "td":
        return inner;

      case "div":
        return inner + "\n";

      case "span":
        // Hybrid-mode syntax decorations are visual only — never serialize.
        if (
          node.classList &&
          node.classList.contains("leaf-syntax-decoration")
        ) {
          return "";
        }
        // A wiki link displays its ALIAS (`[[Ideas|my notes]]` shows "my
        // notes") or `Target › Heading`, so serializing the span's text —
        // which is what an undecorated span does, and what a hashtag relies on
        // — would write the label back and lose the link. Emit the source it
        // carries instead.
        //
        // In source form the span holds the whole source as text, marker
        // spans included, and that text is the live one: anything typed into
        // an active link since it was built is only there, not in the raw
        // attribute (see `_serializeBlockInline`).
        if (node.classList && node.classList.contains("leaf-wikilink")) {
          if (hasSourceMarkerChild(node)) return inner;
          return node.getAttribute("data-leaf-wikilink-raw") || inner;
        }
        // A mention chip shows "@Label"; its source is the whole token, which
        // must come back byte for byte — no escaping of its `[`, no label for
        // a token. In source form its text is the live source, as above.
        if (node.classList && node.classList.contains("leaf-mention")) {
          if (hasSourceMarkerChild(node)) return inner;
          return node.getAttribute("data-leaf-mention-raw") || inner;
        }
        if (
          node.classList &&
          node.classList.contains("leaf-spoiler")
        ) {
          if (hasSourceMarkerChild(node)) return inner;
          return "||" + inner + "||";
        }
        return inner;

      default:
        return inner;
    }
  }

  // True when `li` carries its own literal list marker ("- ", "N. ",
  // "- [ ] ") as a hybrid source-mode `.leaf-list-marker` span. In that
  // state the marker text is already part of the item's content, so
  // convertList must not synthesize a second one ("2. 2.").
  function hasListMarkerChild(li) {
    if (!li || !li.children) return false;
    for (var i = 0; i < li.children.length; i++) {
      var c = li.children[i];
      if (c.classList && c.classList.contains("leaf-list-marker")) {
        return true;
      }
    }
    return false;
  }

  // Where an `<ol>` starts counting. Authors write lists that begin at 19 —
  // continuing one interrupted by a paragraph, or numbering steps that carry on
  // from an earlier section — and CommonMark preserves that: `19.` renders as
  // `<ol start="19">`. Renumbering from 1 on the way back to markdown silently
  // rewrote the document.
  function listStart(listNode) {
    var raw = listNode.getAttribute && listNode.getAttribute("start");
    var parsed = parseInt(raw, 10);

    return isNaN(parsed) ? 1 : parsed;
  }

  function convertList(listNode, type, indent) {
    indent = indent || "";
    // Nested content must be indented past the parent marker ("- " → 2
    // chars, "1. " → 3) for CommonMark to treat it as nested.
    var childIndent = indent + (type === "ol" ? "   " : "  ");
    var items = [];
    var index = type === "ol" ? listStart(listNode) : 1;
    for (var i = 0; i < listNode.children.length; i++) {
      var child = listNode.children[i];
      var childTag = child.tagName.toLowerCase();

      if (childTag === "ul" || childTag === "ol") {
        // execCommand("indent") nests a list as a SIBLING of the item it
        // came from (invalid HTML, but what Chrome produces). Serialize
        // it as nested under the previous item instead of dropping it.
        items.push(convertList(child, childTag, childIndent));
        continue;
      }

      if (childTag !== "li") {
        // Chrome's editing commands sometimes drop other blocks (e.g. a
        // <p>) directly into a list. Serialize them as continuation
        // content of the previous item rather than silently losing them.
        var stray = convertNode(child).trim();
        if (stray) {
          items.push(childIndent + stray.replace(/\n/g, "\n" + childIndent));
        }
        continue;
      }

      // Pull nested lists out of the item and serialize them indented on
      // their own lines — inlining them into the item's content flattens
      // (and previously lost) the nesting.
      var li = child.cloneNode(true);
      var nestedOut = [];
      var liKids = Array.prototype.slice.call(li.children);
      for (var n = 0; n < liKids.length; n++) {
        var kidTag = liKids[n].tagName ? liKids[n].tagName.toLowerCase() : "";
        if (kidTag === "ul" || kidTag === "ol") {
          nestedOut.push(convertList(liKids[n], kidTag, childIndent));
          li.removeChild(liKids[n]);
        }
      }

      // A second paragraph in the item stays in it only when it is indented
      // past the marker; the blank line itself is left blank.
      var content = nodeToMarkdown(li).trim().replace(/\n(?!\n)/g, "\n" + childIndent);
      var prefix;
      if (hasListMarkerChild(child)) {
        prefix = "";
      } else if (child.classList && child.classList.contains("leaf-task")) {
        var checked = child.getAttribute("data-checked") === "true";
        prefix = "- [" + (checked ? "x" : " ") + "] ";
      } else {
        prefix = type === "ol" ? index + ". " : "- ";
      }
      items.push(indent + prefix + content);
      for (var m = 0; m < nestedOut.length; m++) {
        items.push(nestedOut[m]);
      }
      index++;
    }
    return items.join("\n");
  }

  function convertTable(tableNode) {
    var rows = tableNode.querySelectorAll("tr");
    if (!rows.length) return "";
    var lines = [];
    var aligns = [];
    for (var i = 0; i < rows.length; i++) {
      var cells = rows[i].querySelectorAll("th, td");
      var parts = [];
      for (var j = 0; j < cells.length; j++) {
        // A cell is one line of the table; a line break inside it is
        // written as the tag, which the host renders back into one.
        parts.push(
          nodeToMarkdown(cells[j]).trim().replace(/\n+/g, "<br>").replace(/\|/g, "\\|")
        );
        // Capture per-column alignment from the header row (data-align, or
        // an inline text-align style left by Earmark).
        if (i === 0) {
          var a = cells[j].getAttribute("data-align") || "";
          if (!a) {
            var st = cells[j].getAttribute("style") || "";
            var m = st.match(/text-align:\s*(left|center|right)/);
            if (m) a = m[1];
          }
          // The server's own render (the table extension) marks a column
          // with the `align` attribute.
          if (!a) {
            var at = (cells[j].getAttribute("align") || "").toLowerCase();
            if (at === "left" || at === "center" || at === "right") a = at;
          }
          aligns.push(a);
        }
      }
      lines.push("| " + parts.join(" | ") + " |");
      // Separator row encodes alignment per CommonMark.
      if (i === 0) {
        var sep = [];
        for (var k = 0; k < parts.length; k++) {
          var al = aligns[k];
          if (al === "center") sep.push(":---:");
          else if (al === "left") sep.push(":---");
          else if (al === "right") sep.push("---:");
          else sep.push("---");
        }
        lines.push("| " + sep.join(" | ") + " |");
      }
    }
    var table = lines.join("\n") + "\n";
    // A table nobody has changed is written back the way it was written
    // (the server keeps its source on it): `|---|---|` came back as
    // `| --- | --- |`, so opening a document rewrote every table in it
    // (Leaf #35).
    var written = tableNode.getAttribute("data-leaf-src");
    if (written && tableCanon(written) === table) return written + "\n";
    return table;
  }

  // A table's source in the form `convertTable` writes, to tell whether
  // the two say the same thing. Null when it is not a plain table.
  function tableCanon(source) {
    var rows = source.split("\n");
    if (rows.length < 2) return null;
    var out = [];
    var width = 0;
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i].trim();
      if (row.indexOf("`") !== -1) return null;
      if (row.charAt(0) === "|") row = row.slice(1);
      if (/(^|[^\\])\|$/.test(row)) row = row.slice(0, -1);
      var cells = [];
      var cell = "";
      for (var j = 0; j < row.length; j++) {
        var ch = row.charAt(j);
        if (ch === "\\" && j + 1 < row.length) {
          cell += ch + row.charAt(j + 1);
          j++;
        } else if (ch === "|") {
          cells.push(cell.trim());
          cell = "";
        } else {
          cell += ch;
        }
      }
      cells.push(cell.trim());
      if (i === 0) width = cells.length;
      if (cells.length !== width) return null;
      if (i === 1) {
        for (var k = 0; k < cells.length; k++) {
          var d = cells[k].match(/^(:?)-+(:?)$/);
          if (!d) return null;
          cells[k] = d[1] && d[2] ? ":---:" : d[1] ? ":---" : d[2] ? "---:" : "---";
        }
      }
      out.push("| " + cells.join(" | ") + " |");
    }
    return out.join("\n") + "\n";
  }

  // =========================================================================
  // Clean paste — strips Word/Google Docs junk, keeps structure
  // =========================================================================

  // HTML that is only lines of text: text and <br>, perhaps inside spans that
  // style nothing that matters. Telegram Desktop copies a message that way
  // (`<html><body>line<br>line…</body></html>`), and so do other chat apps.
  // It carries nothing the plain text does not — but taken as HTML, a list or
  // a heading written in it never becomes one: the rich path inserts the text
  // as it is, where the plain path renders markdown blocks. So a paste whose
  // HTML is only this is handled as its plain text.
  var PLAIN_HTML_WRAPPERS = { SPAN: 1, FONT: 1, META: 1, HTML: 1, HEAD: 1, BODY: 1, TITLE: 1, STYLE: 1 };
  var FORMATTING_STYLE = /font-weight\s*:\s*(bold|[6-9]00)|font-style\s*:\s*italic|text-decoration[^;]*(underline|line-through)/i;

  function htmlIsPlainLines(html) {
    if (!html) return false;
    // A <template> parses without running or loading anything.
    var all;
    try {
      var tpl = document.createElement("template");
      tpl.innerHTML = html;
      all = tpl.content.querySelectorAll("*");
    } catch (_) {
      return false;
    }
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.tagName === "BR") continue;
      if (!PLAIN_HTML_WRAPPERS[el.tagName]) return false;
      if (FORMATTING_STYLE.test(el.getAttribute("style") || "")) return false;
    }
    return true;
  }

  // Whitespace as the page it was copied from showed it. A web page's markup
  // is indented and wrapped (`<p>\n      Text…\n    </p>`), and a browser
  // shows none of that: runs of spaces and line breaks are one space, and
  // none at the edges of a block or next to a <br>. The clipboard carries
  // the markup as written, though, and the block the caret is in shows its
  // text as written too (white-space: pre-wrap), so the paste came in with
  // an empty line and an indent in front of each paragraph. Collapsed here
  // the way CSS does it. Left alone: <pre>, and anything whose own style
  // keeps whitespace (Google Docs marks its text `white-space: pre-wrap`).
  var PASTE_COLLAPSE_BLOCK = {
    P: 1, DIV: 1, H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, UL: 1, OL: 1, LI: 1,
    TABLE: 1, THEAD: 1, TBODY: 1, TFOOT: 1, TR: 1, TD: 1, TH: 1, CAPTION: 1,
    BLOCKQUOTE: 1, PRE: 1, HR: 1, DETAILS: 1, SUMMARY: 1, SECTION: 1, ARTICLE: 1,
    HEADER: 1, FOOTER: 1, MAIN: 1, NAV: 1, ASIDE: 1, ADDRESS: 1, FIGURE: 1,
    FIGCAPTION: 1, DL: 1, DT: 1, DD: 1, BODY: 1, HTML: 1
  };
  var PASTE_KEEPS_WHITESPACE = /white-space\s*:\s*(pre|break-spaces)/i;

  function collapsePastedWhitespace(root) {
    // The last text node that ends in a space, while that space may still
    // turn out to be at the end of a line.
    var trailing = null;
    // A space here would be at the start of a line, or right after another.
    var swallow = false;

    function lineEdge() {
      if (trailing) {
        var value = trailing.nodeValue.replace(/ $/, "");
        if (value) trailing.nodeValue = value;
        else if (trailing.parentNode) trailing.parentNode.removeChild(trailing);
      }
      trailing = null;
      swallow = true;
    }

    function content() {
      trailing = null;
      swallow = false;
    }

    function visit(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        var text = node.nodeValue.replace(/[ \t\n\r\f]+/g, " ");
        if (swallow && text.charAt(0) === " ") text = text.slice(1);
        if (!text) {
          node.parentNode.removeChild(node);
          return;
        }
        node.nodeValue = text;
        swallow = text.charAt(text.length - 1) === " ";
        trailing = swallow ? node : null;
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;

      var tag = node.tagName;
      var block = PASTE_COLLAPSE_BLOCK[tag] === 1;

      if (tag === "BR") return lineEdge();
      if (tag === "PRE" || tag === "TEXTAREA" || PASTE_KEEPS_WHITESPACE.test(node.getAttribute("style") || "")) {
        if (block) lineEdge();
        else content();
        if (block) swallow = true;
        return;
      }
      if (tag === "IMG") return content();

      if (block) lineEdge();
      Array.prototype.slice.call(node.childNodes).forEach(visit);
      if (block) lineEdge();
    }

    // The edges of the paste itself are left as they are: a copied " word "
    // keeps its spaces, they may be the ones between it and its neighbours.
    Array.prototype.slice.call(root.childNodes).forEach(visit);
  }

  function cleanPastedHtml(html) {
    var container = document.createElement("div");
    container.innerHTML = html;

    // Before the styles go: they say where whitespace is meant to be kept.
    collapsePastedWhitespace(container);

    // Nothing that runs. Markup copied from a web page can carry event
    // handlers, embeds and javascript: links, and insertHTML would put them
    // to work in this page.
    container
      .querySelectorAll(
        "iframe, object, embed, svg, math, form, button, textarea, select, template, base, frame, frameset, applet, noscript, canvas, audio, video"
      )
      .forEach(function (el) {
        el.remove();
      });

    container.querySelectorAll("*").forEach(function (el) {
      Array.prototype.slice.call(el.attributes).forEach(function (attr) {
        var name = attr.name.toLowerCase();
        if (
          name.indexOf("on") === 0 ||
          name === "srcdoc" ||
          name === "srcset" ||
          name === "formaction"
        ) {
          el.removeAttribute(attr.name);
        } else if (name === "href" || name === "src" || name === "xlink:href") {
          if (!safeUrl(attr.value, el.tagName === "IMG" ? "image" : "link")) {
            el.removeAttribute(attr.name);
          }
        }
      });
    });

    // Chrome ends a copied line with a <br class="Apple-interchange-newline">
    // that stands for the line's own break. Pasted, it is a stray empty line.
    // Removed before the classes below are stripped, which would hide it.
    container
      .querySelectorAll("br.Apple-interchange-newline")
      .forEach(function (el) {
        el.remove();
      });

    // Formatting that is carried in styles, kept as elements before the
    // styles go. Google Docs writes bold as `<span style="font-weight:700">`
    // and wraps the whole copy in `<b style="font-weight:normal">`: with the
    // styles simply removed the bold was lost, and that wrapper became a
    // real <b> around every paragraph, which pasted as a stray `****` line.
    container.querySelectorAll("b[style], strong[style]").forEach(function (el) {
      if (!/font-weight\s*:\s*(normal|400)/i.test(el.getAttribute("style"))) return;
      var parent = el.parentNode;
      while (el.firstChild) parent.insertBefore(el.firstChild, el);
      parent.removeChild(el);
    });

    container.querySelectorAll("span[style], font[style]").forEach(function (el) {
      var style = el.getAttribute("style");
      var tags = [];
      if (/font-weight\s*:\s*(bold|[6-9]00)/i.test(style) && !el.closest("h1, h2, h3, h4, h5, h6, b, strong")) {
        tags.push("b");
      }
      if (/font-style\s*:\s*italic/i.test(style) && !el.closest("i, em")) tags.push("i");
      if (/text-decoration[^;]*line-through/i.test(style) && !el.closest("s, del, strike")) tags.push("del");
      if (!tags.length || !/\S/.test(el.textContent)) return;
      tags.forEach(function (tag) {
        var wrap = document.createElement(tag);
        while (el.firstChild) wrap.appendChild(el.firstChild);
        el.appendChild(wrap);
      });
    });

    container.querySelectorAll("[style]").forEach(function (el) {
      el.removeAttribute("style");
    });

    container.querySelectorAll("[class]").forEach(function (el) {
      el.removeAttribute("class");
    });

    container.querySelectorAll("span").forEach(function (span) {
      var parent = span.parentNode;
      while (span.firstChild) {
        parent.insertBefore(span.firstChild, span);
      }
      parent.removeChild(span);
    });

    container
      .querySelectorAll("meta, style, link, script, title, xml")
      .forEach(function (el) {
        el.remove();
      });

    container.querySelectorAll("[id]").forEach(function (el) {
      el.removeAttribute("id");
    });

    return container.innerHTML;
  }

  // Pasted lines go in at the caret, like typed ones. Copy a line (or several)
  // and the clipboard holds `<p>text</p>` blocks; handed to insertHTML whole,
  // the browser decides how they merge with the paragraph the caret is in,
  // and it decides differently per browser, per block type and per trailing
  // empty paragraph: a new paragraph on every paste, a stray <br>, an empty
  // line left behind. When the payload is nothing but plain paragraphs (<p>
  // or <div>, no block inside), `pastedLines` returns each one's content and
  // `_insertPastedLines` types them in: the first at the caret, then one
  // paragraph break per further line, so `[text][empty]` is "text" plus the
  // Enter that was copied with it and nothing else. Anything with more
  // structure — a heading, a list, a table — returns null and is inserted as
  // one piece.
  var PASTE_BLOCK_SELECTOR =
    "p, div, h1, h2, h3, h4, h5, h6, ul, ol, li, table, blockquote, pre, hr, details";

  function pastedLines(container) {
    var nodes = Array.prototype.filter.call(container.childNodes, function (n) {
      return !(n.nodeType === Node.TEXT_NODE && !/\S/.test(n.textContent));
    });
    if (!nodes.length) return null;

    var lines = [];
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.nodeType !== Node.ELEMENT_NODE) return null;
      if (n.tagName !== "P" && n.tagName !== "DIV") return null;
      if (n.querySelector(PASTE_BLOCK_SELECTOR)) return null;

      var empty = !/\S/.test(n.textContent) && !n.querySelector("img");
      lines.push(empty ? "" : n.innerHTML);
    }
    return lines;
  }

  // =========================================================================
  // Markdown textarea helpers
  // =========================================================================

  // Replace [start, end) in a textarea WITHOUT destroying the browser's
  // native undo stack.
  //
  // Assigning `textarea.value` (what every helper below used to do) clears
  // the undo history wholesale: after a programmatic write, Ctrl/Cmd+Z
  // restores neither the programmatic edit nor the typing that preceded it.
  // For a toolbar that is fine-ish; for suggestion accepts it is not —
  // using the feature once would silently disable undo for the rest of the
  // session.
  //
  // `document.execCommand("insertText")` inserts at the current selection
  // and pushes a proper undo entry, so the whole stack survives. It is
  // formally deprecated but remains the only cross-browser way to make an
  // undoable programmatic edit to a <textarea> (the InputEvent /
  // beforeinput path has no "apply this edit for me" counterpart). Every
  // engine we target still implements it; when it is missing or refuses
  // (returns false / throws) we fall back to the old value assignment plus
  // a synthetic `input` event, so callers keep working — just without undo.
  function replaceRange(textarea, start, end, text, selStart, selEnd) {
    textarea.focus();
    textarea.setSelectionRange(start, end);

    var ok = false;
    try {
      if (text === "") {
        // insertText with an empty string is a no-op in some engines, so an
        // empty replacement has to go through the delete command instead.
        ok = end > start ? document.execCommand("delete", false, null) : true;
      } else {
        ok = document.execCommand("insertText", false, text);
      }
    } catch (e) {
      ok = false;
    }

    if (!ok) {
      var v = textarea.value;
      textarea.value = v.substring(0, start) + text + v.substring(end);
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    }

    if (selStart != null) {
      textarea.setSelectionRange(selStart, selEnd == null ? selStart : selEnd);
    }
  }

  function markdownFormat(textarea, before, after, pushFn) {
    var start = textarea.selectionStart;
    var end = textarea.selectionEnd;
    var selected = textarea.value.substring(start, end);

    replaceRange(
      textarea,
      start,
      end,
      before + selected + after,
      start + before.length,
      end + before.length
    );
    if (pushFn) pushFn(textarea.value);
  }

  function markdownLinePrefix(textarea, prefix, pushFn) {
    var start = textarea.selectionStart;
    var text = textarea.value;

    // Find start of current line
    var lineStart = text.lastIndexOf("\n", start - 1) + 1;
    var lineEnd = text.indexOf("\n", start);
    if (lineEnd === -1) lineEnd = text.length;

    var line = text.substring(lineStart, lineEnd);

    // Toggle: if line already starts with prefix, remove it
    if (line.startsWith(prefix)) {
      replaceRange(
        textarea,
        lineStart,
        lineEnd,
        line.substring(prefix.length),
        start - prefix.length
      );
    } else {
      // Remove existing heading prefixes before adding new one
      var cleaned = line.replace(/^#{1,6}\s|^[-*+]\s|^\d+\.\s|^>\s/, "");
      var offset = prefix.length + cleaned.length - line.length;
      replaceRange(textarea, lineStart, lineEnd, prefix + cleaned, start + offset);
    }

    if (pushFn) pushFn(textarea.value);
  }

  function markdownIndent(textarea, direction, pushFn) {
    var start = textarea.selectionStart;
    var end = textarea.selectionEnd;
    var text = textarea.value;

    // Find all lines in selection (or current line if no selection)
    var lineStart = text.lastIndexOf("\n", start - 1) + 1;
    var lineEnd = text.indexOf("\n", end);
    if (lineEnd === -1) lineEnd = text.length;

    var block = text.substring(lineStart, lineEnd);
    var lines = block.split("\n");
    var indent = "  ";
    var delta = 0;
    var firstDelta = 0;

    var result = lines.map(function (line, i) {
      if (direction === "indent") {
        if (i === 0) firstDelta = indent.length;
        delta += indent.length;
        return indent + line;
      } else {
        if (line.startsWith(indent)) {
          if (i === 0) firstDelta = -indent.length;
          delta -= indent.length;
          return line.substring(indent.length);
        } else if (line.startsWith(" ")) {
          if (i === 0) firstDelta = -1;
          delta -= 1;
          return line.substring(1);
        }
        return line;
      }
    });

    replaceRange(
      textarea,
      lineStart,
      lineEnd,
      result.join("\n"),
      Math.max(lineStart, start + firstDelta),
      end + delta
    );
    if (pushFn) pushFn(textarea.value);
  }

  // `url` is supplied by the caller (the hook opens its own inline prompt
  // dialog) — window.prompt blocked the whole page here.
  function markdownLink(textarea, pushFn, url) {
    if (url == null || url === "") return;
    var start = textarea.selectionStart;
    var end = textarea.selectionEnd;
    var text = textarea.value;
    var selected = text.substring(start, end);

    var linkText = selected || "link text";
    var md = "[" + linkText + "](" + url + ")";

    replaceRange(textarea, start, end, md, start + 1, start + 1 + linkText.length);
    if (pushFn) pushFn(textarea.value);
  }

  function markdownInsert(textarea, snippet, pushFn) {
    var start = textarea.selectionStart;

    replaceRange(textarea, start, start, snippet, start + snippet.length);
    if (pushFn) pushFn(textarea.value);
  }

  // =========================================================================
  // Inline suggestions — trigger detection
  // =========================================================================
  //
  // The editor knows nothing about tags, users or components: it detects a
  // configured trigger character, asks the host what matches, renders the
  // list, and inserts the pick. Everything below is trigger-agnostic; the
  // rules come from the `suggestions` configs the server rendered as
  // `[data-leaf-suggest]` nodes.

  // Compile a character-class source (`[\p{L}\p{N}_-]`) into an anchored
  // single-char matcher. Unicode property escapes need the `u` flag; engines
  // without it fall back to a non-unicode compile, and a config that is not a
  // valid pattern at all is treated as "no constraint" rather than crashing
  // the hook.
  function suggestCharClass(source) {
    if (!source) return null;
    try {
      return new RegExp("^" + source + "$", "u");
    } catch (e) {
      try {
        return new RegExp("^" + source + "$");
      } catch (e2) {
        return null;
      }
    }
  }

  function parseSuggestConfig(el) {
    var trigger = el.dataset.trigger || "";
    if (!trigger) return null;
    var suffix = el.dataset.insertSuffix;
    return {
      trigger: trigger,
      boundary: el.dataset.boundary || "word_start",
      token: suggestCharClass(el.dataset.token || "[\\p{L}\\p{N}_-]"),
      firstChar: suggestCharClass(el.dataset.firstChar || ""),
      minChars: parseInt(el.dataset.minChars || "0", 10) || 0,
      maxLength: parseInt(el.dataset.maxLength || "0", 10) || 0,
      debounce: parseInt(el.dataset.debounce || "150", 10) || 0,
      maxResults: parseInt(el.dataset.maxResults || "10", 10) || 10,
      allowCreate: el.dataset.allowCreate === "true",
      // `#tag` keeps its trigger; a `/` command menu consumes it, so `/im`
      // becomes `<Image />` rather than `/<Image />`.
      keepTrigger: el.dataset.keepTrigger !== "false",
      insertSuffix: suffix == null ? " " : suffix,
      label: el.dataset.label || "",
      exclude: (el.dataset.exclude || "").split(",").filter(Boolean),
    };
  }

  // Is the character before the trigger an acceptable opening boundary?
  // `index === 0` counts as a boundary everywhere EXCEPT `not_line_start`:
  // in a textarea it means the very start of the content, and in the
  // contenteditable it means the start of a text node (i.e. right after a
  // block or inline element boundary).
  //
  // `not_line_start` exists for `#`, where the first column is already
  // spoken for: `# ` opens a heading and `#tag` mid-line opens the popup.
  // Excluding column zero leaves no keystroke where both are live.
  function suggestBoundaryOk(boundary, index, prevChar) {
    if (boundary === "not_line_start") {
      if (index === 0) return false;
      return prevChar !== "\n" && /[\s(]/.test(prevChar);
    }
    if (index === 0) return true;
    if (boundary === "any") return true;
    if (boundary === "line_start") return prevChar === "\n";
    return /[\s(]/.test(prevChar);
  }

  function suggestTokenOk(cfg, token) {
    if (cfg.firstChar && token.length > 0 && !cfg.firstChar.test(token.charAt(0))) {
      return false;
    }
    if (!cfg.token) return true;
    for (var i = 0; i < token.length; i++) {
      if (!cfg.token.test(token.charAt(i))) return false;
    }
    return true;
  }

  // Nearest ancestor matching `selector`, searched only up to (and not past)
  // the editor root — `Element.closest` would happily escape into the host page.
  function suggestClosestWithin(node, root, selector) {
    var el = node && node.nodeType === Node.TEXT_NODE ? node.parentNode : node;
    while (el && el !== root) {
      if (el.nodeType === Node.ELEMENT_NODE && el.matches(selector)) return el;
      el = el.parentNode;
    }
    return null;
  }

  // =========================================================================
  // Text helpers shared by the serializer and the hook
  // =========================================================================

  function escapeAttr(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // A URL fit for an href or a src. Relative paths, fragments, http(s),
  // mailto and tel pass; an image may also be a data: URL holding a raster
  // picture (a pasted screenshot with no upload handler is one). Anything
  // else — javascript:, vbscript:, a data: page or SVG — is null and the
  // caller leaves it out.
  function safeUrl(url, kind) {
    if (typeof url !== "string") return null;
    var trimmed = url.trim();
    if (trimmed === "") return null;
    // Browsers drop tabs, newlines and other control characters from a URL
    // before reading its scheme, so `java\tscript:` is javascript: to them.
    var bare = trimmed.replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
    var scheme = bare.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
    if (!scheme) return trimmed;
    var name = scheme[1].toLowerCase();
    if (name === "http" || name === "https" || name === "mailto" || name === "tel") {
      return trimmed;
    }
    if (
      kind === "image" &&
      name === "data" &&
      /^data:image\/(png|jpe?g|gif|webp|avif|bmp)[;,]/i.test(bare)
    ) {
      return trimmed;
    }
    return null;
  }

  function isHighSurrogate(unit) {
    return unit >= 0xd800 && unit <= 0xdbff;
  }

  function isLowSurrogate(unit) {
    return unit >= 0xdc00 && unit <= 0xdfff;
  }

  // Code units in the character that ends at, or starts at, `offset`: two
  // for an emoji or anything else outside the BMP, which a DOM string holds
  // as a surrogate pair, one otherwise. Removing one unit of a pair leaves
  // half a character that JSON cannot carry and the server refuses.
  function unitsBefore(text, offset) {
    return offset >= 2 &&
      isLowSurrogate(text.charCodeAt(offset - 1)) &&
      isHighSurrogate(text.charCodeAt(offset - 2))
      ? 2
      : 1;
  }

  function unitsAt(text, offset) {
    return offset + 1 < text.length &&
      isHighSurrogate(text.charCodeAt(offset)) &&
      isLowSurrogate(text.charCodeAt(offset + 1))
      ? 2
      : 1;
  }

  // ---- Translations ----------------------------------------------------------
  //
  // The strings leaf.js draws itself (dialogs, popovers, the block menu) come
  // translated from the server as `data-leaf-i18n`, keyed by their English,
  // which is also what is shown without a translation. Page-wide rather than
  // per editor: the last editor mounted wins, which only matters on a page
  // mixing editors in different languages.

  var TRANSLATIONS = {};

  function tr(text, vars) {
    var out = Object.prototype.hasOwnProperty.call(TRANSLATIONS, text)
      ? TRANSLATIONS[text]
      : text;
    if (vars) {
      // `{name}`, not gettext's `%{name}`: the server would try to fill
      // that in itself, and log every string it could not.
      out = out.replace(/\{(\w+)\}/g, function (whole, key) {
        return vars[key] != null ? String(vars[key]) : whole;
      });
    }
    return out;
  }

  // A count with its noun. English picks singular or plural; a translation
  // gets both keys and words them so the number does not need a plural form
  // ("Слов: 3"), since the strings here carry no plural rules.
  function countLabel(count, one, many) {
    return tr(count === 1 ? one : many, { count: count });
  }

  function loadTranslations(json) {
    if (!json) return;
    try {
      var parsed = JSON.parse(json);
      if (parsed && typeof parsed === "object") {
        for (var key in parsed) {
          if (typeof parsed[key] === "string") TRANSLATIONS[key] = parsed[key];
        }
      }
    } catch (e) {
      // A malformed attribute leaves the English in place.
    }
  }

  // ---- Markdown escaping ----------------------------------------------------
  //
  // Text in a rendered block is content, not syntax: a writer who typed
  // `price *is* 5` meant the asterisks. Written back as they are, the host
  // reads them as emphasis on the next load, and `# todo` at the start of a
  // line becomes a heading. The serializers escape what markdown would read
  // as syntax, and the hybrid renderer hides the backslashes again — as a
  // faded marker in source form, not at all in rendered form — so what is
  // shown stays what was typed.

  var ASCII_PUNCT = "[!-\\/:-@\\[-`{-~]";
  var ESCAPE_RE = new RegExp("\\\\(" + ASCII_PUNCT + ")", "g");
  var BACKSLASH_BEFORE_PUNCT_RE = new RegExp("\\\\(?=" + ASCII_PUNCT + ")", "g");
  var WORD_CHAR = /[A-Za-z0-9]/;

  // A lone run of asterisks is not syntax. Emphasis takes two runs, one to
  // open and one to close, so `**test` with nothing else on the line reads
  // as those characters however it is written, and escaping it only gets in
  // the writer's way: the line came back as `\*\*test`, and the `**` typed
  // after it later closed nothing. The run is left as typed when it is the
  // only one in its block and the block has no emphasis of its own. Not
  // when it would start a list item (`* x`) or stand as a rule (`***`).
  function hasLoneAsteriskRun(block) {
    if (!block || block.nodeType !== Node.ELEMENT_NODE) return false;
    var text = block.textContent;
    var runs = text.match(/\*+/g);
    if (!runs || runs.length !== 1) return false;
    if (block.querySelector("em, strong, b, i, code, pre")) return false;
    if (/(^|\n)[ \t\u00a0]*\*([ \t\u00a0]|\n|$)/.test(text)) return false;
    if (/(^|\n)[ \t\u00a0]*\*{3,}[ \t\u00a0]*(\n|$)/.test(text)) return false;
    return true;
  }

  function closestBlock(node) {
    var el = node.parentNode;
    while (el && el.nodeType === Node.ELEMENT_NODE) {
      if (BLOCK_LEVEL_RE.test(el.tagName.toLowerCase())) return el;
      el = el.parentNode;
    }
    return null;
  }

  function escapeInlineMarkdown(text, inLink, keepAsterisks) {
    if (!text) return text;
    var out = text
      .replace(BACKSLASH_BEFORE_PUNCT_RE, "\\\\")
      .replace(/`/g, "\\`")
      .replace(/\*/g, keepAsterisks ? "*" : "\\*")
      .replace(/~~/g, "\\~\\~")
      .replace(/\[/g, "\\[")
      .replace(/<(?=[A-Za-z\/!?])/g, "\\<")
      .replace(/&(?=#?[A-Za-z0-9]+;)/g, "\\&")
      // An underscore inside a word (snake_case) is not emphasis; one at a
      // word boundary can be.
      .replace(/_+/g, function (run, index, whole) {
        var before = index > 0 ? whole.charAt(index - 1) : "";
        var after = whole.charAt(index + run.length);
        if (before && after && WORD_CHAR.test(before) && WORD_CHAR.test(after)) return run;
        return run.replace(/_/g, "\\_");
      });
    if (inLink) out = out.replace(/\]/g, "\\]");
    return out;
  }

  // Where `offset` into `text` lands in `escaped`, the same text after
  // `escapeInlineMarkdown` / `escapeLineStart`. Both only insert backslashes,
  // so walking the two together and skipping what was inserted maps it
  // exactly; the caret lands before an inserted backslash, i.e. before the
  // escaped character it belongs to.
  function escapedOffset(text, escaped, offset) {
    var i = 0;
    for (var j = 0; j < offset && j < text.length; j++) {
      while (i < escaped.length && escaped.charAt(i) !== text.charAt(j)) i++;
      i++;
    }
    return Math.min(i, escaped.length);
  }

  // What starts a block when it starts a line: a heading, a quote, a list
  // item, a thematic break, a setext underline. Applied after the inline
  // pass, which has already dealt with `*`, `_` and backticks.
  function escapeLineStart(text) {
    return text
      .replace(/^([ \t]*)(#{1,6})(?=[ \t]|$)/, "$1\\$2")
      .replace(/^([ \t]*)>/, "$1\\>")
      .replace(/^([ \t]*)([-+])(?=[ \t]|$)/, "$1\\$2")
      .replace(/^([ \t]*)(\d{1,9})([.)])(?=[ \t]|$)/, "$1$2\\$3")
      .replace(/^([ \t]*)(-(?:[ \t]*-){2,})[ \t]*$/, "$1\\$2")
      .replace(/^([ \t]*)(=+)[ \t]*$/, "$1\\$2");
  }

  var BLOCK_LEVEL_RE = /^(p|h[1-6]|li|td|th|blockquote|div|figcaption|summary|details|section|article|body)$/;

  function meaningfulText(text) {
    return /[^\s\u200B\uFEFF]/.test(text || "");
  }

  // Whether a text node is the first thing on its line: nothing but
  // whitespace and empty inline elements between it and the start of its
  // block or the last line break.
  function atLineStart(node) {
    var cur = node;
    while (cur) {
      var prev = cur.previousSibling;
      while (prev) {
        if (prev.nodeType === Node.TEXT_NODE) {
          if (meaningfulText(prev.nodeValue)) return false;
        } else if (prev.nodeType === Node.ELEMENT_NODE) {
          var t = prev.tagName.toLowerCase();
          if (t === "br" || BLOCK_LEVEL_RE.test(t)) return true;
          if (t === "img" || meaningfulText(prev.textContent)) return false;
        }
        prev = prev.previousSibling;
      }
      var parent = cur.parentNode;
      if (!parent || parent.nodeType !== Node.ELEMENT_NODE) return true;
      if (BLOCK_LEVEL_RE.test(parent.tagName.toLowerCase())) return true;
      cur = parent;
    }
    return true;
  }

  function hasAncestorTag(node, tag) {
    var el = node.parentNode;
    while (el && el.nodeType === Node.ELEMENT_NODE) {
      if (el.tagName.toLowerCase() === tag) return true;
      el = el.parentNode;
    }
    return false;
  }

  // Text that is already syntax, or already raw: code, a block in source
  // form (its text IS markdown), a marker, a chip, a wiki link.
  function inRawContext(node) {
    var el = node.parentNode;
    while (el && el.nodeType === Node.ELEMENT_NODE) {
      var tag = el.tagName.toLowerCase();
      if (tag === "code" || tag === "pre") return true;
      if (el.hasAttribute("data-leaf-source")) return true;
      if (
        el.classList &&
        (el.classList.contains("leaf-source-marker") ||
          el.classList.contains("leaf-atomic") ||
          el.classList.contains("leaf-wikilink") ||
          el.classList.contains("leaf-mention"))
      ) {
        return true;
      }
      el = el.parentNode;
    }
    return false;
  }

  // A code span whose text may itself hold backticks: fenced by one more
  // backtick than its longest run, padded when it begins or ends with one.
  function codeSpan(text) {
    var longest = 0;
    var runs = text.match(/`+/g) || [];
    for (var i = 0; i < runs.length; i++) longest = Math.max(longest, runs[i].length);
    var fence = new Array(longest + 2).join("`");
    var pad = /^`|`$/.test(text) ? " " : "";
    return fence + pad + text + pad + fence;
  }

  // A link destination with a space or a parenthesis in it goes in angle
  // brackets, which is the one form markdown reads whole.
  function linkDestination(url) {
    if (/[\s()<>]/.test(url)) return "<" + url.replace(/[<>]/g, "\\$&") + ">";
    return url;
  }

  // Escapes hidden from the inline scanner. `\\*` becomes two private-use
  // characters of the same length, so every pattern sees neither a
  // backslash nor an asterisk and every offset stays valid; `unmaskEscapes`
  // turns them back, with the backslash (source form) or without (rendered).
  function maskEscapes(text) {
    if (!text || text.indexOf("\\") === -1) return text;
    return text.replace(ESCAPE_RE, function (_m, ch) {
      return "\uE000" + String.fromCharCode(0xe100 + ch.charCodeAt(0));
    });
  }

  function unmaskEscapes(text, keepBackslash) {
    if (!text || !/[\uE000\uE121-\uE17E]/.test(text)) return text;
    return text
      .replace(/\uE000/g, keepBackslash ? "\\" : "")
      .replace(/[\uE121-\uE17E]/g, function (c) {
        return String.fromCharCode(c.charCodeAt(0) - 0xe100);
      });
  }

  function unmaskNode(node, keepBackslash) {
    if (node.nodeType === Node.TEXT_NODE) {
      node.nodeValue = unmaskEscapes(node.nodeValue, keepBackslash);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    var attrs = node.attributes;
    for (var a = 0; a < attrs.length; a++) {
      var value = attrs[a].value;
      if (/[\uE000\uE121-\uE17E]/.test(value)) {
        node.setAttribute(
          attrs[a].name,
          unmaskEscapes(
            value,
            attrs[a].name === "data-leaf-wikilink-raw" || attrs[a].name === "data-leaf-mention-raw"
          )
        );
      }
    }
    for (var i = 0; i < node.childNodes.length; i++) unmaskNode(node.childNodes[i], keepBackslash);
  }

  function unmaskTree(nodes, keepBackslash) {
    for (var i = 0; i < nodes.length; i++) unmaskNode(nodes[i], keepBackslash);
    return nodes;
  }

  // A pattern that cannot use lookbehind — Safari before 16.4 rejects the
  // whole bundle for one — captures the character before its delimiter
  // instead, and the match is handed on as if it had not.
  function withoutLead(m, pattern) {
    if (!m || !pattern.lead) return m;
    var lead = m[1] || "";
    var out = [m[0].slice(lead.length), m[2]];
    out.index = m.index + lead.length;
    out.input = m.input;
    return out;
  }

  // =========================================================================
  // LiveView Hook
  // =========================================================================

  window.LeafHooks.Leaf = {
    // The toolbar measure, reachable by the tests (they run without layout).
    _toolbarWraps: toolbarWraps,
    _fitCompactToolbar: fitCompactToolbar,
    _precompactToolbars: precompactToolbars,

    mounted() {
      loadTranslations(this.el.dataset.leafI18n);
      injectStyles();
      applyDataStyles(this.el);
      this.el.dataset.leafMountState = "ready";

      this._editorId = this.el.dataset.editorId;
      this._mode = this.el.dataset.mode || "visual";
      this._debounceMs = parseInt(this.el.dataset.debounce || "400", 10);
      this._readonly = this.el.dataset.readonly === "true";
      this._hasUpload = this.el.dataset.hasUpload === "true";
      this._syncInputName = this.el.dataset.syncInputName || "";
      this._denyLinks = this.el.dataset.denyLinks === "true";
      this._denyImages = this.el.dataset.denyImages === "true";
      this._denyVideo = this.el.dataset.denyVideo === "true";
      this._denyVisualMode = this.el.dataset.denyVisualMode === "true";
      this._denyHybridMode = this.el.dataset.denyHybridMode === "true";
      this._denyMarkdownMode = this.el.dataset.denyMarkdownMode === "true";
      this._denyHtmlMode = this.el.dataset.denyHtmlMode === "true";
      this._fallbackMode = this.el.dataset.fallbackMode || "hybrid";
      this._hashtags = this.el.dataset.hashtags === "true";
      this._wikiLinks = this.el.dataset.wikilinks === "true";
      this._mentions = this.el.dataset.mentions === "true";
      this._collabOperations = this.el.dataset.collabOperations === "true";
      this._collabAwareness = this.el.dataset.collabAwareness === "true";
      this._collabDebug = this.el.dataset.collabDebug === "true";
      // Which version of the document we are starting from. Null, not zero,
      // when the host does not say: zero is a claim to have been written
      // against the beginning of time, and a host that keeps versions would
      // rebase the first edit over everything that ever happened.
      this._collabRevision = this.el.dataset.collabRevision
        ? parseInt(this.el.dataset.collabRevision, 10)
        : null;
      // Edits sent but not yet acknowledged. Someone else's operation is
      // written against a document that does not contain these, so it has to
      // be rebased over them before it can be applied here.
      this._pending = [];
      // Operations are not snapshots and must not wait like them. The snapshot
      // is the whole document and is what the host saves, so it can afford to
      // wait for a pause in typing; an operation is a few bytes and is what
      // another person is sitting there waiting to see.
      this._collabIntervalMs = parseInt(this.el.dataset.collabInterval || "40", 10);
      this._wikiLinksResolve = this.el.dataset.wikilinksResolve !== "false";
      this._wikiLinksFollow = this.el.dataset.wikilinksFollow || "click";
      this._warnStaleBundle();
      this._debounceTimer = null;
      this._markdownDebounceTimer = null;
      this._htmlDebounceTimer = null;
      // Host-integration state: flush-on-blur, dirty tracking, and
      // focus/blur/selection forwarding to the LiveView.
      this._flushOnBlur = this.el.dataset.flushOnBlur !== "false";
      // Lifecycle/extra events ({:leaf_focus}, {:leaf_blur},
      // {:leaf_selection_changed}, {:leaf_paste_image}) are opt-in: a host
      // LiveView that exports handle_info/2 (every Leaf host does, for
      // {:leaf_changed}) would crash on an unhandled message, so we only
      // push these when emit_events is set.
      this._emitEvents = this.el.dataset.emitEvents === "true";
      // Lowercased custom-tag names that render as atomic chips, so a
      // freshly inserted preserved tag becomes a chip immediately.
      this._preserveTags = (this.el.dataset.preserveTags || "")
        .split(",")
        .filter(Boolean);
      this._savedContent = this.el.dataset.initialMarkdown || "";
      this._hasEditorFocus = false;
      this._selectionTimer = null;
      // Cheap-wins state: char limit, smart typography, auto-grow, nav guard.
      this._maxlength = parseInt(this.el.dataset.maxlength || "0", 10) || 0;
      this._smartTypography = this.el.dataset.smartTypography === "true";
      this._protectNavigation = this.el.dataset.protectNavigation === "true";
      this._autoGrow = (this.el.dataset.height || "") === "auto";
      // Hybrid source-block engine state: the block currently swapped
      // to its markdown-source `<p data-leaf-source="...">` form. Null
      // when the cursor isn't inside an editable block.
      this._sourceBlock = null;

      this._visualEl = this.el.querySelector("[data-editor-visual]");
      this._visualWrapper = this.el.querySelector("[data-visual-wrapper]");
      this._markdownWrapper = this.el.querySelector(
        "[data-markdown-wrapper]"
      );
      this._htmlWrapper = this.el.querySelector("[data-html-wrapper]");
      this._applyAppearance();
      this._syncFormInput(this.el.dataset.initialMarkdown || "");

      if (this._visualEl) {
        // Server-rendered content is pretty-printed, so block containers
        // hold whitespace-only text nodes between their block children —
        // a cursor trap in contenteditable (see `_stripInterBlockWhitespace`).
        // Loose lists (`<li><p>…</p></li>`) get the same normalization.
        this._normalizeRenderedHtml(this._visualEl);

        document.execCommand("defaultParagraphSeparator", false, "p");

        this._visualEl.addEventListener(
          "input",
          this._onVisualInput.bind(this)
        );

        this._visualEl.addEventListener(
          "input",
          function () {
            this._historyCapture("input");
          }.bind(this)
        );

        this._visualEl.addEventListener(
          "keydown",
          this._onVisualKeydown.bind(this)
        );

        this._visualEl.addEventListener("paste", this._onPaste.bind(this));
        // Copy and cut carry a task row's checkbox with it. Native copy
        // reads the DOM's text, and the box is a contenteditable=false span
        // with none — so a copied row arrived as a bare label, its state
        // left behind.
        this._visualEl.addEventListener("copy", this._onCopyOrCut.bind(this));
        this._visualEl.addEventListener("cut", this._onCopyOrCut.bind(this));

        this._visualEl.addEventListener(
          "click",
          function (e) {
            this._onWikiLinkClick(e);
          }.bind(this)
        );

        // In `:click` follow mode the caret must not land on a plain
        // mousedown over a link — landing would reveal the row's source, and
        // the click is a follow, not an edit. Every other way in still
        // edits: shift+click extends a selection, a second click of a
        // double-click selects the word, a modifier click is a follow that
        // never needed the caret suppressed.
        this._visualEl.addEventListener(
          "mousedown",
          function (e) {
            this._onWikiLinkMouseDown(e);
          }.bind(this)
        );

        if (
          this._visualEl.innerHTML.trim() === "" ||
          this._visualEl.innerHTML === "<br>"
        ) {
          this._visualEl.innerHTML = "<p><br></p>";
        }
      }

      this._setupToolbar();
      this._setupStickyToolbar();
      this._setupModeSwitcher();
      this._setupResponsiveToolbar();
      this._setupLinkPopover();
      // Floating selection bubble: opt-in per instance via toolbar_layout.
      // "floating" hides the fixed formatting buttons (CSS) and surfaces the
      // bubble; "both" keeps the fixed toolbar and adds the bubble; "fixed"
      // (default) leaves it off.
      this._toolbarLayout = this.el.dataset.toolbarLayout || "fixed";
      if (
        this._toolbarLayout === "floating" ||
        this._toolbarLayout === "both"
      ) {
        this._setupSelectionToolbar();
      }
      this._setupImageDragAndDrop();
      this._setupAtomicBlockEditing();
      this._setupCodeBlockTools();
      this._setupTaskLists();
      this._setupMaxlength();
      this._setupAutoGrow();
      this._setupNavigationGuard();
      this._registerMarkdownHelpers();
      this._setupMarkdownTextarea();
      this._setupHtmlTextarea();
      this._setupModeCaret();

      // The content LiveView rendered into the page came from the server the
      // same way a sync does, so it needs the same normalising — and this is
      // the only path that was missing it. An empty list item arrives as a
      // bare `<li></li>`, which has no height and nothing to click, so after a
      // reload a deliberately blank row was invisible: a click aimed at it
      // landed in a neighbouring item, and the next keystroke acted on that
      // one instead.
      if (this._visualEl) this._ensureListItemPlaceholders(this._visualEl);
      this._keepTrailingSpaces(this.el.dataset.initialMarkdown);
      var focusSelf = this;
      this.el.leafFocus = function (opts) {
        return focusSelf._focusAt(opts && opts.at);
      };
      this._resolveWikiLinks();

      // After the surfaces exist, so the opening state is step zero and the
      // first edit has something to undo back to.
      this._historyInit();
      this._setupGripDoubleClick();
      this._setupMenuPlacement();
      // Entirely inert unless the host passed `suggestions` — see
      // `_setupSuggestions`: no configs means no state, no listeners and no
      // server-event registration.
      this._setupSuggestions();

      this._wordCountEl = this.el.querySelector("[data-word-count]");
      this._charCountEl = this.el.querySelector("[data-char-count]");
      this._readingTimeEl = this.el.querySelector("[data-reading-time]");
      this._maxlengthCountEl = this.el.querySelector("[data-maxlength-count]");
      this._updateCounts();

      // Mobile soft keyboard: when the on-screen keyboard opens, the
      // visual viewport shrinks but the document height doesn't, so
      // the caret can end up hidden behind the keyboard. Listen to
      // `visualViewport.resize` (the standard way to detect keyboard
      // open / close) and scroll the caret into view if focus is on
      // the editor at the moment of the resize.
      if (window.visualViewport) {
        this._onVisualViewportResize = function () {
          if (
            document.activeElement === this._visualEl &&
            this._visualEl
          ) {
            this._scrollCaretIntoView();
          }
        }.bind(this);
        window.visualViewport.addEventListener(
          "resize",
          this._onVisualViewportResize
        );
      }

      // Forward focus / blur / selection to the LiveView, and flush
      // pending changes on blur (so a host "Save" doesn't lose the last
      // debounced keystrokes).
      this._setupHostEvents();
      // Before anything can be typed, and not inside `_announceState`'s
      // timeout: a keystroke that beats the timeout still has to count.
      this._collabBaseline();
      this._announceState();

      // Handle commands from LiveView
      this.handleEvent(
        "leaf-command:" + this._editorId,
        this._handleCommand.bind(this)
      );

      // The host saw this editor's fingerprint differ from its own and wants
      // the text itself, so it can say exactly which character parted company.
      this.handleEvent(
        "leaf-debug-snapshot:" + this._editorId,
        function () {
          var state = this._debugState();
          state.editor_id = this._editorId;
          state.markdown = this._currentMarkdown();
          state.visible =
            this._mode === "markdown" || this._mode === "html"
              ? state.markdown
              : this._visibleText(this._visualEl);
          this.pushEventTo(this.el, "debug_state", state);
        }.bind(this)
      );

      // The version this editor is now working from.
      this.handleEvent(
        "leaf-revision:" + this._editorId,
        function (payload) {
          if (!payload) return;
          if (typeof payload.revision === "number") this._collabRevision = payload.revision;
          this._forgetPendingThrough(payload.seq);
        }.bind(this)
      );

      // Where everyone else's caret is.
      this.handleEvent(
        "leaf-peer-cursors:" + this._editorId,
        function (payload) {
          this._renderPeerCursors(this._rebasePeerCursors((payload && payload.cursors) || []));
          this._armPeerCursorExpiry();
        }.bind(this)
      );

      // Someone else's edit, to be applied without moving this user's caret.
      this.handleEvent(
        "leaf-remote-operation:" + this._editorId,
        this._applyRemoteOperation.bind(this)
      );

      // The host's answer to a `resolve_links` request.
      this.handleEvent(
        "leaf-link-targets:" + this._editorId,
        function (payload) {
          this._onWikiLinkTargets(payload || {});
        }.bind(this)
      );

      // Handle HTML content pushed from server (markdown→visual sync)
      this.handleEvent(
        "leaf-set-html:" + this._editorId,
        function (payload) {
          if (this._visualEl && payload.html !== undefined) {
            this._visualEl.innerHTML = payload.html || "<p><br></p>";
            // Pretty-printed server HTML leaves whitespace-only text nodes
            // between block children (e.g. between `<li>`s); strip them so
            // a click can't land the caret in a `<ul>`-child text node,
            // which would make Enter/Backspace unable to act on the item.
            // Also unwrap loose list items (`<li><p>…</p></li>`) — markdown
            // with blank lines between items round-trips through here, and
            // the inner `<p>` otherwise traps Enter inside the item.
            this._normalizeRenderedHtml(this._visualEl);
            this._ensureListItemPlaceholders(this._visualEl);
            this._resolveWikiLinks();
            // DOM was replaced — old block references are stale
            this._dragHandleBlock = null;
            this._takePendingModeCaret(["visual", "hybrid"]);
          }
        }.bind(this)
      );

      // Handle HTML pushed to the HTML textarea (markdown→html conversion)
      this.handleEvent(
        "leaf-set-html-textarea:" + this._editorId,
        function (payload) {
          var ta = this._getHtmlTextarea();
          if (ta && payload.html !== undefined) {
            ta.value = payload.html;
            this._takePendingModeCaret(["html"]);
          }
        }.bind(this)
      );

      // A re-rendered atomic block, answering `render_preserved`. The
      // preview (attributes, thumbnail, formatted children) is built
      // server-side because that is where the markdown renderer lives; the
      // client only knows how to swap the finished chip into place.
      this.handleEvent(
        "leaf-preserved-html:" + this._editorId,
        function (payload) {
          var target =
            this._pendingPreserved &&
            this._pendingPreserved.token === payload.token
              ? this._pendingPreserved.el
              : null;
          this._pendingPreserved = null;
          if (!target || !target.parentNode || !payload.html) return;

          var tmp = document.createElement("div");
          tmp.innerHTML = payload.html;
          var chip = tmp.firstElementChild;
          if (chip) target.parentNode.replaceChild(chip, target);
          this._debouncedPushVisualChange();
          this._updateCounts();
        }.bind(this)
      );

      // Fullscreen API state reflection. The browser owns entering/exiting
      // fullscreen (user click on our button, Escape, F11, programmatic
      // exit); our DOM follows by listening to `fullscreenchange`. Attach
      // both prefixed + unprefixed so Safari fires the handler too.
      this._fullscreenChangeHandler = this._syncFullscreenState.bind(this);
      document.addEventListener(
        "fullscreenchange",
        this._fullscreenChangeHandler
      );
      document.addEventListener(
        "webkitfullscreenchange",
        this._fullscreenChangeHandler
      );

      if (this.el.dataset.autofocus === "true") this._autofocus();
    },

    // `autofocus`: the caret in the editor, at the end of what is there, so a
    // note opened to be written in can be typed into without a click first.
    // After a frame, once the surfaces are laid out; never in a readonly editor.
    _autofocus: function () {
      if (this._readonly) return;
      var self = this;
      requestAnimationFrame(function () {
        self._focusAt("end");
      });
    },

    // Focus the editor with the caret at the "end" (default) or "start".
    // Synchronous, so it can run inside a user gesture: a phone only raises
    // its keyboard for a focus made within the tap. Reached from the server
    // as `action: :focus` and from host JS as `el.leafFocus({at: "end"})` on
    // the editor's element. The caret goes inside the last (first) block's
    // text — not after the block, where the next keystroke would become a
    // loose text node outside any paragraph.
    _focusAt: function (at) {
      if (this._readonly) return false;
      var atEnd = at !== "start";
      var ta = this._mode === "markdown" ? this._getMarkdownTextarea()
        : this._mode === "html" ? this._getHtmlTextarea() : null;
      if (ta) {
        ta.focus();
        ta.selectionStart = ta.selectionEnd = atEnd ? ta.value.length : 0;
        return true;
      }
      var v = this._visualEl;
      if (!v || !v.isConnected) return false;
      if (!v.firstElementChild) v.innerHTML = "<p><br></p>";
      try { v.focus({ preventScroll: true }); } catch (_) { v.focus(); }
      this._placeCaretAtEdge(atEnd ? v.lastElementChild : v.firstElementChild, atEnd);
      if (this._mode === "hybrid" && typeof this._updateSourceBlock === "function") {
        this._updateSourceBlock();
        // Opening the block as source rebuilt its text; land at the edge again.
        if (this._sourceBlock) this._placeCaretAtEdge(this._sourceBlock, atEnd);
      }
      return true;
    },

    // The socket dropped and came back. The editor kept on working — its
    // document has moved, and the host's may have moved too, or been restarted
    // out from under it. Neither can assume anything about the other, so say
    // what we are holding and let the host settle it.
    //
    // Without this the two simply carried on disagreeing: every keystroke
    // refused, the caret thrown about, until a snapshot happened to arrive and
    // reconciled it several characters later.
    reconnected() {
      this._announceState();
    },

    // What this editor is holding, and the last version it heard about. Sent
    // on mount as well: markdown that has been through the editor is not
    // always character-for-character what the host stored, and it is better to
    // agree about that before anyone types than to discover it on the first
    // keystroke.
    _announceState() {
      if (!this._collabOperations) return;

      var self = this;

      setTimeout(function () {
        if (!self.el || !self.el.isConnected) return;

        self.pushEventTo(self.el, "ready", {
          editor_id: self._editorId,
          markdown: self._currentMarkdown(),
          revision: typeof self._collabRevision === "number" ? self._collabRevision : null
        });
      }, 0);
    },

    // A LiveView patch puts back the server's markup, and with it undoes what
    // the hook changed on it: the toolbar's overflow state (which groups fit,
    // whether the ⋯ menu shows) and the sticky toolbar with its placeholder.
    // The toolbar wrapped to a second line and back on every patch. Saved
    // here, restored in `updated()` — the same task as the patch, so the
    // reset state is never painted.
    beforeUpdate() {
      var toolbar = this.el.querySelector("[data-visual-toolbar]");
      if (!toolbar) {
        this._toolbarState = null;
        return;
      }
      this._toolbarState = {
        compactModes: toolbar.dataset.compactModes,
        overflowLevel: toolbar.dataset.toolbarOverflowLevel,
        sticky: toolbar.classList.contains("leaf-toolbar-sticky"),
        anchor: toolbar.classList.contains("leaf-toolbar-anchor"),
        width: toolbar.style.width,
        top: toolbar.style.top
      };
    },

    updated() {
      // Server always renders data-leaf-mount-state="loading"; once the hook
      // is mounted we own the state, so keep it pinned to "ready" through
      // any parent-triggered re-render.
      this.el.dataset.leafMountState = "ready";
      applyDataStyles(this.el);
      this._restoreToolbarState();
      // The layer the other people's carets are drawn on is not in the
      // server's markup, so the patch took it away; the carets were gone
      // until the next caret report came in, a frame or several later, on
      // every keystroke by anyone: they blinked. Drawn again here, in the
      // same task as the patch, the gap is never painted.
      if (this._peerCursors && this._peerCursors.length &&
          !(this._peerLayer && this._peerLayer.isConnected)) {
        this._renderPeerCursors(this._peerCursors);
      }
      // The patch drops `data-leaf-fullscreen` (the server never renders
      // it) while the browser is still fullscreen, and no
      // `fullscreenchange` follows — the layout fell back to the
      // configured height after every autosave (#14). Re-read it from the
      // browser; this runs before paint, so nothing flickers.
      this._syncFullscreenState();
      this._applyAppearance();

      // The host can add, change or drop trigger configs at runtime. This
      // returns immediately when the config set is unchanged, so the very
      // common case (a re-render caused by the host answering our own
      // suggest request) never disturbs an open popup.
      this._setupSuggestions();

      if (!this._visualEl) return;
      var newReadonly = this.el.dataset.readonly === "true";
      if (newReadonly !== this._readonly) {
        this._readonly = newReadonly;
        this._visualEl.contentEditable = !newReadonly;
      }
      var newHasUpload = this.el.dataset.hasUpload === "true";
      if (newHasUpload !== this._hasUpload) {
        this._hasUpload = newHasUpload;
      }
      this._denyLinks = this.el.dataset.denyLinks === "true";
      this._denyImages = this.el.dataset.denyImages === "true";
      this._denyVideo = this.el.dataset.denyVideo === "true";
      this._denyVisualMode = this.el.dataset.denyVisualMode === "true";
      this._denyHybridMode = this.el.dataset.denyHybridMode === "true";
      this._denyMarkdownMode = this.el.dataset.denyMarkdownMode === "true";
      this._denyHtmlMode = this.el.dataset.denyHtmlMode === "true";
      this._fallbackMode = this.el.dataset.fallbackMode || "hybrid";
      // A host can add or drop the `#` trigger at runtime, which is what
      // decides whether hashtags are decorated at all.
      this._hashtags = this.el.dataset.hashtags === "true";
      this._wikiLinks = this.el.dataset.wikilinks === "true";
      this._mentions = this.el.dataset.mentions === "true";
      var hadOperations = this._collabOperations;
      this._collabOperations = this.el.dataset.collabOperations === "true";
      // Switched on by the host after mount: the baseline is taken now.
      if (this._collabOperations && !hadOperations) this._collabBaseline();
      this._collabAwareness = this.el.dataset.collabAwareness === "true";
      this._collabDebug = this.el.dataset.collabDebug === "true";
      // The revision, the unacknowledged edits and the send interval are not
      // re-read here: a patch can land while an edit is still in the air,
      // and forgetting it would rebase the next incoming operation against a
      // document it was not written for. A new revision arrives by event.
      this._wikiLinksResolve = this.el.dataset.wikilinksResolve !== "false";
      this._wikiLinksFollow = this.el.dataset.wikilinksFollow || "click";

      // The host can widen or narrow the deny list at runtime. Falling back
      // to a hardcoded "visual" stopped being safe once :visual itself
      // became deniable — the server names the first allowed mode instead.
      if (!this._isModeAllowed(this._mode)) {
        var fallbackTab = this.el.querySelector(
          '[data-mode-tab="' + this._fallbackMode + '"]'
        );
        if (fallbackTab) fallbackTab.click();
      }

      // Re-find drag handle after morphdom patch (element may have been replaced)
      if (this._visualWrapper) {
        var newHandle = this._visualWrapper.querySelector("[data-drag-handle]");
        if (newHandle && newHandle !== this._dragHandle) {
          this._dragHandle = newHandle;
          this._dragHandleBlock = null;
        }
      }

      // Re-show image popover if it was active but removed by morphdom
      if (this._imagePopoverTarget && this._imagePopoverEl && !this._imagePopoverEl.parentNode) {
        var imgTarget = this._imagePopoverTarget;
        this._imagePopoverEl = null;
        this._resizeHandles = null;
        this._showImagePopover(imgTarget);
      }

      // Re-insert sticky placeholder if morphdom removed it
      if (
        this._stickyPlaceholder &&
        !this._stickyPlaceholder.parentNode &&
        this._stickyToolbarEl
      ) {
        this._stickyToolbarEl.parentNode.insertBefore(
          this._stickyPlaceholder,
          this._stickyToolbarEl
        );
      }

      if (this._syncResponsiveToolbar) {
        this._syncResponsiveToolbar();
      }
    },

    destroyed() {
      if (this._wordDragStop) this._wordDragStop();
      this._unlistenDocument();
      if (this._resyncFallbackTimer) {
        clearTimeout(this._resyncFallbackTimer);
        this._resyncFallbackTimer = null;
      }
      if (this._closeTextPrompt) {
        this._closeTextPrompt();
      }
      if (this._debounceTimer) {
        clearTimeout(this._debounceTimer);
      }
      if (this._markdownDebounceTimer) {
        clearTimeout(this._markdownDebounceTimer);
      }
      if (this._htmlDebounceTimer) {
        clearTimeout(this._htmlDebounceTimer);
      }
      if (this._selectionTimer) {
        clearTimeout(this._selectionTimer);
        this._selectionTimer = null;
      }
      if (this._wikiLinkResolveTimer) {
        clearTimeout(this._wikiLinkResolveTimer);
        this._wikiLinkResolveTimer = null;
      }
      if (this._onSelectionChange) {
        document.removeEventListener(
          "selectionchange",
          this._onSelectionChange
        );
        this._onSelectionChange = null;
      }
      if (this._onTaskSelectionChange) {
        document.removeEventListener(
          "selectionchange",
          this._onTaskSelectionChange
        );
        this._onTaskSelectionChange = null;
      }
      if (this._onTaskMouseUpBound) {
        document.removeEventListener("mouseup", this._onTaskMouseUpBound);
        this._onTaskMouseUpBound = null;
      }
      if (this._typingDiagObserver) {
        this._typingDiagObserver.disconnect();
        this._typingDiagObserver = null;
      }
      if (this._awarenessTimer) {
        clearTimeout(this._awarenessTimer);
        this._awarenessTimer = null;
      }
      if (this._operationTimer) {
        clearTimeout(this._operationTimer);
        this._operationTimer = null;
      }
      if (this._onAwarenessSelectionChange) {
        document.removeEventListener(
          "selectionchange",
          this._onAwarenessSelectionChange
        );
        this._onAwarenessSelectionChange = null;
      }
      if (this._onAwarenessBlur) {
        this.el.removeEventListener("focusout", this._onAwarenessBlur);
        this._onAwarenessBlur = null;
      }
      if (this._onAwarenessResize) {
        window.removeEventListener("resize", this._onAwarenessResize);
        this._onAwarenessResize = null;
      }
      if (this._beforeUnloadHandler) {
        window.removeEventListener("beforeunload", this._beforeUnloadHandler);
        this._beforeUnloadHandler = null;
      }

      this._cleanupDrag();
      this._closeBlockMenu();
      if (this._imgObserver) {
        this._imgObserver.disconnect();
        this._imgObserver = null;
      }

      this._cleanupStickyToolbar();
      if (this._toolbarResizeObserver) {
        this._toolbarResizeObserver.disconnect();
        this._toolbarResizeObserver = null;
      }
      if (this._toolbarResizeRaf) {
        cancelAnimationFrame(this._toolbarResizeRaf);
        this._toolbarResizeRaf = null;
      }
      if (this._toolbarResizeHandler) {
        window.removeEventListener("resize", this._toolbarResizeHandler);
        this._toolbarResizeHandler = null;
      }
      this._closeEmojiPicker();
      this._closeSymbolPicker();
      this._dismissLinkPopover();
      this._dismissImageUrlDialog();
      this._teardownSelectionToolbar();
      if (this._onVisualViewportResize && window.visualViewport) {
        window.visualViewport.removeEventListener(
          "resize",
          this._onVisualViewportResize
        );
        this._onVisualViewportResize = null;
      }
      if (this._gripTooltipCleanup) {
        this._gripTooltipCleanup();
        this._gripTooltipCleanup = null;
      }
      if (this._onAtomicDblClick && this._visualEl) {
        this._visualEl.removeEventListener("dblclick", this._onAtomicDblClick);
        this._onAtomicDblClick = null;
      }
      if (this._onAtomicClick && this._visualEl) {
        this._visualEl.removeEventListener("click", this._onAtomicClick);
        this._onAtomicClick = null;
      }
      this._selectedAtomic = null;
      if (this._onAtomicMediaError && this._visualEl) {
        this._visualEl.removeEventListener(
          "error",
          this._onAtomicMediaError,
          true
        );
        this._onAtomicMediaError = null;
      }
      this._pendingPreserved = null;
      if (this._imageDropdownMenu) {
        this._imageDropdownMenu.remove();
        this._imageDropdownMenu = null;
      }
      if (this._imageDropdownBackdrop) {
        this._imageDropdownBackdrop.remove();
        this._imageDropdownBackdrop = null;
      }
      if (this._onDocClickForPopover) {
        document.removeEventListener("mousedown", this._onDocClickForPopover);
      }
      if (this._fullscreenChangeHandler) {
        document.removeEventListener(
          "fullscreenchange",
          this._fullscreenChangeHandler
        );
        document.removeEventListener(
          "webkitfullscreenchange",
          this._fullscreenChangeHandler
        );
        this._fullscreenChangeHandler = null;
      }

      // Clean up global markdown helper functions
      var gid = this._editorId.replace(/-/g, "_") + "_markdown";
      delete window["markdownFormat_" + gid];
      delete window["markdownLinePrefix_" + gid];
      delete window["markdownLink_" + gid];
      delete window["markdownEditorInsert_" + gid];
      delete window["markdownIndent_" + gid];

      this._teardownSuggestions();
      this._teardownMenuPlacement();
    },

    // -- Markdown textarea setup --

    _registerMarkdownHelpers: function () {
      var self = this;
      var gid = this._editorId.replace(/-/g, "_") + "_markdown";

      var pushFn = function (value) {
        self._debouncedPushMarkdownChange(value);
      };

      window["markdownFormat_" + gid] = function (before, after) {
        var ta = self._getMarkdownTextarea();
        if (ta) markdownFormat(ta, before, after, pushFn);
      };

      window["markdownLinePrefix_" + gid] = function (prefix) {
        var ta = self._getMarkdownTextarea();
        if (ta) markdownLinePrefix(ta, prefix, pushFn);
      };

      window["markdownLink_" + gid] = function (url) {
        var ta = self._getMarkdownTextarea();
        if (ta) markdownLink(ta, pushFn, url);
      };

      window["markdownEditorInsert_" + gid] = function (snippet) {
        var ta = self._getMarkdownTextarea();
        if (ta) markdownInsert(ta, snippet, pushFn);
      };

      window["markdownIndent_" + gid] = function (direction) {
        var ta = self._getMarkdownTextarea();
        if (ta) markdownIndent(ta, direction, pushFn);
      };
    },

    _setupMarkdownTextarea: function () {
      var self = this;
      var textarea = this._getMarkdownTextarea();
      if (!textarea) return;

      this._markdownInputHandler = function () {
        self._debouncedPushMarkdownChange(textarea.value);
        self._updateCounts();
        self._historyCapture("markdown-input");
      };

      textarea.addEventListener("input", this._markdownInputHandler);

      // The textarea keeps a native stack of its own, but it is wiped by every
      // programmatic write and cannot cross a mode switch. Drive ours instead.
      textarea.addEventListener("keydown", function (e) {
        if (self._maybeSubmit(e)) return;
        if (self._historyKeydown(e)) return;
        if (self._maybeFormatShortcutTextarea(e)) return;
        self._maybeSurroundTextarea(e, textarea);
      });
    },

    _debouncedPushMarkdownChange: function (content) {
      this._syncFormInput(content);
      if (this._markdownDebounceTimer)
        clearTimeout(this._markdownDebounceTimer);
      this._scheduleOperation();
      var self = this;
      this._markdownDebounceTimer = setTimeout(function () {
        self.pushEventTo(self.el, "markdown_content_changed", {
          editor_id: self._editorId,
          content: content,
          dirty: self._computeDirty(content),
        });
      }, this._debounceMs);
    },

    // -- HTML textarea setup --

    _setupHtmlTextarea: function () {
      var self = this;
      var textarea = this._getHtmlTextarea();
      if (!textarea) return;

      textarea.addEventListener("input", function () {
        self._debouncedPushHtmlChange(textarea.value);
        self._updateCounts();
        self._historyCapture("html-input");
      });

      textarea.addEventListener("keydown", function (e) {
        if (self._maybeSubmit(e)) return;
        if (self._historyKeydown(e)) return;
        self._maybeSurroundTextarea(e, textarea);
      });
    },

    _getHtmlTextarea: function () {
      return document.getElementById(
        this._editorId + "-html-textarea"
      );
    },

    _setupGripDoubleClick: function () {
      // Double-clicking the resize grip on any of the three editors should
      // auto-fit that editor's height to its content. The native grip is UA
      // chrome and doesn't fire its own events, but the underlying element
      // still gets dblclick — we just check that the click landed in the
      // bottom-right corner where the grip lives. While we're here, also
      // show a small tooltip when hovering the grip area so the gesture is
      // discoverable.
      var self = this;
      var minHeight = parseInt(this.el.dataset.height || "480", 10);
      var GRIP_PX = 18;
      var tooltip = null;

      var ensureTooltip = function () {
        if (tooltip) return tooltip;
        tooltip = document.createElement("div");
        tooltip.className = "leaf-grip-tooltip";
        tooltip.textContent = tr("Drag to resize · Double-click to fit content");
        document.body.appendChild(tooltip);
        return tooltip;
      };

      var hideTooltip = function () {
        if (tooltip) tooltip.classList.remove("leaf-grip-tooltip-visible");
      };

      var showTooltipFor = function (el) {
        var rect = el.getBoundingClientRect();
        var tt = ensureTooltip();
        tt.classList.add("leaf-grip-tooltip-visible");
        // Position above the grip, right-aligned with the editor's right edge.
        var ttRect = tt.getBoundingClientRect();
        tt.style.left = Math.max(4, rect.right - ttRect.width - 4) + "px";
        tt.style.top = rect.bottom - GRIP_PX - ttRect.height - 6 + "px";
      };

      var fitToContent = function (el) {
        var prev = el.style.height;
        el.style.height = "auto";
        var natural = el.scrollHeight;
        if (!natural) {
          el.style.height = prev;
          return;
        }
        el.style.height = Math.max(minHeight, natural) + "px";
      };

      var attach = function (el) {
        if (!el) return;
        el.addEventListener("dblclick", function (e) {
          var rect = el.getBoundingClientRect();
          var inGripArea =
            e.clientX > rect.right - GRIP_PX &&
            e.clientY > rect.bottom - GRIP_PX;
          if (!inGripArea) return;
          e.preventDefault();
          fitToContent(el);
        });
        el.addEventListener("mousemove", function (e) {
          var rect = el.getBoundingClientRect();
          var inGripArea =
            e.clientX > rect.right - GRIP_PX &&
            e.clientY > rect.bottom - GRIP_PX;
          if (inGripArea) {
            showTooltipFor(el);
          } else {
            hideTooltip();
          }
        });
        el.addEventListener("mouseleave", hideTooltip);
      };

      attach(this._visualEl);
      attach(this._getMarkdownTextarea());
      attach(this._getHtmlTextarea());

      // Stash for cleanup in destroyed().
      this._gripTooltipCleanup = function () {
        if (tooltip && tooltip.parentNode) {
          tooltip.parentNode.removeChild(tooltip);
        }
        tooltip = null;
      };
    },

    _debouncedPushHtmlChange: function (content) {
      if (this._syncInputName) this._syncFormInput(htmlToMarkdown(content || ""));
      if (this._htmlDebounceTimer)
        clearTimeout(this._htmlDebounceTimer);
      var self = this;
      this._htmlDebounceTimer = setTimeout(function () {
        self.pushEventTo(self.el, "html_content_changed", {
          editor_id: self._editorId,
          content: content,
          dirty: self._computeDirty(htmlToMarkdown(content || "")),
        });
      }, this._debounceMs);
    },

    // -- Footer counts --

    _updateCounts: function () {
      this._syncEmptyState();
      if (!this._wordCountEl || !this._charCountEl) return;

      var text = "";
      if (this._mode === "visual") {
        text = this._visualEl ? this._visualEl.innerText : "";
      } else if (this._mode === "hybrid") {
        // Same contenteditable as visual, but strip the cursor-anchoring
        // `**`/`*`/`~~`/`# ` decoration spans before counting so the
        // numbers don't jitter as the cursor moves in/out of formatted
        // runs (decoration spans are present only while the cursor is
        // inside their wrapper).
        text = this._visualEl ? this._readPlainTextWithoutDecorations() : "";
      } else if (this._mode === "markdown") {
        var ta = this._getMarkdownTextarea();
        text = ta ? ta.value : "";
      } else if (this._mode === "html") {
        var ta = this._getHtmlTextarea();
        text = ta ? ta.value : "";
      }

      var trimmed = text.trim();
      var words = trimmed === "" ? 0 : trimmed.split(/\s+/).length;
      var chars = trimmed.length;

      this._wordCountEl.textContent = countLabel(words, "{count} word", "{count} words");
      this._charCountEl.textContent = countLabel(chars, "{count} char", "{count} chars");

      // Reading time at ~200 wpm — a blank doc reads as "0 min read",
      // anything non-empty rounds up to at least 1.
      if (this._readingTimeEl) {
        var mins = words === 0 ? 0 : Math.max(1, Math.ceil(words / 200));
        this._readingTimeEl.textContent = tr("{count} min read", { count: mins });
      }

      // Character limit, when set.
      if (this._maxlengthCountEl && this._maxlength) {
        this._maxlengthCountEl.textContent = chars + " / " + this._maxlength;
      }
    },

    // -- Event handlers --

    _onVisualInput: function () {
      if (this._mode !== "visual" && this._mode !== "hybrid") return;
      this._dismissLinkPopover();
      // Lists left touching merge back into one. This is what makes a
      // divided list rejoin when the divider is deleted: 1-3, text, 1-3
      // becomes 1-6 again the moment the text between them is gone.
      this._mergeAdjacentLists();
      if (this._smartTypography) this._maybeSmartTypography();
      // Hybrid mode: re-scan the open source block on every keystroke so
      // the block visually retags itself the moment the user finishes a
      // marker (`# ` → h1, `**bold**` → bold body, etc.) without waiting
      // for the cursor to leave. The full render-to-HTML still happens
      // on cursor-leave (`_exitSourceMode`); this is just a live
      // re-tagging of `data-leaf-source` and a rebuild of the marker
      // span / body-text split inside the block.
      if (this._mode === "hybrid") {
        this._refreshSourceBlock();
        // List auto-format snaps `- ` / `1. ` (etc.) at the start of a
        // paragraph into a real `<ul><li>` / `<ol><li>` immediately, so
        // the user sees the proper bullet / number with normal styling
        // instead of a faded source marker.
        this._maybeAutoFormatList();
        // Blockquote auto-format snaps `> ` at the start of a paragraph
        // into a real `<blockquote><p>…</p></blockquote>`, mirroring the
        // list auto-format. Consecutive blockquote lines merge into the
        // same `<blockquote>`.
        this._maybeAutoFormatBlockquote();
      }
      this._debouncedPushVisualChange();
      this._updateCounts();
      // Scan LAST: the hybrid passes above can rebuild the caret's block,
      // so anything read before them would point at a detached text node.
      this._suggestScan();
    },

    _onVisualKeydown: function (e) {
      if (this._readonly) return;

      // While the suggestion popup is open it owns ↑/↓/Enter/Tab/Esc. This
      // has to come first so Enter can't also run the list auto-continue
      // further down.
      if (this._suggestKeydown(e)) return;

      // Most Enter branches below build the new block themselves and move
      // the selection with the Range API, which scrolls nothing: Enter on the
      // last visible line left the new line out of sight until the next
      // character. Once the caret is placed — by us or by the browser — bring
      // it into view. Enter only: run after other keys it would fight a
      // Shift+Arrow selection reaching past the top.
      if (e.key === "Enter") {
        var scrollSelf = this;
        (window.requestAnimationFrame || setTimeout)(function () {
          scrollSelf._scrollCaretIntoView();
        });
      }

      // `submit_on_enter`: Enter sends the text instead of splitting the
      // block. After the suggestion list (Enter there picks an item) and
      // before every other Enter handler below.
      if (this._maybeSubmit(e)) return;

      // Before anything else: undo/redo must win over every shortcut below.
      if (this._historyKeydown(e)) return;

      // A key that is about to change the text.
      var editKey = e.key || "";
      if (
        !e.ctrlKey && !e.metaKey && !e.altKey &&
        (editKey.length === 1 || editKey === "Enter" || editKey === "Backspace" || editKey === "Delete")
      ) {
        this._historyNoteCaret();
      }

      // A click-selected atomic chip owns the keys that act on it —
      // delete, step out, open a line after — before any other handler.
      if (this._atomicSelectionKeydown(e)) return;

      // Wrapping a selection has to come before the handlers that treat a
      // printable key as replacing it.
      if (this._maybeSurroundSelection(e)) return;

      var mod = e.ctrlKey || e.metaKey;

      // Select-all + Backspace/Delete: Chrome's native deletion leaves
      // empty shells of non-text elements behind (custom preserved-tag
      // elements, task boxes, heading wrappers) that survive further
      // deletes and pollute later serialization. When the selection
      // covers the editor's entire content, reset wholesale instead.
      if (
        (e.key === "Backspace" || e.key === "Delete") &&
        this._selectionCoversAllContent()
      ) {
        e.preventDefault();
        // Capture BEFORE the wholesale reset. This is the case that made undo
        // look most broken: select all, delete, Ctrl+Z, nothing comes back.
        this._historyCaptureNow("select-all-delete");
        this._visualEl.innerHTML = "<p><br></p>";
        this._placeCaretIn(this._visualEl.firstChild);
        this._dragHandleBlock = null;
        this._debouncedPushVisualChange();
        return;
      }

      // Backspace at the start of the line after a block component (Delete
      // at the end of the line before one) selects the component. The
      // browser's own answer was to delete it and join the lines on either
      // side: a whole component and a paragraph break for one key
      // (Leaf #33). A second press deletes it, as it does after a click.
      if (this._maybeSelectChipBeside(e)) return;

      // Ctrl/Cmd+Shift+V arms a one-shot "paste as plain text" for the
      // paste event that immediately follows (read + cleared in _onPaste).
      if (mod && e.shiftKey && (e.key === "v" || e.key === "V")) {
        this._pasteAsPlainText = true;
      }

      // Hybrid source-mode Backspace / Delete: operate on the block's
      // markdown source string directly instead of trusting Chrome's
      // contenteditable deletion. Chrome's Backspace at the boundary
      // between a `<strong>` (or other inline) wrapper and adjacent
      // text eats a char OUT of the wrapper's hidden marker span
      // (the closing `**`), which silently breaks the match — even
      // though the user expected to delete a normal text char like a
      // space. Source-string deletion is predictable: take one char
      // off either side of the cursor's text-offset, rebuild.
      // Word deletion — Ctrl+Backspace/Delete (Win/Linux), Option on mac.
      // Chrome's native word-delete inside a source block runs its
      // selection through hidden marker spans and non-editable chrome and
      // silently refuses the edit (the "keydown with no beforeinput"
      // abort the typing tracer logs), so the word variant goes through
      // the same source-string surgery the single-char path uses.
      var wordDelete =
        (e.key === "Backspace" || e.key === "Delete") &&
        !e.metaKey &&
        !e.shiftKey &&
        e.ctrlKey !== e.altKey;

      if (
        this._mode === "hybrid" &&
        (!mod || wordDelete) &&
        (e.key === "Backspace" || e.key === "Delete") &&
        this._sourceBlock &&
        this._sourceBlock.isConnected
      ) {
        if (this._maybeHandleSourceDelete(e.key === "Backspace", wordDelete)) {
          e.preventDefault();
          return;
        }
      }

      // Hybrid: a list item's `- ` / `- [ ] ` marker is hidden (CSS) while
      // the cursor is in the body, so a plain Left from the body start
      // (`- [ ] |text`) skips the `display:none` marker span and jumps to
      // the PREVIOUS line — the user can never reach the marker to edit it.
      // Intercept: reveal the marker and step the caret onto it, landing
      // just after the last marker char (`- [ ]| text`).
      if (
        this._mode === "hybrid" &&
        !mod &&
        !e.shiftKey &&
        e.key === "ArrowLeft" &&
        this._sourceBlock &&
        this._sourceBlock.isConnected &&
        this._sourceBlock.tagName &&
        this._sourceBlock.tagName.toLowerCase() === "li"
      ) {
        var alSel = window.getSelection();
        if (alSel.rangeCount && alSel.getRangeAt(0).collapsed) {
          var alRange = alSel.getRangeAt(0);
          if (this._sourceBlock.contains(alRange.startContainer)) {
            var alOffset = this._textOffsetInBlock(
              this._sourceBlock,
              alRange.startContainer,
              alRange.startOffset
            );
            var alSrc = (this._sourceBlock.textContent || "").replace(
              /\u00a0/g,
              " "
            );
            var alM = alSrc.match(/^(- |\d+\. )(\[[ xX]\] )?/);
            var alMarkerLen = alM ? alM[0].length : 0;
            if (
              alMarkerLen > 0 &&
              alOffset === alMarkerLen &&
              !this._sourceBlock.classList.contains("leaf-marker-active")
            ) {
              e.preventDefault();
              this._sourceBlock.classList.add("leaf-marker-active");
              var alMarker =
                this._sourceBlock.querySelector(".leaf-list-marker");
              var alTextNode = alMarker ? alMarker.firstChild : null;
              if (alTextNode && alTextNode.nodeType === Node.TEXT_NODE) {
                var alNewRange = document.createRange();
                alNewRange.setStart(
                  alTextNode,
                  Math.min(alMarkerLen - 1, alTextNode.textContent.length)
                );
                alNewRange.collapse(true);
                alSel.removeAllRanges();
                alSel.addRange(alNewRange);
                this._refreshSourceBlock();
              }
              return;
            }
          }
        }
      }

      // Backspace inside an empty `<li>`: merge back into the
      // previous list item rather than letting Chrome's default exit
      // the list to a sibling `<p>`. The exit behavior leaves the
      // user stuck in a paragraph below the list — subsequent Enters
      // create `<p>`s instead of continuing the list, which the user
      // doesn't expect after just deleting the line they typed.
      if (
        (this._mode === "visual" || this._mode === "hybrid") &&
        !mod &&
        e.key === "Backspace"
      ) {
        var bsBlock = this._getCurrentBlock();
        if (
          bsBlock &&
          bsBlock.tagName &&
          bsBlock.tagName.toLowerCase() === "li"
        ) {
          var bsLiText = (bsBlock.textContent || "")
            .replace(/[​ ]/g, "")
            .trim();
          if (bsLiText === "") {
            e.preventDefault();
            var bsList = bsBlock.parentNode;
            var prevLi = bsBlock.previousElementSibling;
            if (
              prevLi &&
              prevLi.tagName &&
              prevLi.tagName.toLowerCase() === "li"
            ) {
              // Merge: drop the empty `<li>`, place caret at the
              // logical end of the previous item so the next Enter
              // builds a fresh sibling.
              bsList.removeChild(bsBlock);
              this._forgetSourceBlock(bsBlock);
              var bsRange = document.createRange();
              var lastNode = prevLi.lastChild;
              while (
                lastNode &&
                lastNode.nodeType === Node.ELEMENT_NODE &&
                lastNode.firstChild
              ) {
                lastNode = lastNode.lastChild;
              }
              if (lastNode && lastNode.nodeType === Node.TEXT_NODE) {
                bsRange.setStart(lastNode, lastNode.textContent.length);
              } else {
                bsRange.setStart(prevLi, prevLi.childNodes.length);
              }
              bsRange.collapse(true);
              var bsSel = window.getSelection();
              bsSel.removeAllRanges();
              bsSel.addRange(bsRange);
              this._visualEl.dispatchEvent(
                new Event("input", { bubbles: true })
              );
              return;
            }
            // No previous list item — this is the only `<li>` in
            // its list. Replace the whole list with a fresh `<p>`
            // so the user can keep typing without getting stuck in
            // an empty list.
            var bsListParent = bsList && bsList.parentNode;
            if (bsListParent) {
              var bsP = document.createElement("p");
              bsP.appendChild(document.createElement("br"));
              bsListParent.replaceChild(bsP, bsList);
              this._forgetSourceBlock(bsBlock);
              var bsRange2 = document.createRange();
              bsRange2.setStart(bsP, 0);
              bsRange2.collapse(true);
              var bsSel2 = window.getSelection();
              bsSel2.removeAllRanges();
              bsSel2.addRange(bsRange2);
              this._visualEl.dispatchEvent(
                new Event("input", { bubbles: true })
              );
            }
            return;
          }
        }
      }

      // Hybrid source-mode Enter: split the block's source string at
      // the cursor offset, keep the first half in the original block
      // (which then exits source mode and renders), open a new
      // `<p data-leaf-source>` for the second half, and move the
      // cursor there. Chrome's default Enter handling can't reliably
      // split content that includes the hidden marker spans —
      // splitting at `*|*bold**` typically dumps the user into a
      // fresh empty `<p>` and leaves the formatted run untouched.
      if (
        this._mode === "hybrid" &&
        !mod &&
        !e.shiftKey &&
        e.key === "Enter" &&
        this._sourceBlock &&
        this._sourceBlock.isConnected
      ) {
        if (this._maybeHandleSourceEnter()) {
          e.preventDefault();
          return;
        }
      }

      // Hybrid: if the cursor is logically past the bolded body (inside the
      // trailing decoration block, at the wrapper end, etc.) and the user
      // is about to insert a character, intercept and insert the char
      // outside the wrapper ourselves. preventDefault avoids browsers that
      // cache the selection at keydown-fire-time and would otherwise insert
      // at the original (inside-wrapper) position regardless of any mid-
      // handler selection moves.
      if (
        this._mode === "hybrid" &&
        !mod &&
        e.key &&
        e.key.length === 1
      ) {
        if (this._maybeRedirectPastTrailingBlock(e.key)) {
          e.preventDefault();
          return;
        }
      }

      // Arrow up/down crossing an `<hr>` boundary swaps it for an
      // editable `<p data-leaf-hr-source>---</p>` so the user can land
      // ON the rule with their cursor instead of skipping past it.
      if (
        (this._mode === "visual" || this._mode === "hybrid") &&
        !mod &&
        !e.shiftKey &&
        (e.key === "ArrowDown" || e.key === "ArrowUp")
      ) {
        if (this._maybeArrowIntoHr(e.key)) {
          e.preventDefault();
          return;
        }
      }

      // Lower-cased: with Shift held the key is reported as "X", which the
      // strikethrough shortcut never matched.
      var fmtKey = (e.key || "").toLowerCase();
      if (
        mod &&
        !e.altKey &&
        ((!e.shiftKey && (fmtKey === "b" || fmtKey === "i")) || (e.shiftKey && fmtKey === "x"))
      ) {
        e.preventDefault();
        if (fmtKey === "b" && this._isInsideHeading()) return;
        if (this._toggleInlineFormat(fmtKey === "b" ? "bold" : fmtKey === "i" ? "italic" : "strike")) {
          return;
        }
        var preSnapshot = this._snapshotFormattingElements();
        var cmd =
          fmtKey === "b"
            ? "bold"
            : fmtKey === "i"
              ? "italic"
              : "strikeThrough";
        document.execCommand(cmd, false, null);
        this._updateToolbarState();
        if (!this._refreshHybridSourceBlockAfterToolbarAction()) {
          this._deferredSyntaxRefresh(preSnapshot);
        }
        return;
      }
      if (mod && e.key === "u") {
        e.preventDefault();
        document.execCommand("underline", false, null);
        return;
      }
      if (mod && e.key === "k") {
        e.preventDefault();
        if (!this._denyLinks) this._insertLink();
        return;
      }

      if (e.key === "Tab" && !mod) {
        if (
          document.queryCommandState("insertUnorderedList") ||
          document.queryCommandState("insertOrderedList")
        ) {
          e.preventDefault();
          if (e.shiftKey) {
            document.execCommand("outdent", false, null);
          } else {
            document.execCommand("indent", false, null);
          }
          return;
        }
      }

      // Arrow-out-of-formatting: when the cursor is at the start/end of an
      // inline formatting element (bold, italic, strike, code, link,
      // spoiler, etc.) and the user presses ArrowLeft/ArrowRight, move it
      // to a definite position OUTSIDE the element (start of the adjacent
      // text node if there is one, otherwise insert an NBSP so the cursor
      // has a home and typing isn't pulled back inside by contenteditable
      // boundary affinity).
      //
      // Skip in hybrid mode — the user expects to navigate "through" the
      // visible markdown delimiters (e.g. the `**` decorations around a
      // bolded word). Using browser-default arrow behavior naturally gives
      // them an extra press to cross the boundary, which approximates
      // delimiter-by-delimiter movement.
      if (
        (e.key === "ArrowRight" || e.key === "ArrowLeft") &&
        !mod &&
        !e.shiftKey &&
        this._mode !== "hybrid"
      ) {
        var arrowSel = window.getSelection();
        if (
          arrowSel &&
          arrowSel.rangeCount &&
          arrowSel.isCollapsed
        ) {
          var arrowRange = arrowSel.getRangeAt(0);
          var arrowEl = this._inlineFormattingAncestor(arrowRange.endContainer);
          if (arrowEl) {
            var sPrefix = document.createRange();
            sPrefix.selectNodeContents(arrowEl);
            sPrefix.setEnd(arrowRange.endContainer, arrowRange.endOffset);
            var sLen = sPrefix.toString().length;
            var sTotal = arrowEl.textContent.length;

            var visualEl = this._visualEl;
            var landCursor = function (newRange) {
              newRange.collapse(true);
              arrowSel.removeAllRanges();
              arrowSel.addRange(newRange);
              visualEl.dispatchEvent(new Event("input", { bubbles: true }));
            };

            if (e.key === "ArrowRight" && sLen === sTotal) {
              e.preventDefault();
              var nextSib = arrowEl.nextSibling;
              var afterRange = document.createRange();
              if (
                nextSib &&
                nextSib.nodeType === Node.TEXT_NODE &&
                nextSib.textContent.length > 0
              ) {
                // Land 1 char into the next text rather than at offset 0,
                // because (nextSib, 0) is the same visual position as end
                // of the formatting wrapper — Chrome's boundary affinity
                // keeps the cursor styled "inside" until it crosses an
                // actual character. Advancing one char makes the escape
                // visible on a single press.
                afterRange.setStart(
                  nextSib,
                  Math.min(1, nextSib.textContent.length)
                );
              } else {
                // Non-breaking space: a regular trailing space at end of a
                // <p> collapses visually, leaving the cursor stuck at the
                // end of the formatting wrapper. NBSP doesn't collapse.
                var spaceR = document.createTextNode(" ");
                arrowEl.parentNode.insertBefore(
                  spaceR,
                  arrowEl.nextSibling
                );
                afterRange.setStart(spaceR, 1);
              }
              landCursor(afterRange);
              return;
            }
            if (e.key === "ArrowLeft" && sLen === 0) {
              e.preventDefault();
              var prevSib = arrowEl.previousSibling;
              var beforeRange = document.createRange();
              if (
                prevSib &&
                prevSib.nodeType === Node.TEXT_NODE &&
                prevSib.textContent.length > 0
              ) {
                beforeRange.setStart(prevSib, prevSib.textContent.length);
              } else {
                var spaceL = document.createTextNode(" ");
                arrowEl.parentNode.insertBefore(spaceL, arrowEl);
                beforeRange.setStart(spaceL, 0);
              }
              landCursor(beforeRange);
              return;
            }
          }
        }
      }

      if (e.key === "Enter" && !e.shiftKey) {
        // If the cursor is inside an inline formatting element (bold,
        // italic, strike, code, link, spoiler, etc.), break out of it:
        // insert a fresh <p> after the current block and move the cursor
        // there. Otherwise the browser would split the wrapper into the
        // new paragraph, making every subsequent paragraph carry the same
        // formatting.
        var sel = window.getSelection();
        if (sel && sel.rangeCount && sel.isCollapsed) {
          var fmt = this._inlineFormattingAncestor(sel.anchorNode);
          if (fmt) {
            var blockOfFmt = this._getCurrentBlock();
            var inSource =
              this._sourceBlock && this._sourceBlock.contains(sel.anchorNode);
            if (blockOfFmt && blockOfFmt.parentNode) {
              e.preventDefault();
              var newP = document.createElement(
                blockOfFmt.tagName.toLowerCase() === "li" ? "li" : "p"
              );
              if (!inSource) {
                // What follows the caret moves to the new block, its
                // wrappers split along with it, so Enter in the middle of a
                // bold run divides the paragraph instead of leaving the
                // rest of the line behind.
                var tail = sel.getRangeAt(0).cloneRange();
                tail.setEndAfter(blockOfFmt.lastChild);
                newP.appendChild(tail.extractContents());
                this._dropEmptyInlines(blockOfFmt);
                this._dropEmptyInlines(newP);
                if (!meaningfulText(blockOfFmt.textContent) && !blockOfFmt.querySelector("img")) {
                  blockOfFmt.innerHTML = "<br>";
                }
              }
              if (!meaningfulText(newP.textContent) && !newP.querySelector("img")) {
                newP.innerHTML = "<br>";
              }
              blockOfFmt.parentNode.insertBefore(
                newP,
                blockOfFmt.nextSibling
              );
              var nr = document.createRange();
              var firstText = this._firstTextNode(newP);
              if (firstText) nr.setStart(firstText, 0);
              else nr.setStart(newP, 0);
              nr.collapse(true);
              sel.removeAllRanges();
              sel.addRange(nr);
              this._visualEl.dispatchEvent(
                new Event("input", { bubbles: true })
              );
              return;
            }
          }
        }

        var block = this._getCurrentBlock();
        // Blockquote: same two-step UX as lists. Enter on a non-empty
        // line splits inside the `<blockquote>` (browser default does
        // this — we don't intercept); Enter on an EMPTY line at the
        // end of the quote exits the quote, with a fresh `<p>` placed
        // after the `<blockquote>`. Shift+Enter (further down) always
        // inserts a `<br>` soft break, regardless of emptiness.
        var bqQuote = null;
        if (
          block &&
          block.tagName &&
          block.tagName.toLowerCase() === "blockquote"
        ) {
          bqQuote = block;
        } else if (
          block &&
          block.parentNode &&
          block.parentNode.tagName &&
          block.parentNode.tagName.toLowerCase() === "blockquote"
        ) {
          bqQuote = block.parentNode;
        }
        if (bqQuote) {
          var bqInnerBlock = bqQuote === block ? bqQuote : block;
          var bqInnerEmpty =
            (bqInnerBlock.textContent || "")
              .replace(/[​ ]/g, "")
              .trim() === "";
          if (bqInnerEmpty) {
            e.preventDefault();
            var bqAfter = document.createElement("p");
            bqAfter.appendChild(document.createElement("br"));
            if (bqQuote.parentNode) {
              bqQuote.parentNode.insertBefore(bqAfter, bqQuote.nextSibling);
            }
            // Drop the empty inner block (or the whole blockquote if
            // that was the only thing left in it).
            if (bqInnerBlock !== bqQuote && bqInnerBlock.parentNode) {
              bqInnerBlock.parentNode.removeChild(bqInnerBlock);
            }
            if (!bqQuote.firstChild) {
              bqQuote.parentNode.removeChild(bqQuote);
            }
            var bqRange = document.createRange();
            bqRange.setStart(bqAfter, 0);
            bqRange.collapse(true);
            var bqSel = window.getSelection();
            bqSel.removeAllRanges();
            bqSel.addRange(bqRange);
            this._visualEl.dispatchEvent(
              new Event("input", { bubbles: true })
            );
            return;
          }
          // Non-empty line in the blockquote — let the browser's
          // default Enter split the line into a new `<p>` inside the
          // quote, matching list-item continuation behavior.
        }

        // Enter inside an `<li>`: Chrome's default usually splits the
        // item into a new sibling `<li>`, but after a prior list-exit
        // (empty-item + Enter → `<p>`) or after editing operations
        // that leave the list in an odd state, the default can fall
        // through to a plain `<p>` instead. Handle the split manually
        // so the list always continues — empty item still exits to a
        // `<p>` below as expected.
        if (block && block.tagName && block.tagName.toLowerCase() === "li") {
          var liParent = block.parentNode;
          var isTaskLi = block.classList && block.classList.contains("leaf-task");
          var liText = (block.textContent || "").replace(/[​ ]/g, "").trim();
          if (liText === "") {
            e.preventDefault();

            // Enter on an empty item leaves the list — at the end of a
            // list and in the middle of one alike, the way Obsidian reads
            // it. Mid-list, the items below move into a fresh list under
            // the exit paragraph, so the list visibly divides in two — and
            // with nothing forcing the tail's numbering, a divided 1-6
            // reads 1-3, text, 1-3. Rejoining is the merge pass's job:
            // delete the divider and the halves become 1-6 again.
            var liGrandparent = liParent && liParent.parentNode;
            if (liGrandparent && liParent) {
              var trailingItems = [];
              var trailSib = block.nextSibling;
              while (trailSib) {
                var trailNext = trailSib.nextSibling;
                trailingItems.push(trailSib);
                trailSib = trailNext;
              }

              liParent.removeChild(block);

              var exitRange = document.createRange();

              // Empty paragraph divider — a real, draggable block. For a
              // middle item the trailing items move into a new list below
              // it, so the list visibly divides in two with an editable
              // empty line between. For the last item it's just the exit
              // paragraph after the list.
              var exitP = document.createElement("p");
              exitP.appendChild(document.createElement("br"));
              liGrandparent.insertBefore(exitP, liParent.nextSibling);

              if (trailingItems.length) {
                var splitList = document.createElement(
                  liParent.tagName.toLowerCase()
                );
                for (var si = 0; si < trailingItems.length; si++) {
                  splitList.appendChild(trailingItems[si]);
                }
                liGrandparent.insertBefore(splitList, exitP.nextSibling);
              }

              exitRange.setStart(exitP, 0);

              if (!liParent.firstChild) {
                liGrandparent.removeChild(liParent);
              }

              exitRange.collapse(true);
              var exitSel = window.getSelection();
              exitSel.removeAllRanges();
              exitSel.addRange(exitRange);
              this._visualEl.dispatchEvent(
                new Event("input", { bubbles: true })
              );
            }
            return;
          }
          // Non-empty `<li>`: split at the cursor so content after the
          // caret moves into a fresh sibling `<li>`.
          e.preventDefault();
          var liSel = window.getSelection();
          var liRange = liSel.getRangeAt(0);
          var newLi = document.createElement("li");
          // Continue the checklist: a new task item carries its own
          // (unchecked) checkbox box; the text after the caret follows it.
          if (isTaskLi) {
            newLi.className = "leaf-task";
            newLi.setAttribute("data-checked", "false");
            var newTaskBox = document.createElement("span");
            newTaskBox.className = "leaf-task-box";
            newTaskBox.setAttribute("contenteditable", "false");
            newLi.appendChild(newTaskBox);
          }
          var afterRange = document.createRange();
          afterRange.setStart(liRange.startContainer, liRange.startOffset);
          afterRange.setEndAfter(block.lastChild || block);
          var afterFragment = afterRange.extractContents();
          newLi.appendChild(afterFragment);
          // ZWSP placeholder — Chrome's caret affinity in an empty
          // `<li>` with just a `<br>` filler tends to hide the cursor
          // until the user types something (and the list-item number
          // / bullet sometimes hides too). A zero-width-space text
          // node gives the cursor a real text-node home so it renders
          // immediately; the ZWSP is stripped from markdown output by
          // the existing `_serializeBlockInline` / `htmlToMarkdown`
          // scrubbers.
          // A task item always has the box as firstChild, so emptiness is
          // measured by the lack of a text node after it.
          this._ensureListItemPlaceholder(newLi);
          liParent.insertBefore(newLi, block.nextSibling);
          // The item we split away from can be left blank too — splitting at
          // the very start of a line moves everything into the new item.
          this._ensureListItemPlaceholder(block);
          var liNewRange = document.createRange();
          var firstText = this._firstTextDescendant(newLi);
          if (firstText) {
            // Land cursor AFTER the ZWSP so the next keystroke types
            // past it (the ZWSP is invisible but acts as the caret
            // anchor until real text replaces the gap).
            var offsetInText =
              firstText.textContent === "​"
                ? 1
                : 0;
            liNewRange.setStart(firstText, offsetInText);
          } else {
            liNewRange.setStart(newLi, 0);
          }
          liNewRange.collapse(true);
          liSel.removeAllRanges();
          liSel.addRange(liNewRange);
          this._visualEl.dispatchEvent(
            new Event("input", { bubbles: true })
          );
          return;
        }
      }

      if (e.key === "Enter" && e.shiftKey) {
        // Force a soft break inside the current block. Some browsers
        // (notably Chromium with defaultParagraphSeparator set to "p")
        // wrap insertHTML output in a new <p> when the cursor is at the
        // end of a block — manually inserting a <br> via the Range API
        // sidesteps that and guarantees the break stays inside the
        // current parent.
        e.preventDefault();
        var sel = window.getSelection();
        if (!sel || !sel.rangeCount) return;
        var range = sel.getRangeAt(0);
        range.deleteContents();

        // Hybrid source block: its content is markdown text, where a soft
        // break is a literal "\n" (rendered by `white-space: pre-wrap`).
        // A <br> there was re-serialized by the refresh with the caret
        // still in front of it, so the next word landed before the break.
        // The caret's block may not have opened as source yet (Chromium
        // fires selectionchange late after a click or End), so open it now.
        if (this._mode === "hybrid" && range.collapsed) {
          this._updateSourceBlock();
          if (sel.rangeCount) range = sel.getRangeAt(0);
        }
        if (
          this._mode === "hybrid" &&
          this._sourceBlock &&
          this._sourceBlock.isConnected &&
          this._sourceBlock.contains(range.startContainer)
        ) {
          this._insertSourceLineBreak(range, sel);
          return;
        }

        // Determine if cursor sits at the end of the current block before
        // we mutate the DOM. Using textContent length (rather than
        // checking br.nextSibling after the insert) avoids false negatives
        // when range.insertNode splits a text node and leaves an empty
        // sibling text node behind.
        var block = this._getCurrentBlock();
        var atEndOfBlock = false;
        if (block) {
          var prefix = document.createRange();
          prefix.selectNodeContents(block);
          prefix.setEnd(range.endContainer, range.endOffset);
          atEndOfBlock = prefix.toString().length === block.textContent.length;
        }

        var br = document.createElement("br");
        range.insertNode(br);

        // At end of a block the inserted <br> alone has no visible height
        // — append a filler <br> so the cursor lands on a visible empty
        // line. This is the standard contenteditable trick. Mark it with
        // data-leaf-filler so htmlToMarkdown emits "" for it and the
        // <br><br> pair doesn't round-trip as a paragraph break.
        if (atEndOfBlock) {
          var filler = document.createElement("br");
          filler.setAttribute("data-leaf-filler", "");
          br.parentNode.insertBefore(filler, br.nextSibling);
        }

        var newRange = document.createRange();
        newRange.setStartAfter(br);
        newRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(newRange);

        this._visualEl.dispatchEvent(new Event("input", { bubbles: true }));
        return;
      }
    },

    // Shift+Enter inside a hybrid source block: a "\n" in its text, the
    // caret after it. pre-wrap shows no line after a trailing newline, and
    // a caret placed there snaps back in front of it, so a break at the end
    // also gets a filler <br> (`data-leaf-filler`, which every serializer
    // skips) for the new line to sit on. The next refresh drops it once
    // there is text after the break.
    _insertSourceLineBreak: function (range, sel) {
      var block = this._sourceBlock;
      var text = document.createTextNode("\n");
      if (!(block.textContent || "").replace(/[\u200B\uFEFF]/g, "")) {
        // An empty block's lone <br> is its placeholder; next to real text
        // it would serialize as a second break.
        while (block.firstChild) block.removeChild(block.firstChild);
        block.appendChild(text);
      } else {
        range.insertNode(text);
      }
      var after = document.createRange();
      after.setStart(text, 1);
      after.collapse(true);
      sel.removeAllRanges();
      sel.addRange(after);

      this._refreshSourceBlock();

      if (/\n$/.test(block.textContent || "")) {
        var last = block.lastChild;
        while (last && last.nodeType !== Node.TEXT_NODE && last.lastChild) last = last.lastChild;
        var filler = document.createElement("br");
        filler.setAttribute("data-leaf-filler", "");
        block.appendChild(filler);
        if (last && last.nodeType === Node.TEXT_NODE) {
          var end = document.createRange();
          end.setStart(last, last.textContent.length);
          end.collapse(true);
          sel.removeAllRanges();
          sel.addRange(end);
        }
      }
      this._visualEl.dispatchEvent(new Event("input", { bubbles: true }));
    },

    // Copy or cut a checklist row — or a run of them — with the checkboxes.
    //
    // The box holds no text, so native copy gives just the labels: paste the
    // row anywhere and its state is gone. When the selection covers whole
    // task rows and nothing else, the clipboard gets the real thing instead —
    // GFM markdown as text ("- [x] label") for editors that read text, and
    // GFM html (li > input[type=checkbox]) for the html path, which is what
    // our own paste rebuilds a working checkbox from. Anything messier than
    // whole rows — half a row, a row plus a paragraph — stays with the
    // native behaviour rather than guessing.
    // `<li><input type="checkbox"> label` → a working task item. The input
    // is interchange, not furniture: left in place it would be an editable
    // form control inside the content, serialized as nothing.
    _adoptPastedCheckboxes: function (container) {
      var boxes = container.querySelectorAll('li > input[type="checkbox"]');

      for (var i = 0; i < boxes.length; i++) {
        var input = boxes[i];
        var li = input.parentNode;

        li.classList.add("leaf-task");
        li.setAttribute(
          "data-checked",
          input.checked || input.hasAttribute("checked") ? "true" : "false"
        );

        var box = document.createElement("span");
        box.className = "leaf-task-box";
        box.setAttribute("contenteditable", "false");
        li.replaceChild(box, input);

        // The interchange form puts a space between the input and the label;
        // ours puts the label straight after the box.
        var after = box.nextSibling;
        if (after && after.nodeType === Node.TEXT_NODE) {
          after.textContent = after.textContent.replace(/^[\s\u00a0]+/, "");
        }
      }
    },

    _onCopyOrCut: function (e) {
      var clipboardData = e.clipboardData || window.clipboardData;
      if (!clipboardData || !this._visualEl) return;
      if (this._mode !== "visual" && this._mode !== "hybrid") return;

      var sel = window.getSelection();
      if (!sel || !sel.rangeCount || sel.isCollapsed) return;

      var range = sel.getRangeAt(0);
      if (!this._visualEl.contains(range.commonAncestorContainer)) return;

      var covered = this._coveredListItems(range);
      if (!covered.length) return;

      // Whole rows and nothing else: the selection's own text must be the
      // rows' text and no more, or this is a mixed selection native copy
      // understands better. Compared with ALL whitespace removed, against
      // the TOP rows' full text (a nested row's text is inside its
      // parent's); a row mid-edit also carries its marker as span text,
      // which is representation, not extra content.
      var scrub = function (text) {
        return (text || "").replace(/[\u200B\uFEFF\s\u00a0]/g, "");
      };
      var rowText = covered
        .filter(function (item) {
          return item.top;
        })
        .map(function (item) {
          return item.li.textContent;
        })
        .join("");
      if (scrub(range.toString()) !== scrub(rowText)) return;

      var markdown = covered
        .map(function (item) {
          return item.indent + item.marker + item.label;
        })
        .join("\n");

      e.preventDefault();
      clipboardData.setData("text/plain", markdown);
      clipboardData.setData("text/html", this._coveredItemsHtml(covered));

      if (e.type === "cut" && !this._readonly) {
        for (var i = 0; i < covered.length; i++) {
          if (!covered[i].top) continue;
          var li = covered[i].li;
          var list = li.parentNode;
          if (!list) continue;
          this._forgetSourceBlock(li);
          list.removeChild(li);
          // A list with nothing left in it is not a list.
          if (!list.firstElementChild && list.parentNode) {
            list.parentNode.removeChild(list);
          }
        }
        this._visualEl.dispatchEvent(new Event("input", { bubbles: true }));
      }
    },

    // The covered rows as html for the clipboard: their real list structure,
    // cloned, with the editor's furniture swapped for interchange — each
    // task box becomes input[type=checkbox], which is what our own paste
    // (and GitHub's renderer) rebuilds a working checkbox from, and
    // source-marker spans go entirely.
    _coveredItemsHtml: function (covered) {
      var container = document.createElement("div");
      var currentList = null;
      var currentSource = null;

      for (var i = 0; i < covered.length; i++) {
        var item = covered[i];
        if (!item.top) continue;

        var list = item.li.parentNode;
        if (list !== currentSource) {
          currentSource = list;
          currentList = document.createElement(list.tagName.toLowerCase());
          if (currentList.tagName.toLowerCase() === "ol") {
            currentList.setAttribute("start", parseInt(item.marker, 10) || 1);
          }
          container.appendChild(currentList);
        }

        var clone = item.li.cloneNode(true);

        var markers = clone.querySelectorAll(".leaf-source-marker");
        for (var m = 0; m < markers.length; m++) {
          markers[m].parentNode.removeChild(markers[m]);
        }

        // Each box reads its own row's state — a covered parent can carry
        // covered children with states of their own — BEFORE the editor
        // attributes are stripped.
        var boxes = clone.querySelectorAll(".leaf-task-box");
        for (var b = 0; b < boxes.length; b++) {
          var box = boxes[b];
          var row = box.parentNode;
          while (row && row.tagName && row.tagName.toLowerCase() !== "li") {
            row = row.parentNode;
          }

          var input = document.createElement("input");
          input.setAttribute("type", "checkbox");
          if (row && row.getAttribute("data-checked") === "true") {
            input.setAttribute("checked", "");
          }

          box.parentNode.replaceChild(input, box);
          input.parentNode.insertBefore(
            document.createTextNode(" "),
            input.nextSibling
          );
        }

        var rows = [clone].concat(
          Array.prototype.slice.call(clone.querySelectorAll("li"))
        );
        for (var a = 0; a < rows.length; a++) {
          rows[a].removeAttribute("data-leaf-source");
          rows[a].removeAttribute("class");
          rows[a].removeAttribute("data-checked");
        }

        currentList.appendChild(clone);
      }

      return container.innerHTML.replace(/[\u200B\uFEFF]/g, "");
    },

    // The literal marker a row would show in source form: "- ", "3. ",
    // "3. [x] ". One computation for the selection reveal and the clipboard,
    // so what looks selected and what copies never disagree.
    _listItemMarker: function (li) {
      var list = li.parentNode;
      var tag = list && list.tagName ? list.tagName.toLowerCase() : "";
      var marker;

      if (tag === "ol") {
        var startAttr = parseInt(list.getAttribute("start"), 10);
        var start = isNaN(startAttr) ? 1 : startAttr;
        marker = Array.prototype.indexOf.call(list.children, li) + start + ". ";
      } else {
        marker = "- ";
      }

      if (li.classList && li.classList.contains("leaf-task")) {
        marker += li.getAttribute("data-checked") === "true" ? "[x] " : "[ ] ";
      }

      return marker;
    },

    // How deep a row sits, as the serializer's indent: two spaces per ul
    // level, three per ol, matching convertList exactly — clipboard markdown
    // that disagrees with the editor's own serializer would paste back
    // differently than it copied out.
    _listItemIndent: function (li) {
      var indent = "";
      var list = li.parentNode;

      while (list && list !== this._visualEl) {
        var host = list.parentNode;
        if (host && host.tagName && host.tagName.toLowerCase() === "li") {
          indent += list.tagName.toLowerCase() === "ol" ? "   " : "  ";
          list = host.parentNode;
        } else {
          break;
        }
      }

      return indent;
    },

    // The list rows whose visible text the range covers entirely, in
    // document order, with marker, label and depth read off the DOM.
    _coveredListItems: function (range) {
      var items = this._visualEl.querySelectorAll("li");
      var covered = [];

      for (var i = 0; i < items.length; i++) {
        var li = items[i];
        var first = this._firstTextDescendant(li);
        var walker = document.createTreeWalker(li, NodeFilter.SHOW_TEXT, null, false);
        var last = null;
        var node;
        while ((node = walker.nextNode())) last = node;

        if (!first || !last) continue;

        var inRange;
        try {
          inRange =
            range.comparePoint(first, 0) === 0 &&
            range.comparePoint(last, last.textContent.length) === 0;
        } catch (err) {
          inRange = false;
        }
        if (!inRange) continue;

        // The label is the row's OWN text: minus its chrome (the box holds
        // none, but a row mid-edit carries its marker as literal span text)
        // and minus any nested list, whose rows speak for themselves.
        var clone = li.cloneNode(true);
        var chrome = clone.querySelectorAll(
          ".leaf-task-box, .leaf-source-marker, ul, ol"
        );
        for (var c = 0; c < chrome.length; c++) {
          chrome[c].parentNode.removeChild(chrome[c]);
        }

        // A row whose ancestor row is also covered rides along inside it —
        // the clipboard html and cut act only on the top of each covered
        // subtree.
        var top = true;
        for (var t = 0; t < covered.length; t++) {
          if (covered[t].li.contains(li)) {
            top = false;
            break;
          }
        }

        covered.push({
          li: li,
          top: top,
          isTask: li.classList.contains("leaf-task"),
          checked: li.getAttribute("data-checked") === "true",
          marker: this._listItemMarker(li),
          indent: this._listItemIndent(li),
          label: clone.textContent
            .replace(/[\u200B\uFEFF]/g, "")
            .replace(/\u00a0/g, " ")
            .trim()
        });
      }

      return covered;
    },

    _onPaste: function (e) {
      var clipboardData = e.clipboardData || window.clipboardData;
      if (!clipboardData) return;

      // Pasting over everything starts from an empty document, for the
      // reason typing over everything does (see `_replaceAllContent`).
      if (this._selectionCoversAllContent()) this._replaceAllContent("");

      // 1. Image on the clipboard (screenshot, copied image). Hand the file
      //    to the host's upload flow rather than baking a giant base64 blob
      //    into the content; if no upload_handler is wired, fall back to an
      //    inline data URL so paste still does something useful.
      var imageFile = this._clipboardImageFile(clipboardData);
      if (imageFile) {
        e.preventDefault();
        this._handlePastedImage(imageFile);
        return;
      }

      // 2. "Paste as plain text" (Ctrl/Cmd+Shift+V armed the flag on keydown):
      //    insert raw text, no HTML cleaning, no autolinking.
      if (this._pasteAsPlainText) {
        this._pasteAsPlainText = false;
        var plain = clipboardData.getData("text/plain");
        if (plain) {
          e.preventDefault();
          document.execCommand("insertText", false, plain);
          return;
        }
      }

      // 3. Rich HTML — clean Word/web junk down to sane markup. HTML that is
      //    only lines of text (a chat app's copy) is taken as its plain text
      //    instead (`htmlIsPlainLines`), so markdown in it becomes blocks the
      //    way it does from a plain-text clipboard.
      var html = clipboardData.getData("text/html");
      var plainOfHtml = false;
      if (html && clipboardData.getData("text/plain") && htmlIsPlainLines(html)) {
        html = "";
        plainOfHtml = true;
      }
      if (html) {
        e.preventDefault();
        var cleaned = cleanPastedHtml(html);
        var container = document.createElement("div");
        container.innerHTML = cleaned;

        // GFM checklists — from our own copy, GitHub, or anywhere else that
        // writes `li > input[type=checkbox]` — become real task items. The
        // cleaner has already stripped classes, so this is the only form a
        // checkbox can arrive in.
        this._adoptPastedCheckboxes(container);

        // Before the single-line path below, which inserts the container's
        // markup line by line and would carry a denied link or image in.
        if (this._denyLinks) {
          container.querySelectorAll("a").forEach(function (anchor) {
            var parent = anchor.parentNode;
            while (anchor.firstChild) {
              parent.insertBefore(anchor.firstChild, anchor);
            }
            parent.removeChild(anchor);
          });
        }

        if (this._denyImages) {
          container.querySelectorAll("img").forEach(function (img) {
            img.remove();
          });
        }

        var lines = pastedLines(container);
        if (lines) {
          this._insertPastedLines(lines);
          return;
        }

        document.execCommand("insertHTML", false, container.innerHTML);
        return;
      }

      // 4. Tabular plain text (TSV/CSV) → a table.
      var text = clipboardData.getData("text/plain");
      if (
        text &&
        (this._mode === "visual" || this._mode === "hybrid") &&
        this._maybePasteTabular(text)
      ) {
        e.preventDefault();
        return;
      }

      // 4b. Plain text with markdown block syntax on more than one line — a
      //     list, headings, a quote, a fence. The browser's paste drops it
      //     into one block as text, where every line after the first read as
      //     that block's continuation (a pasted nested list came back with
      //     its siblings re-indented under the first item). Rendered by the
      //     server, the same as a loaded document, and inserted as blocks.
      //     Not inside code (a fenced block, a <pre>, an inline `code` span):
      //     there `# comment`, `- flag` and `> prompt` lines are code, and
      //     the browser's plain paste keeps them as text. Ctrl/Cmd+Shift+V
      //     (step 2) pastes plain text anywhere.
      if (
        text &&
        (this._mode === "visual" || this._mode === "hybrid") &&
        looksLikeMarkdownBlocks(text) &&
        !this._caretInCode()
      ) {
        e.preventDefault();
        this._pasteMarkdown(text);
        return;
      }

      // 5. A bare URL on the clipboard: if text is selected, turn it into a
      //    link to that URL; otherwise drop an autolinked anchor. Anything
      //    else falls through to the browser's native plain-text paste —
      //    except plain text whose clipboard also held HTML (step 3 set it
      //    aside): the browser would paste that HTML, so the lines go in here.
      if (plainOfHtml && text && !/^https?:\/\/\S+$/.test(text.trim())) {
        e.preventDefault();
        this._insertPastedLines(text.replace(/\r\n?/g, "\n").split("\n").map(escapeAttr));
        return;
      }

      if (text && !this._denyLinks && /^https?:\/\/\S+$/.test(text.trim())) {
        var url = text.trim();
        e.preventDefault();
        var sel = window.getSelection();
        if (
          sel &&
          !sel.isCollapsed &&
          this._visualEl &&
          this._visualEl.contains(sel.anchorNode)
        ) {
          document.execCommand("createLink", false, url);
        } else {
          var safe = url
            .replace(/&/g, "&amp;")
            .replace(/"/g, "&quot;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;");
          document.execCommand(
            "insertHTML",
            false,
            '<a href="' + safe + '">' + safe + "</a>"
          );
        }
        return;
      }
    },

    // Ask the server to render `text` as markdown, then put the blocks where
    // the caret was. On an empty line (or an empty editor) the line is
    // replaced by them; elsewhere they go in through insertHTML, like a rich
    // paste. No reply (an old server, a dropped socket) pastes the text.
    _pasteMarkdown: function (text) {
      var self = this;
      var sel = window.getSelection();
      var saved = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
      // Where the caret is, read now: by the reply a hybrid refresh may have
      // rebuilt the block's text nodes and left `saved` pointing nowhere.
      var spot = this._pasteSpot(saved);
      var done = false;

      var fallback = setTimeout(function () {
        if (done) return;
        done = true;
        restore();
        document.execCommand("insertText", false, text);
      }, 3000);

      function restore() {
        if (!saved || !saved.startContainer.isConnected) return;
        var s2 = window.getSelection();
        s2.removeAllRanges();
        s2.addRange(saved);
      }

      this.pushEventTo(this.el, "render_paste", { text: text }, function (reply) {
        if (done) return;
        done = true;
        clearTimeout(fallback);
        var html = reply && reply.html;
        restore();
        if (!html) {
          document.execCommand("insertText", false, text);
          return;
        }
        self._insertRenderedBlocks(html, spot);
      });
    },

    // Is the caret in code? A rendered <pre>/<code>, or — in a hybrid block
    // open as source, whose inline code is plain backticked text — after an
    // odd number of backticks, or in a block whose source opens a fence.
    _caretInCode: function () {
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount || !this._visualEl) return false;
      var node = sel.anchorNode;
      var el = node && (node.nodeType === 1 ? node : node.parentNode);
      if (!el || !this._visualEl.contains(el)) return false;
      if (el.closest && el.closest("pre, code")) return true;
      var block = this._sourceBlock;
      if (!block || !block.isConnected || !block.contains(node)) return false;
      var text = (block.textContent || "").replace(/[\u200B\uFEFF]/g, "");
      if (/^ {0,3}(```|~~~)/.test(text)) return true;
      var head = document.createRange();
      head.selectNodeContents(block);
      head.setEnd(sel.anchorNode, sel.anchorOffset);
      var ticks = (head.toString().replace(/\\`/g, "").match(/`/g) || []).length;
      return ticks % 2 === 1;
    },

    // The top-level block holding `range`, and whether the caret is at its
    // start or end (ignoring placeholder characters).
    _pasteSpot: function (range) {
      var v = this._visualEl;
      if (!v || !range || !v.contains(range.startContainer)) return null;
      var block = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentNode;
      while (block && block.parentNode !== v) block = block.parentNode;
      if (!block) return null;
      var clean = function (t) { return (t || "").replace(/[\u200B\uFEFF]/g, "").replace(/[\s\u00a0]+$/, ""); };
      var before = document.createRange();
      before.selectNodeContents(block);
      before.setEnd(range.startContainer, range.startOffset);
      var head = clean(before.toString());
      var all = clean(block.textContent);
      var spot = { block: block, atStart: head.replace(/^[\s\u00a0]+/, "") === "", atEnd: head.length >= all.length, range: range.cloneRange() };
      // A block open as source holds markdown text; remember the split
      // point as an offset into it, which survives the refresh rebuilding
      // its text nodes before the reply comes back.
      if (block.hasAttribute("data-leaf-source")) {
        spot.sourceText = block.textContent || "";
        spot.sourceOffset = this._textOffsetInBlock(block, range.startContainer, range.startOffset);
      }
      return spot;
    },

    _insertRenderedBlocks: function (html, spot) {
      var v = this._visualEl;
      if (!v) return;
      this._historyCaptureNow("paste-markdown");

      var container = document.createElement("div");
      container.innerHTML = html;
      this._normalizeRenderedHtml(container);
      var nodes = Array.prototype.slice.call(container.childNodes).filter(function (n) {
        return n.nodeType === 1 || (n.nodeType === 3 && n.textContent.trim());
      });
      if (!nodes.length) return;

      var isBlank = function (el) {
        return !(el.textContent || "").replace(/[\s\u200B\uFEFF\u00a0]/g, "") &&
          !el.querySelector("img, video, iframe, hr, table, input");
      };

      if (spot && !spot.block.isConnected) spot = null;
      var sel = window.getSelection();
      if (!spot && sel && sel.rangeCount) spot = this._pasteSpot(sel.getRangeAt(0));
      var block = spot && spot.block;

      var last = nodes[nodes.length - 1];
      if (isBlank(v) || !block || isBlank(block)) {
        if (isBlank(v)) {
          v.innerHTML = "";
          nodes.forEach(function (n) { v.appendChild(n); });
        } else if (block) {
          nodes.forEach(function (n) { v.insertBefore(n, block); });
          v.removeChild(block);
        } else {
          nodes.forEach(function (n) { v.appendChild(n); });
        }
        if (this._sourceBlock && !this._sourceBlock.isConnected) this._sourceBlock = null;
        this._ensureListItemPlaceholders(v);
        this._placeCaretAtEdge(last, true);
      } else if (spot.atEnd || spot.atStart) {
        // After (or before) the line the caret was on, which stays as it is.
        var ref = spot.atEnd ? block.nextSibling : block;
        nodes.forEach(function (n) { v.insertBefore(n, ref); });
        if (this._sourceBlock && !this._sourceBlock.isConnected) this._sourceBlock = null;
        this._ensureListItemPlaceholders(v);
        this._placeCaretAtEdge(last, true);
      } else if (block.tagName !== "LI" && block.tagName !== "UL" && block.tagName !== "OL" &&
                 (spot.sourceOffset != null || (spot.range && spot.range.startContainer.isConnected))) {
        // In the middle of a line: split it, and put the blocks between the
        // two halves — "Hello |world" + a list is "Hello", the list, "world".
        var tail;
        if (spot.sourceOffset != null) {
          var head = this._renderBlockFromSource(spot.sourceText.slice(0, spot.sourceOffset).replace(/[\s\u00a0]+$/, ""));
          tail = this._renderBlockFromSource(spot.sourceText.slice(spot.sourceOffset).replace(/^[\s\u00a0]+/, ""));
          v.replaceChild(head, block);
          block = head;
          if (this._sourceBlock && !this._sourceBlock.isConnected) this._sourceBlock = null;
        } else {
          var cut = spot.range.cloneRange();
          cut.setEnd(block, block.childNodes.length);
          tail = block.cloneNode(false);
          tail.appendChild(cut.extractContents());
          if (tail.firstChild && tail.firstChild.nodeType === 3) {
            tail.firstChild.textContent = tail.firstChild.textContent.replace(/^[\s\u00a0]+/, "");
          }
        }
        var after = block.nextSibling;
        nodes.forEach(function (n) { v.insertBefore(n, after); });
        v.insertBefore(tail, after);
        this._ensureListItemPlaceholders(v);
        this._placeCaretAtEdge(last, true);
      } else {
        var wrap = document.createElement("div");
        nodes.forEach(function (n) { wrap.appendChild(n); });
        document.execCommand("insertHTML", false, wrap.innerHTML);
        if (this._sourceBlock && !this._sourceBlock.isConnected) this._sourceBlock = null;
        this._ensureListItemPlaceholders(v);
      }

      this._lastSourceStateKey = null;
      this._updateSourceBlock();
      this._debouncedPushVisualChange();
      this._updateCounts();
    },

    // Markdown rendering trims the spaces at the end of the text, so a host's
    // "Project: " came back as "Project:" and the next word typed ran into
    // it. Put them back as no-break spaces, the form a browser itself uses
    // for a trailing space; both serializers read them as plain spaces.
    _keepTrailingSpaces: function (markdown) {
      var m = / +$/.exec(markdown || "");
      var v = this._visualEl;
      if (!m || !v || !/\S/.test(markdown)) return;
      var walker = document.createTreeWalker(v, NodeFilter.SHOW_TEXT, null);
      var lastText = null;
      while (walker.nextNode()) {
        if (walker.currentNode.textContent.replace(/[\u200B\uFEFF]/g, "").length) lastText = walker.currentNode;
      }
      if (!lastText) return;
      var pad = "";
      for (var i = 0; i < m[0].length; i++) pad += "\u00a0";
      lastText.textContent = lastText.textContent.replace(/[ \u00a0]+$/, "") + pad;
    },

    // The caret at the very end (or start) of `el`'s text: inside its last
    // (first) text node, never after a nested list or outside the block. A
    // block with no text gets it in front of its placeholder <br>.
    _placeCaretAtEdge: function (el, atEnd) {
      if (!el) return;
      var node = el;
      while (node.nodeType === 1 && node.childNodes.length) {
        var kids = Array.prototype.filter.call(node.childNodes, function (c) {
          return !(c.nodeType === 3 && !c.textContent.length) &&
            !(c.nodeType === 1 && c.tagName === "BR" && c.hasAttribute("data-leaf-filler"));
        });
        if (!kids.length) break;
        var next = atEnd ? kids[kids.length - 1] : kids[0];
        if (next.nodeType === 1 && next.tagName === "BR") break;
        if (next.nodeType === 1 && next.getAttribute("contenteditable") === "false") break;
        node = next;
      }
      var range = document.createRange();
      if (node.nodeType === 3) {
        range.setStart(node, atEnd ? node.textContent.length : 0);
      } else {
        var brKid = node.lastChild && node.lastChild.tagName === "BR" ? node.lastChild : null;
        if (brKid && atEnd) range.setStartBefore(brKid);
        else range.setStart(node, atEnd ? node.childNodes.length : 0);
      }
      range.collapse(true);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    },

    // A line that ends in formatting leaves the caret inside it: in
    // `<b>bold|</b>`, or in the block that shows its source, in front of the
    // closing marker (`**bold|**`). A paragraph break made there splits the
    // formatting: the marker moved down to the next line, and every pasted
    // line after a bold one came out bold. The caret is stepped out past the
    // end of each inline element it is at the end of.
    _caretOutOfInlineEnd: function () {
      var sel = window.getSelection();
      if (!sel.rangeCount || !sel.isCollapsed) return;
      var block = this._getCurrentBlock();
      if (!block) return;

      var node = sel.anchorNode;
      var offset = sel.anchorOffset;
      var moved = false;

      for (;;) {
        if (node === block || !block.contains(node)) break;
        if (node.nodeType === Node.TEXT_NODE) {
          if (offset < node.nodeValue.length) break;
          offset = Array.prototype.indexOf.call(node.parentNode.childNodes, node) + 1;
          node = node.parentNode;
          continue;
        }
        // Only empty text and the closing source marker may follow.
        var atEnd = true;
        for (var i = offset; i < node.childNodes.length; i++) {
          var next = node.childNodes[i];
          var blank = next.nodeType === Node.TEXT_NODE && !next.nodeValue.length;
          var closer =
            next.nodeType === Node.ELEMENT_NODE &&
            next.classList.contains("leaf-source-marker") &&
            i === node.childNodes.length - 1;
          if (!blank && !closer) {
            atEnd = false;
            break;
          }
        }
        if (!atEnd) break;
        offset = Array.prototype.indexOf.call(node.parentNode.childNodes, node) + 1;
        node = node.parentNode;
        moved = true;
      }

      if (!moved) return;
      var range = document.createRange();
      range.setStart(node, offset);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    },

    // A new paragraph starts with empty copies of the formatting the line
    // above ended in (`<p><b><br></b></p>`): the browser carries it over so
    // that typing goes on in bold. A pasted line brings its own formatting,
    // and inserted into those copies it came out bold as well, or as text
    // inside a source marker. The empty copies around the caret are removed.
    _dropEmptyInlineAtCaret: function () {
      var sel = window.getSelection();
      if (!sel.rangeCount || !sel.isCollapsed) return;
      var block = this._getCurrentBlock();
      if (!block || !block.contains(sel.anchorNode) || sel.anchorNode === block) return;

      var top = null;
      for (var node = sel.anchorNode; node && node !== block; node = node.parentNode) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        if (/[^\u200B\s]/.test(node.textContent) || node.querySelector("img")) break;
        top = node;
      }
      if (!top) return;

      var parent = top.parentNode;
      var index = Array.prototype.indexOf.call(parent.childNodes, top);
      parent.removeChild(top);
      if (!block.childNodes.length) block.appendChild(document.createElement("br"));

      var range = document.createRange();
      range.setStart(parent, Math.min(index, parent.childNodes.length));
      if (parent === block && block.firstChild && block.firstChild.tagName === "BR" && block.childNodes.length === 1) {
        range.setStart(block, 0);
      }
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    },

    // Select the text of the block `target` is in: a paragraph, a heading,
    // a list item (without the lists nested in it) or a table cell. Code
    // blocks keep the browser's own triple click, which takes one line of
    // code. False when there is nothing here to select.
    _selectClickedBlock: function (target) {
      var root = this._visualEl;
      var node = target && target.nodeType === Node.TEXT_NODE ? target.parentNode : target;
      if (!node || node === root || !root.contains(node)) return false;

      var block = null;
      for (var el = node; el && el !== root; el = el.parentNode) {
        if (el.tagName === "PRE" || el.getAttribute("contenteditable") === "false") return false;
        if (!block && /^(P|H[1-6]|LI|TD|TH|SUMMARY|DT|DD)$/.test(el.tagName)) block = el;
      }
      if (!block) return false;

      var range = document.createRange();
      range.selectNodeContents(block);
      for (var i = 0; i < block.childNodes.length; i++) {
        var child = block.childNodes[i];
        if (child.nodeType === Node.ELEMENT_NODE && (child.tagName === "UL" || child.tagName === "OL")) {
          // Not the line break the markup has in front of the nested list.
          var end = i;
          while (
            end > 0 &&
            block.childNodes[end - 1].nodeType === Node.TEXT_NODE &&
            !/\S/.test(block.childNodes[end - 1].nodeValue)
          ) {
            end--;
          }
          range.setEnd(block, end);
          break;
        }
      }
      if (range.collapsed || !/[^\u200B\s]/.test(range.toString())) return false;

      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      return true;
    },

    // Everything is replaced by one paragraph holding `text` (or an empty
    // one), with the caret at its end. One step on the undo stack.
    _replaceAllContent: function (text) {
      this._historyCaptureNow("replace-all");
      var p = document.createElement("p");
      if (text) p.appendChild(document.createTextNode(text === " " ? "\u00A0" : text));
      else p.appendChild(document.createElement("br"));
      this._visualEl.innerHTML = "";
      this._visualEl.appendChild(p);
      this._sourceBlock = null;
      this._dragHandleBlock = null;

      var range = document.createRange();
      if (text) range.setStart(p.firstChild, p.firstChild.nodeValue.length);
      else range.setStart(p, 0);
      range.collapse(true);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);

      this._visualEl.dispatchEvent(new Event("input", { bubbles: true }));
    },

    // The word at a caret position in a text node, as offsets in that node.
    // Between words it is the one before; with none there, the one after
    // (or, with `touchingOnly`, no word). Null when there is none.
    _wordAt: function (node, offset, touchingOnly) {
      if (!node || node.nodeType !== Node.TEXT_NODE) return null;
      var text = node.nodeValue;
      var isWord = function (i) {
        return i >= 0 && i < text.length && /[\p{L}\p{N}\p{M}_]/u.test(text.charAt(i));
      };
      var at = offset;
      if (!isWord(at) && !isWord(at - 1)) {
        if (touchingOnly) return null;
        var back = at - 1;
        while (back >= 0 && !isWord(back)) back--;
        if (back >= 0) at = back + 1;
        else {
          while (at < text.length && !isWord(at)) at++;
          if (at >= text.length) return null;
        }
      }
      var start = at;
      var end = at;
      while (isWord(start - 1)) start--;
      while (isWord(end)) end++;
      return { node: node, start: start, end: end };
    },

    // True when the point is on the text the caret position there belongs
    // to, rather than in the empty space beside or below it.
    _pointIsOnText: function (pos, x, y) {
      if (pos.node.nodeType !== Node.TEXT_NODE) return false;
      var length = pos.node.nodeValue.length;
      var range = document.createRange();
      var candidates = [];
      if (pos.offset < length) candidates.push([pos.offset, pos.offset + 1]);
      if (pos.offset > 0) candidates.push([pos.offset - 1, pos.offset]);
      for (var i = 0; i < candidates.length; i++) {
        range.setStart(pos.node, candidates[i][0]);
        range.setEnd(pos.node, candidates[i][1]);
        var rects = range.getClientRects();
        for (var r = 0; r < rects.length; r++) {
          var rect = rects[r];
          if (x >= rect.left - 2 && x <= rect.right + 2 && y >= rect.top - 2 && y <= rect.bottom + 2) {
            return true;
          }
        }
      }
      return false;
    },

    // Begin a word-by-word selection at a point that is off the text. False
    // when the browser should handle the double click itself: the point is
    // on text, or there is no word near it.
    _startWordDrag: function (x, y) {
      var pos = this._caretFromPoint(x, y);
      if (!pos || !this._visualEl.contains(pos.node)) return false;
      if (this._pointIsOnText(pos, x, y)) return false;
      var anchor = this._wordAt(pos.node, pos.offset);
      if (!anchor) return false;

      // The click was past the word, after the full stop that ends the
      // paragraph (or in front of an opening quote): what lies between the
      // word and the click belongs to the selection, or a drag upward from
      // the end of a paragraph leaves its full stop out.
      var text = pos.node.nodeValue;
      if (pos.offset > anchor.end) {
        anchor.end = anchor.end + text.slice(anchor.end, pos.offset).replace(/\s+$/, "").length;
      } else if (pos.offset < anchor.start) {
        var lead = text.slice(pos.offset, anchor.start);
        anchor.start = anchor.start - lead.replace(/^\s+/, "").length;
      }

      var self = this;
      var sel = window.getSelection();
      sel.setBaseAndExtent(anchor.node, anchor.start, anchor.node, anchor.end);

      var onMove = function (e) {
        self._extendWordDrag(anchor, e.clientX, e.clientY);
      };
      var onUp = function () {
        document.removeEventListener("mousemove", onMove, true);
        document.removeEventListener("mouseup", onUp, true);
        self._wordDragStop = null;
      };
      if (this._wordDragStop) this._wordDragStop();
      this._wordDragStop = onUp;
      document.addEventListener("mousemove", onMove, true);
      document.addEventListener("mouseup", onUp, true);
      return true;
    },

    // The selection runs from the anchor word to the word under the point,
    // both whole, in whichever direction the point lies.
    _extendWordDrag: function (anchor, x, y) {
      var pos = this._caretFromPoint(x, y);
      if (!pos || !this._visualEl.contains(pos.node)) return;
      // The word the point is in or against; between words, the point.
      var word = this._wordAt(pos.node, pos.offset, true);
      var from = word ? { node: word.node, start: word.start, end: word.end } : { node: pos.node, start: pos.offset, end: pos.offset };

      var probe = document.createRange();
      probe.setStart(anchor.node, anchor.start);
      probe.collapse(true);
      var before;
      try {
        before = probe.comparePoint(from.node, from.start) < 0;
      } catch (_e) {
        return;
      }

      var sel = window.getSelection();
      if (before) sel.setBaseAndExtent(anchor.node, anchor.end, from.node, from.start);
      else sel.setBaseAndExtent(anchor.node, anchor.start, from.node, Math.max(from.end, from.node === anchor.node ? anchor.end : 0));
    },

    _selectWholeDocument: function () {
      var range = document.createRange();
      range.selectNodeContents(this._visualEl);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    },

    // See `pastedLines`. An empty string is an empty line.
    _insertPastedLines: function (lines) {
      for (var i = 0; i < lines.length; i++) {
        if (i > 0) {
          this._caretOutOfInlineEnd();
          document.execCommand("insertParagraph", false);
          this._dropEmptyInlineAtCaret();
        }
        if (lines[i]) document.execCommand("insertHTML", false, lines[i]);
      }

      // Each paragraph break made inside the block that shows its source
      // copies that mark onto the new paragraph, so every pasted line but
      // the first was left marked as source with no caret in it. Only the
      // block the caret ends up in is one.
      if (this._mode !== "hybrid" || lines.length < 3) return;
      var current = this._getCurrentBlock();
      var self = this;
      Array.prototype.forEach.call(
        this._visualEl.querySelectorAll("[data-leaf-source]"),
        function (block) {
          if (block === current || block === self._sourceBlock || block.contains(current)) return;
          // A line that was never shown as source holds what was pasted,
          // already rendered: only the copied mark is wrong.
          if (block.querySelector(".leaf-source-marker")) self._exitSourceMode(block);
          else block.removeAttribute("data-leaf-source");
        }
      );
    },

    // Find an image File on the clipboard, or null. Covers both the
    // `items` (Chrome/Safari screenshots) and `files` access paths.
    _clipboardImageFile: function (clipboardData) {
      if (clipboardData.items) {
        for (var i = 0; i < clipboardData.items.length; i++) {
          var item = clipboardData.items[i];
          if (item.kind === "file" && item.type.indexOf("image/") === 0) {
            var f = item.getAsFile();
            if (f) return f;
          }
        }
      }
      if (clipboardData.files && clipboardData.files.length) {
        for (var j = 0; j < clipboardData.files.length; j++) {
          if (clipboardData.files[j].type.indexOf("image/") === 0) {
            return clipboardData.files[j];
          }
        }
      }
      return null;
    },

    // Read a pasted image to a data URL, then either hand it to the host
    // (so its upload_handler can persist it and swap in a real URL via
    // send_update(:insert_image)) or insert it inline as a fallback.
    _draggedFiles: function (e) {
      var types = e.dataTransfer && e.dataTransfer.types;
      return !!types && Array.prototype.indexOf.call(types, "Files") !== -1;
    },

    // A picture dropped from the desktop goes the way a pasted one does: to
    // the host's upload flow, or inline. The caret moves to the drop point
    // first, so the picture lands where it was let go.
    _dropFiles: function (e) {
      if (this._readonly || this._denyImages) return;
      var files = e.dataTransfer && e.dataTransfer.files;
      if (!files || !files.length) return;
      var image = null;
      for (var i = 0; i < files.length; i++) {
        if (files[i].type && files[i].type.indexOf("image/") === 0) {
          image = files[i];
          break;
        }
      }
      if (!image) return;
      this._placeCaretAtPoint(e.clientX, e.clientY);
      this._handlePastedImage(image);
    },

    _placeCaretAtPoint: function (x, y) {
      var range = null;
      if (document.caretRangeFromPoint) {
        range = document.caretRangeFromPoint(x, y);
      } else if (document.caretPositionFromPoint) {
        var pos = document.caretPositionFromPoint(x, y);
        if (pos) {
          range = document.createRange();
          range.setStart(pos.offsetNode, pos.offset);
          range.collapse(true);
        }
      }
      if (!range || !this._visualEl || !this._visualEl.contains(range.startContainer)) return;
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      this._visualEl.focus();
    },

    // Inline wrappers left with nothing in them after a split.
    _dropEmptyInlines: function (root) {
      var hollow = root.querySelectorAll(
        "strong, b, em, i, s, del, strike, code, u, sub, sup, mark, a, span.leaf-spoiler"
      );
      for (var i = hollow.length - 1; i >= 0; i--) {
        var el = hollow[i];
        if (!meaningfulText(el.textContent) && !el.querySelector("img, br") && el.parentNode) {
          el.parentNode.removeChild(el);
        }
      }
    },

    _firstTextNode: function (root) {
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
      return walker.nextNode();
    },

    _handlePastedImage: function (file) {
      var self = this;
      var reader = new FileReader();
      reader.onload = function () {
        var dataUrl = reader.result;
        if (self._hasUpload && self._emitEvents) {
          self.pushEventTo(self.el, "paste_image", {
            editor_id: self._editorId,
            data_url: dataUrl,
            name: file.name || "pasted-image",
            mime: file.type || "image/png",
          });
        } else if (self._visualEl) {
          self._visualEl.focus();
          document.execCommand(
            "insertHTML",
            false,
            '<img src="' + dataUrl + '" alt="" draggable="true" />'
          );
          self._debouncedPushVisualChange();
        }
      };
      reader.readAsDataURL(file);
    },

    // -- Push content to LiveView --

    _debouncedPushVisualChange: function () {
      if (this._debounceTimer) clearTimeout(this._debounceTimer);
      // Serializing the whole document on every keystroke is only worth it
      // when a form field has to hold the result at all times.
      if (this._visualEl && this._syncInputName) {
        this._syncFormInput(htmlToMarkdown(this._visualEl.innerHTML));
      }
      this._scheduleOperation();
      this._debounceTimer = setTimeout(
        function () {
          if (!this._visualEl) return;
          var html = this._visualEl.innerHTML;
          var markdown = htmlToMarkdown(html);
          this._syncFormInput(markdown);
          this.pushEventTo(this.el, "content_changed", {
            editor_id: this._editorId,
            html: html,
            markdown: markdown,
            dirty: this._computeDirty(markdown),
          });
        }.bind(this),
        this._debounceMs
      );
    },

    _syncFormInput: function (markdown) {
      if (!this._syncInputName) return;

      var form = this.el.closest("form");
      if (!form) return;

      var input = form.querySelector(
        'input[type="hidden"][data-leaf-sync-input="' + this._editorId + '"]'
      );

      if (!input) {
        input = document.createElement("input");
        input.type = "hidden";
        input.name = this._syncInputName;
        input.dataset.leafSyncInput = this._editorId;
        form.appendChild(input);
      }

      input.value = markdown || "";
    },

    // -- Host integration: focus / blur / selection / flush / dirty --

    _setupHostEvents: function () {
      var self = this;

      // Re-baseline the dirty snapshot from the rendered surface now that
      // all surfaces are set up. For the textarea modes this equals the
      // initial markdown exactly; for visual/hybrid it captures the
      // round-trip-normalized form, so an untouched editor reads clean.
      this._savedContent = this._currentMarkdown();

      // Container-level focusin/focusout so that moving focus between the
      // editing surface and the toolbar (a real focus shift) does NOT read
      // as a blur. We only emit blur once focus has genuinely left the
      // whole component (checked on the next tick via document.activeElement).
      // focusin/focusout stay attached regardless of emit_events because
      // flush-on-blur and focus tracking depend on them; only the host-bound
      // focus/blur *pushes* are gated.
      this._onFocusIn = function () {
        if (!self._hasEditorFocus) {
          self._hasEditorFocus = true;
          if (self._emitEvents) {
            self.pushEventTo(self.el, "focus", { editor_id: self._editorId });
          }
        }
      };

      this._onFocusOut = function () {
        setTimeout(function () {
          if (!self.el || !self.el.isConnected) return;
          if (self.el.contains(document.activeElement)) return;
          if (!self._hasEditorFocus) return;
          self._hasEditorFocus = false;
          // Focus genuinely left the editor — the popup goes with it. Row
          // clicks preventDefault on mousedown, so picking never lands here.
          self._suggestClose();
          if (self._flushOnBlur) self._flushPending();
          if (self._emitEvents) {
            self.pushEventTo(self.el, "blur", { editor_id: self._editorId });
          }
        }, 0);
      };

      this.el.addEventListener("focusin", this._onFocusIn);
      this.el.addEventListener("focusout", this._onFocusOut);

      // selectionchange is a document-level event; only wire it when the
      // host has opted into receiving {:leaf_selection_changed}.
      if (this._emitEvents) {
        this._onSelectionChange = function () {
          if (!self._hasEditorFocus) return;
          if (self._selectionTimer) return;
          self._selectionTimer = setTimeout(function () {
            self._selectionTimer = null;
            self._emitSelectionChanged();
          }, 120);
        };
        document.addEventListener("selectionchange", this._onSelectionChange);
      }

      // Awareness is its own opt-in: a host can want carets without wanting
      // the selection events, and vice versa.
      if (this._collabAwareness) {
        this._onAwarenessSelectionChange = function () {
          if (self._awarenessTimer) return;
          self._awarenessTimer = setTimeout(function () {
            self._awarenessTimer = null;
            self._emitAwareness();
          }, 50);
        };

        document.addEventListener("selectionchange", this._onAwarenessSelectionChange);

        // Leaving tells the others to drop our caret, rather than leaving it
        // parked wherever we last were.
        this._onAwarenessBlur = function () {
          self._emitAwareness(true);
        };
        this.el.addEventListener("focusout", this._onAwarenessBlur);

        // The carets are absolute pixels, so anything that reflows the text
        // leaves them pointing at the wrong character until redrawn.
        this._onAwarenessResize = function () {
          if (self._peerCursors && self._peerCursors.length) {
            self._renderPeerCursors(self._peerCursors);
          }
        };
        window.addEventListener("resize", this._onAwarenessResize);
      }
    },

    // ===================================================================
    // Awareness: where everyone's caret is
    // ===================================================================

    _emitAwareness: function (blurred) {
      if (!this._collabAwareness) return;

      // An edit still waiting on the operation timer goes out first. The
      // caret below already stands after it, and a peer that got the caret
      // before the edit would move it by the edit a second time (Leaf #23).
      if (this._collabOperations && this._operationTimer && !this._applyingRemote) {
        clearTimeout(this._operationTimer);
        this._operationTimer = null;
        try { this._emitOperation(this._currentMarkdown()); } catch (_e) { /* next timer */ }
      }

      var offset = null;
      // Where the selection started. Equal to the caret when nothing is
      // selected; the two together are what lets a peer draw the range and put
      // the caret on the end the person is actually moving.
      var anchor = null;
      var focused = !blurred;

      if (focused) {
        if (this._mode === "markdown") {
          var ta = this._getMarkdownTextarea();

          if (ta && document.activeElement === ta) {
            offset = ta.selectionEnd;
            anchor = ta.selectionStart;
            // A textarea does not say which end is being dragged, so take the
            // caret to be at the end nearest the last known one.
            if (ta.selectionDirection === "backward") {
              offset = ta.selectionStart;
              anchor = ta.selectionEnd;
            }
          }
        } else if (this._visualEl) {
          var sel = window.getSelection();

          if (sel && sel.rangeCount && this._visualEl.contains(sel.getRangeAt(0).startContainer)) {
            var range = sel.getRangeAt(0);
            offset = this._visibleOffset(range.endContainer, range.endOffset);
            anchor = this._visibleOffset(range.startContainer, range.startOffset);

            // getSelection reports the range in document order; anchorNode says
            // which end the person is holding.
            if (sel.anchorNode && sel.focusNode && !sel.isCollapsed) {
              var anchorAt = this._visibleOffset(sel.anchorNode, sel.anchorOffset);
              var headAt = this._visibleOffset(sel.focusNode, sel.focusOffset);
              anchor = anchorAt;
              offset = headAt;
            }
          }
        }
      }

      // Leaving: where the caret last stood goes along in fields of its
      // own, for a host that keeps a blurred person's caret on show
      // (`awareness: [keep_on_blur: true]`, Leaf #27). `offset` and
      // `anchor` stay null, as they always were on a blur: a host reading
      // those itself must not find a caret there.
      var lastOffset = null;
      var lastAnchor = null;
      // On an empty line: which one, counted from the line above. An empty
      // line has no character to stand at, so its offset is that of the
      // end of the text before it — the same for every empty line in the
      // gap, and the same as the end of that text itself. Without this a
      // caret moved onto an empty line looked unmoved, was not reported,
      // and stayed where it had last been on everyone else's screen.
      var gap = focused && offset !== null ? this._caretGap() : 0;

      if (offset === null) {
        focused = false;
        anchor = null;
        if (typeof this._lastAwarenessOffset === "number") {
          lastOffset = this._lastAwarenessOffset;
          lastAnchor = typeof this._lastAwarenessAnchor === "number" ? this._lastAwarenessAnchor : lastOffset;
        }
      }

      // Nothing changed — do not spend a round trip saying so.
      if (
        focused === this._lastAwarenessFocused &&
        offset === this._lastAwarenessOffset &&
        anchor === this._lastAwarenessAnchor &&
        gap === (this._lastAwarenessGap || 0)
      ) {
        return;
      }
      this._lastAwarenessGap = gap;

      this._lastAwarenessFocused = focused;
      this._lastAwarenessOffset = offset;
      this._lastAwarenessAnchor = anchor;
      // Kept through a blur, so a second blur (or a refocus with no
      // selection yet) still knows it.
      if (typeof offset === "number") {
        this._lastCaretOffset = offset;
        this._lastCaretAnchor = anchor;
      } else if (lastOffset === null && typeof this._lastCaretOffset === "number") {
        lastOffset = this._lastCaretOffset;
        lastAnchor = typeof this._lastCaretAnchor === "number" ? this._lastCaretAnchor : lastOffset;
      }

      this.pushEventTo(this.el, "awareness", {
        editor_id: this._editorId,
        offset: offset,
        anchor: anchor,
        focused: focused,
        // What this caret was measured against: the document version held,
        // and how many of this editor's own operations are in it. A peer
        // about to apply an operation can then tell whether the caret
        // already accounts for it.
        revision: typeof this._collabRevision === "number" ? this._collabRevision : null,
        seq: this._operationSeq || 0,
        last_offset: focused ? null : lastOffset,
        last_anchor: focused ? null : lastAnchor,
        gap: gap || null,
        debug: this._collabDebug ? this._debugState() : null
      });
    },

    // The top-level block a node is in.
    _topBlock: function (node) {
      var root = this._visualEl;
      while (node && node.parentNode !== root) node = node.parentNode;
      return node && node.nodeType === 1 ? node : null;
    },

    // For a caret on an empty line: how many empty lines down from the
    // last line with something on it (1 for the first). 0 for a caret
    // anywhere else, for a selection, and for empty lines above the first
    // line of the document (which only their author has).
    _caretGap: function () {
      if (this._mode === "markdown" || this._mode === "html" || !this._visualEl) return 0;
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount || !sel.isCollapsed) return 0;
      var block = this._topBlock(sel.anchorNode);
      if (!block || !this._emptyParagraph(block)) return 0;
      var gap = 1;
      var above = block.previousElementSibling;
      while (above && this._emptyParagraph(above)) {
        gap++;
        above = above.previousElementSibling;
      }
      return above ? gap : 0;
    },

    // Where a caret on the `gap`-th empty line below the text at `offset`
    // is drawn: the start of that line. Null when this editor has no such
    // line (the document has changed), and the caller draws it at the
    // offset instead.
    _rectInEmptyLine: function (offset, gap) {
      var point = this._visibleNodeAt(offset || 0);
      var line = point && this._topBlock(point.node);
      for (var i = 0; line && i < gap; i++) {
        line = line.nextElementSibling;
        if (line && !this._emptyParagraph(line)) return null;
      }
      if (!line) return null;
      var box = line.getBoundingClientRect();
      var pad = 0;
      try { pad = parseFloat(window.getComputedStyle(line).paddingLeft) || 0; } catch (_e) { pad = 0; }
      return { left: box.left + pad, top: box.top, height: box.height || 16, width: 0 };
    },

    // Whether a caret a peer reported already stands in the text as it is
    // after `op`: reported against that version or a later one, or reported
    // by the person who made the edit after they made it. A caret that says
    // nothing about what it was measured against is taken as stale, as
    // before.
    _caretIncludes: function (cursor, op) {
      if (!cursor || !op) return false;
      if (op.by && cursor.id === op.by && typeof cursor.seq === "number" && typeof op.seq === "number") {
        return cursor.seq >= op.seq;
      }
      return typeof cursor.revision === "number" && typeof op.revision === "number" &&
        cursor.revision >= op.revision;
    },

    // Carets as the host reports them, brought up to the text this editor
    // holds: each is moved by the operations applied here that it was
    // reported before. The host passes on the last position each person
    // sent, however long ago, so one that was right when it arrived the
    // first time would otherwise go stale on the next push.
    _rebasePeerCursors: function (cursors) {
      var log = this._appliedOps;
      if (!log || !log.length) return cursors;
      var self = this;
      return cursors.map(function (cursor) {
        if (typeof cursor.revision !== "number" && typeof cursor.seq !== "number") return cursor;
        var out = cursor;
        for (var i = 0; i < log.length; i++) {
          if (self._caretIncludes(cursor, log[i])) continue;
          out = Object.assign({}, out, {
            offset: self._shiftOffset(out.offset || 0, log[i].splice),
            anchor: typeof out.anchor === "number" ? self._shiftOffset(out.anchor, log[i].splice) : out.anchor
          });
        }
        return out;
      });
    },

    // The layer the carets are drawn on. Created lazily and kept out of the
    // editable area, so nothing here can end up in the document.
    _peerCursorLayer: function () {
      if (this._peerLayer && this._peerLayer.parentNode) return this._peerLayer;
      if (!this.el) return null;

      var layer = document.createElement("div");
      layer.className = "leaf-peer-cursors";
      layer.setAttribute("aria-hidden", "true");
      // Set one property at a time rather than via cssText: a single value a
      // CSSOM does not recognise makes it discard the whole declaration.
      this._style(layer, {
        position: "absolute",
        top: "0",
        left: "0",
        right: "0",
        bottom: "0",
        pointerEvents: "none",
        overflow: "hidden",
        zIndex: "5"
      });

      // The carets are positioned against this box, so it has to be one.
      var position = "";
      try {
        position = window.getComputedStyle(this.el).position;
      } catch (e) {
        /* no view — fall through and set it anyway */
      }
      if (!position || position === "static") this.el.style.position = "relative";

      this.el.appendChild(layer);
      this._peerLayer = layer;
      return layer;
    },

    _style: function (el, styles) {
      for (var key in styles) {
        if (Object.prototype.hasOwnProperty.call(styles, key)) {
          try {
            el.style[key] = styles[key];
          } catch (e) {
            /* a value this engine will not take — skip it, keep the rest */
          }
        }
      }
    },

    _renderPeerCursors: function (cursors) {
      this._peerCursors = cursors || [];

      var layer = this._peerCursorLayer();
      if (!layer) return;

      while (layer.firstChild) layer.removeChild(layer.firstChild);
      if (!this._peerCursors.length || !this._visualEl) return;

      var host = this.el.getBoundingClientRect();

      for (var i = 0; i < this._peerCursors.length; i++) {
        var cursor = this._peerCursors[i];

        // Their selection first, so their caret is drawn on top of it.
        if (typeof cursor.anchor === "number" && cursor.anchor !== cursor.offset) {
          this._drawSelection(layer, host, cursor);
        }

        var rect = cursor.gap ? this._rectInEmptyLine(cursor.offset, cursor.gap) : null;
        if (!rect) rect = this._rectAtVisibleOffset(cursor.offset);
        if (!rect) continue;

        var caret = document.createElement("div");
        caret.className = "leaf-peer-caret";
        // Someone whose editor has lost the focus, kept on show by the
        // host: where they were, drawn faint.
        var away = cursor.focused === false;
        if (away) caret.classList.add("leaf-peer-caret-away");
        this._style(caret, {
          position: "absolute",
          width: "2px",
          pointerEvents: "none",
          borderRadius: "1px",
          opacity: away ? "0.4" : "",
          backgroundColor: cursor.color || "#888",
          left: rect.left - host.left + "px",
          top: rect.top - host.top + "px",
          height: (rect.height || 16) + "px"
        });

        if (cursor.label) {
          var label = document.createElement("span");
          label.className = "leaf-peer-caret-label";
          label.textContent = cursor.label;
          this._style(label, {
            position: "absolute",
            bottom: "100%",
            left: "-1px",
            whiteSpace: "nowrap",
            fontSize: "10px",
            lineHeight: "1.4",
            padding: "0 4px",
            borderRadius: "3px",
            color: "#fff",
            backgroundColor: cursor.color || "#888"
          });
          caret.appendChild(label);
        }

        layer.appendChild(caret);
      }
    },

    // A blurred caret the host is keeping comes with how long it has left
    // (`hide_in_ms`). The host does not send another update when that runs
    // out, so it is dropped here.
    _armPeerCursorExpiry: function () {
      var self = this;
      if (this._peerCursorExpiry) {
        clearTimeout(this._peerCursorExpiry);
        this._peerCursorExpiry = null;
      }
      var soonest = null;
      var now = Date.now();
      (this._peerCursors || []).forEach(function (c) {
        if (c.focused === false && typeof c.hide_in_ms === "number") {
          if (typeof c._hideAt !== "number") c._hideAt = now + c.hide_in_ms;
          if (soonest === null || c._hideAt < soonest) soonest = c._hideAt;
        }
      });
      if (soonest === null) return;
      this._peerCursorExpiry = setTimeout(function () {
        self._peerCursorExpiry = null;
        var at = Date.now();
        self._renderPeerCursors((self._peerCursors || []).filter(function (c) {
          return !(typeof c._hideAt === "number" && c._hideAt <= at);
        }));
        self._armPeerCursorExpiry();
      }, Math.max(0, soonest - now) + 20);
    },

    // One box per line the selection covers, which is what getClientRects
    // gives for a range: a selection running over three lines is three boxes,
    // not one tall one.
    _drawSelection: function (layer, host, cursor) {
      var rects = this._rectsBetween(cursor.anchor, cursor.offset);

      for (var i = 0; i < rects.length; i++) {
        var rect = rects[i];
        if (!rect.width && !rect.height) continue;

        var band = document.createElement("div");
        band.className = "leaf-peer-selection";

        this._style(band, {
          position: "absolute",
          pointerEvents: "none",
          borderRadius: "2px",
          backgroundColor: cursor.color || "#888",
          // Faint enough to read the words through. This sits behind nothing —
          // it is on the overlay — so the text has to show through it.
          opacity: "0.22",
          left: rect.left - host.left + "px",
          top: rect.top - host.top + "px",
          width: rect.width + "px",
          height: rect.height + "px"
        });

        layer.appendChild(band);
      }
    },

    _rectsBetween: function (from, to) {
      if (!this._visualEl || typeof from !== "number" || typeof to !== "number") return [];

      var start = this._visibleNodeAt(Math.min(from, to));
      var end = this._visibleNodeAt(Math.max(from, to));
      if (!start || !end) return [];

      try {
        var range = document.createRange();
        range.setStart(start.node, start.offset);
        range.setEnd(end.node, end.offset);
        return Array.prototype.slice.call(range.getClientRects());
      } catch (e) {
        return [];
      }
    },

    // A screen rectangle for a marker-free text offset. A collapsed range
    // reports no rects in some engines, so fall back to measuring the
    // character next to it.
    _rectAtVisibleOffset: function (offset) {
      var point = this._visibleNodeAt(offset || 0);
      if (!point) return null;

      try {
        var range = document.createRange();
        range.setStart(point.node, point.offset);
        range.collapse(true);

        var rect = range.getBoundingClientRect();
        if (rect && (rect.height || rect.width)) return rect;

        var length = point.node.nodeValue ? point.node.nodeValue.length : 0;
        if (point.offset < length) {
          range.setEnd(point.node, point.offset + 1);
        } else if (point.offset > 0) {
          range.setStart(point.node, point.offset - 1);
        } else {
          return null;
        }

        rect = range.getBoundingClientRect();
        return rect && (rect.height || rect.width) ? rect : null;
      } catch (e) {
        return null;
      }
    },

    // Inverse of _visibleOffset. `boundary` marks a position sitting on a line
    // break, which belongs to neither line: fine for showing a caret, not for
    // placing text.
    _visibleNodeAt: function (offset) {
      var segments = this._visibleSegments();
      var count = 0;
      var last = null;
      // Whether any line break has gone by. An offset that runs past every
      // line with text in it, having crossed a break, belongs to a line with
      // nothing on it — a bullet just made with Enter — and the end of the
      // line above is not where it goes. Not reset when a line does have text:
      // an offset past the end of everything is out of range whichever line it
      // followed, and declining is the safer answer either way.
      var pastBreak = false;

      for (var i = 0; i < segments.length; i++) {
        var segment = segments[i];

        if (!segment.node) {
          if (count === offset) {
            var next = this._nextTextSegment(segments, i);
            if (next) return { node: next.node, offset: 0, boundary: true };
          }
          count += 1;
          pastBreak = true;
          continue;
        }

        if (count + segment.text.length >= offset) {
          var wanted = offset - count;
          // Past the last visible character, the position is the end of the
          // node — anything after it is not part of the document.
          var raw =
            wanted < segment.map.length ? segment.map[wanted] : segment.raw.length;

          return { node: segment.node, offset: raw, boundary: false };
        }

        count += segment.text.length;
        last = segment.node;
      }

      // Nothing matched, so the offset is past the end of everything with text
      // in it. If a line break got us here it belongs to an empty line — a
      // bullet just made with Enter and not yet typed into — and the end of
      // the line above is emphatically not where it goes. Saying so lets the
      // caller decline rather than write into the wrong item.
      if (last) return { node: last, offset: last.nodeValue.length, boundary: pastBreak };
      return null;
    },

    _emitSelectionChanged: function () {
      var info = this._getSelectionInfo();
      if (!info) return;
      this.pushEventTo(this.el, "selection_changed", {
        editor_id: this._editorId,
        text: info.text,
        range: info.range,
      });
    },

    // Returns { text, range } for the current selection, or null when the
    // selection isn't inside this editor. `range` is { start, end } char
    // offsets for the textarea surfaces and null for the contenteditable
    // (where a flat integer offset isn't meaningful).
    _getSelectionInfo: function () {
      if (this._mode === "markdown" || this._mode === "html") {
        var ta =
          this._mode === "markdown"
            ? this._getMarkdownTextarea()
            : this._getHtmlTextarea();
        if (!ta || document.activeElement !== ta) return null;
        var start = ta.selectionStart;
        var end = ta.selectionEnd;
        return {
          text: ta.value.substring(start, end),
          range: { start: start, end: end },
        };
      }

      if (!this._visualEl) return null;
      var sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return null;
      var range = sel.getRangeAt(0);
      if (!this._visualEl.contains(range.commonAncestorContainer)) return null;
      return { text: sel.toString(), range: null };
    },

    // Force any pending debounced change to fire immediately for the
    // surface that matches the current mode. Pushing only the active
    // surface avoids clobbering server content with a stale inactive one.
    //
    // `ref` is the host's correlation id from `action: :flush, ref: …`. A
    // flush's reply is otherwise an ordinary content event, indistinguish-
    // able from the debounce firing on its own — so a host that wants to
    // *await* the flush (save before navigating away) has nothing to wait
    // for. When a ref is given we push one extra, dedicated event after
    // the content event, and that becomes `{:leaf_flushed, %{ref: …}}`.
    //
    // It is pushed unconditionally — even when the branch above found no
    // surface to read — because a host awaiting a reply that never comes
    // is a worse failure than an empty one.
    _flushPending: function (ref) {
      var id = this._editorId;
      var flushedMarkdown = null;
      var flushedHtml = "";

      if (this._mode === "markdown") {
        if (this._markdownDebounceTimer) {
          clearTimeout(this._markdownDebounceTimer);
          this._markdownDebounceTimer = null;
        }
        var mta = this._getMarkdownTextarea();
        if (mta) {
          this._syncFormInput(mta.value);
          flushedMarkdown = mta.value;
          this.pushEventTo(this.el, "markdown_content_changed", {
            editor_id: id,
            content: mta.value,
            dirty: this._computeDirty(mta.value),
          });
        }
      } else if (this._mode === "html") {
        if (this._htmlDebounceTimer) {
          clearTimeout(this._htmlDebounceTimer);
          this._htmlDebounceTimer = null;
        }
        var hta = this._getHtmlTextarea();
        if (hta) {
          var hmd = htmlToMarkdown(hta.value || "");
          this._syncFormInput(hmd);
          flushedMarkdown = hmd;
          flushedHtml = hta.value;
          this.pushEventTo(this.el, "html_content_changed", {
            editor_id: id,
            content: hta.value,
            dirty: this._computeDirty(hmd),
          });
        }
      } else if (this._visualEl) {
        if (this._debounceTimer) {
          clearTimeout(this._debounceTimer);
          this._debounceTimer = null;
        }
        var html = this._visualEl.innerHTML;
        var markdown = htmlToMarkdown(html);
        this._syncFormInput(markdown);
        flushedMarkdown = markdown;
        flushedHtml = html;
        this.pushEventTo(this.el, "content_changed", {
          editor_id: id,
          html: html,
          markdown: markdown,
          dirty: this._computeDirty(markdown),
        });
      }

      if (ref !== undefined && ref !== null) {
        if (flushedMarkdown === null) flushedMarkdown = this._currentMarkdown();
        this.pushEventTo(this.el, "flushed", {
          editor_id: id,
          ref: ref,
          markdown: flushedMarkdown,
          html: flushedHtml,
        });
      }
    },

    // Enter with `submit_on_enter` (the default for `chrome={:minimal}`):
    // flush the content, then push "submit", which reaches the host as
    // `{:leaf_submit, %{editor_id, markdown, html}}`. Shift+Enter, an IME
    // composition and a modified Enter fall through to the normal
    // handling. An empty editor swallows the key and sends nothing.
    // Returns true when it took the key.
    _maybeSubmit: function (e) {
      if (e.key !== "Enter" || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return false;
      if (e.isComposing || e.keyCode === 229 || e.defaultPrevented) return false;
      if (this._readonly || this.el.dataset.submitOnEnter !== "true") return false;
      e.preventDefault();

      var markdown = this._currentMarkdown();
      if (!markdown || !markdown.trim()) return true;

      this._flushPending();
      this.pushEventTo(this.el, "submit", {
        editor_id: this._editorId,
        markdown: markdown,
        html: this._mode === "markdown" ? "" : (this._visualEl ? this._visualEl.innerHTML : ""),
      });
      return true;
    },

    // The placeholder shows while the visual surface has no text and no
    // media — only empty blocks.
    _syncEmptyState: function () {
      var v = this._visualEl;
      if (!v || !v.classList) return;
      var empty =
        !(v.textContent || "").replace(/[\s\u200B\uFEFF]/g, "") &&
        !v.querySelector("img, video, iframe, hr, table, input, [data-leaf-atomic], [contenteditable='false']");
      v.classList.toggle("leaf-empty", empty);
    },

    _computeDirty: function (markdown) {
      // Every content push passes through here with the document as it now
      // is — the one place to keep bookmarks on their text (#15).
      this._trackBookmarks(markdown || "");
      return (markdown || "") !== (this._savedContent || "");
    },

    // The current content as markdown, read from the active surface.
    _currentMarkdown: function () {
      if (this._mode === "markdown") {
        var mta = this._getMarkdownTextarea();
        return mta ? mta.value : this._savedContent || "";
      }
      if (this._mode === "html") {
        var hta = this._getHtmlTextarea();
        return hta ? htmlToMarkdown(hta.value || "") : this._savedContent || "";
      }
      return this._visualEl
        ? htmlToMarkdown(this._visualEl.innerHTML)
        : this._savedContent || "";
    },

    // Insert text at the caret of a textarea, collapsing any selection.
    // Goes through `replaceRange` so the browser's undo stack survives.
    _insertAtTextarea: function (ta, text) {
      var start = ta.selectionStart;
      replaceRange(ta, start, ta.selectionEnd, text, start + text.length);
    },

    // =====================================================================
    // Toolbar dropdown placement + dismissal
    // =====================================================================
    //
    // The menus are `position: absolute` inside their trigger's wrapper, so
    // nothing stops them running off the right edge or the bottom of the
    // screen — most visible on a phone, where the tools menu is twenty rows
    // tall. This clamps them into the viewport and flips them above the
    // trigger when there's more room up there.
    //
    // Placement is driven by a MutationObserver rather than by hooking each
    // open path: menus are opened in three different ways (the JS dropdowns
    // toggle `hidden`, the mobile menus are `<details>`, and the responsive
    // toolbar reveals rows), and observing the resulting attribute change
    // catches all of them without touching that code.

    _setupMenuPlacement: function () {
      var self = this;

      this._placeMenu = function (menu) {
        if (!menu || menu.classList.contains("hidden")) return;

        // Clear last run's adjustments before measuring, or the clamp
        // compounds every time the menu is reopened.
        menu.style.left = "";
        menu.style.right = "";
        menu.style.top = "";
        menu.style.bottom = "";
        menu.style.maxHeight = "";

        var pad = 8;
        var vw = document.documentElement.clientWidth;
        var vh = window.visualViewport
          ? window.visualViewport.height
          : window.innerHeight;
        var rect = menu.getBoundingClientRect();

        // Horizontal: pull back inside the right edge, then the left. Both
        // are expressed as `left` against the same offset parent the
        // Tailwind `left-0` / `right-0` resolved against.
        if (rect.right > vw - pad) {
          menu.style.left = menu.offsetLeft - (rect.right - (vw - pad)) + "px";
          menu.style.right = "auto";
          rect = menu.getBoundingClientRect();
        }
        if (rect.left < pad) {
          menu.style.left = menu.offsetLeft + (pad - rect.left) + "px";
          menu.style.right = "auto";
          rect = menu.getBoundingClientRect();
        }

        // Vertical: flip above the trigger when that's roomier, otherwise
        // just cap the height so the menu scrolls instead of overflowing.
        if (rect.bottom > vh - pad) {
          var anchor = menu.parentElement.getBoundingClientRect();
          var roomAbove = anchor.top - pad;
          var roomBelow = vh - rect.top - pad;

          if (roomAbove > roomBelow) {
            menu.style.top = "auto";
            menu.style.bottom = "100%";
            menu.style.maxHeight = Math.max(120, roomAbove - 4) + "px";
          } else {
            menu.style.maxHeight = Math.max(120, roomBelow) + "px";
          }
        }
      };

      this._menuObserver = new MutationObserver(function (records) {
        for (var i = 0; i < records.length; i++) {
          var target = records[i].target;
          if (!target || target.nodeType !== Node.ELEMENT_NODE) continue;

          if (target.matches("[data-leaf-menu]")) {
            self._placeMenu(target);
          } else if (target.tagName === "DETAILS" && target.open) {
            self._placeMenu(target.querySelector("[data-leaf-menu]"));
          }
        }
      });

      // Inline styles don't touch class/open, so placing a menu can't
      // re-trigger the observer.
      this._menuObserver.observe(this.el, {
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "open"],
      });

      // The <details> menus have no dismissal of their own: without this
      // they stay open until the summary is tapped again, which on a phone
      // means a 20-row menu sitting over the text you're trying to read.
      this._onMenuOutside = function (e) {
        var open = self.el.querySelectorAll("details[open]");
        for (var i = 0; i < open.length; i++) {
          if (!open[i].contains(e.target)) open[i].removeAttribute("open");
        }
      };

      this._onMenuEscape = function (e) {
        if (e.key !== "Escape") return;
        var open = self.el.querySelectorAll("details[open]");
        for (var i = 0; i < open.length; i++) open[i].removeAttribute("open");
      };

      // Picking an item should close the menu it came from.
      this._onMenuItemClick = function (e) {
        var item = e.target.closest(
          "[data-toolbar-action],[data-host-action],[data-mode-tab]"
        );
        if (!item) return;
        var details = item.closest("details[open]");
        if (details) details.removeAttribute("open");
      };

      document.addEventListener("mousedown", this._onMenuOutside, true);
      document.addEventListener("touchstart", this._onMenuOutside, true);
      document.addEventListener("keydown", this._onMenuEscape);
      this.el.addEventListener("click", this._onMenuItemClick);
    },

    _teardownMenuPlacement: function () {
      if (this._menuObserver) {
        this._menuObserver.disconnect();
        this._menuObserver = null;
      }
      if (this._onMenuOutside) {
        document.removeEventListener("mousedown", this._onMenuOutside, true);
        document.removeEventListener("touchstart", this._onMenuOutside, true);
        this._onMenuOutside = null;
      }
      if (this._onMenuEscape) {
        document.removeEventListener("keydown", this._onMenuEscape);
        this._onMenuEscape = null;
      }
      if (this._onMenuItemClick) {
        this.el.removeEventListener("click", this._onMenuItemClick);
        this._onMenuItemClick = null;
      }
    },

    // =====================================================================
    // Inline suggestions (#tag / @user / /component / :emoji / …)
    // =====================================================================
    //
    // Nothing here knows what a tag is. A trigger config says which char
    // opens the popup, which chars continue the token, and where the token
    // may start; the host answers `{:leaf_suggest, …}` with rows and we
    // insert the pick. Two rules outrank the shape of any of it:
    //
    //   * stale replies are dropped — keystrokes routinely outrun a round
    //     trip, so every reply is matched on trigger + query + seq;
    //   * typing is never blocked — if the host never answers we spin
    //     briefly and close quietly. A hand-typed `#tag` is already valid;
    //     this is an enhancement over something that works without it.

    _suggestEnabled: function () {
      return !!(this._suggestConfigs && this._suggestConfigs.length);
    },

    _setupSuggestions: function () {
      var self = this;
      var nodes = this.el.querySelectorAll("[data-leaf-suggest]");

      // `updated()` re-runs this on every server render, including the one
      // caused by the host answering our own suggest request. Bail on an
      // unchanged config set so a re-render never closes an open popup.
      var signature = "";
      for (var s = 0; s < nodes.length; s++) {
        signature += nodes[s].outerHTML + "|";
      }
      if (this._suggestSignature === signature) return;
      this._suggestSignature = signature;

      var configs = [];
      for (var i = 0; i < nodes.length; i++) {
        var cfg = parseSuggestConfig(nodes[i]);
        if (cfg) configs.push(cfg);
      }

      // The config set genuinely changed — anything on screen belongs to
      // the old one.
      if (this._suggestWired) this._suggestClose();
      this._suggestConfigs = configs;

      // No configs → no popup state, no listeners, no server event
      // registration. An editor without `suggestions` behaves exactly as it
      // did before this feature existed.
      if (!configs.length) return;

      // Listeners and the `handleEvent` registration are wired exactly once,
      // however often the config list is swapped afterwards.
      if (this._suggestWired) return;
      this._suggestWired = true;

      var host = this.el.querySelector("[data-leaf-suggestions]");
      this._suggestText = {
        searching: (host && host.dataset.tSearching) || "Searching…",
        noMatches: (host && host.dataset.tNoMatches) || "No matches",
        create: (host && host.dataset.tCreate) || "Create",
        results: (host && host.dataset.tResults) || "results",
      };

      this._suggest = {
        open: false,
        cfg: null,
        query: "",
        start: 0,
        caret: 0,
        kind: null,
        el: null,
        seq: null,
        results: [],
        loading: false,
        index: 0,
      };
      this._suggestCache = {};
      this._suggestSeq = 0;
      this._suggestComposing = false;
      this._suggestBlockedKey = null;

      this._onSuggestInput = function () {
        self._suggestScan();
      };
      // Caret moves only ever CLOSE an open popup (opening is driven by
      // typing), so these do nothing until something is on screen.
      this._onSuggestCaretMove = function () {
        if (self._suggest.open) self._suggestScan();
      };
      this._onSuggestKeydown = function (e) {
        if (self._suggestKeydown(e)) return;
      };
      this._onSuggestCompositionStart = function () {
        self._suggestComposing = true;
        self._suggestClose();
      };
      this._onSuggestCompositionEnd = function () {
        self._suggestComposing = false;
        self._suggestScan();
      };

      this._suggestSurfaces = [];
      [
        this._getMarkdownTextarea(),
        this._getHtmlTextarea(),
        this._visualEl,
      ].forEach(function (surface) {
        if (!surface) return;
        self._suggestSurfaces.push(surface);
        // The contenteditable routes keydown through `_onVisualKeydown`,
        // which calls `_suggestKeydown` itself — a second listener here
        // would fire the handler twice and let the list auto-continue run
        // after an accept. The textareas have no keydown handler of their
        // own, and get one in the CAPTURE phase so Enter is swallowed
        // before it can reach a surrounding form.
        if (surface !== self._visualEl) {
          surface.addEventListener("keydown", self._onSuggestKeydown, true);
        }
        surface.addEventListener("keyup", self._onSuggestCaretMove);
        surface.addEventListener("click", self._onSuggestCaretMove);
        surface.addEventListener(
          "compositionstart",
          self._onSuggestCompositionStart
        );
        surface.addEventListener(
          "compositionend",
          self._onSuggestCompositionEnd
        );
        // The contenteditable scans from `_onVisualInput`, which already
        // runs the hybrid re-tagging passes that can rebuild the caret's
        // text node — scanning before those would read a stale node.
        if (surface !== self._visualEl) {
          surface.addEventListener("input", self._onSuggestInput);
        }
      });

      this.handleEvent(
        "leaf-suggestions:" + this._editorId,
        this._suggestApplyResults.bind(this)
      );
    },

    _teardownSuggestions: function () {
      var self = this;
      this._suggestClose();
      if (this._suggestSurfaces) {
        this._suggestSurfaces.forEach(function (surface) {
          surface.removeEventListener("keydown", self._onSuggestKeydown, true);
          surface.removeEventListener("keyup", self._onSuggestCaretMove);
          surface.removeEventListener("click", self._onSuggestCaretMove);
          surface.removeEventListener(
            "compositionstart",
            self._onSuggestCompositionStart
          );
          surface.removeEventListener(
            "compositionend",
            self._onSuggestCompositionEnd
          );
          surface.removeEventListener("input", self._onSuggestInput);
        });
        this._suggestSurfaces = null;
      }
      if (this._suggestMirror && this._suggestMirror.parentNode) {
        this._suggestMirror.parentNode.removeChild(this._suggestMirror);
      }
      this._suggestMirror = null;
      this._suggestConfigs = null;
    },

    // Where the caret is, and the text in front of it. For the textareas
    // that is the whole value up to the caret; for the contenteditable it
    // is the caret's text node only — a token never spans element
    // boundaries, and staying inside the node keeps the offsets we hand to
    // `Range` valid.
    _suggestContext: function () {
      if (this._readonly) return null;

      if (this._mode === "markdown" || this._mode === "html") {
        var ta =
          this._mode === "markdown"
            ? this._getMarkdownTextarea()
            : this._getHtmlTextarea();
        if (!ta || document.activeElement !== ta) return null;
        if (ta.selectionStart !== ta.selectionEnd) return null;
        return {
          kind: "textarea",
          el: ta,
          caret: ta.selectionStart,
          before: ta.value.substring(0, ta.selectionStart),
        };
      }

      var vis = this._visualEl;
      if (!vis) return null;
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount || !sel.isCollapsed) return null;
      var range = sel.getRangeAt(0);
      if (!vis.contains(range.startContainer)) return null;
      if (range.startContainer.nodeType !== Node.TEXT_NODE) return null;

      return {
        kind: "ce",
        el: vis,
        node: range.startContainer,
        caret: range.startOffset,
        // contenteditable stores trailing spaces as NBSP; normalizing keeps
        // the boundary test honest without changing any offsets.
        before: (range.startContainer.textContent || "")
          .substring(0, range.startOffset)
          .replace(/\u00a0/g, " "),
      };
    },

    // The active trigger, if any. When several configs match (an editor can
    // carry `#` and `/` at once) the one nearest the caret wins.
    _suggestDetect: function (ctx) {
      var best = null;

      for (var i = 0; i < this._suggestConfigs.length; i++) {
        var cfg = this._suggestConfigs[i];
        var index = ctx.before.lastIndexOf(cfg.trigger);
        if (index === -1) continue;
        if (best && index <= best.start) continue;

        var prev = index > 0 ? ctx.before.charAt(index - 1) : "";
        if (!suggestBoundaryOk(cfg.boundary, index, prev)) continue;

        var token = ctx.before.substring(index + cfg.trigger.length);
        if (cfg.maxLength && token.length > cfg.maxLength) continue;
        if (token.length < cfg.minChars) continue;
        if (!suggestTokenOk(cfg, token)) continue;
        if (this._suggestExcluded(cfg, ctx, index)) continue;

        best = { cfg: cfg, start: index, query: token };
      }

      return best;
    },

    // Contexts where a suggestion would insert something the markdown
    // parser then ignores. A client-side approximation: in the
    // contenteditable we can ask the DOM (`<code>` / `<pre>` / `<a>`
    // ancestors), in the textareas we count delimiters. A stray popup is
    // cosmetic; a stray insertion is not, which is why accepting is the
    // only thing that ever writes text.
    _suggestExcluded: function (cfg, ctx, index) {
      var head = ctx.before.substring(0, index);

      if (cfg.exclude.indexOf("code") !== -1) {
        if (ctx.kind === "ce") {
          if (suggestClosestWithin(ctx.node, ctx.el, "code,pre")) return true;
        } else {
          // Odd number of fence openers before the caret → inside a fence.
          var fences = head.match(/^```/gm);
          if (fences && fences.length % 2 === 1) return true;
          // Odd number of backticks earlier on this line → inline code.
          var lineHead = head.substring(head.lastIndexOf("\n") + 1);
          var ticks = lineHead.match(/`/g);
          if (ticks && ticks.length % 2 === 1) return true;
        }
      }

      if (cfg.exclude.indexOf("link") !== -1) {
        if (ctx.kind === "ce" && suggestClosestWithin(ctx.node, ctx.el, "a")) {
          return true;
        }
        // Inside a markdown link/image destination: `[jump](#section)`.
        // The `:word_start` boundary deliberately allows `(` so `(#tag)`
        // works, which is exactly what lets this case through otherwise.
        var lineStart = head.lastIndexOf("\n") + 1;
        var line = head.substring(lineStart);
        var open = line.lastIndexOf("](");
        if (open !== -1 && line.indexOf(")", open) === -1) return true;
      }

      return false;
    },

    _suggestScan: function () {
      if (!this._suggestEnabled()) return;
      if (this._suggestComposing) return;

      var ctx = this._suggestContext();
      var hit = ctx ? this._suggestDetect(ctx) : null;

      if (!hit) {
        this._suggestClose();
        return;
      }

      var key = hit.cfg.trigger + "\u0000" + hit.query;
      // The token we just accepted — don't reopen on top of our own insert.
      if (this._suggestBlockedKey === key) return;
      this._suggestBlockedKey = null;

      var st = this._suggest;
      var same =
        st.open &&
        st.cfg === hit.cfg &&
        st.query === hit.query &&
        st.start === hit.start;

      st.cfg = hit.cfg;
      st.query = hit.query;
      st.start = hit.start;
      st.caret = ctx.caret;
      st.kind = ctx.kind;
      st.el = ctx.el;

      if (same) {
        // Typing scans twice (input, then keyup); only the first moved the
        // caret, and measuring is the expensive half.
        if (ctx.caret !== this._suggestPositionedAt) this._suggestPosition();
        return;
      }

      st.open = true;
      st.index = 0;

      var cached = this._suggestCache[key];
      if (cached) {
        st.results = cached.slice(0, hit.cfg.maxResults);
        st.loading = false;
        this._suggestRender();
        return;
      }

      st.results = [];
      st.loading = true;
      this._suggestRender();
      this._suggestRequest();
    },

    _suggestRequest: function () {
      var self = this;
      var st = this._suggest;

      clearTimeout(this._suggestTimer);
      this._suggestTimer = setTimeout(function () {
        if (!st.open || !st.cfg) return;
        self._suggestSeq += 1;
        st.seq = self._suggestSeq;
        self.pushEventTo(self.el, "suggest", {
          editor_id: self._editorId,
          trigger: st.cfg.trigger,
          query: st.query,
          seq: st.seq,
        });

        // Never block typing: a host that never answers gets a short
        // spinner and then the popup goes away on its own.
        clearTimeout(self._suggestTimeout);
        self._suggestTimeout = setTimeout(function () {
          if (st.open && st.loading) self._suggestClose();
        }, 5000);
      }, st.cfg.debounce);
    },

    _suggestApplyResults: function (payload) {
      if (!payload || !this._suggest) return;
      var results = payload.results || [];

      var key = (payload.trigger || "") + "\u0000" + (payload.query || "");
      // Cache even a reply we're about to drop as stale — a backspace can
      // land right back on this query a moment later.
      var keys = Object.keys(this._suggestCache);
      if (keys.length > 200) this._suggestCache = {};
      this._suggestCache[key] = results;

      var st = this._suggest;
      if (!st.open || !st.cfg) return;
      if ((payload.trigger || "") !== st.cfg.trigger) return;
      if ((payload.query || "") !== st.query) return;
      if (payload.seq != null && st.seq != null && payload.seq !== st.seq) {
        return;
      }

      clearTimeout(this._suggestTimeout);
      st.results = results.slice(0, st.cfg.maxResults);
      st.loading = false;
      st.index = 0;
      this._suggestRender();
    },

    // The accept-able rows: the host's results, plus a "create" row when
    // the config allows one and nothing matched the query exactly.
    _suggestRows: function () {
      var st = this._suggest;
      if (!st.cfg) return [];

      var rows = st.results.map(function (result) {
        return { kind: "result", result: result };
      });

      if (st.cfg.allowCreate && st.query && !st.loading) {
        var query = st.query.toLowerCase();
        var exact = st.results.some(function (result) {
          return String(result.value || "").toLowerCase() === query;
        });
        if (!exact) {
          rows.push({
            kind: "create",
            result: { value: st.query, label: st.cfg.trigger + st.query },
          });
        }
      }

      return rows;
    },

    _suggestRender: function () {
      var self = this;
      var st = this._suggest;
      if (!st.open || !st.cfg) return;

      if (!this._suggestEl) {
        var popup = document.createElement("div");
        popup.className = "leaf-suggest-popup";
        popup.id = this._editorId + "-suggest";
        popup.setAttribute("role", "listbox");
        popup.dataset.leafSuggestPopup = this._editorId;
        // mousedown (not click) + preventDefault: the caret must stay put
        // through the press, otherwise the token we're about to replace is
        // gone by the time we read it.
        popup.addEventListener("mousedown", function (e) {
          e.preventDefault();
          var row = e.target.closest("[data-leaf-suggest-index]");
          if (!row) return;
          var rows = self._suggestRows();
          var picked = rows[parseInt(row.dataset.leafSuggestIndex, 10)];
          if (picked) self._suggestAccept(picked);
        });
        popup.addEventListener("mouseover", function (e) {
          var row = e.target.closest("[data-leaf-suggest-index]");
          if (!row) return;
          st.index = parseInt(row.dataset.leafSuggestIndex, 10);
          self._suggestHighlight();
        });
        document.body.appendChild(popup);
        this._suggestEl = popup;

        var status = document.createElement("div");
        status.className = "leaf-suggest-sr";
        status.setAttribute("aria-live", "polite");
        document.body.appendChild(status);
        this._suggestStatusEl = status;

        // Capture-phase scroll fires for every scrollable ancestor and can
        // arrive dozens of times a frame. Repositioning rebuilds the
        // textarea caret mirror with the whole document and forces layout
        // twice, so coalesce to one measurement per frame.
        this._onSuggestReposition = function () {
          if (self._suggestRaf) return;
          self._suggestRaf = requestAnimationFrame(function () {
            self._suggestRaf = null;
            self._suggestPosition();
          });
        };
        // Anything that isn't the popup or the surface being edited
        // dismisses — including this editor's OWN chrome. Guarding on
        // `self.el` instead would keep the popup open when the user clicks
        // a mode tab or a toolbar button: those take focus without leaving
        // the hook root, so `_onFocusOut` doesn't fire either, and the
        // popup would linger anchored to a surface that just got hidden.
        this._onSuggestOutside = function (e) {
          if (popup.contains(e.target)) return;
          var surface = self._suggest && self._suggest.el;
          if (surface && surface.contains(e.target)) return;
          self._suggestClose();
        };
        document.addEventListener("scroll", this._onSuggestReposition, true);
        window.addEventListener("resize", this._onSuggestReposition);
        document.addEventListener("mousedown", this._onSuggestOutside, true);
      }

      var el = this._suggestEl;
      el.setAttribute("aria-label", st.cfg.label || st.cfg.trigger);
      el.textContent = "";

      if (st.cfg.label) {
        var heading = document.createElement("div");
        heading.className = "leaf-suggest-heading";
        heading.textContent = st.cfg.label;
        el.appendChild(heading);
      }

      var rows = this._suggestRows();
      if (st.index >= rows.length) st.index = Math.max(0, rows.length - 1);

      var list = document.createElement("div");
      list.className = "leaf-suggest-list";
      rows.forEach(function (row, i) {
        list.appendChild(self._suggestRowEl(row, i));
      });
      el.appendChild(list);

      if (st.loading) {
        el.appendChild(
          this._suggestNote(this._suggestText.searching, true)
        );
      } else if (!rows.length) {
        el.appendChild(this._suggestNote(this._suggestText.noMatches, false));
      }

      this._suggestHighlight();
      this._suggestPosition();
      this._suggestAria();

      if (this._suggestStatusEl && !st.loading) {
        this._suggestStatusEl.textContent =
          rows.length + " " + this._suggestText.results;
      }
    },

    // `avatar: {url, initials}` on a result: a round 20px face before the
    // label, the initials while it loads or when it cannot (no URL, an unsafe
    // one, a broken image). Text only — never markup from the host.
    _suggestAvatar: function (avatar) {
      var wrap = document.createElement("span");
      wrap.className = "leaf-suggest-avatar";
      wrap.setAttribute("aria-hidden", "true");
      var initials = String(avatar.initials || "").trim().slice(0, 3);
      var url = safeUrl(avatar.url, "image");
      wrap.textContent = initials;
      if (url) {
        var img = document.createElement("img");
        img.alt = "";
        img.loading = "lazy";
        img.decoding = "async";
        img.referrerPolicy = "no-referrer";
        img.addEventListener("error", function () {
          if (img.parentNode) img.parentNode.removeChild(img);
          wrap.textContent = initials;
        });
        img.src = url;
        wrap.textContent = "";
        wrap.appendChild(img);
      }
      return wrap;
    },

    _suggestRowEl: function (row, index) {
      var st = this._suggest;
      var el = document.createElement("div");
      el.className =
        "leaf-suggest-row" + (row.kind === "create" ? " leaf-suggest-create" : "");
      el.setAttribute("role", "option");
      el.id = this._editorId + "-suggest-opt-" + index;
      el.dataset.leafSuggestIndex = String(index);
      el.dataset.leafSuggestValue = row.result.value;
      el.dataset.leafSuggestKind = row.kind;

      // Icons are host-supplied CSS class names (the heroicons convention
      // the rest of the stack uses). Rendered only when one is given, so an
      // app without that plugin never gets an empty gutter.
      if (row.kind === "create") {
        var plus = document.createElement("span");
        plus.className = "leaf-suggest-icon";
        plus.textContent = "+";
        plus.style.backgroundColor = "transparent";
        el.appendChild(plus);
      } else if (row.result.avatar && (row.result.avatar.url || row.result.avatar.initials)) {
        el.appendChild(this._suggestAvatar(row.result.avatar));
      } else if (row.result.icon) {
        var icon = document.createElement("span");
        icon.className = "leaf-suggest-icon " + row.result.icon;
        el.appendChild(icon);
      }

      var text = document.createElement("span");
      text.className = "leaf-suggest-text";
      text.textContent =
        row.kind === "create"
          ? this._suggestText.create + " " + (row.result.label || row.result.value)
          : row.result.label || row.result.value;
      el.appendChild(text);

      if (row.kind !== "create" && row.result.sublabel) {
        var sub = document.createElement("span");
        sub.className = "leaf-suggest-sub";
        sub.textContent = row.result.sublabel;
        el.appendChild(sub);
      }

      el.setAttribute("aria-selected", index === st.index ? "true" : "false");
      return el;
    },

    _suggestNote: function (label, spinner) {
      var note = document.createElement("div");
      note.className = "leaf-suggest-note";
      if (spinner) {
        var dot = document.createElement("span");
        dot.className = "leaf-suggest-spinner";
        note.appendChild(dot);
      }
      var text = document.createElement("span");
      text.textContent = label;
      note.appendChild(text);
      return note;
    },

    _suggestHighlight: function () {
      var st = this._suggest;
      if (!this._suggestEl) return;
      var rows = this._suggestEl.querySelectorAll("[data-leaf-suggest-index]");
      for (var i = 0; i < rows.length; i++) {
        var selected = i === st.index;
        rows[i].setAttribute("aria-selected", selected ? "true" : "false");
        if (selected && rows[i].scrollIntoView) {
          rows[i].scrollIntoView({ block: "nearest" });
        }
      }
      this._suggestAria();
    },

    _suggestMove: function (delta) {
      var st = this._suggest;
      var count = this._suggestRows().length;
      if (!count) return;
      st.index = (st.index + delta + count) % count;
      this._suggestHighlight();
    },

    // Editable-combobox wiring, applied only while the popup is open and
    // removed on close, so a plain editor keeps its native semantics.
    _suggestAria: function () {
      var st = this._suggest;
      var surface = st.el;
      if (!surface || !this._suggestEl) return;
      surface.setAttribute("role", "combobox");
      surface.setAttribute("aria-autocomplete", "list");
      surface.setAttribute("aria-expanded", "true");
      surface.setAttribute("aria-controls", this._suggestEl.id);
      var rows = this._suggestRows();
      if (rows.length) {
        surface.setAttribute(
          "aria-activedescendant",
          this._editorId + "-suggest-opt-" + st.index
        );
      } else {
        surface.removeAttribute("aria-activedescendant");
      }
    },

    _suggestClearAria: function () {
      var surface = this._suggest && this._suggest.el;
      if (!surface) return;
      surface.removeAttribute("role");
      surface.removeAttribute("aria-autocomplete");
      surface.removeAttribute("aria-expanded");
      surface.removeAttribute("aria-controls");
      surface.removeAttribute("aria-activedescendant");
    },

    _suggestAccept: function (row) {
      var st = this._suggest;
      if (!st.open || !st.cfg || !row) return;

      var cfg = st.cfg;
      var value = String(row.result.value || "");
      if (!value) return;
      var replacement =
        (cfg.keepTrigger ? cfg.trigger : "") + value + cfg.insertSuffix;

      // Re-derive the token span from the LIVE caret. Between opening the
      // popup and this click the hybrid engine may have rebuilt the block,
      // or another keystroke may have landed; the stored offsets can be a
      // frame old and replacing the wrong range is unrecoverable.
      var ctx = this._suggestContext();
      var hit = ctx ? this._suggestDetect(ctx) : null;
      if (!hit || hit.cfg !== cfg) {
        this._suggestClose();
        return;
      }

      // Set BEFORE the edit: the insert fires `input` synchronously, which
      // re-scans, and with an empty `insert_suffix` the fresh token would
      // match again and reopen the popup on top of our own write.
      this._suggestBlockedKey = cfg.trigger + "\u0000" + value;

      if (ctx.kind === "textarea") {
        replaceRange(
          ctx.el,
          hit.start,
          ctx.caret,
          replacement,
          hit.start + replacement.length
        );
        this._updateCounts();
      } else {
        var range = document.createRange();
        range.setStart(ctx.node, hit.start);
        range.setEnd(ctx.node, ctx.caret);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        ctx.el.focus();

        var ok = false;
        try {
          ok = document.execCommand("insertText", false, replacement);
        } catch (e) {
          ok = false;
        }
        if (!ok) {
          range.deleteContents();
          var node = document.createTextNode(replacement);
          range.insertNode(node);
          range.setStartAfter(node);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
        }

        // A mention token becomes its chip where it landed (visual mode).
        var landed = window.getSelection().anchorNode;
        if (landed && landed.nodeType === Node.TEXT_NODE) this._chipMentionsIn(landed);

        this._debouncedPushVisualChange();
        this._updateCounts();
      }

      this._suggestClose();
    },

    _suggestKeydown: function (e) {
      if (!this._suggestEnabled()) return false;
      var st = this._suggest;
      if (!st.open) return false;
      // Mid-composition the keydown is the IME's, not the user's.
      if (this._suggestComposing || e.isComposing || e.keyCode === 229) {
        return false;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        this._suggestClose();
        return true;
      }

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (!this._suggestRows().length) return false;
        e.preventDefault();
        e.stopPropagation();
        this._suggestMove(e.key === "ArrowDown" ? 1 : -1);
        return true;
      }

      if (e.key === "Enter" || e.key === "Tab") {
        var rows = this._suggestRows();
        // Nothing to accept (still loading, or no matches): let the key do
        // its normal job rather than swallowing a keystroke.
        if (!rows.length) {
          this._suggestClose();
          return false;
        }
        // stopPropagation as well as preventDefault: Enter must not reach
        // the list auto-continue, and must not submit a surrounding form.
        e.preventDefault();
        e.stopPropagation();
        this._suggestAccept(rows[st.index]);
        return true;
      }

      return false;
    },

    _suggestClose: function () {
      clearTimeout(this._suggestTimer);
      clearTimeout(this._suggestTimeout);

      var st = this._suggest;
      if (st) {
        this._suggestClearAria();
        st.open = false;
        st.cfg = null;
        st.query = "";
        st.results = [];
        st.loading = false;
        st.index = 0;
        st.seq = null;
        st.el = null;
      }

      if (this._suggestEl && this._suggestEl.parentNode) {
        this._suggestEl.parentNode.removeChild(this._suggestEl);
      }
      this._suggestEl = null;
      if (this._suggestStatusEl && this._suggestStatusEl.parentNode) {
        this._suggestStatusEl.parentNode.removeChild(this._suggestStatusEl);
      }
      this._suggestStatusEl = null;

      if (this._onSuggestReposition) {
        document.removeEventListener("scroll", this._onSuggestReposition, true);
        window.removeEventListener("resize", this._onSuggestReposition);
        this._onSuggestReposition = null;
      }
      if (this._suggestRaf) {
        cancelAnimationFrame(this._suggestRaf);
        this._suggestRaf = null;
      }
      this._suggestPositionedAt = null;
      if (this._onSuggestOutside) {
        document.removeEventListener("mousedown", this._onSuggestOutside, true);
        this._onSuggestOutside = null;
      }
    },

    _suggestPosition: function () {
      var el = this._suggestEl;
      if (!el) return;
      var rect = this._suggestCaretRect();
      if (!rect) return;

      var margin = 6;
      el.style.visibility = "hidden";
      el.style.left = "0px";
      el.style.top = "0px";
      var width = el.offsetWidth;
      var height = el.offsetHeight;

      var vw = window.innerWidth;
      // visualViewport height shrinks when the mobile keyboard opens, so
      // this is what makes the popup flip above the caret on phones.
      var vh = window.visualViewport
        ? window.visualViewport.height
        : window.innerHeight;

      var left = Math.max(margin, Math.min(rect.left, vw - width - margin));
      var top = rect.bottom + 4;
      if (top + height > vh - margin) {
        var above = rect.top - height - 4;
        top = above >= margin ? above : Math.max(margin, vh - height - margin);
      }

      el.style.left = left + "px";
      el.style.top = top + "px";
      el.style.visibility = "";
      this._suggestPositionedAt = this._suggest.caret;
    },

    _suggestCaretRect: function () {
      var st = this._suggest;
      if (!st.el) return null;

      if (st.kind === "textarea") {
        return this._textareaCaretRect(st.el, st.caret);
      }

      var sel = window.getSelection();
      if (!sel || !sel.rangeCount) return null;
      var range = sel.getRangeAt(0).cloneRange();
      range.collapse(true);
      var rects = range.getClientRects();
      if (rects.length) return rects[0];
      var box = range.getBoundingClientRect();
      if (box && (box.top || box.left || box.height)) return box;
      // Collapsed range in an empty element: no marker-node insertion
      // here — mutating the document to measure it would dirty the buffer
      // and fire an input event. The block's own rect is close enough.
      var block = suggestClosestWithin(
        range.startContainer,
        st.el,
        "p,li,h1,h2,h3,h4,h5,h6,blockquote,pre,div"
      );
      return (block || st.el).getBoundingClientRect();
    },

    // Caret coordinates inside a <textarea>, via the standard hidden-mirror
    // technique: a div that copies every metric affecting text layout, is
    // filled with the text up to the caret, and carries a marker span whose
    // offset within the mirror is the caret's offset within the textarea.
    // Survives soft wrapping and textarea scrolling; recomputed on every
    // reposition so resize / zoom stay correct.
    _textareaCaretRect: function (ta, index) {
      var mirror = this._suggestMirror;
      if (!mirror) {
        mirror = document.createElement("div");
        mirror.setAttribute("aria-hidden", "true");
        document.body.appendChild(mirror);
        this._suggestMirror = mirror;
      }

      var cs = window.getComputedStyle(ta);
      [
        "boxSizing",
        "width",
        "borderTopWidth",
        "borderRightWidth",
        "borderBottomWidth",
        "borderLeftWidth",
        "paddingTop",
        "paddingRight",
        "paddingBottom",
        "paddingLeft",
        "fontStyle",
        "fontVariant",
        "fontWeight",
        "fontStretch",
        "fontSize",
        "fontFamily",
        "lineHeight",
        "letterSpacing",
        "wordSpacing",
        "textTransform",
        "textIndent",
        "textAlign",
        "tabSize",
      ].forEach(function (prop) {
        mirror.style[prop] = cs[prop];
      });
      mirror.style.position = "absolute";
      mirror.style.top = "0";
      mirror.style.left = "-9999px";
      mirror.style.height = "auto";
      mirror.style.visibility = "hidden";
      mirror.style.whiteSpace = "pre-wrap";
      mirror.style.wordWrap = "break-word";
      mirror.style.overflowWrap = "break-word";

      mirror.textContent = ta.value.substring(0, index);
      var marker = document.createElement("span");
      // Non-empty content so the span has a box; the remaining text keeps
      // the wrap point identical to the real textarea.
      marker.textContent = ta.value.substring(index) || ".";
      mirror.appendChild(marker);

      var taRect = ta.getBoundingClientRect();
      var lineHeight =
        parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.25 || 16;
      var top = taRect.top + marker.offsetTop - ta.scrollTop;
      var left = taRect.left + marker.offsetLeft - ta.scrollLeft;

      return {
        top: top,
        left: left,
        bottom: top + lineHeight,
        height: lineHeight,
      };
    },

    // If `text` is exactly one preserved custom tag (<Hero .../> or
    // <CTA>…</CTA> whose name is in preserve_tags), return the atomic-chip
    // HTML so it can be inserted as a finished chip in visual/hybrid mode;
    // otherwise null (insert as plain text).
    _maybeAtomicChip: function (text) {
      if (!this._preserveTags || this._preserveTags.length === 0) return null;
      var trimmed = (text || "").trim();
      var m = trimmed.match(/^<([A-Za-z][\w-]*)\b/);
      if (!m) return null;
      var name = m[1];
      if (this._preserveTags.indexOf(name.toLowerCase()) === -1) return null;

      // An attribute value may hold a `>`: `title="a > b"`.
      var whole = new RegExp(
        "^<" + name + "\\b(?:[^>\"']|\"[^\"]*\"|'[^']*')*?(?:/>|>[\\s\\S]*</" + name + ">)$"
      );
      if (!whole.test(trimmed)) return null;

      return this._buildAtomicChip(trimmed, name);
    },

    // Listeners on `document` outlive the editor unless they go with it:
    // every one added through here is removed in `destroyed`.
    _listenDocument: function (type, handler) {
      if (!this._documentListeners) this._documentListeners = [];
      document.addEventListener(type, handler);
      this._documentListeners.push([type, handler]);
    },

    _unlistenDocument: function () {
      (this._documentListeners || []).forEach(function (pair) {
        document.removeEventListener(pair[0], pair[1]);
      });
      this._documentListeners = [];
    },

    _safeUrl: function (url, kind) {
      return safeUrl(url, kind);
    },

    _escapeHtml: function (s) {
      return String(s == null ? "" : s)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    },

    // Attribute-name → display-role map. Kept in step with the same lists
    // in lib/leaf.ex, so a chip inserted at the caret looks like the one
    // the server sends back rather than flickering between two designs.
    _ATOMIC_ROLES: {
      title: ["title", "heading", "headline", "name"],
      eyebrow: ["kicker", "eyebrow", "overline", "badge", "category"],
      subtitle: [
        "subtitle", "subheading", "tagline", "description",
        "summary", "caption", "blurb", "text", "body",
      ],
      link: ["href", "url", "link", "to"],
      cta: ["label", "cta", "button", "action"],
      image: [
        "image", "img", "poster", "thumbnail", "thumb", "cover",
        "background", "bg", "avatar", "photo", "banner",
      ],
    },

    // A chip built on the client — for a tag inserted at the caret, and for
    // the optimistic redraw after an in-place source edit. Same shape as
    // the server's, minus the children: the client has no markdown
    // renderer, so the rich version arrives a round trip later.
    _buildAtomicChip: function (raw, name) {
      var attrs = this._parseTagAttrs(raw);
      var roles = this._atomicRoles(attrs);
      var esc = this._escapeHtml.bind(this);
      var preview = [];

      function role(value, cls) {
        if (value) preview.push('<span class="' + cls + '">' + esc(value) + "</span>");
      }

      role(roles.eyebrow, "leaf-atomic-eyebrow");
      role(roles.title, "leaf-atomic-title");
      role(roles.subtitle, "leaf-atomic-subtitle");

      if (roles.ctaLabel || roles.link) {
        preview.push(
          '<span class="leaf-atomic-cta"><span class="leaf-atomic-cta-label">' +
          esc(roles.ctaLabel || roles.link) + "</span>" +
          (roles.link && roles.ctaLabel
            ? '<span class="leaf-atomic-cta-link">' + esc(roles.link) + "</span>"
            : "") +
          "</span>"
        );
      }

      if (roles.rest.length) {
        preview.push(
          '<span class="leaf-atomic-rest">' +
          esc(roles.rest.slice(0, 6).map(function (a) {
            return a[0] + '="' + a[1] + '"';
          }).join(" ")) +
          "</span>"
        );
      }

      var media = roles.media
        ? '<img class="leaf-atomic-media" src="' + esc(roles.media) + '" alt="" loading="lazy">'
        : "";

      var content =
        preview.length || media
          ? media + '<span class="leaf-atomic-preview">' + preview.join("") + "</span>"
          : "";

      return (
        '<span class="leaf-atomic leaf-atomic-block" contenteditable="false"' +
        ' data-leaf-raw="' + esc(raw) + '"' +
        ' data-leaf-tag="' + esc(name) + '"' +
        ' title="' + esc(raw.replace(/\s+/g, " ").slice(0, 200)) + '">' +
        '<span class="leaf-atomic-name">' + esc(name) + "</span>" +
        '<span class="leaf-atomic-hint">' + esc(tr("Double-click to edit")) + "</span>" +
        content +
        "</span>"
      );
    },

    _atomicRoles: function (attrs) {
      var map = this._ATOMIC_ROLES;
      var urlish = /^(?:https?:\/\/|\/|\.\/|data:)\S*$/i;
      var imagey = /^(?:data:image\/|.*\.(?:png|jpe?g|gif|webp|avif|svg)(?:[?#]|$))/i;

      function take(names) {
        for (var i = 0; i < attrs.length; i++) {
          var k = attrs[i][0].toLowerCase();
          if (names.indexOf(k) !== -1 && String(attrs[i][1]).trim() !== "") return attrs[i][1];
        }
        return "";
      }

      var media = "";
      for (var i = 0; i < attrs.length; i++) {
        var key = attrs[i][0].toLowerCase();
        var value = attrs[i][1];
        if (!urlish.test(value)) continue;
        if (map.image.indexOf(key) !== -1 || (key === "src" && imagey.test(value))) {
          media = value;
          break;
        }
      }

      var link = take(map.link);
      var cta = take(map.cta);
      var title = take(map.title);
      var ctaLabel = "";

      // `label` is a title on its own and a button caption next to a
      // destination — same word, two jobs, told apart by whether there is
      // anywhere to go.
      if (!title && !link) {
        title = cta;
      } else if (!title) {
        ctaLabel = cta;
      } else {
        ctaLabel = cta;
      }

      var eyebrow = take(map.eyebrow);
      var subtitle = take(map.subtitle);
      var claimed = [title, ctaLabel, link, media, eyebrow, subtitle].filter(Boolean);

      return {
        title: title,
        eyebrow: eyebrow,
        subtitle: subtitle,
        media: media,
        link: link,
        ctaLabel: ctaLabel,
        rest: attrs.filter(function (a) {
          return claimed.indexOf(a[1]) === -1;
        }),
      };
    },

    // [name, value] pairs from the OPENING tag only — attributes on nested
    // tags belong to those.
    _parseTagAttrs: function (raw) {
      var open = raw.match(/^\s*<[^>]*>/);
      if (!open) return [];
      var re = /([A-Za-z_:][\w.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
      var out = [];
      var m;
      while ((m = re.exec(open[0])) !== null) {
        out.push([m[1], m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4]]);
      }
      return out;
    },

    // -- Editing an atomic block in place --
    //
    // A preserved tag is non-editable on purpose — that is what stops the
    // HTML round trip from corrupting it. But "non-editable" used to mean
    // the only way to change a `<Showcase>` was to switch to markdown mode
    // and find it by hand, which makes the visual surfaces useless for
    // component-heavy documents. Double-click opens a raw-source editor
    // for just that one block: still no in-place DOM editing of the tag,
    // still `data-leaf-raw` as the single source of truth, but reachable.

    _setupAtomicBlockEditing: function () {
      if (!this._visualEl) return;
      var self = this;

      // The chip's thumbnail is a guess from an attribute name — a wrong
      // guess should leave no thumbnail, not a broken-image icon sitting
      // in the writer's document. `error` doesn't bubble, hence capture.
      this._onAtomicMediaError = function (e) {
        var img = e.target;
        if (img && img.classList && img.classList.contains("leaf-atomic-media")) {
          img.remove();
        }
      };
      this._visualEl.addEventListener("error", this._onAtomicMediaError, true);

      if (this._readonly) return;

      this._onAtomicDblClick = function (e) {
        var chip = e.target && e.target.closest && e.target.closest(".leaf-atomic");
        if (!chip || !self._visualEl.contains(chip)) return;
        e.preventDefault();
        e.stopPropagation();
        // The host's own form for this tag, if it has asked for one.
        if (self._hostEditsTag(chip)) self._requestTagEdit(chip);
        else self._openAtomicEditor(chip);
      };

      this._visualEl.addEventListener("dblclick", this._onAtomicDblClick);

      // Single click SELECTS a chip: visible ring, and the keyboard now
      // acts on the chip (see _atomicSelectionKeydown). A chip is
      // contenteditable=false, so without this the only way to delete one
      // was the markdown tab, and a chip ending the document was a wall
      // the caret couldn't step past. Clicking a lone chip's host
      // paragraph counts as clicking the chip (the host has no text to
      // seat a caret in anyway); clicking the editor's own padding below
      // the last block opens a fresh paragraph there.
      this._onAtomicClick = function (e) {
        var chip = e.target && e.target.closest && e.target.closest(".leaf-atomic");
        if (chip && !self._visualEl.contains(chip)) chip = null;

        if (!chip && e.target && e.target !== self._visualEl && e.target.closest) {
          var host = e.target.closest("p");
          if (
            host &&
            self._visualEl.contains(host) &&
            host.childElementCount === 1 &&
            host.firstElementChild.classList &&
            host.firstElementChild.classList.contains("leaf-atomic") &&
            (host.textContent || "").trim() ===
              (host.firstElementChild.textContent || "").trim()
          ) {
            chip = host.firstElementChild;
          }
        }

        if (!chip && e.target === self._visualEl) {
          self._maybeOpenParagraphBelow(e);
        }

        self._selectAtomicChip(chip);
      };
      this._visualEl.addEventListener("click", this._onAtomicClick);
    },

    _selectAtomicChip: function (chip) {
      if (this._selectedAtomic && this._selectedAtomic !== chip) {
        this._selectedAtomic.classList.remove("leaf-atomic-selected");
      }
      this._selectedAtomic = chip || null;
      if (!chip) return;

      chip.classList.add("leaf-atomic-selected");
      // Park the DOM selection ON the chip so the keyboard talks to it,
      // not to wherever the caret happened to be.
      var range = document.createRange();
      range.selectNode(chip);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    },

    // A selected component is selected in two places: the class on it, and
    // the document's selection parked on it. Chromium drops the second on
    // the next mouse move (a range around a non-editable node), so by the
    // time a toolbar button is clicked the editor still shows the block as
    // selected and there is no selection to read: the host was told about
    // nothing (Leaf #36). Parked again before anything reads it. Not when
    // the selection has since gone somewhere of its own.
    _reparkAtomicSelection: function () {
      var chip = this._selectedAtomic;
      if (!chip || !chip.isConnected || !this._visualEl || !this._visualEl.contains(chip)) return false;
      var sel = window.getSelection();
      if (sel && sel.rangeCount) {
        var r = sel.getRangeAt(0);
        var onChip =
          chip.contains(r.startContainer) ||
          (r.startContainer === chip.parentNode &&
            r.startContainer.childNodes[r.startOffset] === chip);
        if (onChip) return false;
        if (!r.collapsed && this._visualEl.contains(r.startContainer)) return false;
      }
      this._selectAtomicChip(chip);
      return true;
    },

    // The block component a paragraph holds and nothing else, or null.
    _loneBlockChip: function (block) {
      if (!block || block.nodeType !== Node.ELEMENT_NODE) return null;
      if (block.classList && block.classList.contains("leaf-atomic-block")) return block;
      var chip = null;
      for (var c = block.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === Node.TEXT_NODE) {
          if ((c.nodeValue || "").replace(/[\s\u00A0\u200B\uFEFF]/g, "") !== "") return null;
        } else if (c.nodeType === Node.ELEMENT_NODE) {
          if (c.classList.contains("leaf-atomic-block") && !chip) chip = c;
          else if (c.tagName !== "BR") return null;
        }
      }
      return chip;
    },

    // True when nothing the reader would see lies between the caret and
    // the start (or the end) of `block`: no text, no image, no chip.
    _caretAtBlockEdge: function (block, range, atStart) {
      var span = document.createRange();
      span.selectNodeContents(block);
      try {
        if (atStart) span.setEnd(range.startContainer, range.startOffset);
        else span.setStart(range.endContainer, range.endOffset);
      } catch (_) {
        return false;
      }
      var piece = span.cloneContents();
      if (piece.querySelector && piece.querySelector("img, .leaf-atomic, .leaf-task-box")) return false;
      // Markdown markers before the caret (a heading's `# `) are what the
      // key takes off first.
      if (piece.querySelector && piece.querySelector(".leaf-source-marker")) return false;
      return (piece.textContent || "").replace(/[\u200B\uFEFF]/g, "") === "";
    },

    _maybeSelectChipBeside: function (e) {
      if (e.key !== "Backspace" && e.key !== "Delete") return false;
      if (e.ctrlKey || e.metaKey || e.altKey || this._readonly) return false;
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount || !sel.isCollapsed) return false;
      var range = sel.getRangeAt(0);
      if (!this._visualEl || !this._visualEl.contains(range.startContainer)) return false;

      var block = this._topBlockOf(range.startContainer);
      if (!block || block === this._visualEl) return false;
      var tag = block.tagName ? block.tagName.toLowerCase() : "";
      if (tag !== "p" && !/^h[1-6]$/.test(tag)) return false;

      var back = e.key === "Backspace";
      var beside = back ? block.previousElementSibling : block.nextElementSibling;
      var chip = this._loneBlockChip(beside);
      if (!chip) return false;
      if (!this._caretAtBlockEdge(block, range, back)) return false;

      e.preventDefault();
      // An empty line next to the component: the key removes the line, as
      // it would anywhere else, and the component is what is selected next.
      if (this._isBlankBlock(block) && !block.querySelector("img, .leaf-atomic")) {
        this._historyCaptureNow("delete-empty-line");
        if (this._sourceBlock === block) this._sourceBlock = null;
        block.remove();
        this._debouncedPushVisualChange();
        this._updateCounts();
      }
      this._selectAtomicChip(chip);
      return true;
    },

    // Clicking the editor's padding below the last block: the writer is
    // saying "there is text after this" — give them a paragraph. Reuses a
    // trailing empty one rather than stacking new ones per click.
    _maybeOpenParagraphBelow: function (e) {
      var last = this._visualEl.lastElementChild;
      if (!last) return;
      if (e.clientY <= last.getBoundingClientRect().bottom) return;

      if (
        last.tagName &&
        last.tagName.toLowerCase() === "p" &&
        !last.querySelector(".leaf-atomic") &&
        (last.textContent || "").replace(/[\u200B\uFEFF]/g, "").trim() === ""
      ) {
        this._placeCaretIn(last);
        return;
      }

      var p = document.createElement("p");
      p.innerHTML = "<br>";
      this._visualEl.appendChild(p);
      this._placeCaretIn(p);
      this._debouncedPushVisualChange();
    },

    // Keys while a chip is selected. Returns true when the key was
    // handled; anything unhandled drops the selection first so typing
    // never silently replaces a component.
    _atomicSelectionKeydown: function (e) {
      var chip = this._selectedAtomic;
      if (!chip) return false;
      if (!chip.isConnected) {
        this._selectedAtomic = null;
        return false;
      }

      var host =
        (chip.closest && chip.closest("p, li, h1, h2, h3, h4, h5, h6")) ||
        chip.parentNode;

      if (e.key === "Backspace" || e.key === "Delete") {
        e.preventDefault();
        this._historyCaptureNow("atomic-delete");
        this._selectAtomicChip(null);
        chip.remove();
        if (host && this._visualEl.contains(host)) {
          if (
            !host.firstElementChild &&
            (host.textContent || "").replace(/[\u200B\uFEFF]/g, "").trim() === ""
          ) {
            host.innerHTML = "<br>";
          }
          this._placeCaretIn(host);
        }
        this._debouncedPushVisualChange();
        this._updateCounts();
        return true;
      }

      // Enter on a block the host edits opens the host's form, as a
      // double-click does. (On any other block it starts a line after it.)
      if (e.key === "Enter" && !e.shiftKey && this._hostEditsTag(chip)) {
        e.preventDefault();
        this._requestTagEdit(chip);
        return true;
      }

      if (e.key === "Enter") {
        e.preventDefault();
        this._selectAtomicChip(null);
        var after = document.createElement("p");
        after.innerHTML = "<br>";
        host.parentNode.insertBefore(after, host.nextSibling);
        this._placeCaretIn(after);
        this._debouncedPushVisualChange();
        return true;
      }

      if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        this._selectAtomicChip(null);
        var next = host.nextElementSibling;
        if (!next) {
          next = document.createElement("p");
          next.innerHTML = "<br>";
          host.parentNode.appendChild(next);
          this._debouncedPushVisualChange();
        }
        var startRange = document.createRange();
        startRange.selectNodeContents(next);
        startRange.collapse(true);
        var startSel = window.getSelection();
        startSel.removeAllRanges();
        startSel.addRange(startRange);
        return true;
      }

      if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        this._selectAtomicChip(null);
        var prev = host.previousElementSibling;
        if (!prev) {
          prev = document.createElement("p");
          prev.innerHTML = "<br>";
          host.parentNode.insertBefore(prev, host);
          this._debouncedPushVisualChange();
        }
        this._placeCaretIn(prev);
        return true;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        this._selectAtomicChip(null);
        return true;
      }

      // Modifier chords pass through untouched (undo already ran above).
      // Any other key drops the selection and seats the caret after the
      // chip's block, so typing lands somewhere visible instead of
      // replacing the component.
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      this._selectAtomicChip(null);
      if (host && this._visualEl.contains(host)) this._placeCaretIn(host);
      return false;
    },

    // Which preserved tags the host edits with a form of its own
    // (`tag_edit`): "*" for all of them, or a comma list of names.
    _hostEditsTag: function (chip) {
      if (this._readonly || !chip) return false;
      var spec = (this.el && this.el.dataset && this.el.dataset.tagEdit) || "";
      if (!spec) return false;
      if (spec === "*") return true;
      var tag = (chip.getAttribute("data-leaf-tag") || "").toLowerCase();
      return !!tag && spec.split(",").indexOf(tag) !== -1;
    },

    // Tell the host the writer wants to edit this block. The `ref` is the
    // host's handle on it until it answers (replace, release, or hand it
    // back to the source editor). The block is found again by the element
    // while that is still in the document, else by its source and its place
    // among the blocks with that same source — a re-render (a peer's edit)
    // replaces every element without changing what the block is.
    _requestTagEdit: function (chip) {
      var raw = chip.getAttribute("data-leaf-raw") || "";
      this._tagRefSeq = (this._tagRefSeq || 0) + 1;
      var ref = "tag-" + this._tagRefSeq;
      var same = this._atomicChipsWithRaw(raw);
      if (!this._tagRefs) this._tagRefs = {};
      this._tagRefs[ref] = { chip: chip, raw: raw, index: Math.max(0, same.indexOf(chip)), count: same.length };
      this.pushEventTo(this.el, "tag_edit", {
        editor_id: this._editorId,
        ref: ref,
        raw: raw,
        tag: chip.getAttribute("data-leaf-tag") || ""
      });
      return ref;
    },

    _atomicChipsWithRaw: function (raw) {
      var out = [];
      if (!this._visualEl) return out;
      var chips = this._visualEl.querySelectorAll(".leaf-atomic");
      for (var i = 0; i < chips.length; i++) {
        if ((chips[i].getAttribute("data-leaf-raw") || "") === raw) out.push(chips[i]);
      }
      return out;
    },

    // The block a ref stands for now, or null when it has been edited or
    // deleted since the host was told about it.
    _tagForRef: function (entry) {
      if (!entry) return null;
      var chip = entry.chip;
      if (chip && chip.isConnected && this._visualEl && this._visualEl.contains(chip)) {
        return (chip.getAttribute("data-leaf-raw") || "") === entry.raw ? chip : null;
      }
      // Re-rendered: the same block is the one in the same place among
      // those with its source — as long as there are as many of them as
      // there were. Fewer or more, and which one was meant is a guess.
      var same = this._atomicChipsWithRaw(entry.raw);
      if (same.length !== entry.count) return null;
      return same[entry.index] || null;
    },

    // The host's answer to a `tag_edit`.
    _answerTagEdit: function (action, ref, markdown) {
      var refs = this._tagRefs || {};
      var entry = refs[ref];
      delete refs[ref];

      if (action === "release_tag") return;

      var chip = this._tagForRef(entry);

      if (action === "edit_tag_source") {
        if (chip) this._openAtomicEditor(chip);
        return;
      }

      var status = "applied";
      if (!entry) status = "unknown";
      else if (!chip) status = "conflict";
      else if (!this._replaceAtomicChip(chip, markdown)) status = "conflict";

      this.pushEventTo(this.el, "tag_replaced", {
        editor_id: this._editorId,
        ref: ref,
        status: status
      });
    },

    // Put a preserved tag's new source in place of its block: drawn at once
    // from what the client can work out, the rich preview asked of the
    // server. One undo step. False when `source` is not a tag.
    _replaceAtomicChip: function (chip, source) {
      var trimmed = (source || "").trim();
      var name = (trimmed.match(/^<([A-Za-z][\w-]*)\b/) || [])[1];
      if (!trimmed || !name || !chip.parentNode) return false;

      this._historyCaptureNow("tag-replace");

      var tmp = document.createElement("div");
      tmp.innerHTML = this._buildAtomicChip(trimmed, name);
      var replacement = tmp.firstElementChild;
      if (!replacement) return false;
      if (this._selectedAtomic === chip) this._selectAtomicChip(null);
      chip.parentNode.replaceChild(replacement, chip);

      var token = "atomic-" + Date.now() + "-" + Math.floor(Math.random() * 1e6);
      this._pendingPreserved = { token: token, el: replacement };
      this.pushEventTo(this.el, "render_preserved", {
        editor_id: this._editorId,
        token: token,
        raw: trimmed
      });

      this._debouncedPushVisualChange();
      this._updateCounts();
      return true;
    },

    _openAtomicEditor: function (chip) {
      var self = this;
      var raw = chip.getAttribute("data-leaf-raw") || "";

      this._openTextPrompt({
        label: tr("Edit <{tag}> source", { tag: chip.getAttribute("data-leaf-tag") || "block" }),
        value: raw,
        multiline: true,
        placeholder: '<Component attr="value" />',
        confirmLabel: "Save",
        anchor: chip,
        onSubmit: function (next) {
          var trimmed = (next || "").trim();
          if (!trimmed || trimmed === raw) return;

          var name = (trimmed.match(/^<([A-Za-z][\w-]*)\b/) || [])[1];
          if (!name) return;

          // Redraw immediately from what the client can work out, then
          // ask the server for the rich preview (attributes are cheap,
          // rendered children need a markdown renderer we don't have).
          var tmp = document.createElement("div");
          tmp.innerHTML = self._buildAtomicChip(trimmed, name);
          var replacement = tmp.firstElementChild;
          if (!replacement || !chip.parentNode) return;
          chip.parentNode.replaceChild(replacement, chip);

          var token = "atomic-" + Date.now() + "-" + Math.floor(Math.random() * 1e6);
          self._pendingPreserved = { token: token, el: replacement };
          self.pushEventTo(self.el, "render_preserved", {
            editor_id: self._editorId,
            token: token,
            raw: trimmed,
          });

          self._debouncedPushVisualChange();
          self._updateCounts();
        },
      });
    },

    // A vendored copy of leaf.js drifts silently: the editor renders
    // identically whether the bundle matches the library or is six
    // releases behind, and the only symptom is that something quietly
    // doesn't happen. Compare the two and say so once.
    _warnStaleBundle: function () {
      if (window.__leafVersionWarned) return;
      var served = this.el.dataset.leafJsVersion;
      var loaded = window.LeafHooks && window.LeafHooks.version;
      if (!served || !loaded || served === loaded) return;

      window.__leafVersionWarned = true;
      console.warn(
        "[leaf] JS bundle version " + loaded + " does not match the leaf " +
        "library version " + served + ". If you vendored " +
        "priv/static/assets/leaf.js into your app's assets, that copy is " +
        "stale — re-copy it (mix phoenix_kit.update, or your own asset " +
        "step) after updating the dependency."
      );
    },

    // -- Character limit (maxlength) --

    _setupMaxlength: function () {
      if (!this._maxlength || !this._visualEl) return;
      var self = this;
      // Textareas enforce maxlength natively (server-rendered attr); the
      // contenteditable needs a beforeinput guard that blocks length-adding
      // edits once the cap is reached, while still allowing deletions.
      this._visualEl.addEventListener("beforeinput", function (e) {
        if (!self._maxlength) return;
        if (e.inputType && e.inputType.indexOf("delete") === 0) return;
        var len = (self._visualEl.innerText || "").length;
        if (
          len >= self._maxlength &&
          /^(insertText|insertParagraph|insertFromPaste|insertCompositionText|insertLineBreak)$/.test(
            e.inputType || ""
          )
        ) {
          e.preventDefault();
        }
      });
    },

    // -- Auto-grow (height="auto") --

    _setupAutoGrow: function () {
      if (!this._autoGrow) return;
      var self = this;
      var attach = function (ta) {
        if (!ta) return;
        ta.style.resize = "none";
        ta.addEventListener("input", function () {
          self._growTextarea(ta);
        });
        self._growTextarea(ta);
      };
      attach(this._getMarkdownTextarea());
      attach(this._getHtmlTextarea());
    },

    _growTextarea: function (ta) {
      if (!ta) return;
      ta.style.height = "auto";
      ta.style.height = ta.scrollHeight + "px";
    },

    // -- Unsaved-changes navigation guard --

    _setupNavigationGuard: function () {
      if (!this._protectNavigation) return;
      var self = this;
      this._beforeUnloadHandler = function (e) {
        if (self._computeDirty(self._currentMarkdown())) {
          e.preventDefault();
          e.returnValue = "";
          return "";
        }
      };
      window.addEventListener("beforeunload", this._beforeUnloadHandler);
    },

    // -- Smart typography (opt-in) --

    // Replace the just-typed sequence before the caret with its typographic
    // form (-- → em dash, ... → ellipsis, straight → curly quotes). Skips
    // code/pre so samples stay literal. Called from _onVisualInput.
    _maybeSmartTypography: function () {
      if (!this._smartTypography) return;
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      var range = sel.getRangeAt(0);
      var node = range.startContainer;
      if (node.nodeType !== Node.TEXT_NODE) return;
      if (node.parentElement && node.parentElement.closest("code, pre")) return;

      var offset = range.startOffset;
      var text = node.textContent;
      var before = text.slice(0, offset);
      var repl = null;
      var cut = 0;

      if (/\.\.\.$/.test(before)) {
        repl = "…";
        cut = 3;
      } else if (/--$/.test(before)) {
        repl = "—";
        cut = 2;
      } else if (before.charAt(offset - 1) === '"') {
        var p = before.charAt(offset - 2);
        repl = p === "" || /\s/.test(p) ? "“" : "”";
        cut = 1;
      } else if (before.charAt(offset - 1) === "'") {
        var p2 = before.charAt(offset - 2);
        repl = p2 === "" || /\s/.test(p2) ? "‘" : "’";
        cut = 1;
      }
      if (!repl) return;

      var newBefore = before.slice(0, offset - cut) + repl;
      node.textContent = newBefore + text.slice(offset);
      var r = document.createRange();
      r.setStart(node, newBefore.length);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
    },

    // -- Export / copy (#54) --

    _currentHtml: function () {
      if (this._mode === "html") {
        var hta = this._getHtmlTextarea();
        return hta ? hta.value : "";
      }
      return this._visualEl ? this._visualEl.innerHTML : "";
    },

    _downloadMarkdown: function () {
      var md = this._currentMarkdown();
      var blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = (this._editorId || "document") + ".md";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () {
        URL.revokeObjectURL(url);
      }, 1000);
    },

    // -- Mode switching --

    _setupResponsiveToolbar: function () {
      var toolbar = this.el.querySelector("[data-visual-toolbar]");
      var inlineModes = this.el.querySelector('[data-mode-switcher="inline"]');
      var compactModes = this.el.querySelector("[data-mode-switcher-compact]");
      var fullscreenSection = this.el.querySelector('[data-toolbar-section="fullscreen"]');
      if (!toolbar || !inlineModes || !compactModes) return;

      var self = this;
      this._toolbarResizeRaf = null;
      // From now on the hook measures this toolbar; the pre-connect pass
      // (`precompactToolbars`) leaves it alone.
      toolbar.__leafLive = true;
      toolbar.removeAttribute("leaf-toolbar-pending");

      this._syncResponsiveToolbar = function () {
        if (self._toolbarResizeRaf) {
          cancelAnimationFrame(self._toolbarResizeRaf);
        }

        self._toolbarResizeRaf = requestAnimationFrame(function () {
          self._toolbarResizeRaf = null;
          if (!toolbar.isConnected) return;

          var toolbarWidth = toolbar.getBoundingClientRect().width;
          var previousWidth = self._responsiveToolbarWidth;
          self._responsiveToolbarWidth = toolbarWidth;
          var isShrinking =
            previousWidth !== undefined && toolbarWidth < previousWidth;

          var shouldCompactModes = toolbarWidth <= 640;

          if (toolbar.dataset.compactModes === "true") {
            if (isShrinking || toolbarWidth <= 640) {
              shouldCompactModes = true;
            } else if (
              previousWidth !== undefined &&
              Math.abs(toolbarWidth - previousWidth) < 1
            ) {
              return;
            } else {
              // Only when growing do we briefly restore the inline switcher
              // to test whether it fits again. Shrinking keeps compact mode
              // pinned to avoid one-frame mode-button flicker.
              delete toolbar.dataset.compactModes;
            }
          }

          if (toolbarWraps(toolbar)) shouldCompactModes = true;

          if (!shouldCompactModes) {
            delete toolbar.dataset.compactModes;
            delete toolbar.dataset.toolbarOverflowLevel;
            return;
          }

          // Modes collapse first; after that, only as many priority tiers
          // move into the tools menu as it takes for the row to fit. (It
          // used to be one tier per ~30px lost since the modes collapsed: a
          // shrinking editor shed tools it still had room for — at 680px
          // only B/I/S were left — and one that loaded compact kept every
          // tier, the "⋮" alone on a second row.)
          fitCompactToolbar(toolbar, 0);
        });
      };

      if (window.ResizeObserver) {
        this._toolbarResizeObserver = new ResizeObserver(function () {
          self._syncResponsiveToolbar();
        });
        this._toolbarResizeObserver.observe(toolbar);
      } else {
        this._toolbarResizeHandler = function () {
          self._syncResponsiveToolbar();
        };
        window.addEventListener("resize", this._toolbarResizeHandler);
      }

      this._syncResponsiveToolbar();
    },

    _setupModeSwitcher: function () {
      var self = this;
      var tabs = this.el.querySelectorAll("[data-mode-tab]");

      tabs.forEach(function (tab) {
        tab.addEventListener("click", function (e) {
          e.preventDefault();
          var newMode = tab.dataset.modeTab;
          if (!self._isModeAllowed(newMode)) return;
          if (newMode === self._mode) return;

          self._dismissLinkPopover();
          // The popup is anchored to the surface we're about to hide, and
          // its ARIA lives on that element. (`set_mode` from the server
          // routes through this same click, so this covers it too.)
          self._suggestClose();

          var oldMode = self._mode;
          var caretBefore = self._captureModeCaret(oldMode);
          self._syncModes(oldMode, newMode);

          self._mode = newMode;
          self._applyModeVisibility(newMode);
          // The visible text is a different thing in each mode (the source
          // itself in markdown and HTML, the rendered text otherwise), so
          // the last one says nothing about the next edit: that edit goes
          // out without a rendered half and peers draw it from the HTML.
          self._lastVisibleText = null;

          tabs.forEach(function (t) {
            if (t.dataset.modeTab === newMode) {
              t.classList.add("btn-active");
              t.classList.remove("btn-ghost");
            } else {
              t.classList.remove("btn-active");
              t.classList.add("btn-ghost");
            }
          });
          var compactMenu = tab.closest("[data-mode-switcher-compact]");
          if (compactMenu) compactMenu.removeAttribute("open");

          // The caret goes where it was, in the new surface. Markdown only
          // becomes the other shapes on the server, so from markdown it is
          // placed when that answer arrives (`leaf-set-html…`).
          self._pendingModeCaret = null;
          var caret = self._resolveModeCaret(caretBefore);
          if (caret) {
            if (oldMode === "markdown") {
              self._pendingModeCaret = { caret: caret, mode: newMode, at: Date.now() };
            } else {
              self._restoreModeCaret(caret, newMode);
            }
          }

          var currentMarkdown = "";
          var ta = self._getMarkdownTextarea();
          if (ta) currentMarkdown = ta.value;
          self.pushEventTo(self.el, "mode_changed", {
            editor_id: self._editorId,
            mode: newMode,
            content: currentMarkdown,
          });

          self._updateCounts();
          // Record the newly-active surface, unless we are here BECAUSE of a
          // restore — in that case the caller is about to write the content.
          if (!self._historyRestoring) self._historyCaptureNow("mode:" + newMode);
        });
      });
    },

    // -- The caret across a mode switch (see `caretMarkdownUnits`) --

    // A caret is carried over only while one of the editing surfaces holds
    // it: from the moment it is focused until focus goes somewhere outside
    // the editor. (A mode tab, or the menu holding them, takes focus without
    // ending it.) The rendered surface's last range is kept as well, for the
    // window selection is the page's and may have moved on.
    _setupModeCaret: function () {
      var self = this;
      this._caretSurfaceLive = false;
      this.el.addEventListener("focusin", function (e) {
        if (self._isCaretSurface(e.target)) self._caretSurfaceLive = true;
      });
      this.el.addEventListener("focusout", function (e) {
        if (!self._visualEl || !self._visualEl.contains(e.target)) return;
        var sel = window.getSelection();
        if (sel.rangeCount && self._visualEl.contains(sel.anchorNode)) {
          self._lastVisualRange = sel.getRangeAt(0).cloneRange();
        }
      });
      this._listenDocument("focusin", function (e) {
        if (!self.el.contains(e.target)) self._caretSurfaceLive = false;
      });
    },

    _isCaretSurface: function (node) {
      if (!node) return false;
      if (this._visualEl && this._visualEl.contains(node)) return true;
      return node === this._getMarkdownTextarea() || node === this._getHtmlTextarea();
    },

    _currentVisualRange: function () {
      var root = this._visualEl;
      var sel = window.getSelection();
      if (sel.rangeCount && root.contains(sel.anchorNode) && root.contains(sel.focusNode)) {
        return sel.getRangeAt(0);
      }
      var saved = this._lastVisualRange;
      if (saved && saved.startContainer.isConnected && root.contains(saved.startContainer) &&
          root.contains(saved.endContainer)) {
        return saved;
      }
      return null;
    },

    // Where the caret is in `mode`'s surface, read before the switch changes
    // anything. A hybrid block open as source is markdown text: its offsets
    // are kept and read against the block once it is rendered again.
    _captureModeCaret: function (mode) {
      if (!this._caretSurfaceLive) return null;

      if (mode === "markdown" || mode === "html") {
        var ta = mode === "markdown" ? this._getMarkdownTextarea() : this._getHtmlTextarea();
        if (!ta) return null;
        return { kind: mode, text: ta.value, s: ta.selectionStart, e: ta.selectionEnd };
      }

      var root = this._visualEl;
      if (!root) return null;
      var range = this._currentVisualRange();
      if (!range) return null;

      var block = this._sourceBlock;
      if (mode === "hybrid" && block && block.isConnected && block.contains(range.startContainer)) {
        var s = this._textOffsetInBlock(block, range.startContainer, range.startOffset);
        var e = block.contains(range.endContainer)
          ? this._textOffsetInBlock(block, range.endContainer, range.endOffset)
          : s;
        return {
          kind: "source",
          before: caretVisualPos(root, block, 0).k,
          text: block.textContent || "",
          s: s,
          e: e,
        };
      }

      return {
        kind: "visual",
        s: caretVisualPos(root, range.startContainer, range.startOffset),
        e: range.collapsed
          ? null
          : caretVisualPos(root, range.endContainer, range.endOffset),
      };
    },

    // After the switch has written the new surface: a source block has been
    // rendered by now, so its offsets become rendered positions.
    _resolveModeCaret: function (caret) {
      if (!caret || caret.kind !== "source") return caret;
      var units = caretVisualUnits(this._visualEl);
      var near = units.slice(caret.before, caret.before + caret.text.length + 16);
      var md = caretMarkdownUnits(caret.text);
      var map = caretAlign(md, near);
      var at = function (c) {
        var p = caretTextPos(caret.text, md, map, c, /\s/);
        return { k: caret.before + p.k, fwd: p.fwd };
      };
      return {
        kind: "visual",
        s: at(caret.s),
        e: caret.e === caret.s ? null : at(caret.e),
      };
    },

    _takePendingModeCaret: function (modes) {
      var pending = this._pendingModeCaret;
      if (!pending) return;
      this._pendingModeCaret = null;
      if (modes.indexOf(pending.mode) < 0 || pending.mode !== this._mode) return;
      if (Date.now() - pending.at > 10000) return;
      this._restoreModeCaret(pending.caret, pending.mode);
    },

    // Puts `caret` (from `_captureModeCaret`) into `mode`'s surface, which
    // already holds the document, and focuses it. Positions go through the
    // rendered text when either side is rendered, through the HTML when the
    // switch is between markdown and HTML.
    _restoreModeCaret: function (caret, mode) {
      if (!caret) return;
      var root = this._visualEl;
      var toVisual = mode === "visual" || mode === "hybrid";
      var fromVisual = caret.kind === "visual";
      if ((toVisual || fromVisual) && !root) return;

      var plain = toVisual || fromVisual ? caretVisualUnits(root) : null;
      var unitsOf = function (kind, text) {
        return kind === "markdown" ? caretMarkdownUnits(text) : caretHtmlUnits(text);
      };

      var srcUnits = fromVisual ? null : unitsOf(caret.kind, caret.text);
      var ta = null;
      var tgtUnits = null;
      if (!toVisual) {
        ta = mode === "markdown" ? this._getMarkdownTextarea() : this._getHtmlTextarea();
        if (!ta) return;
        tgtUnits = unitsOf(mode, ta.value);
      }
      if (!plain) plain = caret.kind === "html" ? srcUnits : tgtUnits;

      var mapFor = function (units) {
        return units === plain ? caretIdentity(units) : caretAlign(units, plain);
      };

      var start, end;
      if (fromVisual) {
        start = caret.s;
        end = caret.e || caret.s;
      } else {
        var srcMap = mapFor(srcUnits);
        var gap = caret.kind === "html" ? /[\s<>]/ : /\s/;
        start = caretTextPos(caret.text, srcUnits, srcMap, caret.s, gap);
        end = caret.e === caret.s
          ? start
          : caretTextPos(caret.text, srcUnits, srcMap, caret.e, gap);
      }

      if (toVisual) {
        var a = caretVisualPoint(root, plain, start);
        var b = end === start ? a : caretVisualPoint(root, plain, end);
        var range = document.createRange();
        try {
          range.setStart(a.node, a.offset);
          range.setEnd(b.node, b.offset);
        } catch (_e) {
          return;
        }
        if (range.collapsed && end !== start) range.setEnd(a.node, a.offset);
        if (root.focus) root.focus({ preventScroll: true });
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        var holder = a.node.nodeType === 3 ? a.node.parentElement : a.node;
        if (holder && holder.scrollIntoView) holder.scrollIntoView({ block: "nearest" });
        return;
      }

      var tgtMap = mapFor(tgtUnits);
      var s = caretTextOffset(tgtUnits, tgtMap, start);
      var e = end === start ? s : caretTextOffset(tgtUnits, tgtMap, end);
      if (e < s) e = s;
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(s, e);
      this._scrollTextareaCaretIntoView(ta);
    },

    // A textarea scrolls its own box to the caret; one that grows to fit
    // has no scroll of its own, so the page is scrolled instead, to the
    // caret's line (by the share of lines above it).
    _scrollTextareaCaretIntoView: function (ta) {
      var box = ta.getBoundingClientRect ? ta.getBoundingClientRect() : null;
      if (!box || !box.height) return;
      var total = ta.value.split("\n").length;
      var line = ta.value.slice(0, ta.selectionStart).split("\n").length - 1;
      var y = box.top + (ta.scrollHeight > ta.clientHeight ? 0 : (box.height * line) / Math.max(total, 1));
      var view = window.innerHeight || document.documentElement.clientHeight;
      if (y < 0 || y > view - 40) window.scrollBy(0, y - view / 3);
    },

    // Exposed for tests.
    _caretMarkdownUnits: caretMarkdownUnits,
    _caretHtmlUnits: caretHtmlUnits,
    _caretVisualUnits: caretVisualUnits,
    _caretVisualPos: caretVisualPos,
    _caretAlign: caretAlign,

    _isModeAllowed: function (mode) {
      if (mode === "visual" && this._denyVisualMode) return false;
      if (mode === "hybrid" && this._denyHybridMode) return false;
      if (mode === "markdown" && this._denyMarkdownMode) return false;
      if (mode === "html" && this._denyHtmlMode) return false;
      return true;
    },

    _applyModeVisibility: function (mode) {
      var wrappers = [
        { el: this._visualWrapper, mode: "visual" },
        { el: this._markdownWrapper, mode: "markdown" },
        { el: this._htmlWrapper, mode: "html" },
      ];
      wrappers.forEach(function (w) {
        if (!w.el) return;
        // Hybrid mode reuses the visual wrapper — same DOM, same toolbar,
        // just an extra `data-mode="hybrid"` selector for syntax decorations.
        var visible = w.mode === mode || (w.mode === "visual" && mode === "hybrid");
        if (visible) {
          w.el.classList.remove("hidden");
        } else {
          w.el.classList.add("hidden");
        }
      });

      // Hide formatting toolbar in html mode (raw editing)
      var toolbarButtons = this.el.querySelector("[data-visual-toolbar-buttons]");
      if (toolbarButtons) {
        if (mode === "html") {
          toolbarButtons.classList.add("hidden");
          toolbarButtons.classList.remove("contents");
        } else {
          toolbarButtons.classList.remove("hidden");
          toolbarButtons.classList.add("contents");
        }
      }

      // Auto-grow: a textarea reports scrollHeight 0 while hidden, so size
      // it once it becomes visible for this mode.
      if (this._autoGrow) {
        if (mode === "markdown") this._growTextarea(this._getMarkdownTextarea());
        else if (mode === "html") this._growTextarea(this._getHtmlTextarea());
      }
    },

    _syncModes: function (from, to) {
      var self = this;

      if (from === "visual" || from === "hybrid") {
        // Re-render any open source-mode block before serializing — the
        // outgoing markdown / html / visual representations all expect
        // the rendered form, not the literal-source `<p data-leaf-source>`
        // intermediate. Cheap no-op when no block is open.
        if (from === "hybrid") this._exitAllSourceMode();

        var visualHtml = this._visualEl ? this._visualEl.innerHTML : "";

        if (to === "markdown") {
          var mdTa = this._getMarkdownTextarea();
          if (mdTa) mdTa.value = htmlToMarkdown(visualHtml);
        } else if (to === "html") {
          var htmlTa = this._getHtmlTextarea();
          if (htmlTa) {
            htmlTa.value = this._stripDecorationSpans(visualHtml);
          }
        }

      } else if (from === "markdown") {
        var mdTa = this._getMarkdownTextarea();
        var markdown = mdTa ? mdTa.value : "";

        // Hybrid shares the visual contenteditable, so the markdown→hybrid
        // path needs the same server-side markdown→html sync as
        // markdown→visual; without this branch, switching from markdown to
        // hybrid leaves the visual DOM showing whatever it had before.
        if (to === "visual" || to === "hybrid") {
          this.pushEventTo(this.el, "sync_markdown_to_visual", {
            editor_id: this._editorId,
            markdown: markdown,
          });
        } else if (to === "html") {
          // Server converts markdown→html, pushes to html textarea
          this.pushEventTo(this.el, "convert_markdown_to_html", {
            editor_id: this._editorId,
            markdown: markdown,
          });
        }

      } else if (from === "html") {
        var htmlTa = this._getHtmlTextarea();
        var rawHtml = htmlTa ? htmlTa.value : "";

        if (to === "visual" || to === "hybrid") {
          // Set innerHTML directly; hybrid uses the same contenteditable.
          if (this._visualEl) {
            this._visualEl.innerHTML = rawHtml || "<p><br></p>";
            this._normalizeRenderedHtml(this._visualEl);
            this._ensureListItemPlaceholders(this._visualEl);
          }
        } else if (to === "markdown") {
          // Client-side HTML→markdown conversion
          var mdTa = this._getMarkdownTextarea();
          if (mdTa) mdTa.value = htmlToMarkdown(rawHtml);
        }
      }
    },

    _stripDecorationSpans: function (html) {
      // Returns `html` with all `.leaf-syntax-decoration` spans removed.
      // Used when handing hybrid-mode content to the html textarea so the
      // raw-html view doesn't get cluttered with cursor-only delimiter
      // markup.
      var tmp = document.createElement("div");
      tmp.innerHTML = html;
      var spans = tmp.querySelectorAll(".leaf-syntax-decoration");
      for (var i = 0; i < spans.length; i++) {
        if (spans[i].parentNode) {
          spans[i].parentNode.removeChild(spans[i]);
        }
      }
      // Strip cursor-anchoring ZWSPs introduced by heading decoration.
      return tmp.innerHTML.replace(/​/g, "");
    },

    // Hybrid → visual transition: remove every cursor-anchoring decoration
    // span from the live contenteditable in-place. Resets the tracking
    // state so a later switch back to hybrid starts clean.
    _stripDecorationSpansFromVisualEl: function () {
      if (!this._visualEl) return;
      this._syntaxMutating = true;
      try {
        var spans = this._visualEl.querySelectorAll(
          ".leaf-syntax-decoration"
        );
        for (var i = 0; i < spans.length; i++) {
          if (spans[i].parentNode) {
            spans[i].parentNode.removeChild(spans[i]);
          }
        }
        // Heading decoration leaves cursor-anchoring ZWSP text nodes when
        // it adds the `# ` markers; clean those up too so they don't
        // surface as invisible characters in plain visual mode.
        var walker = document.createTreeWalker(
          this._visualEl,
          NodeFilter.SHOW_TEXT,
          null
        );
        var text;
        while ((text = walker.nextNode())) {
          if (text.nodeValue && text.nodeValue.indexOf("​") !== -1) {
            text.nodeValue = text.nodeValue.replace(/​/g, "");
          }
        }
      } finally {
        this._syntaxMutating = false;
      }
      this._decoratedAncestors = [];
      this._decoratedHeading = null;
    },

    // Non-destructive read of the contenteditable's text with hybrid-only
    // decoration spans (and their cursor-anchoring ZWSPs) filtered out.
    // Used for footer word/char counting so the numbers reflect the
    // user-perceived content, independent of where the cursor sits.
    _readPlainTextWithoutDecorations: function () {
      if (!this._visualEl) return "";
      var clone = this._visualEl.cloneNode(true);
      var spans = clone.querySelectorAll(".leaf-syntax-decoration");
      for (var i = 0; i < spans.length; i++) {
        if (spans[i].parentNode) {
          spans[i].parentNode.removeChild(spans[i]);
        }
      }
      var text = clone.innerText || clone.textContent || "";
      return text.replace(/​/g, "");
    },

    _getMarkdownTextarea: function () {
      return document.getElementById(
        this._editorId + "-markdown-textarea"
      );
    },

    // -- Toolbar --

    _setupToolbar: function () {
      var self = this;

      // Preserve the contenteditable's selection on miss-clicks anywhere
      // in the editor's chrome (toolbar gaps, mode tabs, footer, border,
      // dividers, bg-base-200 background, etc.). preventDefault on
      // mousedown blocks the focus shift but still lets the click event
      // through, so buttons / dropdown triggers / mode switcher all keep
      // working. Carve out the contenteditable itself and form controls
      // so cursor placement and text-input focus aren't broken.
      this.el.addEventListener("mousedown", function (e) {
        var target = e.target;
        if (self._visualEl && self._visualEl.contains(target)) return;
        if (target && target.tagName) {
          var tag = target.tagName.toLowerCase();
          if (tag === "input" || tag === "textarea" || tag === "select") {
            return;
          }
        }
        e.preventDefault();
      });

      var buttons = this.el.querySelectorAll("[data-toolbar-action]");

      // The keys that do the same as a button, in its tooltip: "Bold
      // (Ctrl+B)", or "(⌘B)" on Apple's.
      var apple = /Mac|iPhone|iPad|iPod/.test(
        (typeof navigator !== "undefined" && (navigator.platform || navigator.userAgent)) || ""
      );
      var hintFor = function (action) {
        var keys = self._TOOLBAR_SHORTCUTS[action];
        if (!keys) return null;
        return apple
          ? (keys.shift ? "⇧" : "") + "⌘" + keys.key
          : "Ctrl+" + (keys.shift ? "Shift+" : "") + keys.key;
      };

      buttons.forEach(function (btn) {
        var hint = hintFor(btn.dataset.toolbarAction);
        var title = btn.getAttribute("title");
        if (hint && title && title.indexOf("(") === -1) {
          btn.setAttribute("title", title + " (" + hint + ")");
          btn.setAttribute(
            "aria-keyshortcuts",
            (apple ? "Meta+" : "Control+") + (self._TOOLBAR_SHORTCUTS[btn.dataset.toolbarAction].shift ? "Shift+" : "") + self._TOOLBAR_SHORTCUTS[btn.dataset.toolbarAction].key
          );
        }
        btn.addEventListener("mousedown", function (e) {
          e.preventDefault();
        });

        btn.addEventListener("click", function (e) {
          e.preventDefault();
          var action = btn.dataset.toolbarAction;
          self._execToolbarAction(action);
        });
      });

      // Host-defined toolbar buttons (toolbar_extra). Each emits a
      // "toolbar_action" event carrying the button id and the current
      // selection, leaving what-to-do entirely to the host LiveView
      // (typically a send_update(..., action: :insert_markdown, ...)).
      var hostButtons = this.el.querySelectorAll("[data-host-action]");
      hostButtons.forEach(function (btn) {
        btn.addEventListener("mousedown", function (e) {
          e.preventDefault();
        });
        btn.addEventListener("click", function (e) {
          e.preventDefault();
          self._reparkAtomicSelection();
          var info = self._getSelectionInfo() || { text: "", range: null };
          // A bookmark on the selection (or the caret), for a host that will
          // answer later with `action: :apply_bookmark` (#15).
          var mark = self._createBookmark();
          self.pushEventTo(self.el, "toolbar_action", {
            editor_id: self._editorId,
            id: btn.dataset.hostAction,
            text: info.text,
            range: info.range,
            markdown: mark ? mark.selected : null,
            bookmark: mark ? mark.id : null,
          });
        });
      });

      // Toolbar dropdowns: toggle menus without stealing editor focus
      var dropdowns = [
        { trigger: "[data-heading-trigger]", menu: "[data-heading-menu]" },
        { trigger: "[data-inline-more-trigger]", menu: "[data-inline-more-menu]" },
        { trigger: "[data-table-trigger]", menu: "[data-table-menu]" },
        { trigger: "[data-insert-more-trigger]", menu: "[data-insert-more-menu]" },
      ];
      var compactMenu = self.el.querySelector("[data-mode-switcher-compact]");
      var compactMenuSummary = compactMenu ? compactMenu.querySelector("summary") : null;
      var extraDetailsMenus = Array.prototype.slice.call(
        self.el.querySelectorAll("[data-mobile-tools-menu], [data-mobile-options-menu]")
      );
      var closeImageDropdown = function () {
        if (self._imageDropdownMenu) {
          self._imageDropdownMenu.classList.add("hidden");
        }
        if (self._imageDropdownBackdrop) {
          self._imageDropdownBackdrop.remove();
          self._imageDropdownBackdrop = null;
        }
      };
      // One listener on the document for every menu of the toolbar (each
      // used to add its own): a press outside a menu closes it.
      var outsideClosers = [];
      self._listenDocument("mousedown", function (e) {
        for (var oc = 0; oc < outsideClosers.length; oc++) outsideClosers[oc](e);
      });
      // What a screen reader is told about each menu button: that it opens
      // a menu, and whether it is open.
      var syncExpanded = function () {
        dropdowns.forEach(function (cfg) {
          var trigger = self.el.querySelector(cfg.trigger);
          var menu = self.el.querySelector(cfg.menu);
          if (!trigger || !menu) return;
          trigger.setAttribute("aria-haspopup", "menu");
          trigger.setAttribute("aria-expanded", menu.classList.contains("hidden") ? "false" : "true");
        });
      };
      self._syncToolbarMenus = syncExpanded;
      var anyMenuOpen = function () {
        var open = dropdowns.some(function (cfg) {
          var menu = self.el.querySelector(cfg.menu);
          return menu && !menu.classList.contains("hidden");
        });
        if (compactMenu && compactMenu.hasAttribute("open")) open = true;
        extraDetailsMenus.forEach(function (details) {
          if (details.hasAttribute("open")) open = true;
        });
        if (self._imageDropdownMenu && !self._imageDropdownMenu.classList.contains("hidden")) open = true;
        return open;
      };
      var closeToolbarMenus = function (exceptMenu, keepImageDropdown) {
        dropdowns.forEach(function (other) {
          var otherMenu = self.el.querySelector(other.menu);
          if (otherMenu && otherMenu !== exceptMenu) {
            otherMenu.classList.add("hidden");
          }
        });
        if (exceptMenu !== compactMenu && compactMenu) {
          compactMenu.removeAttribute("open");
        }
        extraDetailsMenus.forEach(function (details) {
          if (details !== exceptMenu) details.removeAttribute("open");
        });
        if (!keepImageDropdown) closeImageDropdown();
        syncExpanded();
      };
      // Escape closes whichever menu is open, and nothing else then (the
      // key keeps its other meanings — leaving fullscreen — when none is).
      self._listenDocument("keydown", function (e) {
        if (e.key !== "Escape" || !anyMenuOpen()) return;
        e.preventDefault();
        e.stopPropagation();
        closeToolbarMenus(null);
      });
      dropdowns.forEach(function (cfg) {
        var trigger = self.el.querySelector(cfg.trigger);
        var menu = self.el.querySelector(cfg.menu);
        if (!trigger || !menu) return;
        trigger.addEventListener("mousedown", function (e) { e.preventDefault(); });
        menu.addEventListener("mousedown", function (e) { e.preventDefault(); });
        trigger.addEventListener("click", function (e) {
          e.preventDefault();
          closeToolbarMenus(menu);
          menu.classList.toggle("hidden");
          syncExpanded();
        });
        // The host's own buttons too (`toolbar_extra` folded into the
        // menu): left open behind the dialog the host answered with, the
        // menu took the first Escape meant for that dialog (Leaf #37).
        menu.querySelectorAll("[data-toolbar-action], [data-host-action]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            menu.classList.add("hidden");
            syncExpanded();
          });
        });
        outsideClosers.push(function (e) {
          if (!trigger.contains(e.target) && !menu.contains(e.target)) {
            if (!menu.classList.contains("hidden")) {
              menu.classList.add("hidden");
              syncExpanded();
            }
          }
        });
      });
      syncExpanded();

      if (compactMenu && compactMenuSummary) {
        compactMenuSummary.addEventListener("mousedown", function (e) {
          e.preventDefault();
        });
        compactMenu.addEventListener("mousedown", function (e) {
          e.preventDefault();
        });
        compactMenuSummary.addEventListener("click", function (e) {
          e.preventDefault();
          var willOpen = !compactMenu.hasAttribute("open");
          closeToolbarMenus(compactMenu);
          if (willOpen) compactMenu.setAttribute("open", "");
        });
        compactMenu.querySelectorAll("[data-toolbar-action], [data-mode-tab]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            compactMenu.removeAttribute("open");
          });
        });
        outsideClosers.push(function (e) {
          if (!compactMenu.contains(e.target)) {
            compactMenu.removeAttribute("open");
          }
        });
      }

      extraDetailsMenus.forEach(function (details) {
        var summary = details.querySelector("summary");
        if (!summary) return;
        summary.addEventListener("mousedown", function (e) {
          e.preventDefault();
        });
        details.addEventListener("mousedown", function (e) {
          e.preventDefault();
        });
        summary.addEventListener("click", function (e) {
          e.preventDefault();
          var willOpen = !details.hasAttribute("open");
          closeToolbarMenus(details);
          if (willOpen) details.setAttribute("open", "");
        });
        details.querySelectorAll("[data-toolbar-action], [data-mode-tab]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            details.removeAttribute("open");
          });
        });
        outsideClosers.push(function (e) {
          if (!details.contains(e.target)) {
            details.removeAttribute("open");
          }
        });
      });

      // Image dropdown: rendered on body with a backdrop to sit above navbars
      var imgTrigger = self.el.querySelector("[data-image-dropdown-trigger]");
      var imgMenu = self.el.querySelector("[data-image-dropdown-menu]");
      if (imgTrigger && imgMenu) {
        imgMenu.remove();
        imgMenu.style.position = "fixed";
        imgMenu.style.zIndex = "100000";
        document.body.appendChild(imgMenu);
        this._imageDropdownMenu = imgMenu;

        imgTrigger.addEventListener("mousedown", function (e) { e.preventDefault(); });
        imgMenu.addEventListener("mousedown", function (e) { e.preventDefault(); });

        imgTrigger.addEventListener("click", function (e) {
          e.preventDefault();
          closeToolbarMenus(null, true);

          if (imgMenu.classList.contains("hidden")) {
            // Show backdrop + menu
            var backdrop = document.createElement("div");
            backdrop.className = "leaf-image-url-backdrop";
            backdrop.addEventListener("click", function () {
              imgMenu.classList.add("hidden");
              backdrop.remove();
              self._imageDropdownBackdrop = null;
            });
            document.body.appendChild(backdrop);
            self._imageDropdownBackdrop = backdrop;

            var rect = imgTrigger.getBoundingClientRect();
            imgMenu.style.left = rect.left + "px";
            imgMenu.style.top = (rect.bottom + 2) + "px";
            imgMenu.classList.remove("hidden");
          } else {
            imgMenu.classList.add("hidden");
            if (self._imageDropdownBackdrop) {
              self._imageDropdownBackdrop.remove();
              self._imageDropdownBackdrop = null;
            }
          }
        });

        imgMenu.querySelectorAll("[data-toolbar-action]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            imgMenu.classList.add("hidden");
            if (self._imageDropdownBackdrop) {
              self._imageDropdownBackdrop.remove();
              self._imageDropdownBackdrop = null;
            }
          });
        });
      }

      // Mousedown on a rendered `<hr>` swaps it for an editable
      // `<p data-leaf-hr-source>---</p>` so the user can adjust or
      // delete the rule. We use `mousedown` (not `click`) and
      // `preventDefault` so the browser doesn't first place the cursor
      // in an adjacent paragraph and shift `e.target` away from the
      // thin HR line. The `selectionchange` listener swaps back to a
      // real `<hr>` once the cursor leaves the source paragraph.
      if (this._visualEl) {
        this._visualEl.addEventListener("mousedown", function (e) {
          if (self._mode !== "visual" && self._mode !== "hybrid") return;
          var hr = self._hrAtClick(e);
          if (hr) {
            e.preventDefault();
            self._showHrSource(hr);
          }
        });

        // A triple click selects the paragraph, all of it, in every browser.
        // Left to the browser it depends on which one: Firefox selects one
        // LINE where line breaks are kept as written, which the block that
        // shows its source is, so in a paragraph with a soft break it took
        // one line of it, and on an empty line nothing at all; Chrome runs
        // on to the start of the next block, and a copy carries that break.
        this._visualEl.addEventListener("click", function (e) {
          if (e.detail < 3 || e.button !== 0) return;
          if (self._mode !== "visual" && self._mode !== "hybrid") return;
          if (e.detail === 3) self._selectClickedBlock(e.target);
          else self._selectWholeDocument();
        });

        // A double click selects a word, and dragging on from it selects
        // word by word. Browsers do that on text, but not in the empty
        // space after a paragraph's last line (or beside it): there Firefox
        // selects the whole paragraph, and the drag then moves in whole
        // paragraphs, and Chrome selects the line break. Where the click
        // lands off the text, the word nearest to it is selected here and
        // the drag is followed by hand.
        this._visualEl.addEventListener("mousedown", function (e) {
          if (e.detail !== 2 || e.button !== 0 || e.shiftKey) return;
          if (self._mode !== "visual" && self._mode !== "hybrid") return;
          if (self._startWordDrag(e.clientX, e.clientY)) e.preventDefault();
        });

        // One click more than that selects everything, as text editors do
        // (word, paragraph, all). The browser would start over with a caret;
        // stopping that on the way down keeps the paragraph selected until
        // the whole text is.
        this._visualEl.addEventListener("mousedown", function (e) {
          if (e.detail < 4 || e.button !== 0) return;
          if (self._mode !== "visual" && self._mode !== "hybrid") return;
          e.preventDefault();
        });
      }

      // DEFERRED, never synchronous, for the same reason the selection
      // mirror is: typing over a selection is one editing command — delete,
      // then insert — with a selectionchange in the middle. This listener is
      // the source machinery's only driver, and entering or refreshing
      // source mode REBUILDS the block's children; done mid-command, the
      // insertion finds its target gone and dies. Double-click the only word
      // of a checkbox row and type: the first click had put the row into
      // source form, the delete phase changed its text, the refresh rebuilt
      // it, and the keystroke never landed.
      self._listenDocument("selectionchange", function () {
        if (self._sourceUpdateScheduled) return;
        self._sourceUpdateScheduled = true;

        var run = function () {
          self._sourceUpdateScheduled = false;
          self._tidySeats();
          if (
            (self._mode === "visual" || self._mode === "hybrid") &&
            self._visualEl
          ) {
            var sel = window.getSelection();
            if (
              sel.rangeCount > 0 &&
              self._visualEl.contains(sel.anchorNode)
            ) {
              self._updateToolbarState();
              self._updateSourceBlock();
              self._sweepSyntaxDecorations();
            } else if (document.activeElement !== self._visualEl) {
              // Cursor genuinely left the editor — re-render any open source
              // block so the user sees the rendered form. If focus is still
              // on the editor (e.g., right after a toolbar click), leave the
              // source block alone so it survives until focus actually moves.
              self._exitAllSourceMode();
            }
          } else {
            self._exitAllSourceMode();
          }
        };

        self._afterEditingCommand(run);
      });

    },

    _updateSyntaxDecorations: function () {
      // In hybrid mode, when the cursor enters one or more inline-formatting
      // elements, insert real text-bearing spans for each level's markdown
      // delimiters so the cursor can step through every char with arrow keys.
      // For nested formatting (e.g. `<strong><em>hello</em></strong>`), all
      // wrappers in the chain are decorated independently — the rendered
      // result is `***hello***` with the outer `**` as direct children of
      // `<strong>` and the inner `*` as direct children of `<em>`.
      if (this._mode !== "hybrid") {
        this._clearSyntaxDecoration();
        return;
      }
      if (this._syntaxMutating) return;

      var sel = window.getSelection();
      if (!sel.rangeCount) {
        this._clearSyntaxDecoration();
        return;
      }
      // Same freeze as _updateSourceBlock: adding/removing delimiter
      // spans under a live non-collapsed selection collapses it.
      if (!sel.isCollapsed) return;
      var newChain = this._findFormattingChainForCursor(sel);
      var oldChain = this._decoratedAncestors || [];

      // Decorations on an element that is no longer remembered — a browser
      // command rebuilt the line with a copy of it — would otherwise stay on
      // screen after the caret has left (`**word**` in a rendered line).
      var strays = this._visualEl.querySelectorAll("[data-leaf-syntax-decoration]");
      if (strays.length) {
        this._syntaxMutating = true;
        try {
          for (var st = 0; st < strays.length; st++) {
            var holder = strays[st].parentNode;
            if (!holder || /^H[1-6]$/.test(holder.tagName || "")) continue;
            if (newChain.indexOf(holder) !== -1 || oldChain.indexOf(holder) !== -1) continue;
            holder.removeChild(strays[st]);
          }
        } finally {
          this._syntaxMutating = false;
        }
      }

      if (this._chainsEqual(oldChain, newChain)) return;

      var savedRange = sel.getRangeAt(0).cloneRange();
      this._syntaxMutating = true;
      try {
        for (var i = 0; i < oldChain.length; i++) {
          if (newChain.indexOf(oldChain[i]) === -1) {
            this._removeDelimitersFrom(oldChain[i]);
          }
        }
        for (var j = 0; j < newChain.length; j++) {
          if (oldChain.indexOf(newChain[j]) === -1) {
            this._addDelimitersTo(newChain[j]);
          }
        }
        this._decoratedAncestors = newChain;

        // Cursor placement. If the cursor was outside the innermost
        // wrapper (boundary case — Chrome lands the anchor in the parent
        // when arrowing in), jump past the innermost's leading or trailing
        // decorations to the content edge.
        var newRange = null;
        if (newChain.length > 0) {
          var innermost = newChain[0];
          var delim = this._delimiterFor(innermost);
          if (
            delim &&
            !innermost.contains(savedRange.startContainer) &&
            innermost !== savedRange.startContainer
          ) {
            var ancRange = document.createRange();
            ancRange.selectNode(innermost);
            var fromLeft =
              savedRange.compareBoundaryPoints(
                Range.START_TO_START,
                ancRange,
              ) <= 0;
            newRange = document.createRange();
            if (fromLeft) {
              newRange.setStart(innermost, delim.length);
            } else {
              newRange.setStart(
                innermost,
                innermost.childNodes.length - delim.length,
              );
            }
            newRange.collapse(true);
          }
        }
        try {
          sel.removeAllRanges();
          sel.addRange(newRange || savedRange);
        } catch (_e) {
          /* range no longer valid */
        }
      } finally {
        this._syntaxMutating = false;
      }
    },

    _findFormattingChainForCursor: function (sel) {
      if (!sel || !sel.rangeCount) return [];
      var range = sel.getRangeAt(0);

      // Find the outermost formatting wrapper relevant to the cursor —
      // walk up from anchor first, then fall back to probing the cursor's
      // boundary neighbors if anchor isn't inside any formatting.
      var walkUp = this._collectFormattingAncestors(sel.anchorNode);
      var outermost = walkUp.length > 0 ? walkUp[walkUp.length - 1] : null;

      if (!outermost) {
        var candidate = this._findBoundaryFormattingCandidate(range);
        if (candidate) {
          var ups = this._collectFormattingAncestors(candidate);
          if (ups.length > 0) outermost = ups[ups.length - 1];
        }
      }

      if (!outermost) return [];

      // Descend the outermost's subtree so every nested formatting layer
      // gets decorated together — `***hello***` shows all three markers
      // when the cursor is anywhere on the bolded word, not just when it
      // reaches the inner content.
      return this._descendChainAll(outermost);
    },

    _findBoundaryFormattingCandidate: function (range) {
      var node = range.endContainer;
      var offset = range.endOffset;
      var candidate = null;
      var fromLeft = true;
      if (node.nodeType === Node.TEXT_NODE) {
        if (offset === node.textContent.length && node.nextSibling) {
          candidate = node.nextSibling;
          fromLeft = true;
        } else if (offset === 0 && node.previousSibling) {
          candidate = node.previousSibling;
          fromLeft = false;
        }
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.childNodes[offset]) {
          candidate = node.childNodes[offset];
          fromLeft = true;
        } else if (offset > 0 && node.childNodes[offset - 1]) {
          candidate = node.childNodes[offset - 1];
          fromLeft = false;
        }
      }
      while (candidate && this._isDecorationSpan(candidate)) {
        candidate = fromLeft ? candidate.nextSibling : candidate.previousSibling;
      }
      if (
        candidate &&
        candidate.nodeType === Node.ELEMENT_NODE &&
        this._isFormattingElement(candidate)
      ) {
        return candidate;
      }
      return null;
    },

    _descendChainAll: function (root) {
      // Returns every formatting element in `root`'s subtree, depth-first,
      // innermost first, including `root` itself. Decoration spans are
      // skipped during traversal so we don't recurse into them.
      var result = [];
      var self = this;
      function walk(node) {
        var children = node.children;
        for (var i = 0; i < children.length; i++) {
          var c = children[i];
          if (
            c.classList &&
            c.classList.contains("leaf-syntax-decoration")
          ) {
            continue;
          }
          walk(c);
        }
        if (self._isFormattingElement(node)) {
          result.push(node);
        }
      }
      walk(root);
      return result;
    },

    _collectFormattingAncestors: function (node) {
      // Walk up from `node`, returning every formatting wrapper encountered
      // up to (but not including) `_visualEl`. Innermost first.
      var chain = [];
      var n = node;
      while (n && n !== this._visualEl) {
        if (this._isFormattingElement(n)) {
          chain.push(n);
        }
        n = n.parentNode;
      }
      return chain;
    },

    _chainsEqual: function (a, b) {
      if (a === b) return true;
      if (!a || !b || a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) {
        if (a[i] !== b[i]) return false;
      }
      return true;
    },

    _isFormattingElement: function (node) {
      if (!node || node.nodeType !== Node.ELEMENT_NODE) return false;
      var tag = node.tagName ? node.tagName.toLowerCase() : "";
      var tags = [
        "b",
        "strong",
        "i",
        "em",
        "s",
        "del",
        "strike",
        "code",
        "u",
        "sub",
        "sup",
        "mark",
        "a",
      ];
      if (tags.indexOf(tag) !== -1) return true;
      if (node.classList && node.classList.contains("leaf-spoiler")) return true;
      return false;
    },

    _formattingSelector:
      "b, strong, i, em, s, del, strike, code, u, sub, sup, mark, a, .leaf-spoiler",

    _snapshotFormattingElements: function () {
      if (!this._visualEl) return null;
      var nodes = this._visualEl.querySelectorAll(this._formattingSelector);
      var set = new Set();
      for (var i = 0; i < nodes.length; i++) set.add(nodes[i]);
      return set;
    },

    // Re-run decoration on the next tick. Chrome leaves the selection in a
    // transient state immediately after execCommand, and any selectionchange
    // events queued by the DOM mutation fire async — running on the next
    // tick lets all of that settle before we look up the formatting ancestor.
    // `preSnapshot` is a Set of formatting elements present before the
    // action; we compare against the post-action set to find the newly
    // inserted wrapper, which is the most reliable signal — selection state
    // after execCommand can't always be trusted across browsers.
    _deferredSyntaxRefresh: function (preSnapshot) {
      // Decoration spans are a hybrid-mode feature only. In plain visual
      // mode, inserting `**`/`*`/`~~` text spans inside the new wrapper
      // would surface the literal markdown delimiters next to the bold /
      // italic / strike text, which the user never asked to see.
      if (this._mode !== "hybrid") return;
      var self = this;
      setTimeout(function () {
        self._clearSyntaxDecoration();

        // Prefer the cursor-based chain — it captures the full nest stack
        // (e.g., italicizing already-bold text → [em, strong]).
        var sel = window.getSelection();
        var chain =
          sel.rangeCount > 0
            ? self._findFormattingChainForCursor(sel)
            : [];

        // Fallback: if the post-action selection isn't trustworthy,
        // diff against the snapshot to find the new wrapper, then walk up.
        if (chain.length === 0 && preSnapshot) {
          var newFormatting = self._findNewFormatting(preSnapshot);
          if (newFormatting) {
            chain = self._collectFormattingAncestors(newFormatting);
          }
        }
        // A block open as source shows its markers itself; decorating a
        // wrapper inside one doubled them (`****word****`), and the extra
        // pair was saved as text.
        chain = chain.filter(function (el) {
          return !(el.closest && el.closest("[data-leaf-source]"));
        });
        if (chain.length === 0) return;

        self._syntaxMutating = true;
        try {
          for (var i = 0; i < chain.length; i++) {
            self._addDelimitersTo(chain[i]);
          }
          self._decoratedAncestors = chain;
        } finally {
          self._syntaxMutating = false;
        }
      }, 0);
    },

    _refreshHybridSourceBlockAfterToolbarAction: function () {
      if (this._mode !== "hybrid") return false;
      if (!this._sourceBlock || !this._sourceBlock.isConnected) return false;

      var sel = window.getSelection();
      if (!sel.rangeCount) return false;
      var range = sel.getRangeAt(0);
      if (
        !this._sourceBlock.contains(range.startContainer) &&
        !this._sourceBlock.contains(range.endContainer)
      ) {
        return false;
      }

      // Source-mode blocks already render real markdown markers via
      // `.leaf-source-marker`. The older deferred decoration path would add
      // another visible delimiter pair around toolbar-created wrappers, e.g.
      // `****bold****` until the block was rebuilt. Force the source-block
      // serializer/rebuilder instead so toolbar formatting follows the same
      // path as typed markdown.
      this._clearSyntaxDecoration();
      this._lastSourceStateKey = null;
      this._refreshSourceBlock();
      return true;
    },

    // Bold / Italic / Strikethrough over a selection in a hybrid source
    // block. That block holds markdown — `**` markers are characters in it
    // — so the toggle edits the markdown instead of asking the browser.
    // `execCommand("bold")` there wrapped the text in a `<b>` the rebuild
    // turned into markers and then collapsed the selection; run again on
    // the same word, it split the `<strong>` around its own marker spans and
    // the serializer read the halves back as `**word**`, so the word stayed
    // bold. Returns false when it does not apply (no source block, a
    // collapsed caret, a selection leaving the block) — the caller then
    // falls back to the browser command.
    _toggleSourceInline: function (delim, close) {
      if (this._mode !== "hybrid") return false;
      var block = this._sourceBlock;
      if (!block || !block.isConnected || !block.hasAttribute("data-leaf-source")) {
        return false;
      }

      var sel = window.getSelection();
      if (!sel || !sel.rangeCount) return false;
      var range = sel.getRangeAt(0);
      if (range.collapsed) return false;
      if (!block.contains(range.startContainer) || !block.contains(range.endContainer)) {
        return false;
      }

      var a = this._serializeBlockInline(block, range.startContainer, range.startOffset);
      var b = this._serializeBlockInline(block, range.endContainer, range.endOffset);
      if (a.source !== b.source || a.cursorOffset < 0 || b.cursorOffset < 0) return false;

      var text = a.source;
      var prefix = this._sourceBlockPrefixLen(block, text);
      var s = Math.max(prefix, Math.min(a.cursorOffset, b.cursorOffset));
      var e = Math.max(a.cursorOffset, b.cursorOffset);

      var body = text.slice(prefix);
      var out;
      if (delim === "**" || delim === "*" || delim === "~~") {
        out = this._toggleInlineMarkdown(
          body,
          s - prefix,
          e - prefix,
          delim,
          this._nestedInlineMatches(body, 0)
        );
      } else {
        // The pairs that cannot be mistaken for one another (`<sup>…</sup>`,
        // `` ` ``, `||`) toggle by their text, as in markdown mode.
        if (!body.slice(s - prefix, e - prefix).trim()) return true;
        var pair = this._togglePairText(body, s - prefix, e - prefix, delim, close || delim);
        out = {
          text: body.slice(0, pair.from) + pair.text + body.slice(pair.to),
          start: pair.selStart,
          end: pair.selEnd
        };
      }
      // Nothing but whitespace selected: nothing to format. Handled, so the
      // browser's command does not wrap a lone space (`* *`).
      if (!out) return true;

      this._historyCaptureNow("format");

      this._syntaxMutating = true;
      try {
        while (block.firstChild) block.removeChild(block.firstChild);
        var node = document.createTextNode(text.slice(0, prefix) + out.text);
        block.appendChild(node);
        var r = document.createRange();
        r.setStart(node, prefix + out.start);
        r.setEnd(node, prefix + out.end);
        sel.removeAllRanges();
        sel.addRange(r);
      } finally {
        this._syntaxMutating = false;
      }

      this._lastSourceStateKey = null;
      this._refreshSourceBlock();
      this._historyCaptureNow("format");
      this._updateToolbarState();
      this._debouncedPushVisualChange();
      return true;
    },

    // DOM position of a source offset in a rebuilt source block, whose text
    // is the source text character for character (markers included; the
    // task checkbox is contenteditable=false and has none). At a boundary
    // between two nodes `forward` picks the later one — a selection's start
    // belongs after a `**` marker, its end before the closing one.
    _sourceTextPosition: function (block, offset, forward) {
      var self = this;
      var count = 0;
      var found = null;

      function walk(node) {
        for (var c = node.firstChild; c && !found; c = c.nextSibling) {
          if (c.nodeType === Node.TEXT_NODE) {
            var len = c.nodeValue.length;
            if (offset < count + len || (offset === count + len && !forward)) {
              found = { node: c, offset: offset - count };
              return;
            }
            count += len;
            continue;
          }
          if (c.nodeType !== Node.ELEMENT_NODE) continue;
          // An image or a chip: as long as its source, with a position
          // only on either side of it.
          var atom = self._atomSource(c);
          if (atom !== null) {
            var index = Array.prototype.indexOf.call(node.childNodes, c);
            if (offset < count + atom.length && offset > count) {
              found = { node: node, offset: index + 1 };
              return;
            }
            count += atom.length;
            continue;
          }
          if (c.getAttribute("contenteditable") === "false") continue;
          walk(c);
        }
      }

      walk(block);
      return found;
    },

    // The empty line that comes with an inserted rule or table, once the
    // caret has left it: gone if it was not used and something follows
    // (the writer did not ask for a gap there), an ordinary line if it was.
    // At the end of the document it stays, as the place to click.
    _tidySeats: function () {
      if (!this._visualEl || this._syntaxMutating) return;
      // Looked for every time: an undo can bring one back.
      var seats = this._visualEl.querySelectorAll("[data-leaf-seat]");
      if (!seats.length) return;
      var sel = window.getSelection();
      var at = sel && sel.rangeCount ? sel.getRangeAt(0).startContainer : null;
      for (var i = 0; i < seats.length; i++) {
        var line = seats[i].nextElementSibling;
        if (line && at && line.contains(at)) continue;
        if (line && this._isBlankBlock(line) && !line.nextElementSibling) continue;
        seats[i].removeAttribute("data-leaf-seat");
        if (line && this._isBlankBlock(line)) {
          this._syntaxMutating = true;
          try {
            if (this._sourceBlock === line) this._sourceBlock = null;
            line.remove();
          } finally {
            this._syntaxMutating = false;
          }
        }
      }
    },

    // -- Images and inline preserved tags in a hybrid source block --
    //
    // Both are elements with no text of their own: the block's text is not
    // its source where one stands, so the source is read with
    // `_serializeBlockInline` there, and offsets counted through it.

    // The source of an element that stands in a source block as itself.
    _atomSource: function (el) {
      if (!el || el.nodeType !== Node.ELEMENT_NODE) return null;
      if (el.classList && el.classList.contains("leaf-atomic")) {
        return el.getAttribute("data-leaf-raw") || "";
      }
      if (el.tagName === "IMG") return imageMarkdown(el);
      return null;
    },

    // A deletion of [from, to) in the source block's text, widened so that
    // an image or a chip it reaches into goes whole: one character taken
    // out of `![alt](url)` leaves the rest of it behind as text.
    _cutWholeAtoms: function (from, to) {
      var block = this._sourceBlock;
      if (!this._hasSourceAtoms(block)) return [from, to];
      var atoms = this._serializeBlockInline(block, null, 0).atoms;
      for (var i = 0; i < atoms.length; i++) {
        if (from < atoms[i][1] && to > atoms[i][0]) {
          from = Math.min(from, atoms[i][0]);
          to = Math.max(to, atoms[i][1]);
        }
      }
      return [from, to];
    },

    _hasSourceAtoms: function (block) {
      return !!(block && block.querySelector && block.querySelector("img, .leaf-atomic"));
    },

    _sourceTextOf: function (block) {
      if (!block) return "";
      if (!this._hasSourceAtoms(block)) return block.textContent || "";
      return this._serializeBlockInline(block, null, 0).source;
    },

    // The chip the server drew for a tag, kept by its source, so a rebuild
    // of the line shows the same chip and not a plainer one made here.
    _rememberAtom: function (raw, node) {
      if (!raw || !node) return;
      if (!this._atomChips || this._atomChipCount > 200) {
        this._atomChips = {};
        this._atomChipCount = 0;
      }
      if (!Object.prototype.hasOwnProperty.call(this._atomChips, raw)) this._atomChipCount++;
      this._atomChips[raw] = node;
    },

    // Images, linked images and inline preserved tags in `text` (masked, see
    // `maskEscapes`), in order and not overlapping. A tag that is the whole
    // text is left out: alone on its line it is a block, drawn when the
    // caret leaves (`_maybeAtomicChip`).
    _atomMatches: function (text) {
      if (!text) return [];
      var out = [];
      var m;

      function push(start, end, atom) {
        out.push({
          start: start,
          end: end,
          delim: "",
          openLen: end - start,
          closeLen: 0,
          pattern: { type: "atom" },
          raw: unmaskEscapes(text.slice(start, end), true),
          atom: atom
        });
      }

      if (text.indexOf("![") !== -1) {
        var dest = "(<[^<>\\n]*>|[^)\\s]+)";
        var image = "!\\[([^\\[\\]\\n]*)\\]\\(" + dest + "\\)";
        var ire = new RegExp("\\[" + image + "\\]\\(" + dest + "\\)|" + image, "g");
        while ((m = ire.exec(text)) !== null) {
          var linked = m[2] !== undefined;
          var src = this._markdownDestination(linked ? m[2] : m[5]);
          var href = linked ? this._markdownDestination(m[3]) : null;
          if (!safeUrl(src, "image")) continue;
          push(m.index, m.index + m[0].length, {
            kind: "image",
            src: src,
            alt: unmaskEscapes(linked ? m[1] : m[4], false),
            href: href
          });
        }
      }

      if (/<img\b/i.test(text)) {
        var tre = /<img\b(?:[^>"'\n]|"[^"\n]*"|'[^'\n]*')*>/gi;
        while ((m = tre.exec(text)) !== null) {
          var attrs = {};
          this._parseTagAttrs(unmaskEscapes(m[0], false)).forEach(function (pair) {
            attrs[pair[0].toLowerCase()] = pair[1];
          });
          if (!attrs.src || !safeUrl(attrs.src, "image")) continue;
          push(m.index, m.index + m[0].length, {
            kind: "image",
            src: attrs.src,
            alt: attrs.alt || "",
            width: attrs.width,
            height: attrs.height,
            align: attrs["data-align"]
          });
        }
      }

      if (this._preserveTags && this._preserveTags.length && text.indexOf("<") !== -1) {
        var whole = text.trim();
        var nre = /<([A-Za-z][\w-]*)\b/g;
        while ((m = nre.exec(text)) !== null) {
          var name = m[1];
          if (this._preserveTags.indexOf(name.toLowerCase()) === -1) continue;
          var tag = new RegExp(
            "<" + name + "\\b(?:[^>\"']|\"[^\"]*\"|'[^']*')*?(?:/>|>[\\s\\S]*?</" + name + ">)",
            "y"
          );
          tag.lastIndex = m.index;
          var tm = tag.exec(text);
          if (!tm) continue;
          nre.lastIndex = m.index + tm[0].length;
          if (tm[0] === whole) continue;
          push(m.index, m.index + tm[0].length, { kind: "tag", name: name });
        }
      }

      out.sort(function (a, b) {
        return a.start - b.start;
      });
      var kept = [];
      var lastEnd = 0;
      for (var i = 0; i < out.length; i++) {
        if (out[i].start >= lastEnd) {
          kept.push(out[i]);
          lastEnd = out[i].end;
        }
      }
      return kept;
    },

    // A markdown link destination as the URL it stands for.
    _markdownDestination: function (dest) {
      var url = unmaskEscapes(dest || "", false);
      if (/^<.*>$/.test(url)) url = url.slice(1, -1);
      return url;
    },

    // The element for a match of `_atomMatches`.
    _atomNode: function (match) {
      var atom = match.atom;

      if (atom.kind === "image") {
        var img = document.createElement("img");
        img.setAttribute("src", safeUrl(atom.src, "image") || "");
        img.setAttribute("alt", atom.alt || "");
        if (atom.width) img.setAttribute("width", atom.width);
        if (atom.height) img.setAttribute("height", atom.height);
        if (atom.align) img.setAttribute("data-align", atom.align);
        img.setAttribute("draggable", "true");
        if (atom.href == null) return img;
        var link = document.createElement("a");
        link.setAttribute("href", safeUrl(atom.href, "link") || "");
        link.appendChild(img);
        return link;
      }

      var kept = this._atomChips && this._atomChips[match.raw];
      if (kept) {
        var copy = kept.cloneNode(true);
        copy.classList.remove("leaf-atomic-selected");
        return copy;
      }

      // No chip from the server for this source yet: a plain one, with the
      // same label the server gives an inline tag.
      var roles = this._atomicRoles(this._parseTagAttrs(match.raw));
      var inner = match.raw.match(/^<[^>]*>([\s\S]*)<\/[^>]*>$/);
      var value =
        roles.title ||
        roles.subtitle ||
        roles.ctaLabel ||
        (inner ? inner[1].replace(/<[^>]*>/g, "").trim() : "") ||
        roles.link ||
        "";
      if (value.length > 40) value = value.slice(0, 39) + "\u2026";
      var chip = document.createElement("span");
      chip.className = "leaf-atomic leaf-atomic-inline";
      chip.setAttribute("contenteditable", "false");
      chip.setAttribute("data-leaf-raw", match.raw);
      chip.setAttribute("data-leaf-tag", atom.name);
      chip.setAttribute("title", match.raw.replace(/\s+/g, " ").slice(0, 200));
      var nameEl = document.createElement("span");
      nameEl.className = "leaf-atomic-name";
      nameEl.textContent = atom.name;
      chip.appendChild(nameEl);
      if (value) {
        var valueEl = document.createElement("span");
        valueEl.className = "leaf-atomic-value";
        valueEl.textContent = value;
        chip.appendChild(valueEl);
      }
      return chip;
    },

    // Bold / Italic / Strikethrough from any control, before the browser's
    // command: a hybrid source block toggles its markdown markers, and a
    // selection wholly inside one rendered wrapper of the kind is unwrapped
    // here. Returns true when it handled the action.
    _toggleInlineFormat: function (kind) {
      var pair = this._MARKDOWN_INLINE[kind];
      if (!pair) return false;
      if (this._toggleSourceInline(pair[0], pair[1])) return true;
      return this._unwrapSelectedFormatting(kind) || this._unwrapFormattingAtCaret(kind);
    },

    _FORMAT_TAGS: {
      bold: "strong,b",
      italic: "em,i",
      strike: "s,del,strike",
      superscript: "sup",
      subscript: "sub",
      code: "code",
      spoiler: "span.leaf-spoiler"
    },

    // The wrapper of `kind` that holds all of the selection (or the caret),
    // read from the text the selection covers: a selection made by wrapping
    // a word ends just OUTSIDE the new element, and judged by its ends the
    // word is "not code" — so Code wrapped it a second time, and the button
    // never lit up.
    _formatWrapper: function (kind) {
      var tags = this._FORMAT_TAGS[kind];
      var root = this._visualEl;
      if (!tags || !root) return null;
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount) return null;
      var range = sel.getRangeAt(0);
      if (!range.collapsed) range = this._tightenRange(range) || range;
      function wrapperOf(node) {
        var el = node.nodeType === 1 ? node : node.parentElement;
        var w = el && el.closest(tags);
        return w && root.contains(w) && w !== root ? w : null;
      }
      var w = wrapperOf(range.startContainer);
      return w && wrapperOf(range.endContainer) === w ? w : null;
    },

    // Code, Spoiler, Superscript and Subscript with only a caret inside the
    // run: the whole run loses the format (there is no selection to say
    // which part). Bold, Italic and Strike are left to the browser, which
    // switches the typing style instead.
    _unwrapFormattingAtCaret: function (kind) {
      if (kind === "bold" || kind === "italic" || kind === "strike") return false;
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount || !sel.isCollapsed) return false;
      var w = this._formatWrapper(kind);
      if (!w || w.closest("[data-leaf-source]") || w.closest("pre")) return false;

      this._historyCaptureNow("format");
      var marks = w.querySelectorAll("[data-leaf-syntax-decoration]");
      for (var i = 0; i < marks.length; i++) marks[i].remove();
      var parent = w.parentNode;
      while (w.firstChild) parent.insertBefore(w.firstChild, w);
      parent.removeChild(w);
      parent.normalize();
      this._historyCaptureNow("format");
      this._updateToolbarState();
      this._visualEl.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    },

    // Removing bold (italic, strike) from text that is already bold was left
    // to `execCommand`, which decides "already bold" from where the
    // selection's ends sit. A selection made by a double-click can end just
    // outside the `<strong>` — at the end of the text before it, or at the
    // start of the text after — and an engine that counts that edge as
    // non-bold text bolds the word again instead of unbolding it (Leaf #11,
    // reported from Safari). Here the ends are first pulled in to the text
    // they actually select; if all of it is inside one wrapper of the kind,
    // that wrapper is split around the selection and the middle unwrapped,
    // with the selection kept on the same text.
    _unwrapSelectedFormatting: function (kind) {
      var tags = this._FORMAT_TAGS[kind];
      if (!tags || !this._visualEl) return false;

      var sel = window.getSelection();
      if (!sel || !sel.rangeCount) return false;
      var range = this._tightenRange(sel.getRangeAt(0));
      if (!range || range.collapsed) return false;

      var root = this._visualEl;
      function wrapperOf(node) {
        var el = node.nodeType === 1 ? node : node.parentElement;
        var w = el && el.closest(tags);
        return w && root.contains(w) && w !== root ? w : null;
      }
      var w = wrapperOf(range.startContainer);
      if (!w || wrapperOf(range.endContainer) !== w) return false;
      // A hybrid source block keeps markdown markers inside its wrappers;
      // splitting one would strand them.
      if (w.closest("[data-leaf-source]") || w.querySelector(".leaf-source-marker")) {
        return false;
      }
      var marks = w.querySelectorAll("[data-leaf-syntax-decoration]");
      if (marks.length) {
        // The marker decorations hybrid shows around a selected run. The
        // browser's command copes with them for bold, italic and strike;
        // the other formats have no command that toggles, so the
        // decorations go (they are redrawn from the result) and the run is
        // unwrapped here.
        if (kind === "bold" || kind === "italic" || kind === "strike") return false;
        for (var m = 0; m < marks.length; m++) marks[m].remove();
        range = this._tightenRange(sel.getRangeAt(0));
        if (!range || range.collapsed) return false;
      }
      // Inline code inside a code block is the block's own element.
      if (kind === "code" && w.closest("pre")) return false;

      this._historyCaptureNow("format");

      var tail = document.createRange();
      tail.setStart(range.endContainer, range.endOffset);
      tail.setEnd(w, w.childNodes.length);
      var tailFrag = tail.extractContents();

      var head = document.createRange();
      head.setStart(w, 0);
      head.setEnd(range.startContainer, range.startOffset);
      var headFrag = head.extractContents();

      // Splitting a range clones the elements it cuts through, so each half
      // can carry an empty shell (`<em></em>`) of a wrapper that sat on the
      // other side. Drop those; keep anything that is content by itself.
      function prune(frag) {
        var els = frag.querySelectorAll ? frag.querySelectorAll("*") : [];
        for (var k = els.length - 1; k >= 0; k--) {
          var el = els[k];
          if (/^(BR|IMG|HR|INPUT|VIDEO|AUDIO|IFRAME)$/.test(el.tagName)) continue;
          if (el.querySelector("br,img,hr,input,video,audio,iframe")) continue;
          if ((el.textContent || "") === "" && el.parentNode) el.parentNode.removeChild(el);
        }
      }
      prune(headFrag);
      prune(tailFrag);

      var parent = w.parentNode;
      function hasText(frag) {
        return (frag.textContent || "").replace(/\u200B/g, "") !== "";
      }
      if (hasText(headFrag)) {
        var before = w.cloneNode(false);
        before.appendChild(headFrag);
        parent.insertBefore(before, w);
      }
      var first = w.firstChild;
      var last = w.lastChild;
      while (w.firstChild) parent.insertBefore(w.firstChild, w);
      if (hasText(tailFrag)) {
        var after = w.cloneNode(false);
        after.appendChild(tailFrag);
        parent.insertBefore(after, w);
      }
      parent.removeChild(w);

      if (first && last) {
        var r = document.createRange();
        r.setStartBefore(first);
        r.setEndAfter(last);
        sel.removeAllRanges();
        sel.addRange(this._tightenRange(r) || r);
      }

      this._historyCaptureNow("format");
      this._updateToolbarState();
      this._visualEl.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    },

    // A copy of `range` whose ends are moved onto the text it selects: a
    // start at the very end of a text node moves to the start of the next
    // one, an end at offset 0 to the end of the previous one, and element
    // boundaries descend into text. The selected characters do not change.
    _tightenRange: function (range) {
      var root = this._visualEl;
      var r = range.cloneRange();
      var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      var texts = [];
      var n;
      while ((n = walker.nextNode())) {
        if (n.nodeValue.length && r.intersectsNode(n)) texts.push(n);
      }
      // The first and last text nodes that hold a selected character.
      var startNode = null;
      var startOff = 0;
      for (var i = 0; i < texts.length; i++) {
        var t = texts[i];
        var from = t === r.startContainer ? r.startOffset : 0;
        var to = t === r.endContainer ? r.endOffset : t.nodeValue.length;
        if (to > from) {
          startNode = t;
          startOff = from;
          break;
        }
      }
      var endNode = null;
      var endOff = 0;
      for (var j = texts.length - 1; j >= 0; j--) {
        var u = texts[j];
        var from2 = u === r.startContainer ? r.startOffset : 0;
        var to2 = u === r.endContainer ? r.endOffset : u.nodeValue.length;
        if (to2 > from2) {
          endNode = u;
          endOff = to2;
          break;
        }
      }
      if (!startNode || !endNode) return null;
      r.setStart(startNode, startOff);
      r.setEnd(endNode, endOff);
      return r;
    },

    // `_scanInlineMatches` reports the outermost runs only; a toggle also
    // needs the ones inside them — `**word**` in a link's text, `*x*` inside
    // `~~…~~` — or unbolding one wrapped it a second time (`****word****`).
    // Code, wiki links and mentions hold no formatting and are not entered.
    _nestedInlineMatches: function (text, depth) {
      var top = this._scanInlineMatches(text);
      if (depth > 4) return top;
      var all = [];
      for (var i = 0; i < top.length; i++) {
        var m = top[i];
        all.push(m);
        var t = m.pattern && m.pattern.type;
        if (m.delim === "`" || t === "wikilink" || t === "mention" || t === "atom") continue;
        var bs = m.start + m.openLen;
        var inner = this._nestedInlineMatches(text.slice(bs, m.end - m.closeLen), depth + 1);
        for (var j = 0; j < inner.length; j++) {
          var c = Object.assign({}, inner[j]);
          c.start += bs;
          c.end += bs;
          all.push(c);
        }
      }
      return all;
    },

    // Length of the block-level marker (`## `, `- `, `1. [ ] `) at the start
    // of a source block's text — formatting never reaches into it.
    _sourceBlockPrefixLen: function (block, text) {
      if (block.tagName.toLowerCase() === "li") {
        var m = text.replace(/ /g, " ").match(/^(- |\d+\. )(\[([ xX])\] )?/);
        return m ? m[0].length : 0;
      }
      var scan = this._scanSource(text);
      return (scan && scan.blockPrefixLen) || 0;
    },

    // The markdown edit behind `_toggleSourceInline`, on plain text: toggle
    // `delim` (`**`, `*`, `~~`) over [s, e). Pure, so it is tested on its own.
    //
    // - Inside one run of that kind: the selected part loses it, the parts of
    //   the run before and after keep it (`**one two**`, "two" → `**one** two`).
    // - Otherwise the selection is wrapped, after absorbing any run of that
    //   kind it overlaps (so a half-bold selection turns all bold, as in a
    //   word processor).
    //
    // Whitespace at the selection's edges stays outside the markers —
    // `**word **` is not bold in Markdown. Returns {text, start, end} with
    // the selection over the same characters (and `removed: true` when the
    // format was taken off), or null when there is nothing to format.
    _toggleInlineMarkdown: function (text, s, e, delim, matches) {
      function isWs(ch) {
        return ch === " " || ch === " " || ch === "\t" || ch === "\n";
      }
      function of(m) {
        if (m.delim === delim) return true;
        return m.delim === "***" && (delim === "**" || delim === "*");
      }
      // What is left of a run's markers once `delim` is taken out of them.
      function rest(m) {
        return m.delim === "***" ? "***".slice(delim.length) : "";
      }
      // `open + part + close` with the part's edge whitespace kept outside.
      function wrap(part, open, close) {
        if (!open || part.replace(/[\s ]/g, "") === "") return part;
        var lead = part.match(/^[\s ]*/)[0];
        var trail = part.slice(lead.length).match(/[\s ]*$/)[0];
        return lead + open + part.slice(lead.length, part.length - trail.length) + close + trail;
      }

      while (s < e && isWs(text[s])) s++;
      while (e > s && isWs(text[e - 1])) e--;
      if (s >= e) return null;

      var kind = (matches || []).filter(of);

      // Inside one run of this kind (markers may be part of the selection).
      for (var i = 0; i < kind.length; i++) {
        var m = kind[i];
        var bs = m.start + m.openLen;
        var be = m.end - m.closeLen;
        if (m.start <= s && e <= m.end && s < be && e > bs) {
          var ss = Math.max(s, bs);
          var ee = Math.min(e, be);
          var selS = ss;
          var selE = ee;
          // A run of another format inside this one that holds the whole
          // selection (`**~~word~~**`, or `**one ~~two~~**` with "two") is
          // kept whole: its markers are no text of their own, so they are
          // not left behind in a bold of their own (`**~~**word**~~**`).
          var onlyMarkers = /^(?:[*_~|]|<\/?su[bp]>)*$/;
          var all = matches || [];
          for (var n = 0; n < all.length; n++) {
            var o = all[n];
            if (o === m || o.start < bs || o.end > be) continue;
            var os = o.start + o.openLen;
            var oe = o.end - o.closeLen;
            if (o.start > ss || o.end < ee || os > selS || oe < selE) continue;
            if (!onlyMarkers.test(text.slice(os, selS)) || !onlyMarkers.test(text.slice(selE, oe))) continue;
            ss = Math.min(ss, o.start);
            ee = Math.max(ee, o.end);
          }
          // Pairs the scanner does not report (`<sub>`, `<sup>`): markers on
          // both sides and nothing else.
          if (onlyMarkers.test(text.slice(bs, ss)) && onlyMarkers.test(text.slice(ee, be))) {
            ss = bs;
            ee = be;
          }
          var open = text.slice(m.start, bs);
          var close = text.slice(be, m.end);
          var keep = rest(m);
          var left = wrap(text.slice(bs, ss), open, close);
          var mid = text.slice(ss, ee);
          var right = wrap(text.slice(ee, be), open, close);
          var head = text.slice(0, m.start) + left + keep;
          return {
            text: head + mid + keep + right + text.slice(m.end),
            start: head.length + (selS - ss),
            end: head.length + (selE - ss),
            removed: true
          };
        }
      }

      // Absorb runs the selection overlaps, so the new markers do not nest
      // or cross old ones.
      for (var j = 0; j < kind.length; j++) {
        var k = kind[j];
        if (k.start < e && k.end > s) {
          s = Math.min(s, k.start);
          e = Math.max(e, k.end);
        }
      }

      var inner = "";
      var cur = s;
      for (var q = 0; q < kind.length; q++) {
        var n = kind[q];
        if (n.start < s || n.end > e || n.start < cur) continue;
        var nk = rest(n);
        inner +=
          text.slice(cur, n.start) +
          nk +
          text.slice(n.start + n.openLen, n.end - n.closeLen) +
          nk;
        cur = n.end;
      }
      inner += text.slice(cur, e);

      var before = text.slice(0, s) + delim;
      return {
        text: before + inner + delim + text.slice(e),
        start: before.length,
        end: before.length + inner.length
      };
    },

    _findNewFormatting: function (preSnapshot) {
      if (!this._visualEl) return null;

      // Diff the post-action set against the pre-action snapshot. A newly
      // inserted wrapper is the one that wasn't there before.
      if (preSnapshot) {
        var post = this._visualEl.querySelectorAll(this._formattingSelector);
        for (var i = 0; i < post.length; i++) {
          if (!preSnapshot.has(post[i])) return post[i];
        }
      }

      // Fallback: standard cursor-based lookup. Used when no snapshot was
      // captured (e.g., the toolbar action was a no-op or we're being
      // called from a non-toolbar path).
      var sel = window.getSelection();
      if (sel.rangeCount > 0) {
        var byCursor = this._activeFormattingForCursor(sel);
        if (byCursor) return byCursor;
      }
      return null;
    },

    // After a contenteditable input event in hybrid mode, scan the text node
    // around the cursor for a completed markdown-delimiter pattern that ends
    // exactly at the cursor (e.g. the user just typed the closing `**` of
    // `**hello**`). If one matches, splice the text node and replace the
    // matched run with the corresponding wrapper element, then decorate
    // it inline so the existing chain logic takes over.
    _maybeAutoFormat: function () {
      var sel = window.getSelection();
      if (!sel.rangeCount) return;
      var range = sel.getRangeAt(0);
      if (!range.collapsed) return;
      var node = range.startContainer;
      if (node.nodeType !== Node.TEXT_NODE) return;
      var parent = node.parentNode;
      if (!parent) return;

      // Skip auto-format when the cursor sits INSIDE a currently-decorated
      // wrapper — auto-format inside an active wrapper would fight with
      // the normalize/unwrap pipeline. Cursor in adjacent text past a
      // wrapper is fine (and necessary so a second `**word**` after the
      // first one still triggers).
      if (this._decoratedAncestors && this._decoratedAncestors.length > 0) {
        for (var di = 0; di < this._decoratedAncestors.length; di++) {
          if (this._decoratedAncestors[di].contains(node)) return;
        }
      }

      // Chrome sometimes inserts a sibling text node mid-sequence rather
      // than extending the existing one — so the "before-cursor" text we
      // need to scan can span more than one text node. Track the cursor's
      // offset within the running combined text, and accumulate text from
      // every text sibling in the contiguous run up to the cursor's node
      // (an element sibling resets the run since auto-format only operates
      // on contiguous text).
      var offset = range.startOffset;
      var before = "";
      var runNodes = [];
      var cursorGlobalOffset = -1;
      var c = parent.firstChild;
      while (c) {
        if (c === node) {
          cursorGlobalOffset = before.length + offset;
          before += node.textContent.slice(0, offset);
          runNodes.push(node);
          break;
        }
        if (c.nodeType === Node.TEXT_NODE) {
          before += c.textContent;
          runNodes.push(c);
        } else {
          before = "";
          runNodes = [];
        }
        c = c.nextSibling;
      }
      if (cursorGlobalOffset < 0) return;

      var patterns = this._autoFormatPatterns;
      for (var i = 0; i < patterns.length; i++) {
        var m = withoutLead(before.match(patterns[i].regexAt), patterns[i]);
        if (m) {
          // Defer when an outer delimiter is still open — typing
          // `~~**word**` shouldn't auto-format the inner `**word**` while
          // the outer `~~` hasn't closed yet. Once the closing `~~` lands
          // the outer pattern fires and we recursively wrap the inner.
          var beforeMatch = before.slice(0, before.length - m[0].length);
          if (this._hasUnclosedOuterDelim(beforeMatch, patterns[i])) {
            return;
          }
          this._applyAutoFormat(
            runNodes,
            node,
            offset,
            cursorGlobalOffset,
            m,
            patterns[i],
          );
          return;
        }
      }
    },

    // Order: 3-char first (`***...***`), then 2-char delimiters, then
    // 1-char. Italic uses lookbehind/lookahead to avoid matching either
    // half of `**bold**`. `[^DELIM\n]+?` keeps each pattern self-contained.
    // `regexAt` is anchored at end-of-string for the cursor-end check;
    // `regexAny` is the same pattern without `$` so the recursive inner
    // builder can find it anywhere in the matched content.
    _autoFormatPatterns: [
      {
        regexAt: /\*\*\*([^*\n]+?)\*\*\*$/,
        regexAny: /\*\*\*([^*\n]+?)\*\*\*/,
        type: "boldItalic",
      },
      {
        // The lead group and the lookahead keep `**...**` from matching the inner part
        // of `***...***` (triple → bold-italic) before the user finishes
        // the closing pair. `(^|[^*])` keeps the opening `**` from being
        // adjacent to another `*`; `(?!\*)` keeps the closing `**` from
        // being followed by one.
        regexAt: /(^|[^*])\*\*([^*\n]+?)\*\*(?!\*)$/,
        // The body may hold whole `*italic*` runs: `**a *b* c**` is bold
        // with an italic word in it. Without that the inner pair matched
        // alone and the outer `**` were left as text, then escaped.
        //
        // It may run over a soft line break, as it does in markdown; before,
        // bold that did was turned to literal asterisks by a visit of the
        // caret. And it may not begin or end with a space: `2 ** 3 ** 4` is
        // arithmetic, not bold.
        regexAny: /(^|[^*])\*\*((?!\s)(?:[^*]|\*[^*\n]+\*)*?(?:[^*\s]|\*[^*\n]+\*))\*\*(?!\*)/,
        // The leading group stands in for a lookbehind; see `withoutLead`.
        lead: true,
        tag: "strong",
        delim: "**",
      },
      {
        regexAt: /~~([^~\n]+?)~~$/,
        regexAny: /~~([^~\n]+?)~~/,
        tag: "del",
        delim: "~~",
      },
      {
        regexAt: /\|\|([^|\n]+?)\|\|$/,
        regexAny: /\|\|([^|\n]+?)\|\|/,
        tag: "span",
        delim: "||",
        isSpoiler: true,
      },
      {
        regexAt: /(^|[^*])\*([^*\n]+?)\*$/,
        // And the other way round: `*a **b** c*`, italic with bold in it.
        // Over a soft line break too, and not with a space inside either
        // asterisk: `2 * 3 * 4` typed in hybrid mode made the 3 italic.
        regexAny: /(^|[^*])\*((?!\s)(?:[^*]|\*\*[^*\n]+\*\*)*?(?:[^*\s]|\*\*[^*\n]+\*\*))\*(?!\*)/,
        lead: true,
        tag: "em",
        delim: "*",
      },
      {
        regexAt: /`([^`\n]+?)`$/,
        regexAny: /`([^`\n]+?)`/,
        tag: "code",
        delim: "`",
      },
      // Inline HTML Leaf writes itself (Superscript, Subscript, underline,
      // highlight, key). In a hybrid source block these were plain text:
      // the tags were dropped when the caret entered the paragraph, and the
      // ones the toolbar wrote were stored escaped (Leaf #31, #32). They
      // are runs like any other, with the tags as their markers. Never
      // formed while typing in visual mode (`regexAt` matches nothing).
      { regexAt: /(?!)/, regexAny: /<sup>([^\n]+?)<\/sup>/, tag: "sup", delim: "<sup>", close: "</sup>" },
      { regexAt: /(?!)/, regexAny: /<sub>([^\n]+?)<\/sub>/, tag: "sub", delim: "<sub>", close: "</sub>" },
      { regexAt: /(?!)/, regexAny: /<u>([^\n]+?)<\/u>/, tag: "u", delim: "<u>", close: "</u>" },
      { regexAt: /(?!)/, regexAny: /<mark>([^\n]+?)<\/mark>/, tag: "mark", delim: "<mark>", close: "</mark>" },
      { regexAt: /(?!)/, regexAny: /<kbd>([^\n]+?)<\/kbd>/, tag: "kbd", delim: "<kbd>", close: "</kbd>" },
      {
        // Link: `[text](url)`. Asymmetric — opening marker is just `[`
        // (1 char), closing marker is `](url)` (variable length).
        // `delim` is left unset so the symmetric-delim code paths skip
        // this pattern; the dedicated link branches in
        // `_scanInlineMatches`, `_buildSourceFragment`, and
        // `_buildFormattedFragment` populate `<a href="...">` instead.
        //
        // The text part rejects `[` so the match starts at the LAST `[`
        // before its `]`. With `[` allowed, typing `[[` (a wiki link in
        // the making) earlier in a row that already held `[text](url)`
        // matched from the typed bracket through the existing link's
        // `](url)` — one bogus link swallowing the row, whose `<a>`
        // wrapper then put the caret in link context and suppressed the
        // `[[` suggestion popup on top of it. The cost is balanced
        // brackets inside link text (`[a [b] c](url)`) rendering as
        // source until the cursor leaves — the same trade every other
        // inline pattern makes.
        regexAt: /\[([^\[\]\n]+?)\]\(([^)\s\n]+)\)$/,
        regexAny: /\[([^\[\]\n]+?)\]\(([^)\s\n]+)\)/,
        type: "link",
      },
    ],

    _hasUnclosedOuterDelim: function (textBeforeMatch, currentPattern) {
      // Single `*` is intentionally skipped — italic and bold share a
      // character so simple counting is ambiguous across mixed runs.
      var checks = [
        { delim: "**", regex: /\*\*/g },
        { delim: "~~", regex: /~~/g },
        { delim: "||", regex: /\|\|/g },
        { delim: "`", regex: /`/g },
      ];
      for (var i = 0; i < checks.length; i++) {
        if (checks[i].delim === currentPattern.delim) continue;
        var matches = textBeforeMatch.match(checks[i].regex);
        if (matches && matches.length % 2 === 1) return true;
      }
      return false;
    },

    _createAutoFormatWrapper: function (pattern) {
      if (pattern.type === "boldItalic") {
        var emEl = document.createElement("em");
        var strongEl = document.createElement("strong");
        strongEl.appendChild(emEl);
        return strongEl;
      }
      if (pattern.isSpoiler) {
        var span = document.createElement("span");
        span.classList.add("leaf-spoiler");
        return span;
      }
      return document.createElement(pattern.tag);
    },

    // Plain text → nodes, turning literal "\n" into real <br> elements.
    // Rendered blocks collapse newline characters to a single space, so
    // leaving them as text silently destroyed soft line breaks whenever
    // a block round-tripped through source mode.
    _textWithLineBreaks: function (text) {
      if (text.indexOf("\n") === -1) {
        return this._textWithDecorations(text);
      }
      var out = [];
      var parts = text.split("\n");
      for (var i = 0; i < parts.length; i++) {
        if (i > 0) out.push(document.createElement("br"));
        if (parts[i]) out = out.concat(this._textWithDecorations(parts[i]));
      }
      return out;
    },

    // Both inline decorations, applied in turn. Wiki links first: their
    // brackets can contain a `#`, and running the hashtag pass first would
    // tokenise the heading part of `[[Note#Section]]` as a tag and leave the
    // link unmatched.
    _textWithDecorations: function (text) {
      // Footnotes and reference links first: their brackets are syntax the
      // later passes must not see (#13, #16).
      var referenced = this._textWithReferences(text);
      if (referenced.length !== 1 || referenced[0].nodeType !== Node.TEXT_NODE) {
        var outR = [];
        for (var ri = 0; ri < referenced.length; ri++) {
          if (referenced[ri].nodeType === Node.TEXT_NODE) {
            outR = outR.concat(this._textWithDecorations(referenced[ri].textContent));
          } else {
            outR.push(referenced[ri]);
          }
        }
        return outR;
      }
      // Mentions before wiki links and hashtags: a `#[project:…|Q3]` token
      // must not be read as a tag, and its label is the author's words.
      var mentioned = this._textWithMentions(text);
      var nodes = [];
      for (var mi = 0; mi < mentioned.length; mi++) {
        if (mentioned[mi].nodeType === Node.TEXT_NODE) {
          nodes = nodes.concat(this._textWithWikiLinks(mentioned[mi].textContent));
        } else {
          nodes.push(mentioned[mi]);
        }
      }
      var out = [];

      for (var i = 0; i < nodes.length; i++) {
        if (nodes[i].nodeType === Node.TEXT_NODE) {
          out = out.concat(this._textWithHashtags(nodes[i].textContent));
        } else {
          out.push(nodes[i]);
        }
      }

      return out;
    },

    // `#tag` → a decoration span, so hashtags read as tags rather than
    // prose in the rendered (non-source) form of a hybrid block. Mirrors
    // what the server does on first render; both are gated on the host
    // having configured a `#` suggestion trigger, so an editor that uses
    // `#` for something else is untouched.
    //
    // Safe by construction: `convertNode` serializes an unknown span as
    // its own text, and `_serializeBlockInline` recurses into it without
    // wrapping — so the source stays `#tag` and offsets stay correct.
    _textWithHashtags: function (text) {
      if (!this._hashtags || !text || text.indexOf("#") === -1) {
        return text ? [document.createTextNode(text)] : [];
      }

      var re = /(^|[\s(\[])#(\p{L}[\p{L}\p{N}_-]*)/gu;
      var out = [];
      var last = 0;
      var m;
      while ((m = re.exec(text)) !== null) {
        var start = m.index + m[1].length;
        if (start > last) out.push(document.createTextNode(text.slice(last, start)));
        var span = document.createElement("span");
        span.className = "leaf-hashtag";
        span.textContent = "#" + m[2];
        out.push(span);
        last = start + 1 + m[2].length;
      }
      if (last < text.length) out.push(document.createTextNode(text.slice(last)));
      return out.length ? out : [document.createTextNode(text)];
    },

    // `[[Target]]` → a decoration span, so a wiki link reads as a link rather
    // than literal brackets in the rendered form of a hybrid block. Mirrors
    // `decorate_wiki_links/1` on the server; both are gated on the host having
    // opted in, so a document using `[[…]]` for something else is untouched.
    //
    // A span, never an `<a>`: `convertNode` serializes an unknown span as its
    // own text, so the source stays `[[Target]]`. An `<a>` would serialize as
    // `[label](href)` and quietly rewrite every wiki link into an ordinary
    // markdown link.
    _WIKI_LINK_RE: /\[\[([^\[\]|#]+?)(?:#([^\[\]|]+?))?(?:\|([^\[\]]+?))?\]\]/g,

    _textWithWikiLinks: function (text) {
      if (!this._wikiLinks || !text || text.indexOf("[[") === -1) {
        return text ? [document.createTextNode(text)] : [];
      }

      var re = new RegExp(this._WIKI_LINK_RE.source, "g");
      var out = [];
      var last = 0;
      var m;

      while ((m = re.exec(text)) !== null) {
        if (m.index > last) out.push(document.createTextNode(text.slice(last, m.index)));

        var target = (m[1] || "").trim();
        var heading = (m[2] || "").trim();
        var alias = (m[3] || "").trim();

        var span = document.createElement("span");
        span.className = "leaf-wikilink";
        // A freshly typed link needs resolving too — mount and server pushes
        // already resolve, but a span minted right here mid-edit is exactly
        // the one they both miss.
        this._scheduleWikiLinkResolve();
        span.setAttribute("data-leaf-wikilink", target);
        if (heading) span.setAttribute("data-leaf-wikilink-heading", heading);
        span.setAttribute("data-leaf-wikilink-raw", m[0]);
        span.textContent = alias || (heading ? target + " \u203a " + heading : target);

        out.push(span);
        last = m.index + m[0].length;
      }

      if (last < text.length) out.push(document.createTextNode(text.slice(last)));
      return out.length ? out : [document.createTextNode(text)];
    },

    // The client half of `Leaf.References`: a block leaving hybrid source
    // form draws footnote markers, link reference definitions and
    // reference-style links the way the server does on load, so they keep
    // their source form (#13, #16). `text` is one line of a block. Escaped
    // brackets arrive masked and match nothing here.
    _LINK_DEF_RE:
      /^ {0,3}\[((?:[^\]\\\n]|\\.)+)\]:[ \t]*(<[^>\n]*>|\S+)(?:[ \t]+("[^"\n]*"|'[^'\n]*'|\([^)\n]*\)))?[ \t]*$/,

    _textWithReferences: function (text) {
      if (!text || text.indexOf("[") === -1) return text ? [document.createTextNode(text)] : [];

      var def = text.match(this._LINK_DEF_RE);
      if (def && def[1].charAt(0) !== "^") {
        return [this._mdChip("span", "leaf-link-def", text.trim(), text.trim())];
      }

      var out = [];
      var rest = text;
      var fdef = rest.match(/^ {0,3}\[\^([^\]\s]+)\]:/);
      if (fdef) {
        out.push(this._mdChip("span", "leaf-footnote-def", fdef[0].trim(), fdef[1]));
        rest = rest.slice(fdef[0].length);
      }

      var defs = this._linkDefinitions();
      var re = /\[\^([^\]\s]+)\](?!:)|(!?)\[((?:[^\[\]\\\n]|\\.)*)\](?:\[((?:[^\[\]\\\n]|\\.)*)\])?(?![(:])/g;
      var last = 0;
      var m;
      while ((m = re.exec(rest)) !== null) {
        var node = null;
        if (m[1] !== undefined) {
          node = this._mdChip("sup", "leaf-footnote-ref", m[0], m[1]);
        } else if (!m[2] && !(m.index > 0 && rest.charAt(m.index - 1) === "]")) {
          var form = m[4] === undefined ? "shortcut" : m[4] === "" ? "collapsed" : "full";
          var label = form === "full" ? m[4] : m[3];
          var found = defs[this._refLabel(label)];
          if (found && (form !== "shortcut" || m[3] !== "")) {
            node = document.createElement("a");
            node.setAttribute("href", found.href);
            node.setAttribute("data-leaf-ref", label);
            node.setAttribute("data-leaf-ref-form", form);
            node.setAttribute("data-leaf-ref-href", found.href);
            if (found.title) node.setAttribute("title", found.title);
            node.textContent = m[3];
          }
        }
        if (!node) continue;
        if (m.index > last) out.push(document.createTextNode(rest.slice(last, m.index)));
        out.push(node);
        last = m.index + m[0].length;
      }
      if (last < rest.length) out.push(document.createTextNode(rest.slice(last)));
      return out.length ? out : [document.createTextNode(text)];
    },

    _mdChip: function (tag, cls, raw, label) {
      var el = document.createElement(tag);
      el.className = cls;
      el.setAttribute("contenteditable", "false");
      el.setAttribute("data-leaf-md", raw);
      el.textContent = label;
      return el;
    },

    _refLabel: function (label) {
      return String(label).trim().replace(/\s+/g, " ").toLowerCase();
    },

    // The document's link reference definitions, by normalized label — read
    // from the definition chips, the same source the server resolved from.
    _linkDefinitions: function () {
      var defs = {};
      if (!this._visualEl) return defs;
      var chips = this._visualEl.querySelectorAll(".leaf-link-def[data-leaf-md]");
      for (var i = 0; i < chips.length; i++) {
        var m = chips[i].getAttribute("data-leaf-md").match(this._LINK_DEF_RE);
        if (!m) continue;
        var key = this._refLabel(m[1]);
        if (defs[key]) continue;
        var dest = m[2].charAt(0) === "<" ? m[2].slice(1, -1) : m[2];
        // The href as the server's renderer writes it (`a b` → `a%20b`).
        var href = /\s/.test(dest) ? encodeURI(dest) : dest;
        defs[key] = { href: href, title: m[3] ? m[3].slice(1, -1) : "" };
      }
      return defs;
    },

    // `@[type:id|Label]` / `#[type:id|Label]` → an "@Label" chip, when the host
    // turned `mentions` on (the token is phoenix_kit's mention grammar: a
    // trigger, a type, a uuid, a label). Not editable from inside: a mention
    // is one thing, deleted whole, and a label edited in place would no
    // longer be the token's. Serialized back from `data-leaf-mention-raw`
    // (see `nodeToMarkdown`), so visual mode never escapes its `[`.
    _MENTION_RE:
      /([@#])\[([a-z][a-z0-9_]*):([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})\|([^\]\n|]+)\]/g,

    _mentionChip: function (raw, trigger, label) {
      var span = document.createElement("span");
      span.className = "leaf-mention";
      span.setAttribute("contenteditable", "false");
      span.setAttribute("data-leaf-mention-raw", raw);
      this._tagMention(span, raw);
      span.textContent = trigger + label;
      return span;
    },

    // The token's parts on the chip — `data-leaf-mention-type` ("user",
    // "project", …) and `data-leaf-mention-id` — so a host can style or
    // decorate it (a face beside a person) with CSS or its own JS, the same
    // as the chips it draws outside the editor. The server's render sets the
    // same two (`Leaf.Markdown.decorate_mentions/1`).
    _tagMention: function (span, raw) {
      var m = new RegExp(this._MENTION_RE.source).exec(raw || "");
      if (!m) return;
      span.setAttribute("data-leaf-mention-type", m[2]);
      span.setAttribute("data-leaf-mention-id", m[3]);
    },

    _textWithMentions: function (text) {
      if (!this._mentions || !text || (text.indexOf("@[") === -1 && text.indexOf("#[") === -1)) {
        return text ? [document.createTextNode(text)] : [];
      }

      var re = new RegExp(this._MENTION_RE.source, "g");
      var out = [];
      var last = 0;
      var m;

      while ((m = re.exec(text)) !== null) {
        // `\@[…]` is a token written to stay text.
        if (m.index > 0 && text.charAt(m.index - 1) === "\\") continue;
        if (m.index > last) out.push(document.createTextNode(text.slice(last, m.index)));
        out.push(this._mentionChip(m[0], m[1], m[4]));
        last = m.index + m[0].length;
      }

      if (last < text.length) out.push(document.createTextNode(text.slice(last)));
      return out.length ? out : [document.createTextNode(text)];
    },

    // A pick from the suggestion popup that is a mention token becomes its
    // chip at once in visual mode (hybrid re-renders the block from source,
    // and does the same there). `node` is the text node just inserted.
    _chipMentionsIn: function (node) {
      if (!this._mentions || this._mode !== "visual" || !node || node.nodeType !== Node.TEXT_NODE) {
        return;
      }
      var parts = this._textWithMentions(node.textContent);
      if (parts.length < 2 && parts[0] && parts[0].nodeType === Node.TEXT_NODE) return;
      var parent = node.parentNode;
      if (!parent) return;

      // The caret stays where it was in the source: walk the parts by the
      // length of text each stood for (a chip: its whole token).
      var sel = window.getSelection();
      var caret = sel.anchorNode === node ? sel.anchorOffset : node.textContent.length;
      var place = null;
      var seen = 0;
      for (var i = 0; i < parts.length; i++) {
        parent.insertBefore(parts[i], node);
        if (place) continue;
        var isText = parts[i].nodeType === Node.TEXT_NODE;
        var len = isText ? parts[i].textContent.length : parts[i].getAttribute("data-leaf-mention-raw").length;
        if (caret <= seen + len) {
          place = isText ? { node: parts[i], offset: caret - seen } : { after: parts[i] };
        }
        seen += len;
      }
      parent.removeChild(node);

      var range = document.createRange();
      if (place && place.node) range.setStart(place.node, place.offset);
      else range.setStartAfter(place ? place.after : parts[parts.length - 1]);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    },

    // ---- wiki-link resolution ------------------------------------------

    // Debounced: decoration runs per text node mid-render, and one resolve
    // after the dust settles covers every span the pass created. Repeat
    // resolves are already cheap — only unresolved targets are asked about,
    // and a stale answer is dropped by seq.
    _scheduleWikiLinkResolve: function () {
      if (!this._wikiLinks || !this._wikiLinksResolve) return;
      var self = this;
      clearTimeout(this._wikiLinkResolveTimer);
      this._wikiLinkResolveTimer = setTimeout(function () {
        self._resolveWikiLinks();
      }, 150);
    },
    //
    // Only the host knows which notes exist, so the client collects the targets
    // it has no answer for and asks. Answers are cached for the life of the
    // editor: the same target usually appears many times in a note, and a
    // document full of links should not produce a request per occurrence.

    _resolveWikiLinks: function () {
      if (!this._wikiLinks || !this._wikiLinksResolve || !this._visualEl) return;

      this._wikiLinkTargets = this._wikiLinkTargets || {};

      var spans = this._visualEl.querySelectorAll("[data-leaf-wikilink]");
      var pending = [];
      var seen = {};

      for (var i = 0; i < spans.length; i++) {
        var target = spans[i].getAttribute("data-leaf-wikilink");
        if (!target) continue;

        if (Object.prototype.hasOwnProperty.call(this._wikiLinkTargets, target)) {
          this._applyWikiLinkTarget(spans[i], this._wikiLinkTargets[target]);
        } else if (!seen[target]) {
          seen[target] = true;
          pending.push(target);
        }
      }

      if (!pending.length) return;

      this._wikiLinkSeq = (this._wikiLinkSeq || 0) + 1;
      this._wikiLinkAsked = pending;
      this.pushEventTo(this.el, "resolve_links", {
        editor_id: this._editorId,
        targets: pending,
        seq: this._wikiLinkSeq
      });
    },

    _applyWikiLinkTarget: function (span, info) {
      if (!span || !info) return;

      span.setAttribute("data-leaf-wikilink-exists", info.exists ? "true" : "false");
      if (info.href) span.setAttribute("data-leaf-wikilink-href", info.href);

      // Only what the host supplied. Leaf ships no wording for this: a label
      // like "Not found" belongs to the host, in the host's language, about the
      // host's own idea of what a target is. Falls back to the href, which is
      // data rather than prose.
      var title = info.title || (info.exists ? info.href : null);
      if (title) {
        span.setAttribute("title", title);
      } else {
        span.removeAttribute("title");
      }
    },

    _onWikiLinkTargets: function (payload) {
      // Drop an answer a later edit already superseded.
      if (payload.seq && this._wikiLinkSeq && payload.seq < this._wikiLinkSeq) return;

      this._wikiLinkTargets = this._wikiLinkTargets || {};

      var targets = payload.targets || {};
      for (var key in targets) {
        if (Object.prototype.hasOwnProperty.call(targets, key)) {
          this._wikiLinkTargets[key] = targets[key];
        }
      }
      // A target the host left out of its answer does not exist as far as
      // the host knows. Remembered as such, or it would be asked about again
      // on every render.
      if (payload.seq === this._wikiLinkSeq && this._wikiLinkAsked) {
        for (var a = 0; a < this._wikiLinkAsked.length; a++) {
          var asked = this._wikiLinkAsked[a];
          if (!Object.prototype.hasOwnProperty.call(this._wikiLinkTargets, asked)) {
            this._wikiLinkTargets[asked] = { exists: false };
          }
        }
        this._wikiLinkAsked = null;
      }

      if (!this._visualEl) return;

      var spans = this._visualEl.querySelectorAll("[data-leaf-wikilink]");
      for (var i = 0; i < spans.length; i++) {
        var t = spans[i].getAttribute("data-leaf-wikilink");
        if (t && this._wikiLinkTargets[t]) {
          this._applyWikiLinkTarget(spans[i], this._wikiLinkTargets[t]);
        }
      }
    },

    // Leaf reports the click and does nothing else. Where a target lives is the
    // host's question — it may want a modal, a new tab, or a "create this note"
    // flow for one that does not exist yet.
    _onWikiLinkMouseDown: function (e) {
      if (!this._wikiLinks) return;

      var span = e.target && e.target.closest
        ? e.target.closest("[data-leaf-wikilink]")
        : null;
      if (!span || !this._visualEl.contains(span)) {
        this._wikiLinkPress = null;
        return;
      }

      // Inside the OPEN source block the token is being edited: the press
      // must seat the caret (revealing the raw form), never follow the link.
      if (span.closest && span.closest("[data-leaf-source]")) {
        this._wikiLinkPress = null;
        return;
      }

      // Captured before the caret moves. In hybrid mode, when the press is
      // allowed to seat the caret (the :modifier gesture), the
      // selectionchange that follows swaps the block to its source form and
      // takes the span with it — so by the time click fires, the span the
      // click handler finds is detached and the follow silently dies. The
      // click handler falls back to this capture, which makes the follow
      // survive the swap in every follow mode.
      this._wikiLinkPress = {
        target: span.getAttribute("data-leaf-wikilink"),
        heading: span.getAttribute("data-leaf-wikilink-heading"),
        href: span.getAttribute("data-leaf-wikilink-href")
      };

      if (e.detail > 1 || e.shiftKey || e.altKey) return;
      if (!(this._readonly || this._wikiLinksFollow === "click")) return;

      e.preventDefault();
    },

    _onWikiLinkClick: function (e) {
      if (!this._wikiLinks) return;

      var span = e.target && e.target.closest
        ? e.target.closest("[data-leaf-wikilink]")
        : null;
      if (span && !this._visualEl.contains(span)) span = null;
      // Same source-block exemption as the press: an edited token never
      // follows on click.
      if (span && span.closest && span.closest("[data-leaf-source]")) {
        this._wikiLinkPress = null;
        return;
      }

      // One press, one click: the capture never outlives its gesture.
      var press = this._wikiLinkPress;
      this._wikiLinkPress = null;

      if (!span && !press) return;

      // Which gesture follows a link is the host's call, declared as
      // `follow: :click | :modifier`.
      //
      // `:click` is the default — Obsidian's live-preview gesture. A bare
      // click on the rendered link is an ACTION, reported to the host; it
      // never places the caret (the mousedown guard below saw to that), so
      // the row's source stays hidden. Editing is entered the other ways in:
      // arrow keys, shift+click, double-click — each of which reveals the raw
      // `[[target]]`. A modifier click follows too, and the modifier is
      // reported so a host can mean something extra by it (a new tab, say).
      //
      // `:modifier` keeps a bare click for the caret and asks Ctrl/Cmd to
      // follow. A read-only surface is treated as `:click` regardless; there
      // is no caret competing for the click, and requiring Ctrl to follow a
      // link in a viewer would be strange.
      var withModifier = e.ctrlKey || e.metaKey;
      var plainClick = !withModifier && !e.altKey && !e.shiftKey;
      var clickMode = this._readonly || this._wikiLinksFollow === "click";
      var follows = clickMode ? plainClick || withModifier : withModifier;

      if (!follows) return;
      if (e.detail > 1) return; // a double-click means editing, not following

      e.preventDefault();
      var link = span
        ? {
            target: span.getAttribute("data-leaf-wikilink"),
            heading: span.getAttribute("data-leaf-wikilink-heading"),
            href: span.getAttribute("data-leaf-wikilink-href")
          }
        : press;
      this.pushEventTo(this.el, "link_clicked", {
        editor_id: this._editorId,
        target: link.target,
        heading: link.heading,
        href: link.href,
        modifier: withModifier
      });
    },

    // Returns an array of DOM nodes representing `text` with every matched
    // delimiter pair wrapped in its corresponding element. Escaped
    // characters are hidden from the patterns while the nodes are built and
    // shown without their backslashes once they are: rendered form shows
    // the character, not the escape.
    _buildFormattedFragment: function (text) {
      if (!text) return [];
      return unmaskTree(this._buildFormattedMasked(maskEscapes(text)), false);
    },

    _buildFormattedMasked: function (text) {
      // Recursive — supports arbitrary depth (e.g., `~~**`code`**~~`).
      if (!text) return [];

      var earliest = null;
      var earliestPattern = null;
      var patterns = this._autoFormatPatterns;
      for (var i = 0; i < patterns.length; i++) {
        var re = new RegExp(
          patterns[i].regexAny.source,
          patterns[i].regexAny.flags,
        );
        var m = withoutLead(re.exec(text), patterns[i]);
        if (m && (earliest === null || m.index < earliest.index)) {
          earliest = m;
          earliestPattern = patterns[i];
        }
      }
      // An image or an inline preserved tag that starts before any run.
      var atom = this._atomMatches(text)[0];
      if (atom && (!earliest || atom.start <= earliest.index)) {
        var atomOut = [];
        if (atom.start > 0) {
          atomOut = atomOut.concat(this._buildFormattedMasked(text.slice(0, atom.start)));
        }
        atomOut.push(this._atomNode(atom));
        if (atom.end < text.length) {
          atomOut = atomOut.concat(this._buildFormattedMasked(text.slice(atom.end)));
        }
        return atomOut;
      }

      if (!earliest) {
        return this._textWithLineBreaks(text);
      }

      var beforeText = text.slice(0, earliest.index);
      var afterText = text.slice(earliest.index + earliest[0].length);
      var innerText = earliest[1];

      var wrapper;
      if (earliestPattern.type === "link") {
        wrapper = document.createElement("a");
        wrapper.setAttribute("href", safeUrl(unmaskEscapes(earliest[2], false), "link") || "");
      } else {
        wrapper = this._createAutoFormatWrapper(earliestPattern);
      }
      var innerHost =
        earliestPattern.type === "boldItalic" ? wrapper.firstChild : wrapper;
      // A code span's text is not markdown: `` `**x**` `` is those
      // characters, and a backslash in it is a backslash.
      var innerNodes =
        earliestPattern.delim === "`"
          ? [document.createTextNode(unmaskEscapes(innerText, true))]
          : this._buildFormattedMasked(innerText);
      for (var j = 0; j < innerNodes.length; j++) {
        innerHost.appendChild(innerNodes[j]);
      }

      var result = [];
      if (beforeText) {
        result = result.concat(this._buildFormattedMasked(beforeText));
      }
      result.push(wrapper);
      if (afterText) {
        result = result.concat(this._buildFormattedMasked(afterText));
      }
      return result;
    },

    // Convert a plain `<p>` to the matching `<h1>`–`<h6>` when its text
    // starts with 1–6 `#` chars followed by a space. The `# ` prefix is
    // consumed so the heading begins empty (or with whatever the user
    // typed after the space, if it was pasted as a chunk).
    _maybeAutoFormatHeading: function () {
      var sel = window.getSelection();
      if (!sel.rangeCount) return;
      var range = sel.getRangeAt(0);
      if (!range.collapsed) return;

      var block = this._getCurrentBlock();
      if (!block || !block.tagName) return;
      if (block.tagName.toLowerCase() !== "p") return;

      var text = block.textContent;
      // Trigger separator allows either a regular space or ` `
      // — Chrome auto-converts a trailing space in a `<p>` to `&nbsp;`,
      // which used to slip past a strict ` ` match.
      var m = text.match(/^(#{1,6})[  ]/);
      if (!m) return;

      var newTag = "h" + m[1].length;
      var prefixLen = m[0].length;

      this._syntaxMutating = true;
      try {
        var heading = document.createElement(newTag);
        while (block.firstChild) {
          heading.appendChild(block.firstChild);
        }
        block.parentNode.replaceChild(heading, block);

        // Strip the `# ` prefix walking text descendants in document
        // order — covers cases where Chrome split the typed chars
        // across `<br>` placeholders or nested wrappers.
        this._trimLeadingTextChars(heading, prefixLen);

        // If the heading ended up empty (typical case: user typed `# `
        // into a fresh paragraph, which had only a placeholder `<br>`),
        // add a `<br>` so Chrome renders the empty heading with height.
        if (
          !heading.firstChild ||
          (heading.childNodes.length === 1 &&
            heading.firstChild.nodeType === Node.TEXT_NODE &&
            heading.firstChild.textContent === "")
        ) {
          heading.innerHTML = "<br>";
        }

        // Place cursor at the start of the heading. The user just typed
        // the trigger space, so they expect their next keystroke to land
        // at the heading's beginning rather than wherever the original
        // `# ` cursor offset would have mapped to.
        var caret = document.createRange();
        var firstText = this._firstTextDescendant(heading);
        if (firstText) {
          caret.setStart(firstText, 0);
        } else {
          caret.setStart(heading, 0);
        }
        caret.collapse(true);
        try {
          sel.removeAllRanges();
          sel.addRange(caret);
        } catch (_e) {
          /* range invalidated mid-frame — skip */
        }
      } finally {
        this._syntaxMutating = false;
      }
      // Reveal the `# ` markers right at conversion. Click-driven flow
      // takes over for subsequent shows/hides.
      this._updateHeadingDecoration();
    },

    // Toolbar HR insert. We build the DOM by hand instead of using
    // `document.execCommand("insertHorizontalRule")` because the latter
    // produces inconsistent structure across browsers (HR sometimes left
    // wrapped inside the original `<p>`, no trailing paragraph created,
    // stray `<br>` siblings) which then fails to round-trip through
    // `htmlToMarkdown` cleanly. This is the same shape `_maybeAutoFormatHr`
    // builds in hybrid mode, which we know serializes correctly.
    _insertHorizontalRule: function () {
      if (!this._visualEl) return;
      var sel = window.getSelection();
      if (!sel.rangeCount) return;

      var block = this._getCurrentBlock();
      if (!block || !block.parentNode) {
        block = this._visualEl.lastElementChild;
        if (!block) {
          block = document.createElement("p");
          block.innerHTML = "<br>";
          this._visualEl.appendChild(block);
        }
      }

      var parent = block.parentNode;
      var hr = document.createElement("hr");
      hr.setAttribute("data-leaf-seat", "");
      var trailing = document.createElement("p");
      trailing.innerHTML = "<br>";

      parent.insertBefore(hr, block.nextSibling);
      parent.insertBefore(trailing, hr.nextSibling);

      var caret = document.createRange();
      caret.setStart(trailing, 0);
      caret.collapse(true);
      try {
        sel.removeAllRanges();
        sel.addRange(caret);
      } catch (_e) {
        /* range invalidated mid-frame — skip */
      }
    },

    // `---` (3+ dashes) on its own line auto-formats to a real `<hr>`,
    // mirroring the toolbar's "Insert horizontal rule" button. A fresh
    // `<p>` is created right after the rule and the cursor is moved
    // there so the user can keep typing.
    _maybeAutoFormatHr: function () {
      if (this._syntaxMutating) return;
      var sel = window.getSelection();
      if (!sel.rangeCount) return;
      var range = sel.getRangeAt(0);
      if (!range.collapsed) return;

      var block = this._getCurrentBlock();
      if (!block || !block.tagName) return;
      if (block.tagName.toLowerCase() !== "p") return;
      // Skip the `<p data-leaf-hr-source>` placeholder — that paragraph
      // is in source-edit mode for an existing rule and shouldn't be
      // re-converted while the cursor is inside it.
      if (block.hasAttribute("data-leaf-hr-source")) return;

      var text = block.textContent.replace(/ /g, "");
      if (!/^-{3,}$/.test(text)) return;

      var parent = block.parentNode;
      if (!parent) return;

      this._syntaxMutating = true;
      try {
        var hr = document.createElement("hr");
        hr.setAttribute("data-leaf-seat", "");
        var nextP = document.createElement("p");
        nextP.innerHTML = "<br>";
        parent.insertBefore(hr, block);
        parent.insertBefore(nextP, block);
        parent.removeChild(block);

        var caret = document.createRange();
        caret.setStart(nextP, 0);
        caret.collapse(true);
        try {
          sel.removeAllRanges();
          sel.addRange(caret);
        } catch (_e) {
          /* range invalidated mid-frame — skip */
        }
      } finally {
        this._syntaxMutating = false;
      }
    },

    // Typing `- ` / `* ` / `+ ` at the start of an empty (or just-started)
    // paragraph swaps the `<p>` for a `<ul><li>…</li></ul>`; `1. ` / `5. ` /
    // etc. swap to `<ol><li>…</li></ol>`. Mirrors the heading auto-format
    // path: trigger on the space, strip the marker prefix, drop the cursor
    // at the start of the new `<li>`. Consecutive list paragraphs get
    // merged into a single list rather than producing one list per item.
    _maybeAutoFormatList: function () {
      if (this._syntaxMutating) return;
      var sel = window.getSelection();
      if (!sel.rangeCount) return;
      var range = sel.getRangeAt(0);
      if (!range.collapsed) return;

      var block = this._getCurrentBlock();
      if (!block || !block.tagName) return;
      if (block.tagName.toLowerCase() !== "p") return;
      if (block.hasAttribute("data-leaf-hr-source")) return;

      // Chrome auto-converts a typed trailing space inside a `<p>` to NBSP,
      // so normalize before regex-matching the marker.
      var text = block.textContent.replace(/\u00a0/g, " ");
      var um = text.match(/^([-*+]) /);
      var om = !um && text.match(/^(\d+)\. /);
      if (!um && !om) return;

      var listTag = um ? "ul" : "ol";
      var prefixLen = um ? 2 : om[1].length + 2;
      var startNum = om ? parseInt(om[1], 10) : 1;

      var parent = block.parentNode;
      if (!parent) return;

      this._syntaxMutating = true;
      try {
        var li = document.createElement("li");
        while (block.firstChild) li.appendChild(block.firstChild);
        this._trimLeadingTextChars(li, prefixLen);

        // Re-form a task checkbox when the un-prefixed item starts with a
        // `[ ] ` / `[x] ` marker, so re-typing `- ` in front of a broken-out
        // `[ ] foo` rebuilds the real checkbox flat in the list immediately
        // — instead of leaving literal brackets that only become a checkbox
        // on a later source-mode enter/leave cycle (which read as a stray,
        // mis-indented item in the meantime).
        var afFirst = this._firstTextDescendant(li);
        if (afFirst) {
          var afTask = afFirst.textContent
            .replace(/\u00a0/g, " ")
            .match(/^\[([ xX]?)\] /);
          if (afTask) {
            li.classList.add("leaf-task");
            li.setAttribute(
              "data-checked",
              afTask[1] === "x" || afTask[1] === "X" ? "true" : "false"
            );
            afFirst.textContent = afFirst.textContent.slice(afTask[0].length);
            var afBox = document.createElement("span");
            afBox.className = "leaf-task-box";
            afBox.setAttribute("contenteditable", "false");
            li.insertBefore(afBox, li.firstChild);
          }
        }

        if (
          !li.firstChild ||
          (li.childNodes.length === 1 &&
            li.firstChild.nodeType === Node.TEXT_NODE &&
            li.firstChild.textContent === "")
        ) {
          li.innerHTML = "<br>";
        }

        var prev = block.previousElementSibling;
        var list;
        var appending = false;
        if (
          prev &&
          prev.tagName &&
          prev.tagName.toLowerCase() === listTag
        ) {
          list = prev;
          appending = true;
        } else {
          list = document.createElement(listTag);
          if (om && startNum !== 1) {
            list.setAttribute("start", String(startNum));
          }
        }
        list.appendChild(li);
        if (!appending) parent.insertBefore(list, block);
        parent.removeChild(block);

        // The just-removed `<p>` was the active source block; the new
        // `<li>` is rendered (not source-mode), so clear the reference
        // so subsequent input/keydown handlers don't operate on a
        // detached node.
        if (this._sourceBlock === block) {
          this._sourceBlock = null;
          this._lastSourceStateKey = null;
          this._activeMatchKey = null;
        }

        var caret = document.createRange();
        var firstText = this._firstTextDescendant(li);
        if (firstText) {
          caret.setStart(firstText, 0);
        } else {
          caret.setStart(li, 0);
        }
        caret.collapse(true);
        try {
          sel.removeAllRanges();
          sel.addRange(caret);
        } catch (_e) {
          /* range invalidated mid-frame — skip */
        }
      } finally {
        this._syntaxMutating = false;
      }

      // Hybrid mode: go STRAIGHT into source mode on the new item so the
      // user sees a single `<p>- ` → `<li>- ` transition with the caret
      // landing right after the revealed marker. Without this, the item
      // would render as a bare bullet first and `_updateSourceBlock`
      // would re-enter source mode on the next tick — two competing caret
      // placements that drifted the cursor one char right per transform.
      // (The caret was set to the item's start just above, so
      // `_enterSourceMode` traces from the right position.)
      if (this._mode === "hybrid" && li.isConnected) {
        var enteredLi = this._enterSourceMode(li);
        if (enteredLi) {
          this._sourceBlock = enteredLi;
          // The cascade of replaceChild()s during auto-format + source-mode
          // entry can drop the selection (the caret appears to lose focus).
          // Re-focus the editor and force the caret to the END of the new
          // item so the user can start typing immediately.
          try {
            if (
              this._visualEl &&
              document.activeElement !== this._visualEl
            ) {
              this._visualEl.focus();
            }
            var afEndRange = document.createRange();
            afEndRange.selectNodeContents(enteredLi);
            afEndRange.collapse(false);
            var afSel = window.getSelection();
            afSel.removeAllRanges();
            afSel.addRange(afEndRange);
          } catch (_afErr) {
            /* selection invalidated mid-frame — skip */
          }
        }
      }
    },

    // Typing `> ` at the start of a paragraph swaps the `<p>` for a
    // `<blockquote><p>…</p></blockquote>`. Mirrors `_maybeAutoFormatList`
    // — strip the marker prefix, drop the cursor at the start of the
    // new inner `<p>`. Consecutive blockquote paragraphs merge into a
    // single `<blockquote>` instead of producing one wrapper per line.
    _maybeAutoFormatBlockquote: function () {
      if (this._syntaxMutating) return;
      var sel = window.getSelection();
      if (!sel.rangeCount) return;
      var range = sel.getRangeAt(0);
      if (!range.collapsed) return;

      var block = this._getCurrentBlock();
      if (!block || !block.tagName) return;
      if (block.tagName.toLowerCase() !== "p") return;
      if (block.hasAttribute("data-leaf-hr-source")) return;
      // Don't recurse: skip if the `<p>` is already inside a blockquote.
      if (
        block.parentNode &&
        block.parentNode.tagName &&
        block.parentNode.tagName.toLowerCase() === "blockquote"
      ) {
        return;
      }

      var text = block.textContent.replace(/\u00a0/g, " ");
      var bm = text.match(/^> /);
      if (!bm) return;

      var parent = block.parentNode;
      if (!parent) return;

      this._syntaxMutating = true;
      try {
        var inner = document.createElement("p");
        while (block.firstChild) inner.appendChild(block.firstChild);
        this._trimLeadingTextChars(inner, 2);
        if (
          !inner.firstChild ||
          (inner.childNodes.length === 1 &&
            inner.firstChild.nodeType === Node.TEXT_NODE &&
            inner.firstChild.textContent === "")
        ) {
          inner.innerHTML = "<br>";
        }

        // Unlike lists, blockquotes are multi-line by default (Enter
        // inside an existing `<blockquote>` adds a new `<p>` to the
        // same quote), so we always create a fresh `<blockquote>` for
        // a typed `> ` — merging into the previous quote would undo
        // an explicit "Enter-on-empty-line exits" the user just did.
        var quote = document.createElement("blockquote");
        quote.appendChild(inner);
        parent.insertBefore(quote, block);
        parent.removeChild(block);

        if (this._sourceBlock === block) {
          this._sourceBlock = null;
          this._lastSourceStateKey = null;
          this._activeMatchKey = null;
        }

        var caret = document.createRange();
        var firstText = this._firstTextDescendant(inner);
        if (firstText) {
          caret.setStart(firstText, 0);
        } else {
          caret.setStart(inner, 0);
        }
        caret.collapse(true);
        try {
          sel.removeAllRanges();
          sel.addRange(caret);
        } catch (_e) {
          /* range invalidated mid-frame — skip */
        }
      } finally {
        this._syntaxMutating = false;
      }
    },

    // Detect an Arrow Down/Up keystroke about to cross an `<hr>`
    // boundary. If the next/previous block sibling is an `<hr>`, swap
    // it to source-edit mode and place the cursor inside; the
    // selectionchange listener swaps it back when the cursor leaves.
    _maybeArrowIntoHr: function (key) {
      var sel = window.getSelection();
      if (!sel.rangeCount) return false;
      var range = sel.getRangeAt(0);
      if (!range.collapsed) return false;
      var block = this._getCurrentBlock();
      if (!block || !block.parentNode) return false;

      if (key === "ArrowDown") {
        var next = block.nextElementSibling;
        if (!next || !next.tagName || next.tagName.toLowerCase() !== "hr") {
          return false;
        }
        if (!this._isCursorOnLastLineOfBlock(range, block)) return false;
        this._showHrSource(next);
        return true;
      }
      if (key === "ArrowUp") {
        var prev = block.previousElementSibling;
        if (!prev || !prev.tagName || prev.tagName.toLowerCase() !== "hr") {
          return false;
        }
        if (!this._isCursorOnFirstLineOfBlock(range, block)) return false;
        this._showHrSource(prev);
        return true;
      }
      return false;
    },

    // Rect-based "cursor is on the first/last visual line of this block"
    // checks. We can't use `Range.compareBoundaryPoints` against a
    // `selectNodeContents`-collapsed range because (block, 0) and (firstChild,
    // 0) aren't considered equal even though they're at the same visual spot,
    // and trailing `<br>` fillers throw the end-side comparison off too.
    // Comparing client rects sidesteps both problems and naturally handles
    // multi-line wrapping.
    _isCursorOnFirstLineOfBlock: function (range, block) {
      // Structural fast path: cursor at character-offset 0 of the
      // block is always on the first line. Catches the `<p><br></p>`
      // filler case where the collapsed range returns a zero rect.
      if (this._cursorTextOffsetInBlock(range, block) === 0) return true;
      // Single-line block fast path: if the block is no taller than
      // roughly one line, every cursor position is on its only line.
      // Saves us from rect-math fragility in the most common case
      // (a heading or short paragraph next to an HR).
      var lineHeight =
        parseFloat(getComputedStyle(block).lineHeight) || 20;
      if (block.getBoundingClientRect().height < lineHeight * 1.6) {
        return true;
      }
      var caretRect = this._caretRect(range);
      if (!caretRect) return false;
      var blockRect = block.getBoundingClientRect();
      return caretRect.top - blockRect.top < lineHeight * 0.6;
    },

    _isCursorOnLastLineOfBlock: function (range, block) {
      // Symmetric to `_isCursorOnFirstLineOfBlock`: cursor-at-end and
      // single-line-block fast paths first, rect math as the multi-
      // line fallback.
      var totalText = (block.textContent || "").length;
      if (this._cursorTextOffsetInBlock(range, block) === totalText) {
        return true;
      }
      var lineHeight =
        parseFloat(getComputedStyle(block).lineHeight) || 20;
      if (block.getBoundingClientRect().height < lineHeight * 1.6) {
        return true;
      }
      var caretRect = this._caretRect(range);
      if (!caretRect) return false;
      var blockRect = block.getBoundingClientRect();
      return blockRect.bottom - caretRect.bottom < lineHeight * 0.6;
    },

    // Count text characters between the start of `block` and the
    // collapsed `range`'s start position. Element-offset cursors map
    // to the position right before the indexed child. Returns -1 if
    // the range start isn't inside `block`.
    _cursorTextOffsetInBlock: function (range, block) {
      if (!block.contains(range.startContainer) && range.startContainer !== block) {
        return -1;
      }
      var offset = 0;
      var target = range.startContainer;
      var targetOffset = range.startOffset;
      var found = false;
      function walk(node) {
        if (found) return;
        if (node.nodeType === Node.TEXT_NODE) {
          if (node === target) {
            offset += targetOffset;
            found = true;
          } else {
            offset += node.textContent.length;
          }
          return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        var children = node.childNodes;
        for (var i = 0; i < children.length; i++) {
          if (node === target && targetOffset === i) {
            found = true;
            return;
          }
          walk(children[i]);
          if (found) return;
        }
        if (node === target && targetOffset === children.length) {
          found = true;
        }
      }
      walk(block);
      return found ? offset : -1;
    },

    // A collapsed range often returns a zero-sized rect — especially in
    // `<p><br></p>` or right next to a `<br>`. Fall back to inserting a
    // temporary zero-width-space span, measuring it, and removing it. The
    // `_syntaxMutating` flag is asserted around the mutation so the input
    // pipeline can't re-enter while we're probing.
    _caretRect: function (range) {
      var rect = range.getBoundingClientRect();
      if (rect && (rect.top || rect.bottom || rect.left || rect.right)) {
        return rect;
      }
      var marker = document.createElement("span");
      marker.appendChild(document.createTextNode("​"));
      var probe = range.cloneRange();
      var prevMutating = this._syntaxMutating;
      this._syntaxMutating = true;
      try {
        probe.insertNode(marker);
        rect = marker.getBoundingClientRect();
      } catch (_e) {
        rect = null;
      } finally {
        if (marker.parentNode) marker.parentNode.removeChild(marker);
        var sel = window.getSelection();
        try {
          sel.removeAllRanges();
          sel.addRange(range);
        } catch (_e) {
          /* selection invalidated — best effort only */
        }
        this._syntaxMutating = prevMutating;
      }
      return rect;
    },

    // Mobile soft-keyboard helper: scroll the editor (and the page,
    // if needed) so the caret sits above the on-screen keyboard. Uses
    // the cheap `range.getBoundingClientRect()` first; falls back to
    // the temp-marker `_caretRect` if the range itself reports zero.
    // Called from the `visualViewport.resize` handler in `mounted()`.
    _scrollCaretIntoView: function () {
      if (!this._visualEl) return;
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      var range = sel.getRangeAt(0);
      if (!this._visualEl.contains(range.startContainer)) return;
      var rect = this._caretRect(range);
      if (!rect) return;
      var vv = window.visualViewport;
      var viewBottom = vv ? vv.height + vv.offsetTop : window.innerHeight;
      var viewTop = vv ? vv.offsetTop : 0;
      // Margin so the caret isn't flush against the keyboard / top.
      var margin = 32;
      if (rect.bottom > viewBottom - margin) {
        // Caret hidden by (or near) the keyboard — scroll up.
        var delta = rect.bottom - (viewBottom - margin);
        // Scroll the editor's own scrollable parent first (the body
        // wrapper has `overflow: auto`); if that doesn't cover the
        // delta, scroll the page too.
        this._visualEl.scrollBy({ top: delta, behavior: "smooth" });
        window.scrollBy({ top: delta, behavior: "smooth" });
      } else if (rect.top < viewTop + margin) {
        var deltaUp = viewTop + margin - rect.top;
        this._visualEl.scrollBy({ top: -deltaUp, behavior: "smooth" });
        window.scrollBy({ top: -deltaUp, behavior: "smooth" });
      }
    },

    // Returns the `<hr>` at the mousedown coordinates if any. Checks
    // `e.target` first, then falls back to the topmost few elements via
    // `elementsFromPoint` so a near-miss on the thin rule line still
    // counts. Without this, a tiny HR is essentially unclickable.
    _hrAtClick: function (e) {
      if (e.target && e.target.tagName && e.target.tagName.toLowerCase() === "hr") {
        return e.target;
      }
      if (
        typeof document.elementsFromPoint === "function" &&
        typeof e.clientX === "number" &&
        typeof e.clientY === "number"
      ) {
        var stack = document.elementsFromPoint(e.clientX, e.clientY);
        for (var i = 0; i < stack.length && i < 6; i++) {
          if (stack[i].tagName && stack[i].tagName.toLowerCase() === "hr") {
            return stack[i];
          }
        }
      }
      return null;
    },

    // Replace a rendered `<hr>` with a `<p data-leaf-hr-source>---</p>`
    // and put the cursor inside, so the user can edit (or delete) the
    // rule. The selectionchange listener calls `_maybeRestoreHrFromSource`
    // when the cursor leaves to swap the placeholder back to an `<hr>`.
    _showHrSource: function (hr) {
      if (this._syntaxMutating) return;
      this._syntaxMutating = true;
      try {
        var p = document.createElement("p");
        p.setAttribute("data-leaf-hr-source", "");
        p.textContent = "---";
        hr.parentNode.replaceChild(p, hr);

        var sel = window.getSelection();
        var caret = document.createRange();
        if (p.firstChild && p.firstChild.nodeType === Node.TEXT_NODE) {
          caret.setStart(p.firstChild, p.firstChild.textContent.length);
        } else {
          caret.setStart(p, 0);
        }
        caret.collapse(true);
        try {
          sel.removeAllRanges();
          sel.addRange(caret);
        } catch (_e) {
          /* range invalidated mid-frame — skip */
        }
      } finally {
        this._syntaxMutating = false;
      }
    },

    _maybeRestoreHrFromSource: function () {
      if (!this._visualEl) return;
      var sources = this._visualEl.querySelectorAll(
        "p[data-leaf-hr-source]",
      );
      if (!sources.length) return;
      var sel = window.getSelection();
      var anchor = sel.rangeCount > 0 ? sel.anchorNode : null;
      for (var i = 0; i < sources.length; i++) {
        var p = sources[i];
        // Cursor still inside this source paragraph? Leave it alone.
        if (anchor && p.contains(anchor)) continue;
        // Otherwise either swap back to a real `<hr>` (still valid HR
        // syntax) or just drop the marker attribute (user edited the
        // dashes into something else).
        var text = p.textContent.replace(/ /g, "");
        this._syntaxMutating = true;
        try {
          if (/^-{3,}$/.test(text)) {
            var hr = document.createElement("hr");
            p.parentNode.replaceChild(hr, p);
          } else {
            p.removeAttribute("data-leaf-hr-source");
          }
        } finally {
          this._syntaxMutating = false;
        }
      }
    },

    _trimLeadingTextChars: function (root, count) {
      while (count > 0) {
        var first = this._firstTextDescendant(root);
        if (!first) return;
        var len = first.textContent.length;
        if (len === 0) {
          if (first.parentNode) first.parentNode.removeChild(first);
          continue;
        }
        if (len <= count) {
          count -= len;
          if (first.parentNode) first.parentNode.removeChild(first);
        } else {
          first.textContent = first.textContent.slice(count);
          return;
        }
      }
    },

    // Remove whitespace-only text nodes that sit between the block
    // children of structural containers (the editor root, `<ul>`/`<ol>`,
    // table groups, blockquotes). Server-rendered markdown→HTML is
    // pretty-printed, so these stray nodes appear between every `<li>`,
    // `<tr>`, etc. In a contenteditable they're a cursor trap: a click
    // near a list item can land the caret in a text node that's a direct
    // child of the `<ul>`, so `_getCurrentBlock` resolves to the `<ul>`
    // (not an `<li>`) and Enter/Backspace can't act on the item — the
    // bullet looks permanently stuck. These nodes carry no meaning inside
    // these containers (only element children are valid there), so
    // dropping them is safe and leaves the markdown unchanged.
    // Everything that has to be done to html the host rendered, in one place.
    //
    // It used to be a list of calls repeated at each of the three points where
    // rendered html arrives, and one of them was missing a step. That is not a
    // small bug: a session that loaded the page counted the newline after a
    // <br /> while a session that received the same document had it stripped,
    // so the two disagreed about how many characters the text had and every
    // caret and every edit after that point was one place out.
    _normalizeRenderedHtml: function (el) {
      if (!el) return;

      this._stripInterBlockWhitespace(el);
      this._stripBreakWhitespace(el);
      this._unwrapLooseListItems(el);
    },

    // MDEx pretty-prints a newline after every <br />. It is punctuation of
    // the markup, not of the text: left in place it reads as a second line
    // break here while the editor that sent it has only one, and the two stop
    // agreeing about where every later character is.
    _stripBreakWhitespace: function (root) {
      if (!root || !root.querySelectorAll) return;

      var breaks = root.querySelectorAll("br");

      for (var i = 0; i < breaks.length; i++) {
        var next = breaks[i].nextSibling;
        if (!next || next.nodeType !== 3) continue;

        next.nodeValue = next.nodeValue.replace(/^\n/, "");
        if (next.nodeValue === "") next.parentNode.removeChild(next);
      }
    },

    _stripInterBlockWhitespace: function (root) {
      if (!root) return;
      var containers = [root];
      var nested = root.querySelectorAll(
        "ul, ol, menu, table, thead, tbody, tfoot, tr, blockquote"
      );
      for (var i = 0; i < nested.length; i++) containers.push(nested[i]);
      for (var c = 0; c < containers.length; c++) {
        var parent = containers[c];
        var child = parent.firstChild;
        while (child) {
          var next = child.nextSibling;
          if (
            child.nodeType === Node.TEXT_NODE &&
            !/\S/.test(child.textContent)
          ) {
            parent.removeChild(child);
          }
          child = next;
        }
      }
    },

    // Drop the source-block tracking when `block` is being removed from the
    // document.
    //
    // `_sourceBlock` is a live node reference. Detaching the node it points at
    // without clearing it leaves the editor believing it is still editing a
    // block that is no longer in the document — and the stale
    // `_lastSourceStateKey` / `_activeMatchKey` alongside it make the next
    // refresh of a genuinely different block compare against the dead one's
    // state. Every other path that removes a source block does this; the
    // Backspace merge did not, which is why list handling went wrong only
    // AFTER deleting an empty row.
    _forgetSourceBlock: function (block) {
      if (!block || this._sourceBlock !== block) return;

      this._sourceBlock = null;
      this._lastSourceStateKey = null;
      this._activeMatchKey = null;
    },

    // Typing an opening bracket or quote with text selected wraps the
    // selection instead of replacing it: select `hello`, press `(`, get
    // `(hello)` with `hello` still selected.
    //
    // Only openers. A closing character is left alone so it can still be typed
    // literally, and so pressing `)` after a wrap does not nest again.
    // `*` and `_` are symmetric like the quotes, and wrap into markdown
    // emphasis: `*hello*` reads as italic once serialized, `**hello**` as bold
    // if the wrap is repeated. Included because reaching for them around a
    // selection is the same gesture as reaching for a bracket.
    _SURROUND_PAIRS: {
      "(": ")",
      "[": "]",
      "{": "}",
      '"': '"',
      "'": "'",
      "`": "`",
      "*": "*",
      _: "_"
    },

    // Returns true when the keystroke was consumed.
    _maybeSurroundSelection: function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      if (this._readonly) return false;

      var close = this._SURROUND_PAIRS[e.key];
      if (!close) return false;

      var sel = window.getSelection();
      if (!sel || !sel.rangeCount || sel.isCollapsed) return false;

      var range = sel.getRangeAt(0);
      if (!this._visualEl || !this._visualEl.contains(range.commonAncestorContainer)) {
        return false;
      }
      if (range.toString().length === 0) return false;

      e.preventDefault();
      this._historyCaptureNow("surround");

      // Insert the CLOSING character first: putting the opener in first would
      // shift every offset after it and invalidate the range's end.
      //
      // Inserting around the selection rather than replacing its text keeps
      // whatever it contains — bold runs, links, a whole nested structure —
      // which `execCommand("insertText")` would flatten to plain text.
      var closeNode = document.createTextNode(close);
      var closeAt = range.cloneRange();
      closeAt.collapse(false);
      closeAt.insertNode(closeNode);

      var openNode = document.createTextNode(e.key);
      var openAt = range.cloneRange();
      openAt.collapse(true);
      openAt.insertNode(openNode);

      // Leave the original text selected between the two, so the wrap can be
      // repeated — `(`, `[`, `"` in sequence nests as the user expects.
      try {
        var kept = document.createRange();
        kept.setStartAfter(openNode);
        kept.setEndBefore(closeNode);
        sel.removeAllRanges();
        sel.addRange(kept);
      } catch (_e) {
        /* content shifted — leave the caret where the browser put it */
      }

      this._visualEl.dispatchEvent(new Event("input", { bubbles: true }));
      this._historyCapture("surround");
      return true;
    },

    // The textarea counterpart, for markdown and html modes. `markdownFormat`
    // already wraps a selection through `replaceRange`, which keeps the
    // browser's own undo stack intact.
    _maybeSurroundTextarea: function (e, textarea) {
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      if (this._readonly || !textarea) return false;

      var close = this._SURROUND_PAIRS[e.key];
      if (!close) return false;
      if (textarea.selectionStart === textarea.selectionEnd) return false;

      e.preventDefault();
      this._historyCaptureNow("surround");

      var gid = this._editorId.replace(/-/g, "_") + "_markdown";
      var fmt = window["markdownFormat_" + gid];

      if (fmt && textarea === this._getMarkdownTextarea()) {
        fmt(e.key, close);
      } else {
        var start = textarea.selectionStart;
        var end = textarea.selectionEnd;
        var value = textarea.value;

        textarea.value =
          value.slice(0, start) + e.key + value.slice(start, end) + close + value.slice(end);
        textarea.setSelectionRange(start + 1, end + 1);
        textarea.dispatchEvent(new Event("input", { bubbles: true }));
      }

      this._historyCapture("surround");
      return true;
    },

    // =====================================================================
    // Operation-shaped changes
    // =====================================================================
    //
    // Leaf's wire contract is a snapshot: `content_changed` carries the whole
    // markdown after a debounce. Two concurrent snapshots cannot be merged —
    // from a before and an after you cannot tell an insert from a delete from
    // a rewrite — which is the first thing that has to change for more than one
    // person to be in a document.
    //
    // So alongside the snapshot, emit what actually changed: one splice against
    // the last state we sent. The host applies it to whatever it keeps the
    // truth in (a `Y.Text` under `y_ex`, say). Leaf holds no CRDT and takes no
    // dependency for this; it just stops throwing away what it already knows.
    //
    // Entirely additive and opt-in. A host that only wants the markdown sees
    // exactly the traffic it always did.

    // The minimal single splice turning `before` into `after`: trim the common
    // prefix, then the common suffix, and whatever is left in the middle is the
    // edit. Typing, pasting, deleting a selection — all one splice. A change
    // touching two distant places collapses into one splice spanning both,
    // which is coarser but never wrong.
    //
    // Null when nothing changed, so an idle re-render emits nothing.
    _spliceBetween: function (before, after) {
      if (before === after) return null;

      before = before || "";
      after = after || "";

      var start = 0;
      var limit = Math.min(before.length, after.length);

      while (start < limit && before.charCodeAt(start) === after.charCodeAt(start)) {
        start++;
      }

      var endBefore = before.length;
      var endAfter = after.length;

      while (
        endBefore > start &&
        endAfter > start &&
        before.charCodeAt(endBefore - 1) === after.charCodeAt(endAfter - 1)
      ) {
        endBefore--;
        endAfter--;
      }

      // The scans compare code units, and two emoji can share their first
      // one: 😀 and 😁 differ only in the second. A boundary inside a
      // surrogate pair would send half a character, which JSON cannot carry
      // and the host refuses — so the start backs off to the pair's first
      // unit and the end moves past its second.
      if (
        start > 0 &&
        start < before.length &&
        isHighSurrogate(before.charCodeAt(start - 1))
      ) {
        start--;
      }
      if (endBefore < before.length && isLowSurrogate(before.charCodeAt(endBefore))) {
        endBefore++;
        endAfter++;
      }

      return {
        at: start,
        remove: endBefore - start,
        insert: after.slice(start, endAfter)
      };
    },

    // Diff against the last state SENT, not the last state seen. That is what
    // makes the debounce harmless: however many keystrokes it swallowed, the
    // splice still describes the whole distance from what the host last heard.
    // ===================================================================
    // Applying someone else's operation
    // ===================================================================
    //
    // The hard part is not the text — it is the caret. Replacing the content
    // puts the caret back at the top of the document, which in a shared editor
    // means every keystroke by anyone else yanks you out of your sentence.
    //
    // So the caret is measured before the swap, and put back afterwards at the
    // position the peer's edit moved it to.

    _applyRemoteOperation: function (payload) {
      if (!payload) return;

      var self = this;

      // Anything typed here in the last few milliseconds has not been sent yet
      // and so is not in the host's copy either. Send it first, so it is
      // counted among the edits this incoming one has to be rebased over —
      // otherwise it is invisible to that calculation and the incoming edit
      // lands one place off for every character of it.
      if (this._collabOperations && !this._applyingRemote && !payload.resync) {
        if (this._operationTimer) {
          clearTimeout(this._operationTimer);
          this._operationTimer = null;
        }
        this._emitOperation(this._currentMarkdown());
      }

      // A key struck in the instant after the previous remote edit (while
      // `_applyingRemote` is still set, so nothing above sent it) is on
      // this screen and not in the room yet. The check below would read
      // that as this editor being wrong and replace it with the room's
      // text, typed character and all.
      var unsentLocal = false;
      if (this._collabOperations && this._applyingRemote && !payload.resync &&
          typeof this._lastSentMarkdown === "string") {
        try { unsentLocal = this._currentMarkdown() !== this._lastSentMarkdown; } catch (_e) { unsentLocal = false; }
      }

      var rendered = payload.resync ? null : this._rebaseOverPending(payload.rendered);

      // Can this be written into the text as it stands, or does it need the
      // host's html? Asked before anything is changed, because the answer
      // decides whether our own unsent work is about to be thrown away.
      var placeable =
        !payload.resync &&
        rendered &&
        this._mode !== "markdown" &&
        this._mode !== "html" &&
        this._canFastPath(rendered);

      // Our own edits are still in the air, and this one needs the host's copy
      // — which does not contain them. Taking it would throw them away, so
      // wait until ours are acknowledged and settle it from the host then.
      if (!payload.resync && !placeable && this._pending && this._pending.length) {
        this._needsResync = true;
        this._armResyncFallback();
        if (typeof payload.revision === "number") this._collabRevision = payload.revision;
        return;
      }

      // Swapping content fires input events. Emitting an operation for a change
      // we did not make would send the peer's edit back to them as ours, and
      // recording it in the undo stack would let this user undo someone else's
      // typing.
      this._applyingRemote = true;
      this._historyRestoring = true;
      this._checkedMarkdown = null;

      // The newest version this editor knew of before this one arrived
      // (its own acknowledged edits included).
      var heardRevision = typeof this._collabRevision === "number" ? this._collabRevision : null;

      if (payload.resync) this._pending = [];
      if (typeof payload.revision === "number") this._collabRevision = payload.revision;

      // Only while a caret is being held (a dialog is open): see below.
      var heldBefore = null;
      if (this._heldCarets && this._heldCarets.length && this._visualEl &&
          this._mode !== "markdown" && this._mode !== "html") {
        try { heldBefore = this._visibleText(this._visualEl); } catch (_e) { heldBefore = null; }
      }

      try {
        var visual = null;
        var local = { content: payload.content, html: payload.html, rendered: rendered };

        if (this._mode === "markdown") {
          this._applyRemoteToTextarea(this._getMarkdownTextarea(), payload);
        } else if (this._mode !== "html") {
          if (placeable && this._applyRemoteFastPath(local, true)) {
            // The caret moved itself: replaceData adjusts live ranges, so this
            // user's selection is already where it should be.
            visual = rendered;
            // Written blind, so checked: with nothing of ours in flight this
            // editor must now hold what the room holds. If it does not, the
            // offset meant something else here than where it was typed, and
            // the host's html replaces the guess before it is ever painted.
            if (!unsentLocal && this._fastPathMissed(payload, heardRevision)) {
              visual = this._applyRemoteToVisual(payload);
              this._noteRenderDrift(payload, heardRevision);
            }
          } else {
            visual = this._applyRemoteToVisual(payload);
            this._noteRenderDrift(payload, heardRevision);
          }
        }

        // The peers' carets are offsets into the text that just changed. The
        // shift is already known — it is the same one this user's caret took —
        // so move them now rather than showing them in the wrong place until
        // their owners next touch the keyboard.
        // A caret held for an open dialog moves with the text as well. By
        // what actually changed on this screen, measured before and after:
        // the sender's own account of its edit can be a character out where
        // whitespace comes into or goes out of view (a space at the start
        // of a line that a letter typed before it makes visible), and this
        // is where something is about to be inserted.
        if (heldBefore !== null && this._visualEl) {
          var exact = this._spliceBetween(heldBefore, this._visibleText(this._visualEl));
          if (exact) {
            for (var h = 0; h < this._heldCarets.length; h++) {
              if (typeof this._heldCarets[h].offset === "number") {
                this._heldCarets[h].offset = this._shiftOffset(this._heldCarets[h].offset, exact);
              }
            }
          }
        }

        // Remembered, for carets the host reports later that were measured
        // before this edit (see `_rebasePeerCursors`).
        if (visual && !payload.resync) {
          if (!this._appliedOps) this._appliedOps = [];
          this._appliedOps.push({ revision: payload.revision, by: payload.by || null, seq: payload.seq, splice: visual });
          if (this._appliedOps.length > 64) this._appliedOps.shift();
        } else if (payload.resync) {
          this._appliedOps = [];
        }

        if (visual && this._peerCursors && this._peerCursors.length) {
          var shifted = [];
          for (var i = 0; i < this._peerCursors.length; i++) {
            var peer = this._peerCursors[i];
            // Already in it: the caret was reported after this edit and
            // reached us first.
            if (this._caretIncludes(peer, payload)) {
              shifted.push(peer);
              continue;
            }
            shifted.push(
              Object.assign({}, peer, {
                offset: this._shiftOffset(peer.offset || 0, visual),
                anchor:
                  typeof peer.anchor === "number"
                    ? this._shiftOffset(peer.anchor, visual)
                    : peer.anchor
              })
            );
          }
          this._peerCursors = shifted;
        }

        // Measure the next local splice from what we now actually hold. Not
        // from payload.content: the HTML round-trip can differ from it in
        // whitespace, and that difference would otherwise be re-sent as this
        // user's edit.
        this._lastSentMarkdown =
          typeof this._checkedMarkdown === "string" ? this._checkedMarkdown : this._currentMarkdown();
        this._checkedMarkdown = null;
        this._lastVisibleText =
          this._mode === "markdown" || this._mode === "html"
            ? this._lastSentMarkdown
            : this._visibleText(this._visualEl);
        this._syncFormInput(this._lastSentMarkdown);
        this._updateCounts();

        // Every character just moved; the carets are drawn at pixel positions.
        if (this._peerCursors && this._peerCursors.length) {
          this._renderPeerCursors(this._peerCursors);
        }
      } finally {
        // Cleared on a later tick, for the same reason _historyApply does it:
        // input events from replacing content arrive asynchronously.
        setTimeout(function () {
          self._applyingRemote = false;
          self._historyRestoring = false;
        }, 0);
      }
    },

    // Markdown mode is the easy case: the textarea's offsets are the same
    // markdown character offsets the operation is written in.
    _applyRemoteToTextarea: function (ta, payload) {
      if (!ta) return;

      var start = ta.selectionStart;
      var end = ta.selectionEnd;
      var focused = document.activeElement === ta;

      ta.value = payload.content || "";

      if (!focused) return;
      try {
        ta.setSelectionRange(
          this._shiftOffset(start, payload),
          this._shiftOffset(end, payload)
        );
      } catch (e) {
        /* detached or hidden — nothing to place */
      }
    },

    // Rendered text with hybrid mode's raw-markdown markers left out.
    //
    // In hybrid the block under the caret shows its own markdown — the "- " of
    // a list item, a heading's "#", the "**" around bold — in
    // leaf-source-marker spans. Server HTML never contains those, and which
    // block is showing them depends on where each person's caret is. So the
    // markers are in the DOM we compare against but not in the DOM we compare
    // to, and a straight textContent diff reports them as a deletion nobody
    // made, dragging the caret backwards through untouched text.
    //
    // Excluding them also gives every session the same coordinates for the
    // same document, which is what makes a peer's caret position meaningful
    // here rather than only in the editor it came from.
    // The document as a run of characters every session agrees on, built once
    // and reused by the three functions below.
    //
    // Line breaks between blocks are part of it, and they come from the
    // ELEMENTS rather than the text. Without a position of their own, the end
    // of one line and the start of the next are the same offset, and an edit
    // sent at that offset lands in whichever of the two the receiver happens
    // to resolve it to — which is how "a body" and "peach tree" became
    // "a bodych tree" in one tab and not the other. And they cannot be
    // inferred from text nodes, because an empty list item holds none at all:
    // a session that has put a placeholder in one would then see a line where
    // a session that has not sees nothing.
    _visibleSegments: function (root) {
      var scope = root || this._visualEl;
      if (!scope) return [];

      var walker = document.createTreeWalker(
        scope,
        NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
        null,
        false
      );

      var segments = [];
      var node;

      while ((node = walker.nextNode())) {
        if (node.nodeType === 1) {
          // An empty paragraph (Enter pressed on an empty line) is not in
          // the markdown — the serializer writes nothing for it — so it is
          // on the screen of the person who made it and nobody else's. As
          // a line of the shared text it moved every later offset by one
          // for that person only, and their next edit was written into the
          // wrong paragraph on every peer (Leaf #18).
          if (this._emptyParagraph(node)) continue;
          if (isHardBreak(node) || (segments.length > 0 && this._BLOCK_TAGS.test(node.tagName))) {
            segments.push({ node: null, text: "\n", raw: "\n", map: [0] });
          }
          continue;
        }

        if (this._inSourceMarker(node, scope)) continue;

        segments.push({ node: node, raw: node.nodeValue || "" });
      }

      this._markVisible(segments);

      // Whether a block opening is a break between two lines depends on there
      // being a line before it, and that is only known once it is settled which
      // characters count. An item holding nothing but a placeholder has no
      // line in it, and a session that has put one there must not read a break
      // where a session that has not reads none.
      var firstLine = segments.length;
      for (var f = 0; f < segments.length; f++) {
        if (segments[f].node && segments[f].text !== "") {
          firstLine = f;
          break;
        }
      }

      var kept = [];
      for (var k = 0; k < segments.length; k++) {
        // A break before the first line is not between two lines.
        if (k < firstLine && !segments[k].node) continue;
        kept.push(segments[k]);
      }

      return kept;
    },

    // A paragraph holding nothing the document would keep: no text beyond
    // spaces and placeholders, and no element other than line breaks.
    _emptyParagraph: function (el) {
      if (!el || (el.tagName !== "P" && el.tagName !== "DIV")) return false;
      if (el === this._visualEl) return false;
      for (var c = el.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) {
          if ((c.nodeValue || "").replace(/[\s\u00A0\u200B\uFEFF]/g, "") !== "") return false;
        } else if (c.nodeType === 1 && c.tagName !== "BR") {
          return false;
        }
      }
      return true;
    },

    // Decide which characters of each segment are part of the shared document,
    // and record where each one really sits so an offset can be turned back
    // into a DOM position.
    //
    // Two kinds are not part of it. Zero-width placeholders, which are
    // scaffolding for the caret. And whitespace at the end of a line, which
    // the editor shows — Leaf substitutes a non-breaking space so a trailing
    // space stays visible — but which markdown trims away. A character the
    // host never stores cannot be in the coordinates, or the session that
    // typed it counts one more character than every session that received the
    // document, and every later edit is placed one position out.
    _markVisible: function (segments) {
      var trailing = true;

      for (var i = segments.length - 1; i >= 0; i--) {
        var segment = segments[i];

        if (!segment.node) {
          trailing = true;
          continue;
        }

        var raw = segment.raw;
        var keep = [];

        for (var j = raw.length - 1; j >= 0; j--) {
          var ch = raw.charAt(j);

          if (ch === "\u200B" || ch === "\uFEFF") continue;

          // A newline character too: Shift+Enter in a line open as source
          // leaves "\n" at its end until something is typed after it. The
          // serializer trims it, so no other session has it (Leaf #23).
          if (trailing && (ch === " " || ch === "\u00A0" || ch === "\t" || ch === "\n" || ch === "\r")) continue;

          trailing = false;
          keep.push(j);
        }

        keep.reverse();
        segment.map = keep;
        segment.text = keep.map(function (index) {
          return raw.charAt(index);
        }).join("");
      }
    },

    // Tag-driven rather than computed: this runs against detached and
    // still-loading DOM, where getComputedStyle has nothing useful to say.
    _BLOCK_TAGS: /^(?:P|DIV|LI|H[1-6]|BLOCKQUOTE|PRE|TD|TH|FIGCAPTION|DT|DD|SECTION|ARTICLE|ASIDE|HEADER|FOOTER|MAIN|NAV|ADDRESS|FIELDSET|TABLE|CAPTION|HR)$/,

    _nextTextSegment: function (segments, from) {
      for (var i = from; i < segments.length; i++) {
        if (segments[i].node) return segments[i];
      }
      return null;
    },

    // True when every character of this node is part of the document, so real
    // offsets and shared offsets mean the same thing inside it.
    _fullyVisible: function (node) {
      var segments = this._visibleSegments();

      for (var i = 0; i < segments.length; i++) {
        if (segments[i].node === node) {
          return segments[i].map.length === (segments[i].raw || "").length;
        }
      }

      return false;
    },

    _visibleText: function (root) {
      var segments = this._visibleSegments(root);
      var out = "";

      for (var i = 0; i < segments.length; i++) out += segments[i].text;

      return out;
    },

    _inSourceMarker: function (node, root) {
      var el = node.parentNode;
      var stop = root || this._visualEl;

      while (el && el !== stop) {
        if (el.classList && el.classList.contains("leaf-source-marker")) return true;
        el = el.parentNode;
      }

      return false;
    },

    // A DOM position as an offset into _visibleText.
    _visibleOffset: function (container, offset) {
      if (!container || !this._visualEl) return 0;

      var boundary;
      try {
        boundary = document.createRange();
        boundary.setStart(this._visualEl, 0);
        boundary.setEnd(container, offset);
      } catch (e) {
        return 0;
      }

      var segments = this._visibleSegments();
      var count = 0;
      var pendingBreaks = 0;

      for (var i = 0; i < segments.length; i++) {
        var segment = segments[i];

        // A line break only counts once something after it does.
        if (!segment.node) {
          pendingBreaks += 1;
          continue;
        }

        var take;
        var reached = false;

        if (segment.node === container) {
          take = offset;
          reached = true;
        } else {
          try {
            if (boundary.comparePoint(segment.node, segment.raw.length) <= 0) {
              take = segment.raw.length;
            } else if (boundary.comparePoint(segment.node, 0) > 0) {
              break;
            } else {
              take = segment.raw.length;
            }
          } catch (e) {
            break;
          }
        }

        count += pendingBreaks;
        pendingBreaks = 0;

        // How many of this segment's visible characters lie before the caret.
        var seen = 0;
        for (var m = 0; m < segment.map.length; m++) {
          if (segment.map[m] < take) seen++;
        }
        count += seen;

        if (reached) break;
      }

      return count;
    },

    // Plain typing, applied straight into the text node it belongs to.
    //
    // The slow path replaces the whole document with server-rendered HTML,
    // which for a single character is a great deal of work to watch: the
    // source block closes, wiki links re-resolve, drag handles go stale, and
    // every caret on screen has to be recomputed. Editing the text node
    // instead leaves all of that alone, and the browser moves live ranges —
    // including this user's caret — as part of the mutation.
    //
    // Deliberately narrow. Anything that could be structure (a newline, an
    // edit spanning more than the one text node) falls through to the slow
    // path, where the server's HTML is the authority.
    // Whether an edit can be written straight into the text, asked separately
    // from doing it: the caller has to know before it changes anything,
    // because the alternative replaces the document with the host's copy and
    // that copy does not contain work of ours still in flight.
    _canFastPath: function (rendered) {
      if (!rendered || !this._visualEl) return false;
      if (this._mode === "markdown" || this._mode === "html") return false;

      var insert = rendered.insert || "";
      var remove = rendered.remove || 0;
      if (!insert && !remove) return false;
      // A newline is structure, and structure is the host's to describe.
      if (insert.indexOf("\n") !== -1) return false;
      // So is markdown's own punctuation. In hybrid mode a toolbar format
      // writes its markers into the author's line as text (`**two**`), and
      // for that moment they are "visible text" there. Written into a text
      // node here they would BE text: literal asterisks on this screen, and
      // `\*\*two\*\*` in this editor's markdown, stored for everyone the
      // next time it reconciled (Leaf #21). The host's html says what they
      // mean.
      if (this._SYNTAX_CHARS.test(insert)) return false;

      var point = this._visibleNodeAt(rendered.at || 0);
      if (!point || !point.node || point.node.nodeType !== 3) return false;
      // On a line break, belonging to neither line — including an empty line
      // with nothing to write into, such as a bullet just made with Enter.
      if (point.boundary) return false;
      if (this._inSourceMarker(point.node)) return false;

      // The whole edit has to sit inside this one text node. Past its end we
      // would be guessing about structure a character offset cannot describe.
      if (point.offset + remove > point.node.nodeValue.length) return false;

      // The same goes for the seam between two inline runs. The end of
      // `code` and the start of the text after it are one offset, and the
      // author knows which side the caret was on while this side does not:
      // text typed straight after an inline element was written inside it
      // (Leaf #22). Likewise text removed there may be the marker that made
      // the run what it is.
      if (this._atInlineSeam(point)) return false;
      if (remove && this._SYNTAX_CHARS.test(point.node.nodeValue.substr(point.offset, remove))) return false;

      // `remove` counts visible characters and replaceData counts real ones.
      // They part company wherever this node holds something the document does
      // not — a placeholder, or whitespace at the end of a line — so those are
      // left to the slow path rather than writing over the wrong span.
      return this._fullyVisible(point.node);
    },

    // Characters that are markdown syntax wherever they stand.
    _SYNTAX_CHARS: /[*_`~|\[\]<>\\#]/,

    // Whether a resolved point sits where two inline runs meet: at the end
    // of a text node that is inside an inline element, or whose next text in
    // the same block belongs to a different element; or at the very start of
    // one inside an inline element.
    _INLINE_TAGS: /^(?:CODE|STRONG|B|EM|I|A|DEL|S|STRIKE|U|MARK|SUP|SUB|KBD|SPAN)$/,

    _atInlineSeam: function (point) {
      var node = point.node;
      var parent = node.parentNode;
      if (!parent || parent.nodeType !== 1) return false;
      var inInline = this._INLINE_TAGS.test(parent.tagName);
      var atEnd = point.offset >= node.nodeValue.length;
      var atStart = point.offset === 0;
      if (!atEnd && !atStart) return false;
      if (inInline) return true;
      // Plain text: a seam only if the neighbour on that side is an inline
      // element with text of its own.
      var side = atEnd ? node.nextSibling : node.previousSibling;
      // Past empty text and hybrid's own markers (`- `, `**`): those are
      // not in the shared text, so they are not a neighbour in it.
      while (side && (
        (side.nodeType === 3 && (side.nodeValue || "").replace(/[\u200B\uFEFF]/g, "") === "") ||
        (side.nodeType === 1 && side.classList &&
          (side.classList.contains("leaf-source-marker") || side.hasAttribute("data-leaf-syntax-decoration")))
      )) {
        side = atEnd ? side.nextSibling : side.previousSibling;
      }
      return !!(side && side.nodeType === 1 && this._INLINE_TAGS.test(side.tagName) &&
        (side.textContent || "") !== "");
    },

    // Did an edit written straight into the text leave this editor holding
    // something other than the room's document? Only answerable with none
    // of our own edits unacknowledged (the room's text does not have those
    // yet), and only while a plain render of the room's text is known to
    // come back as that text — see `_noteRenderDrift`.
    _fastPathMissed: function (payload, heard) {
      if (!payload || typeof payload.content !== "string") return false;
      if (this._pending && this._pending.length) return false;
      if (this._renderDrift) return false;
      // …and only against a version newer than any this editor has heard
      // of. Our own edit can be acknowledged (as version 6) before a
      // peer's earlier one (version 5) is delivered; that payload's text
      // is the document before ours, and "differs from what we hold" is
      // then simply true. Taking its html would wipe our edit off our own
      // screen.
      if (!this._newerThan(payload, heard)) return false;
      var held;
      try { held = this._currentMarkdown(); } catch (_e) { return false; }
      // Kept for the caller, which needs the same text for its baseline:
      // serializing the document twice per remote keystroke adds up.
      this._checkedMarkdown = held;
      return this._sameText(held, payload.content) === false;
    },

    // After the host's html has been put in: does it serialize back to the
    // host's text? Usually yes. Where it does not (a form the serializer
    // normalizes), comparing the two says nothing about a later edit, and
    // re-rendering on every keystroke for it would be a loop.
    _newerThan: function (payload, heard) {
      if (typeof payload.revision !== "number") return false;
      return typeof heard !== "number" || payload.revision > heard;
    },

    _noteRenderDrift: function (payload, heard) {
      this._checkedMarkdown = null;
      if (!payload || typeof payload.content !== "string" || !payload.html) return;
      if (this._pending && this._pending.length) return;
      if (!this._newerThan(payload, heard)) return;
      var held;
      try { held = this._currentMarkdown(); } catch (_e) { return; }
      this._checkedMarkdown = held;
      this._renderDrift = this._sameText(held, payload.content) === false;
    },

    // Two markdown texts, compared without the whitespace a round trip
    // through html does not promise to keep.
    _sameText: function (a, b) {
      if (typeof a !== "string" || typeof b !== "string") return null;
      var norm = function (t) { return t.replace(/\s+/g, " ").trim(); };
      return norm(a) === norm(b);
    },

    // `checked`: the caller has just asked `_canFastPath` itself, with nothing
    // changed in between — asking again would walk the document twice.
    _applyRemoteFastPath: function (payload, checked) {
      var rendered = payload && payload.rendered;
      if (!checked && !this._canFastPath(rendered)) return false;

      var insert = rendered.insert || "";
      var remove = rendered.remove || 0;
      var point = this._visibleNodeAt(rendered.at || 0);

      try {
        point.node.replaceData(point.offset, remove, insert);
      } catch (e) {
        return false;
      }

      return true;
    },

    _applyRemoteToVisual: function (payload) {
      var el = this._visualEl;
      if (!el) return;

      var sel = window.getSelection();
      var hadCaret =
        sel && sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).startContainer);
      var caretStart = 0;
      var caretEnd = 0;

      if (hadCaret) {
        var range = sel.getRangeAt(0);
        caretStart = this._visibleOffset(range.startContainer, range.startOffset);
        caretEnd = this._visibleOffset(range.endContainer, range.endOffset);
      }

      var before = this._visibleText(el);

      el.innerHTML = payload.html || "<p><br></p>";
      // Same cleanup leaf-set-html does — server HTML arrives pretty-printed,
      // and the stray whitespace nodes break caret placement in lists.
      this._normalizeRenderedHtml(el);
      this._ensureListItemPlaceholders(el);
      this._resolveWikiLinks();
      this._sourceBlock = null;
      this._dragHandleBlock = null;

      // The operation is in markdown offsets, but the caret lives in rendered
      // text, and the two differ by every marker markdown does not render —
      // `#`, `- `, the brackets around a link. Rather than map between the two
      // coordinate systems, derive the shift from what actually changed on
      // screen.
      var visual = this._spliceBetween(before, this._visibleText(el));

      if (hadCaret) {
        this._restoreVisualCaret(
          this._shiftOffset(caretStart, visual),
          this._shiftOffset(caretEnd, visual)
        );
      }

      return visual;
    },

    // Where a position lands after a splice is applied in front of it.
    _shiftOffset: function (offset, splice) {
      if (!splice) return offset;

      var at = splice.at || 0;
      var remove = splice.remove || 0;
      var insert = (splice.insert || "").length;

      // Edited after us: we do not move.
      if (offset <= at) return offset;
      // Edited entirely before us: we slide by the net change.
      if (offset >= at + remove) return offset + insert - remove;
      // We were sitting inside text the peer replaced. The end of what they
      // wrote is the only position that still means anything.
      return at + insert;
    },

    // `start` and `end` are offsets into the visible text — what
    // `_visibleOffset` measured — so they are turned back into positions by
    // the same bookkeeping (one break per block boundary, placeholders and
    // trailing whitespace not counted). The history index counts text nodes
    // only, and restoring through it drifted a character per preceding block.
    _restoreVisualCaret: function (start, end) {
      var startPoint = this._visibleNodeAt(start) || this._historyNodeAt(start);
      var endPoint =
        end === start ? startPoint : this._visibleNodeAt(end) || this._historyNodeAt(end);
      if (!startPoint) return;

      try {
        var range = document.createRange();
        range.setStart(startPoint.node, startPoint.offset);
        range.setEnd((endPoint || startPoint).node, (endPoint || startPoint).offset);

        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      } catch (e) {
        /* content shifted under us — leave the caret where the browser put it */
      }
    },

    // Coalesces a burst of keystrokes without ever holding one back: the timer
    // is left alone once set rather than pushed forward on each change, so a
    // continuous typist emits steadily instead of emitting nothing until they
    // stop.
    _scheduleOperation: function () {
      if (!this._collabOperations || this._applyingRemote) return;
      if (this._operationTimer) return;

      var self = this;
      this._operationTimer = setTimeout(function () {
        self._operationTimer = null;
        self._emitOperation(self._currentMarkdown());
      }, this._collabIntervalMs);
    },

    // The current edit in marker-free rendered coordinates, or null when that
    // cannot be established. Tracked separately from the markdown baseline
    // because the two do not move in step: "**" appearing in the markdown is
    // no change on screen at all.
    _renderedSplice: function (markdown) {
      var current =
        this._mode === "markdown" || this._mode === "html"
          ? markdown
          : this._visibleText(this._visualEl);

      var previous = this._lastVisibleText;
      this._lastVisibleText = current;

      if (typeof previous !== "string") return null;
      return this._spliceBetween(previous, current);
    },

    // What `op` means once `applied` has happened. The same rule the host uses
    // — the two have to agree or an edit ends up in a different place in each
    // session.
    // FNV-1a, 32-bit. Cheap, and the host computes it the same way, so two
    // sessions holding the same text produce the same eight characters and a
    // disagreement is visible without shipping the document anywhere.
    _digest: function (text) {
      var hash = 0x811c9dc5;

      for (var i = 0; i < text.length; i++) {
        hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
      }

      return ("0000000" + hash.toString(16)).slice(-8);
    },

    // What this session believes it is holding, for the host's log.
    _debugState: function () {
      var markdown = this._currentMarkdown();
      var visible =
        this._mode === "markdown" || this._mode === "html"
          ? markdown
          : this._visibleText(this._visualEl);

      var caret = null;
      var sel = window.getSelection();

      if (
        sel &&
        sel.rangeCount &&
        this._visualEl &&
        this._visualEl.contains(sel.getRangeAt(0).startContainer)
      ) {
        var range = sel.getRangeAt(0);
        caret = this._visibleOffset(range.startContainer, range.startOffset);
      }

      return {
        digest: this._digest(markdown),
        length: markdown.length,
        // The coordinates, fingerprinted separately. Two sessions can hold the
        // same document and still disagree about how many characters are in
        // it — which is the disagreement that misplaces a caret, and it is
        // invisible to a comparison of the documents alone.
        visible_digest: this._digest(visible),
        visible_length: visible.length,
        caret: caret,
        pending: this._pending ? this._pending.length : 0,
        revision: typeof this._collabRevision === "number" ? this._collabRevision : null
      };
    },

    _rebaseSplice: function (op, applied) {
      var appliedEnd = applied.at + applied.remove;
      var shift = (applied.insert || "").length - applied.remove;
      var opEnd = op.at + op.remove;

      if (appliedEnd <= op.at) {
        return { at: op.at + shift, remove: op.remove, insert: op.insert };
      }

      if (opEnd <= applied.at) return op;

      var before = Math.max(applied.at - op.at, 0);
      var rest = Math.max(opEnd - appliedEnd, 0);

      return {
        at: Math.min(op.at, applied.at),
        remove: before + rest,
        insert: op.insert
      };
    },

    // An incoming edit, expressed against this session's document rather than
    // the one the sender was looking at.
    _rebaseOverPending: function (rendered) {
      if (!rendered || !this._pending || !this._pending.length) return rendered;

      var carried = rendered;

      for (var i = 0; i < this._pending.length; i++) {
        var mine = this._pending[i].rendered;
        // One of our own edits has no rendered form, so there is nothing to
        // rebase over and no honest answer. The caller falls back.
        if (!mine) return null;
        carried = this._rebaseSplice(carried, mine);
      }

      return carried;
    },

    _forgetPendingThrough: function (seq) {
      if (!this._pending || typeof seq !== "number") return;

      var kept = [];
      for (var i = 0; i < this._pending.length; i++) {
        if (this._pending[i].seq > seq) kept.push(this._pending[i]);
      }
      this._pending = kept;

      // Whatever we could not apply while our own edits were in the air can be
      // settled now, from the host's copy.
      if (!this._pending.length && this._needsResync) {
        this._requestResync();
      }
    },

    _requestResync: function () {
      this._needsResync = false;
      if (this._resyncFallbackTimer) {
        clearTimeout(this._resyncFallbackTimer);
        this._resyncFallbackTimer = null;
      }
      this.pushEventTo(this.el, "resync", { editor_id: this._editorId });
    },

    // The acknowledgement that drains the pending list is the normal way out
    // of a deferred resync. A host that never acknowledges would leave every
    // later edit from a peer dropped on the floor, so after a while the
    // host's copy is asked for regardless.
    _armResyncFallback: function () {
      if (this._resyncFallbackTimer) return;
      var self = this;
      this._resyncFallbackTimer = setTimeout(function () {
        self._resyncFallbackTimer = null;
        if (self._needsResync) self._requestResync();
      }, this._resyncFallbackMs || 2000);
    },

    // What the next operation is measured from: the document as this
    // editor holds it now, and the same in visible text. Set when live
    // editing starts (mount, or the host turning operations on), from the
    // surface after its own normalization.
    //
    // It used to be set by the first operation instead — which made the
    // first edit after a page load the baseline: never sent, and the next
    // operation then described a document one edit longer than the room's.
    // The room refused it and adopted that editor's whole text, replacing
    // everyone's document (and any edit a peer made in the same moment) the
    // first time anyone typed after loading (Leaf #20).
    _collabBaseline: function (force) {
      if (!this._collabOperations) return;
      if (!force && typeof this._lastSentMarkdown === "string") return;
      var markdown;
      try { markdown = this._currentMarkdown(); } catch (_e) { return; }
      if (typeof markdown !== "string") return;
      this._lastSentMarkdown = markdown;
      this._lastVisibleText =
        this._mode === "markdown" || this._mode === "html"
          ? markdown
          : this._visualEl ? this._visibleText(this._visualEl) : null;
    },

    _emitOperation: function (markdown) {
      if (!this._collabOperations || this._applyingRemote) return;

      var previous = this._lastSentMarkdown;

      // No baseline (operations switched on without one being taken): this
      // call establishes it. There is no operation from "nothing known" to
      // the opening document — the host already has that.
      if (typeof previous !== "string") {
        this._lastSentMarkdown = markdown;
        return;
      }

      var splice = this._spliceBetween(previous, markdown);
      if (!splice) return;

      this._lastSentMarkdown = markdown;
      this._operationSeq = (this._operationSeq || 0) + 1;

      // The same edit expressed in the rendered text every session shares.
      // Markdown offsets are the document of record, but they cannot be
      // applied to a peer's DOM without re-rendering it; these can.
      var rendered = this._renderedSplice(markdown);

      this.pushEventTo(this.el, "operation", {
        editor_id: this._editorId,
        at: splice.at,
        remove: splice.remove,
        insert: splice.insert,
        rendered: rendered,
        // The version this was written against. Two people typing at once each
        // describe their edit against the text they can see, and the host needs
        // to know which text that was to put both of them where they were meant
        // to go.
        revision: typeof this._collabRevision === "number" ? this._collabRevision : null,
        seq: this._operationSeq,
        // Length of the text this splice applies to. A host holding a document
        // of a different length knows it has diverged, rather than applying an
        // operation at an offset that means something else now.
        base_length: previous.length,
        // What this editor holds now that it has applied its own edit. The
        // host compares it with what the same edit produced there.
        debug: this._collabDebug ? this._debugState() : null
      });

      if (!this._pending) this._pending = [];
      this._pending.push({ seq: this._operationSeq, rendered: rendered });
    },

    // The next real item after `li`, or null at the end of the list.
    //
    // Element-wise on purpose: a text node between items (pretty-printed
    // server HTML leaves them, and `_stripInterBlockWhitespace` only runs on
    // synced content) would otherwise read as "something follows" and turn the
    // last item in a list into a middle one.
    // Adjacent lists of the same kind are one list that something used to
    // separate. Markdown already reads them that way — two touching <ol>s
    // round-trip to one — so the DOM merging eagerly just keeps what the
    // person sees in step with what the document says. Numbering follows
    // for free: the swallowed list's start is dropped, so 1-3 + 1-3
    // renders 1-6.
    _mergeAdjacentLists: function () {
      if (!this._visualEl || this._syntaxMutating) return false;

      var merged = false;
      var lists = this._visualEl.querySelectorAll("ol, ul");

      for (var i = 0; i < lists.length; i++) {
        var list = lists[i];
        if (!list.parentNode) continue; // already swallowed this pass

        for (;;) {
          // Whitespace and ZWSP crumbs between blocks do not keep two
          // lists apart.
          var between = [];
          var next = list.nextSibling;
          while (
            next &&
            next.nodeType === Node.TEXT_NODE &&
            !next.textContent.replace(/[\s\u200B\uFEFF]/g, "")
          ) {
            between.push(next);
            next = next.nextSibling;
          }
          if (!next || next.tagName !== list.tagName) break;

          this._syntaxMutating = true;
          try {
            for (var b = 0; b < between.length; b++) {
              between[b].parentNode.removeChild(between[b]);
            }
            while (next.firstChild) list.appendChild(next.firstChild);
            next.parentNode.removeChild(next);
          } finally {
            this._syntaxMutating = false;
          }
          merged = true;
        }
      }

      return merged;
    },

    _nextListSibling: function (li) {
      var sib = li && li.nextSibling;

      while (sib) {
        if (sib.nodeType === Node.ELEMENT_NODE) return sib;
        if (sib.nodeType === Node.TEXT_NODE && /\S/.test(sib.textContent)) return sib;
        sib = sib.nextSibling;
      }

      // Nothing further in this list — but a list DIRECTLY followed by another
      // list is one list as far as the reader is concerned, and editing has
      // several ways of producing that pair. Deleting an item's `- ` marker
      // breaks it out to a `<p>` and moves the items below it into a second
      // list; delete that paragraph and the two lists close up against each
      // other, looking exactly like the single list they render as.
      //
      // Without this, a blank row at the end of the first list counted as the
      // last item of the document's list while bullets were plainly visible
      // under it, and the tidy-up removed it. Anything else in between — a
      // paragraph, a heading — means the author really did end the list, so
      // only an immediately adjacent one counts.
      var list = li && li.parentNode;
      var after = list && list.nextElementSibling;
      var afterTag = after && after.tagName ? after.tagName.toLowerCase() : "";

      if (afterTag === "ul" || afterTag === "ol") {
        return after.firstElementChild || after;
      }

      return null;
    },

    // Give every empty `<li>` a caret home.
    //
    // An item with no content renders at zero height and offers the caret
    // nowhere to sit, so it looks deleted even though it is still in the
    // document. Chrome also tends to hide the bullet/number for such an item.
    //
    // The Enter-split path already knows this — it drops a ZWSP into a newly
    // created item for exactly this reason. The problem was that the
    // placeholder is a client-side artifact: it is stripped on the way out to
    // markdown (correctly — it must not become content), so every empty item
    // that comes BACK from the server arrives bare. Deliberately leaving a
    // bullet empty and then clicking away made it vanish, because the sync
    // round-trip dropped the only thing making it visible.
    //
    // Applied wherever content is assigned wholesale, so the two paths that
    // can produce an empty item agree about how it renders. The ZWSP is
    // stripped again by the markdown scrubbers, so this changes nothing about
    // what the document serializes to.
    _ensureListItemPlaceholders: function (root) {
      if (!root) return;

      var items = root.querySelectorAll("li");
      for (var i = 0; i < items.length; i++) {
        this._ensureListItemPlaceholder(items[i]);
      }
    },

    // The single-item form, and the one every caller should reach for.
    //
    // Emptiness is measured by TEXT, not by `firstChild`. That distinction is
    // the whole bug: `Range.extractContents()` hands back a fragment holding an
    // empty text node when the caret sat at the end of a line, so a freshly
    // split item had a `firstChild` and looked occupied while rendering at zero
    // height. Splitting at the end of a bullet — the ordinary way to make the
    // next one — therefore produced an item that was invisible from birth.
    _ensureListItemPlaceholder: function (li) {
      if (!li) return false;

      var raw = li.textContent || "";

      // Already carries a placeholder. Checked BEFORE the emptiness test,
      // which ignores zero-width characters: without this the item collects a
      // fresh one on every pass, growing an invisible run of them.
      if (/[\u200B\uFEFF]/.test(raw)) return false;

      // Real text means there is nothing to fix.
      if (/\S/.test(raw)) return false;

      // Elements that give the item height on their own. A task box is NOT
      // one: an empty task item still needs somewhere for the caret to sit and
      // the label to be typed.
      if (li.querySelector("ul, ol, img, br, input")) return false;

      li.appendChild(document.createTextNode("\u200B"));
      return true;
    },

    // Unwrap "loose" list items. CommonMark renders a list whose items
    // are separated by blank lines as `<li><p>text</p></li>` instead of
    // `<li>text</li>`. The hybrid editor expects inline content directly
    // in the `<li>`: with a `<p>` inside, a click lands the caret in that
    // `<p>`, so `_getCurrentBlock` returns the `<p>` (not the `<li>`) and
    // Enter inserts a nested paragraph inside the item instead of starting
    // a new list item — the bullet gets stuck and can't be left. Unwrap
    // the common single-paragraph case so list items behave tightly; a
    // genuinely multi-paragraph item is left as-is.
    _unwrapLooseListItems: function (root) {
      if (!root) return;
      var items = root.querySelectorAll("li");
      for (var i = 0; i < items.length; i++) {
        var li = items[i];
        var directPs = [];
        for (var k = 0; k < li.children.length; k++) {
          if (li.children[k].tagName.toLowerCase() === "p") {
            directPs.push(li.children[k]);
          }
        }
        if (directPs.length === 1) {
          var p = directPs[0];
          while (p.firstChild) li.insertBefore(p.firstChild, p);
          li.removeChild(p);
        }
        // Drop the pretty-printer's leading/trailing whitespace-only text
        // nodes left around the (former) `<p>` so the item reads cleanly.
        var child = li.firstChild;
        while (child) {
          var next = child.nextSibling;
          if (
            child.nodeType === Node.TEXT_NODE &&
            !/\S/.test(child.textContent) &&
            (child === li.firstChild || child === li.lastChild)
          ) {
            li.removeChild(child);
          }
          child = next;
        }
      }
    },

    _firstTextDescendant: function (root) {
      var c = root.firstChild;
      while (c) {
        if (c.nodeType === Node.TEXT_NODE) return c;
        if (c.nodeType === Node.ELEMENT_NODE) {
          var f = this._firstTextDescendant(c);
          if (f) return f;
        }
        c = c.nextSibling;
      }
      return null;
    },

    _lastTextDescendant: function (root) {
      var c = root.lastChild;
      while (c) {
        if (c.nodeType === Node.TEXT_NODE) return c;
        if (c.nodeType === Node.ELEMENT_NODE) {
          var f = this._lastTextDescendant(c);
          if (f) return f;
        }
        c = c.previousSibling;
      }
      return null;
    },

    _applyAutoFormat: function (
      runNodes,
      cursorNode,
      cursorOffset,
      cursorGlobalOffset,
      match,
      pattern,
    ) {
      var inner = match[1];
      if (!inner) return;
      var matchLen = match[0].length;
      var matchStartGlobal = cursorGlobalOffset - matchLen;

      // Find which run node contains the match's start position, and the
      // offset within that node. The match's end is the cursor itself.
      var startNode = null;
      var startOffset = 0;
      var acc = 0;
      for (var k = 0; k < runNodes.length; k++) {
        var rn = runNodes[k];
        var rlen =
          rn === cursorNode ? cursorOffset : rn.textContent.length;
        if (acc + rlen >= matchStartGlobal) {
          startNode = rn;
          startOffset = matchStartGlobal - acc;
          break;
        }
        acc += rlen;
      }
      if (!startNode) return;

      // Build the wrapper with inner content recursively formatted, so
      // a deferred outer that finally closes (e.g. `~~**word**~~`)
      // produces nested `<del><strong>word</strong></del>` rather than
      // a single-level wrapper containing raw markdown text.
      var wrapper = this._createAutoFormatWrapper(pattern);
      var innerHost =
        pattern.type === "boldItalic" ? wrapper.firstChild : wrapper;
      var innerNodes = this._buildFormattedFragment(inner);
      for (var bf = 0; bf < innerNodes.length; bf++) {
        innerHost.appendChild(innerNodes[bf]);
      }

      this._syntaxMutating = true;
      try {
        // Clear any previously-decorated wrappers — they're not the
        // current focus and their decoration spans should fade.
        if (this._decoratedAncestors) {
          for (var p = 0; p < this._decoratedAncestors.length; p++) {
            if (this._decoratedAncestors[p].isConnected) {
              this._removeDelimitersFrom(this._decoratedAncestors[p]);
            }
          }
        }

        // Splice via Range — handles multi-text-node spans cleanly.
        var spliceRange = document.createRange();
        spliceRange.setStart(startNode, startOffset);
        spliceRange.setEnd(cursorNode, cursorOffset);
        spliceRange.deleteContents();
        spliceRange.insertNode(wrapper);

        // Range.insertNode leaves an empty `""` text node on either side
        // of the wrapper when the split position lands at a text edge.
        // Clean those up so boundary detection finds the wrapper directly
        // (an empty text sibling otherwise gets picked as the candidate
        // and the listener clears the decoration).
        if (
          wrapper.previousSibling &&
          wrapper.previousSibling.nodeType === Node.TEXT_NODE &&
          wrapper.previousSibling.textContent === ""
        ) {
          wrapper.previousSibling.parentNode.removeChild(
            wrapper.previousSibling,
          );
        }
        if (
          wrapper.nextSibling &&
          wrapper.nextSibling.nodeType === Node.TEXT_NODE &&
          wrapper.nextSibling.textContent === ""
        ) {
          wrapper.nextSibling.parentNode.removeChild(wrapper.nextSibling);
        }

        // Decorate every formatting element in the wrapper's subtree
        // (innermost first) AND prime the chain so the listener-driven
        // `_updateSyntaxDecorations` sees `oldChain == newChain` and
        // skips its cursor-relocate logic.
        var chain = this._descendChainAll(wrapper);
        for (var j = 0; j < chain.length; j++) {
          this._addDelimitersTo(chain[j]);
        }
        this._decoratedAncestors = chain;

        // Place the caret INSIDE the innermost wrapper, immediately AFTER
        // the last trailing decoration span. That puts the visible caret
        // past the closing `**` (so the user sees `**bold**|` rather than
        // `**bold|**`) while still anchoring inside the wrapper, so chain
        // detection on the next selectionchange walks up to the wrapper
        // and decoration markers stay visible. Typing the next char still
        // escapes the wrapper via `_maybeRedirectPastTrailingBlock` route 1
        // (which fires for any cursor position past the inner body).
        var caret = document.createRange();
        var innermost = chain[0];
        var innerDelim = innermost
          ? this._delimiterFor(innermost)
          : null;
        var lastTrailing = null;
        if (innerDelim) {
          var spans = Array.prototype.filter.call(
            innermost.children,
            function (c) {
              return (
                c.classList &&
                c.classList.contains("leaf-syntax-decoration")
              );
            }
          );
          if (spans.length === 2 * innerDelim.length) {
            lastTrailing = spans[spans.length - 1];
          }
        }
        if (lastTrailing) {
          caret.setStartAfter(lastTrailing);
        } else {
          caret.setStartAfter(wrapper);
        }
        caret.collapse(true);
        var sel = window.getSelection();
        try {
          sel.removeAllRanges();
          sel.addRange(caret);
        } catch (_e) {
          /* range invalidated mid-frame — skip */
        }
      } finally {
        this._syntaxMutating = false;
      }
    },

    // After a contenteditable input event in hybrid mode, verify the active
    // decorated wrapper still represents valid formatting:
    //   - if the leading or trailing delimiter run is broken (chars edited
    //     or deleted), the wrapper is unwrapped entirely;
    //   - if there are stragglers BEFORE the leading run or AFTER the
    //     trailing run (the user typed at an edge position that landed
    //     inside the wrapper), those nodes are relocated outside the
    //     wrapper so the formatting boundary stays in sync with the
    //     decoration spans.
    _maybeUnwrapTamperedFormatting: function () {
      if (!this._decoratedAncestors || this._decoratedAncestors.length === 0) {
        return;
      }
      // Snapshot — the per-wrapper integrity check may unwrap entries via
      // _unwrapTamperedFormatting which mutates the live array.
      var snapshot = this._decoratedAncestors.slice();
      for (var i = 0; i < snapshot.length; i++) {
        var wrapper = snapshot[i];
        if (!wrapper.isConnected) continue;
        this._processWrapperIntegrity(wrapper);
      }
      // Cursor may have shifted out of the inner wrapper as part of
      // straggler relocation; re-evaluate the chain.
      this._updateSyntaxDecorations();
    },

    _processWrapperIntegrity: function (wrapper) {
      var delim = this._delimiterFor(wrapper);
      if (!delim) return;

      this._syntaxMutating = true;
      var normalized;
      try {
        normalized = this._normalizeDecorationSpans(wrapper, delim);
      } finally {
        this._syntaxMutating = false;
      }
      if (!normalized) {
        this._unwrapTamperedFormatting(wrapper);
        return;
      }

      var n = delim.length;
      // Direct decoration-span children only — querying descendants would
      // wrongly include nested wrappers' decoration spans.
      var allSpans = Array.prototype.filter.call(
        wrapper.children,
        function (c) {
          return (
            c.classList && c.classList.contains("leaf-syntax-decoration")
          );
        },
      );
      if (allSpans.length !== 2 * n) {
        this._unwrapTamperedFormatting(wrapper);
        return;
      }
      for (var i = 0; i < 2 * n; i++) {
        var expected = i < n ? delim[i] : delim[i - n];
        if (allSpans[i].textContent !== expected) {
          this._unwrapTamperedFormatting(wrapper);
          return;
        }
      }

      var children = Array.prototype.slice.call(wrapper.childNodes);
      var idxFirstLeading = children.indexOf(allSpans[0]);
      var idxLastLeading = children.indexOf(allSpans[n - 1]);
      var idxFirstTrailing = children.indexOf(allSpans[n]);
      var idxLastTrailing = children.indexOf(allSpans[2 * n - 1]);

      var beforeStragglers = [];
      var afterStragglers = [];
      for (var k = 0; k < idxFirstLeading; k++) {
        beforeStragglers.push(children[k]);
      }
      for (var k2 = idxFirstLeading + 1; k2 < idxLastLeading; k2++) {
        if (!this._isDecorationSpan(children[k2])) {
          beforeStragglers.push(children[k2]);
        }
      }
      for (var k3 = idxFirstTrailing + 1; k3 < idxLastTrailing; k3++) {
        if (!this._isDecorationSpan(children[k3])) {
          afterStragglers.push(children[k3]);
        }
      }
      for (var k4 = idxLastTrailing + 1; k4 < children.length; k4++) {
        afterStragglers.push(children[k4]);
      }

      if (beforeStragglers.length === 0 && afterStragglers.length === 0) {
        return;
      }

      var parent = wrapper.parentNode;
      if (!parent) return;
      this._syntaxMutating = true;
      try {
        for (var b = 0; b < beforeStragglers.length; b++) {
          parent.insertBefore(beforeStragglers[b], wrapper);
        }
        var afterAnchor = wrapper.nextSibling;
        for (var a = 0; a < afterStragglers.length; a++) {
          if (afterAnchor) {
            parent.insertBefore(afterStragglers[a], afterAnchor);
          } else {
            parent.appendChild(afterStragglers[a]);
          }
        }
      } finally {
        this._syntaxMutating = false;
      }
    },

    _isDecorationSpan: function (node) {
      return (
        node &&
        node.nodeType === Node.ELEMENT_NODE &&
        node.classList &&
        node.classList.contains("leaf-syntax-decoration")
      );
    },

    // Called from keydown for printable-character keys in hybrid mode.
    // If the cursor is past the bolded body (inside the trailing decoration
    // block or at the wrapper's tail), insert the typed character outside
    // the wrapper ourselves and tell the caller to preventDefault. Returns
    // true if it did the insertion, false otherwise.
    _maybeRedirectPastTrailingBlock: function (key) {
      var sel = window.getSelection();
      if (!sel.rangeCount) return false;
      var range = sel.getRangeAt(0);
      if (!range.collapsed) return false;

      var wrapper = this._findRedirectWrapper(range);
      if (!wrapper || !wrapper.isConnected) return false;

      var parent = wrapper.parentNode;
      if (!parent) return false;
      // Substitute regular spaces with U+00A0 so HTML doesn't collapse a
      // trailing space at the end of the block (`<p>hello </p>` would
      // otherwise render with no visible trailing whitespace until a
      // non-space character follows). htmlToMarkdown maps NBSPs back to
      // regular spaces on serialization so the markdown stays clean.
      var insertedChar = key === " " ? " " : key;
      var afterAnchor = wrapper.nextSibling;
      this._syntaxMutating = true;
      try {
        var textNode;
        if (afterAnchor && afterAnchor.nodeType === Node.TEXT_NODE) {
          // Insert at the START of the existing trailing text node — the
          // cursor is logically right after the wrapper, not at the end of
          // whatever text already lives further down the line. Extending
          // here keeps subsequent characters in one contiguous text run
          // (the next keystroke uses native browser insertion at offset >0
          // so this redirect path doesn't fire again).
          textNode = afterAnchor;
          textNode.insertData(0, insertedChar);
        } else {
          textNode = document.createTextNode(insertedChar);
          if (afterAnchor) {
            parent.insertBefore(textNode, afterAnchor);
          } else {
            parent.appendChild(textNode);
          }
        }
        var caret = document.createRange();
        caret.setStart(textNode, insertedChar.length);
        caret.collapse(true);
        try {
          sel.removeAllRanges();
          sel.addRange(caret);
        } catch (_e) {
          /* selection invalidated mid-frame — skip */
        }
      } finally {
        this._syntaxMutating = false;
      }
      // The browser would normally fire `input` here, but our
      // `preventDefault` suppressed it — drive the same hybrid-mode
      // post-input handling manually so auto-format still fires for
      // patterns typed past an existing wrapper (`**bold** **another**`).
      this._maybeAutoFormat();
      this._debouncedPushVisualChange();
      this._updateCounts();
      // NOTE: NOT calling `_updateSyntaxDecorations()` — selectionchange
      // will clean up decorations naturally once the cursor moves
      // somewhere unambiguously outside the wrapper.
      return true;
    },

    _findRedirectWrapper: function (range) {
      // Returns the formatting wrapper to redirect typing past, or null
      // if the cursor's current position doesn't warrant a redirect.
      // Two routes:
      //   1. Cursor is inside a currently-decorated wrapper, past the
      //      innermost wrapper's body (`**hello*|*` / `**hello**|`).
      //   2. Cursor is in the wrapper's immediately-following sibling
      //      text node — redirect remains armed so subsequent keystrokes
      //      keep flowing past the wrapper instead of getting pulled
      //      back inside by Chrome's caret affinity.
      // Only the first route requires decorations to currently be active,
      // so route 2 keeps working after they've cleared.

      // Route 1: inside a decorated wrapper, past inner body.
      if (this._decoratedAncestors && this._decoratedAncestors.length > 0) {
        var innermost = this._decoratedAncestors[0];
        var outermost =
          this._decoratedAncestors[this._decoratedAncestors.length - 1];
        if (innermost.isConnected && outermost.isConnected) {
          var delim = this._delimiterFor(innermost);
          if (delim) {
            var allSpans = Array.prototype.filter.call(
              innermost.children,
              function (c) {
                return (
                  c.classList &&
                  c.classList.contains("leaf-syntax-decoration")
                );
              },
            );
            var n = delim.length;
            if (allSpans.length === 2 * n) {
              var firstTrailing = allSpans[n];
              var probe = document.createRange();
              probe.setStartBefore(firstTrailing);
              probe.collapse(true);
              var pastBody =
                range.compareBoundaryPoints(
                  Range.START_TO_START,
                  probe,
                ) > 0;
              if (pastBody) {
                var afterOutermost = document.createRange();
                afterOutermost.setStartAfter(outermost);
                afterOutermost.collapse(true);
                var pastWrapper =
                  range.compareBoundaryPoints(
                    Range.START_TO_START,
                    afterOutermost,
                  ) > 0;
                if (!pastWrapper) return outermost;
                // Past the wrapper but possibly in its adjacent text —
                // fall through to route 2.
              }
            }
          }
        }
      }

      // Route 2: cursor at offset 0 of the wrapper's immediately-following
      // text node. Only the boundary position is ambiguous — Chrome's caret
      // affinity can pull the cursor back inside the wrapper, so we redirect
      // manually. Once the user has moved deeper into the text, typing
      // belongs in-place and a redirect would silently send the keystroke
      // to the end of the line.
      var startContainer = range.startContainer;
      if (
        startContainer.nodeType === Node.TEXT_NODE &&
        range.startOffset === 0 &&
        startContainer.previousSibling &&
        this._isFormattingElement(startContainer.previousSibling)
      ) {
        return startContainer.previousSibling;
      }
      return null;
    },

    _normalizeDecorationSpans: function (wrapper, delim) {
      // Each `.leaf-syntax-decoration` span should hold exactly one delim
      // character. If a span got extended (typing at its edge), split off
      // the extra into a sibling text node, preserving the cursor.
      // Returns false if any span no longer contains the delim character
      // (the user really did break it — caller should unwrap).
      // All our delimiters are repeating-char strings (`**`, `*`, `~~`,
      // `||`, `` ` ``), so a single delim char identifies them all.
      var delimChar = delim[0];
      var sel = window.getSelection();
      var rangeContainer = null;
      var rangeOffset = 0;
      if (sel.rangeCount > 0) {
        var r = sel.getRangeAt(0);
        rangeContainer = r.startContainer;
        rangeOffset = r.startOffset;
      }
      var rangeMoved = false;

      // Direct children only — querySelectorAll would also pick up nested
      // wrappers' decoration spans.
      var spans = Array.prototype.filter.call(
        wrapper.children,
        function (c) {
          return (
            c.classList && c.classList.contains("leaf-syntax-decoration")
          );
        },
      );
      for (var i = 0; i < spans.length; i++) {
        var span = spans[i];
        var text = span.textContent;
        if (text === delimChar) continue;
        if (text.length === 0) return false;

        var startsWithDelim = text[0] === delimChar;
        var endsWithDelim = text[text.length - 1] === delimChar;
        if (!startsWithDelim && !endsWithDelim) return false;

        var cursorInSpan = rangeContainer === span;
        var cursorOff = cursorInSpan ? rangeOffset : -1;

        if (startsWithDelim) {
          var extraTextStart = text.slice(1);
          span.textContent = delimChar;
          var afterNode = document.createTextNode(extraTextStart);
          if (span.nextSibling) {
            span.parentNode.insertBefore(afterNode, span.nextSibling);
          } else {
            span.parentNode.appendChild(afterNode);
          }
          if (cursorInSpan && cursorOff > 1) {
            rangeContainer = afterNode;
            rangeOffset = Math.min(cursorOff - 1, extraTextStart.length);
            rangeMoved = true;
          } else if (cursorInSpan) {
            rangeOffset = Math.min(cursorOff, 1);
          }
        } else {
          var extraTextEnd = text.slice(0, -1);
          span.textContent = delimChar;
          var beforeNode = document.createTextNode(extraTextEnd);
          span.parentNode.insertBefore(beforeNode, span);
          if (cursorInSpan) {
            if (cursorOff <= extraTextEnd.length) {
              rangeContainer = beforeNode;
              rangeOffset = cursorOff;
            } else {
              rangeContainer = span;
              rangeOffset = 1;
            }
            rangeMoved = true;
          }
        }
      }

      if (rangeMoved && rangeContainer) {
        try {
          var newRange = document.createRange();
          newRange.setStart(rangeContainer, rangeOffset);
          newRange.collapse(true);
          sel.removeAllRanges();
          sel.addRange(newRange);
        } catch (_e) {
          /* range invalidated by mutation — leave selection alone */
        }
      }
      return true;
    },

    _unwrapTamperedFormatting: function (wrapper) {
      var parent = wrapper.parentNode;
      if (!parent) return;
      this._syntaxMutating = true;
      try {
        var child = wrapper.firstChild;
        while (child) {
          var next = child.nextSibling;
          if (
            !(
              child.nodeType === Node.ELEMENT_NODE &&
              child.classList &&
              child.classList.contains("leaf-syntax-decoration")
            )
          ) {
            parent.insertBefore(child, wrapper);
          }
          child = next;
        }
        parent.removeChild(wrapper);
        if (this._decoratedAncestors) {
          var idx = this._decoratedAncestors.indexOf(wrapper);
          if (idx !== -1) this._decoratedAncestors.splice(idx, 1);
        }
      } finally {
        this._syntaxMutating = false;
      }
    },

    // The marker decorations a toolbar action leaves around the run it
    // formatted belong to the line the caret is on. Once the caret is on
    // another line they go: nothing else took them off a line that was
    // rebuilt by a browser command (a list made and unmade), and its
    // `**word**` stayed on screen, in a rendered line, for good.
    _sweepSyntaxDecorations: function () {
      if (this._syntaxMutating || !this._visualEl) return;
      var sel = window.getSelection();
      if (!sel.rangeCount || !sel.isCollapsed) return;
      var marks = this._visualEl.querySelectorAll("[data-leaf-syntax-decoration]");
      if (!marks.length) return;
      var block = this._getCurrentBlock();
      this._syntaxMutating = true;
      try {
        for (var i = 0; i < marks.length; i++) {
          var holder = marks[i].parentNode;
          if (!holder || /^H[1-6]$/.test(holder.tagName || "")) continue;
          if (block && block.contains(marks[i])) continue;
          holder.removeChild(marks[i]);
        }
      } finally {
        this._syntaxMutating = false;
      }
      this._decoratedAncestors = (this._decoratedAncestors || []).filter(function (el) {
        return el.isConnected && !!el.querySelector(":scope > [data-leaf-syntax-decoration]");
      });
    },

    _clearSyntaxDecoration: function () {
      var tracked = this._decoratedAncestors || [];
      // The decorated elements are remembered, but a browser command (a
      // list made or unmade, a block reformatted) rebuilds the line with
      // copies of them, and the decorations on the copies were never taken
      // off: each press added another pair of `**` on screen. So whatever
      // inline decoration is in the document goes, remembered or not.
      // (A heading's `# ` decoration is kept by its own bookkeeping.)
      var strays = this._visualEl
        ? this._visualEl.querySelectorAll("[data-leaf-syntax-decoration]")
        : [];
      if (tracked.length === 0 && strays.length === 0) return;
      this._syntaxMutating = true;
      try {
        for (var i = 0; i < tracked.length; i++) {
          this._removeDelimitersFrom(tracked[i]);
        }
        for (var j = 0; j < strays.length; j++) {
          var stray = strays[j];
          if (!stray.parentNode || /^H[1-6]$/.test(stray.parentNode.tagName || "")) continue;
          stray.parentNode.removeChild(stray);
        }
      } finally {
        this._syntaxMutating = false;
      }
      this._decoratedAncestors = [];
    },

    // Heading decoration: when the cursor sits inside a `<h1>`–`<h6>`,
    // prepend leading `# `…`###### ` decoration spans so the markdown
    // shorthand is visible the same way `**bold**` markers are. Only the
    // leading delimiter is shown — markdown headings have no closing.
    _updateHeadingDecoration: function () {
      // The `# ` / `## ` / etc. markers are a hybrid-mode feature only.
      // In plain visual mode they'd surface as literal characters at
      // the start of every heading the cursor enters.
      if (this._mode !== "hybrid") {
        this._clearHeadingDecoration();
        return;
      }
      var sel = window.getSelection();
      if (!sel.rangeCount) {
        this._clearHeadingDecoration();
        return;
      }
      if (this._syntaxMutating) return;

      var node = sel.anchorNode;
      var heading = null;
      while (node && node !== this._visualEl) {
        if (
          node.nodeType === Node.ELEMENT_NODE &&
          node.tagName &&
          /^h[1-6]$/i.test(node.tagName)
        ) {
          heading = node;
          break;
        }
        node = node.parentNode;
      }

      if (this._decoratedHeading === heading) return;

      this._syntaxMutating = true;
      try {
        if (this._decoratedHeading && this._decoratedHeading.isConnected) {
          this._removeHeadingDecorationFrom(this._decoratedHeading);
        }
        if (heading) {
          this._addHeadingDecorationTo(heading);
        }
        this._decoratedHeading = heading || null;
      } finally {
        this._syntaxMutating = false;
      }
    },

    _clearHeadingDecoration: function () {
      if (!this._decoratedHeading) return;
      this._syntaxMutating = true;
      try {
        if (this._decoratedHeading.isConnected) {
          this._removeHeadingDecorationFrom(this._decoratedHeading);
        }
      } finally {
        this._syntaxMutating = false;
      }
      this._decoratedHeading = null;
    },


    _addHeadingDecorationTo: function (heading) {
      var level = parseInt(heading.tagName.slice(1), 10);
      if (!level || level < 1 || level > 6) return;
      var prefix = "";
      for (var n = 0; n < level; n++) prefix += "#";
      prefix += " ";
      // Insert one span per char so the cursor can step through each
      // glyph the same way the inline `**`/`~~` markers work. Reverse so
      // the final order is `# space` (or `## space`, etc.) at the start.
      for (var i = prefix.length - 1; i >= 0; i--) {
        var span = document.createElement("span");
        span.className = "leaf-syntax-decoration";
        span.setAttribute("data-leaf-syntax-decoration", "");
        span.textContent = prefix[i];
        heading.insertBefore(span, heading.firstChild);
      }

      // If the cursor was at heading element-offset 0 (the post-
      // conversion empty case), it's now BEFORE the spans we just
      // prepended. Element-offset cursors are also vulnerable to
      // caret-affinity snapping into the trailing decoration span, which
      // would make typed chars extend that span (and inherit its
      // grayed-out decoration styling). Insert a fresh empty text node
      // right after the decoration spans and anchor the cursor INSIDE
      // it, so typing extends THIS text (heading-styled) instead.
      var sel = window.getSelection();
      if (sel.rangeCount > 0) {
        var range = sel.getRangeAt(0);
        if (
          range.collapsed &&
          range.startContainer === heading &&
          range.startOffset === 0
        ) {
          var anchorNode = heading.childNodes[prefix.length] || null;
          // Zero-width space — Chrome's caret affinity at an EMPTY text
          // node tends to snap into the adjacent decoration span (so the
          // typed letters extend that gray span, then get stripped on
          // sync). A ZWSP gives the text node real content so the cursor
          // sticks; htmlToMarkdown / mode-sync filter it back out.
          var placeholder = document.createTextNode("​");
          if (anchorNode) {
            heading.insertBefore(placeholder, anchorNode);
          } else {
            heading.appendChild(placeholder);
          }
          var newRange = document.createRange();
          newRange.setStart(placeholder, 1);
          newRange.collapse(true);
          try {
            sel.removeAllRanges();
            sel.addRange(newRange);
          } catch (_e) {
            /* range invalidated mid-frame — skip */
          }
        }
      }
    },

    _removeHeadingDecorationFrom: function (heading) {
      // Only remove DIRECT-child decoration spans — descendant ones come
      // from inline formatting (e.g., `**bold**` inside the heading) and
      // are owned by the inline decoration system.
      var children = Array.prototype.slice.call(heading.children);
      for (var i = 0; i < children.length; i++) {
        var c = children[i];
        if (c.classList && c.classList.contains("leaf-syntax-decoration")) {
          heading.removeChild(c);
        }
      }
    },

    // When the user edits the `# ` decoration block of a heading (adds
    // or removes hash chars), retag the heading to the matching level.
    // Counts `#` chars in the leading sequence (decoration spans + any
    // typed text) up to the first space; that count becomes the new
    // level (clamped 1–6).
    _maybeAdjustHeadingLevel: function () {
      if (!this._decoratedHeading || !this._decoratedHeading.isConnected) {
        return;
      }
      if (this._syntaxMutating) return;
      var heading = this._decoratedHeading;
      var match = heading.tagName
        ? heading.tagName.toLowerCase().match(/^h([1-6])$/)
        : null;
      if (!match) return;
      var oldLevel = parseInt(match[1], 10);

      var hashCount = 0;
      var leadingChildren = [];
      var done = false;
      var c = heading.firstChild;
      while (c && !done) {
        var nodeText = null;
        if (c.nodeType === Node.TEXT_NODE) {
          nodeText = c.textContent;
        } else if (
          c.nodeType === Node.ELEMENT_NODE &&
          this._isDecorationSpan(c)
        ) {
          nodeText = c.textContent;
        }
        if (nodeText === null) break;

        var allConsumed = true;
        for (var i = 0; i < nodeText.length; i++) {
          var ch = nodeText[i];
          if (ch === "#") {
            hashCount++;
          } else if (ch === " ") {
            done = true;
            break;
          } else {
            allConsumed = false;
            break;
          }
        }

        if (allConsumed || done) {
          leadingChildren.push(c);
          c = c.nextSibling;
        } else {
          break;
        }
      }

      if (hashCount === 0) return;
      var newLevel = Math.min(hashCount, 6);
      if (newLevel === oldLevel) return;

      this._retagHeading(heading, "h" + newLevel, leadingChildren);
    },

    _retagHeading: function (oldHeading, newTag, leadingChildren) {
      this._syntaxMutating = true;
      try {
        var newHeading = document.createElement(newTag);
        var newLevel = parseInt(newTag.slice(1), 10) || 1;

        // Drop the old leading section (decorations + any user-typed
        // hash/space text). The new decoration set is added fresh below.
        for (var i = 0; i < leadingChildren.length; i++) {
          if (leadingChildren[i].parentNode === oldHeading) {
            oldHeading.removeChild(leadingChildren[i]);
          }
        }

        while (oldHeading.firstChild) {
          newHeading.appendChild(oldHeading.firstChild);
        }
        oldHeading.parentNode.replaceChild(newHeading, oldHeading);
        this._decoratedHeading = newHeading;

        this._addHeadingDecorationTo(newHeading);

        // Park the cursor at the end of the last `#` decoration span
        // (i.e., `###|` for h3) so further `#`/Backspace edits keep
        // adjusting the level naturally without bouncing the cursor to
        // the heading's content area.
        var sel = window.getSelection();
        var lastHashSpan = newHeading.children[newLevel - 1];
        if (
          lastHashSpan &&
          lastHashSpan.firstChild &&
          lastHashSpan.firstChild.nodeType === Node.TEXT_NODE
        ) {
          var caret = document.createRange();
          caret.setStart(
            lastHashSpan.firstChild,
            lastHashSpan.firstChild.textContent.length,
          );
          caret.collapse(true);
          try {
            sel.removeAllRanges();
            sel.addRange(caret);
          } catch (_e) {
            /* range invalidated mid-frame — skip */
          }
        }
      } finally {
        this._syntaxMutating = false;
      }
    },

    _delimiterFor: function (el) {
      if (!el || !el.tagName) return null;
      var tag = el.tagName.toLowerCase();
      if (tag === "strong" || tag === "b") return "**";
      if (tag === "em" || tag === "i") return "*";
      if (tag === "s" || tag === "del" || tag === "strike") return "~~";
      if (tag === "code") return "`";
      if (
        tag === "span" &&
        el.classList &&
        el.classList.contains("leaf-spoiler")
      ) {
        return "||";
      }
      return null;
    },

    // True when `el` has at least one direct child carrying the
    // `.leaf-source-marker` class — i.e. it's a wrapper built by
    // `_buildSourceFragment` whose marker text is already in the DOM
    // and shouldn't be synthesized again by the inline serializer.
    _hasMarkerChildren: function (el) {
      if (!el || !el.childNodes) return false;
      for (var i = 0; i < el.childNodes.length; i++) {
        var c = el.childNodes[i];
        if (
          c.nodeType === Node.ELEMENT_NODE &&
          c.classList &&
          c.classList.contains("leaf-source-marker")
        ) {
          return true;
        }
      }
      return false;
    },

    // -- Hybrid source-block engine --
    //
    // Replaces the old decoration-span approach. The model now is:
    //   - The DOM stores rendered HTML for every block EXCEPT the one
    //     currently containing the cursor (in hybrid mode).
    //   - The cursor's block carries its markdown source as literal text
    //     inside a `<p data-leaf-source="origTag">` wrapper. The user
    //     edits the source freely; broken syntax (`#$ header`, half-
    //     stripped `*test**`) stays as text and round-trips through
    //     `htmlToMarkdown` as a plain `<p>`.
    //   - On cursor-leave, the source text is parsed client-side and the
    //     block is swapped back to its rendered form.
    //
    // Only one block at a time is in source mode (`this._sourceBlock`).
    // Called from selectionchange.

    // Editable blocks: paragraphs and headings carry text the user can
    // edit as markdown source. Lists / blockquotes / pre / table cells
    // are deferred for now and stay in rendered form even when the
    // cursor is inside them.
    _isSourceModeBlock: function (block) {
      if (!block || !block.tagName) return false;
      // A block holding a preserved-tag chip (.leaf-atomic) must stay
      // rendered — swapping it to source turns the chip into raw <Hero/>
      // text the client can't re-wrap, so it never comes back. (Task items
      // DO enter source mode: `_enterSourceMode` shows their `[ ] ` marker
      // and `_exitSourceMode` re-parses it back into a checkbox.)
      if (block.querySelector && block.querySelector(".leaf-atomic")) return false;
      var tag = block.tagName.toLowerCase();
      return (
        tag === "p" || tag === "h1" || tag === "h2" || tag === "h3" ||
        tag === "h4" || tag === "h5" || tag === "h6" || tag === "li"
      );
    },

    // Put the caret's block into source form now, if hybrid mode would but
    // `selectionchange` has not run yet. Text inserted before the switch is
    // taken as content and escaped (see the `beforeinput` handler).
    _ensureSourceBlock: function () {
      if (this._mode !== "hybrid" || this._syntaxMutating) return;
      var sel = window.getSelection();
      if (!sel.rangeCount || !sel.isCollapsed) return;
      if (!this._visualEl.contains(sel.anchorNode)) return;
      var block = this._getCurrentBlock();
      if (!block || block === this._sourceBlock) return;
      if (!this._isSourceModeBlock(block)) return;
      this._updateSourceBlock();
    },

    _updateSourceBlock: function () {
      if (this._mode !== "hybrid") {
        this._exitAllSourceMode();
        return;
      }
      if (this._syntaxMutating) return;

      var sel = window.getSelection();
      if (!sel.rangeCount) {
        this._exitAllSourceMode();
        return;
      }

      // An active (non-collapsed) selection must never be disturbed:
      // entering, exiting, or refreshing source mode replaces the
      // block's text nodes, which collapses a selection the user is
      // mid-way through dragging (selecting across a formatted run made
      // its markers pop in and reset the selection). Freeze every
      // source-mode transition until the selection collapses again —
      // markers only reveal for a caret, never during a selection.
      if (!sel.isCollapsed) return;

      var anchor = sel.anchorNode;
      if (!anchor || !this._visualEl.contains(anchor)) return;

      var block = this._getCurrentBlock();
      // Cursor in the same block we already opened — re-run the
      // refresh so the active-inline-match toggle tracks the cursor
      // as it moves between formatted runs (`**bold**`, `*italic*`, …)
      // and plain text in the same paragraph.
      if (block && block === this._sourceBlock) {
        this._refreshSourceBlock();
        return;
      }

      // Cursor moved to a different block; close out the old one first.
      if (this._sourceBlock && this._sourceBlock.isConnected) {
        this._exitSourceMode(this._sourceBlock);
      }
      this._sourceBlock = null;
      this._lastSourceStateKey = null;
      this._activeMatchKey = null;

      if (block && this._isSourceModeBlock(block)) {
        if (block.hasAttribute("data-leaf-source")) {
          // Already a source block (its `_sourceBlock` tracking was lost,
          // e.g. across a re-render or split). Adopt it and refresh —
          // re-running `_enterSourceMode` would prepend a SECOND `- ` /
          // `# ` marker and accumulate them on every cursor entry.
          this._sourceBlock = block;
          this._lastSourceStateKey = null;
          this._activeMatchKey = null;
          this._refreshSourceBlock();
        } else {
          var newBlock = this._enterSourceMode(block);
          if (newBlock) this._sourceBlock = newBlock;
        }
      }
    },

    // Source-mode Backspace / Delete: delete one char of the block's
    // source string at the cursor's text-offset, then let
    // `_refreshSourceBlock` rebuild the marker / wrapper structure from
    // the new source. Returns true if it consumed the keystroke.
    // Non-collapsed selections fall through so the browser's default
    // selection delete still works (covers most click+drag delete).
    // The span a word-delete removes from `text` at `offset`, as
    // [start, end). Editor-standard semantics: skip the whitespace touching
    // the caret, then take the run of word characters OR the run of symbols
    // — whichever the first non-space character belongs to. ZWSP/FEFF
    // placeholders count as skippable space so a checkbox's caret anchor
    // can't make the word immortal.
    _wordDeleteSpan: function (text, offset, backward) {
      var space = /[\s\u00a0\u200B\uFEFF]/;
      var wordChar = /[\p{L}\p{N}_]/u;

      if (backward) {
        var start = offset;
        while (start > 0 && space.test(text.charAt(start - 1))) start--;
        if (start > 0) {
          var backIsWord = wordChar.test(text.charAt(start - 1));
          while (
            start > 0 &&
            !space.test(text.charAt(start - 1)) &&
            wordChar.test(text.charAt(start - 1)) === backIsWord
          ) {
            start--;
          }
        }
        return [start, offset];
      }

      var end = offset;
      while (end < text.length && space.test(text.charAt(end))) end++;
      if (end < text.length) {
        var fwdIsWord = wordChar.test(text.charAt(end));
        while (
          end < text.length &&
          !space.test(text.charAt(end)) &&
          wordChar.test(text.charAt(end)) === fwdIsWord
        ) {
          end++;
        }
      }
      return [offset, end];
    },

    _maybeHandleSourceDelete: function (backspace, word) {
      var sel = window.getSelection();
      if (!sel.rangeCount) return false;
      var range = sel.getRangeAt(0);
      if (!range.collapsed) return false;
      if (!this._sourceBlock.contains(range.startContainer)) return false;

      var cursorOffset = this._textOffsetInBlock(
        this._sourceBlock,
        range.startContainer,
        range.startOffset
      );
      var sourceText = this._sourceTextOf(this._sourceBlock);

      if (
        sourceText.length === 0 &&
        this._maybeRemoveEmptySourceListOrQuoteBlock(backspace)
      ) {
        return true;
      }

      var newSource;
      var newCursor;
      if (backspace) {
        // Step past placeholders to the nearest visible character. Deleting
        // only a ZWSP changes nothing the user can see, and the rebuild
        // seats a fresh one — Backspace pressed forever, checkbox immortal.
        var visibleCut = cursorOffset;
        while (
          visibleCut > 0 &&
          /[\u200B\uFEFF]/.test(sourceText.charAt(visibleCut - 1))
        ) {
          visibleCut--;
        }

        if (visibleCut <= 0) {
          // Backspace at the very start of the editor's only block
          // would have Chrome delete the `<p>` itself, leaving the
          // contenteditable with no block wrapper — the drag handle
          // disappears and subsequent typing lands in a bare text
          // node. Swallow the keystroke in that case; everywhere else
          // (block has a previous sibling to merge into), let the
          // browser's default merge behavior run.
          if (
            sourceText.length === 0 &&
            !this._sourceBlock.previousElementSibling &&
            !this._sourceBlock.nextElementSibling
          ) {
            return true;
          }
          return false;
        }
        // At the start of a list item's text, with its marker out of sight:
        // the key takes the item out one level (a nested item), or out of
        // the list (a top-level one). It used to eat the space of the
        // hidden marker, which left `-three` as text, and for a nested
        // item put that text above the items it had been below (Leaf #35).
        if (this._sourceBlock.tagName === "LI") {
          var liMark = sourceText.replace(/\u00a0/g, " ").match(/^(- |\d+\. )(\[[ xX]\] )?/);
          if (
            liMark &&
            visibleCut === liMark[0].length &&
            !this._sourceBlock.classList.contains("leaf-marker-active")
          ) {
            this._historyCaptureNow("list-backspace");
            var movedItem = this._sourceBlock;
            if (this._outdentListItem()) {
              // The caret stays where it was: before the item's first letter.
              var seat = this._sourceTextPosition(movedItem, liMark[0].length, true);
              var seatRange = document.createRange();
              if (seat) seatRange.setStart(seat.node, seat.offset);
              else seatRange.selectNodeContents(movedItem);
              seatRange.collapse(!!seat);
              sel.removeAllRanges();
              sel.addRange(seatRange);
              this._sourceBlock = movedItem;
              this._lastSourceStateKey = null;
              this._refreshSourceBlock();
            } else {
              this._breakSourceListItemToParagraph(sourceText.slice(liMark[0].length), 0);
            }
            this._updateCounts();
            return true;
          }
        }

        var backFrom = word
          ? this._wordDeleteSpan(sourceText, visibleCut, true)[0]
          : visibleCut - unitsBefore(sourceText, visibleCut);
        var backCut = this._cutWholeAtoms(backFrom, cursorOffset);
        newSource = sourceText.slice(0, backCut[0]) + sourceText.slice(backCut[1]);
        newCursor = backCut[0];
      } else {
        if (cursorOffset >= sourceText.length) {
          // Delete at the end of a source-mode block. Chrome's default
          // tries to merge with the next block but doesn't always
          // succeed for source-mode `<li>` and blockquote-`<p>` (the
          // marker spans and `data-leaf-source` attributes confuse its
          // default merge), so do the merge explicitly when there's a
          // sibling worth merging.
          var delHostBlock = this._sourceBlock;
          var delContextParent = delHostBlock.parentNode;
          var delHostTag = delHostBlock.tagName.toLowerCase();
          var delInList = delHostTag === "li";
          var delInBlockquote =
            delHostTag === "p" &&
            delContextParent &&
            delContextParent.tagName &&
            delContextParent.tagName.toLowerCase() === "blockquote";
          if (delInList || delInBlockquote) {
            var delNext = delHostBlock.nextElementSibling;
            if (
              delNext &&
              delNext.tagName &&
              delNext.tagName.toLowerCase() === delHostTag
            ) {
              // Merge the next sibling's content into the current
              // source block, then drop the now-empty sibling.
              this._syntaxMutating = true;
              try {
                // The next item is in rendered form: its text alone would
                // drop its formatting, so it is taken as source.
                var delMergedSource =
                  sourceText + this._serializeBlockInline(delNext).source;
                while (this._sourceBlock.firstChild) {
                  this._sourceBlock.removeChild(this._sourceBlock.firstChild);
                }
                if (delMergedSource.length === 0) {
                  this._sourceBlock.innerHTML = "<br>";
                } else {
                  this._sourceBlock.appendChild(
                    document.createTextNode(delMergedSource)
                  );
                }
                delNext.parentNode.removeChild(delNext);
                var delMergedRange = document.createRange();
                if (
                  this._sourceBlock.firstChild &&
                  this._sourceBlock.firstChild.nodeType === Node.TEXT_NODE
                ) {
                  var delClamped = Math.max(
                    0,
                    Math.min(
                      cursorOffset,
                      this._sourceBlock.firstChild.textContent.length
                    )
                  );
                  delMergedRange.setStart(
                    this._sourceBlock.firstChild,
                    delClamped
                  );
                } else {
                  delMergedRange.setStart(this._sourceBlock, 0);
                }
                delMergedRange.collapse(true);
                sel.removeAllRanges();
                sel.addRange(delMergedRange);
              } finally {
                this._syntaxMutating = false;
              }
              this._lastSourceStateKey = null;
              this._activeMatchKey = null;
              this._refreshSourceBlock();
              this._debouncedPushVisualChange();
              this._updateCounts();
              return true;
            }
          }
          return false;
        }
        var fwdTo = word
          ? this._wordDeleteSpan(sourceText, cursorOffset, false)[1]
          : cursorOffset + unitsAt(sourceText, cursorOffset);
        var fwdCut = this._cutWholeAtoms(cursorOffset, fwdTo);
        newSource = sourceText.slice(0, fwdCut[0]) + sourceText.slice(fwdCut[1]);
        newCursor = fwdCut[0];
      }

      this._syntaxMutating = true;
      try {
        while (this._sourceBlock.firstChild) {
          this._sourceBlock.removeChild(this._sourceBlock.firstChild);
        }
        if (newSource.length === 0) {
          this._sourceBlock.innerHTML = "<br>";
        } else {
          this._sourceBlock.appendChild(document.createTextNode(newSource));
        }
        var newRange = document.createRange();
        if (
          this._sourceBlock.firstChild &&
          this._sourceBlock.firstChild.nodeType === Node.TEXT_NODE
        ) {
          var clamped = Math.max(
            0,
            Math.min(newCursor, this._sourceBlock.firstChild.textContent.length)
          );
          newRange.setStart(this._sourceBlock.firstChild, clamped);
        } else {
          newRange.setStart(this._sourceBlock, 0);
        }
        newRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(newRange);
      } finally {
        this._syntaxMutating = false;
      }

      // Force a rebuild — the manual mutation above didn't fire an input
      // event, so the dedupe key isn't naturally invalidated. Also fire
      // the same pushVisualChange / count-update path `_onVisualInput`
      // would have triggered.
      this._lastSourceStateKey = null;
      this._activeMatchKey = null;
      this._refreshSourceBlock();
      this._debouncedPushVisualChange();
      this._updateCounts();
      return true;
    },

    _maybeRemoveEmptySourceListOrQuoteBlock: function (backspace) {
      var block = this._sourceBlock;
      if (!block || !block.parentNode) return false;

      var tag = block.tagName ? block.tagName.toLowerCase() : "";
      var parent = block.parentNode;
      var parentTag = parent.tagName ? parent.tagName.toLowerCase() : "";
      var inList = tag === "li" && (parentTag === "ul" || parentTag === "ol");
      var inBlockquote = tag === "p" && parentTag === "blockquote";
      if (!inList && !inBlockquote) return false;

      var prev = block.previousElementSibling;
      var next = block.nextElementSibling;
      var container = parent;
      var grandparent = container.parentNode;
      if (!grandparent) return false;

      var target = null;
      var placeAtEnd = false;
      if (backspace && prev) {
        target = prev;
        placeAtEnd = true;
      } else if (next) {
        target = next;
      } else if (prev) {
        target = prev;
        placeAtEnd = true;
      }

      this._syntaxMutating = true;
      try {
        container.removeChild(block);

        if (!target) {
          target = document.createElement("p");
          target.appendChild(document.createElement("br"));
          grandparent.replaceChild(target, container);
        } else if (!container.firstChild) {
          grandparent.removeChild(container);
        }

        var range = document.createRange();
        var textNode = placeAtEnd
          ? this._lastTextDescendant(target)
          : this._firstTextDescendant(target);
        if (textNode) {
          range.setStart(
            textNode,
            placeAtEnd ? textNode.textContent.length : 0
          );
        } else {
          range.setStart(target, placeAtEnd ? target.childNodes.length : 0);
        }
        range.collapse(true);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);

        this._sourceBlock = null;
        this._lastSourceStateKey = null;
        this._activeMatchKey = null;
      } finally {
        this._syntaxMutating = false;
      }

      this._debouncedPushVisualChange();
      this._updateCounts();
      return true;
    },

    // Source-mode Enter: split the block's source string at the cursor
    // offset. The first half stays in the original block which then
    // exits source mode (rendered to HTML); the second half goes into
    // a new `<p data-leaf-source>` inserted right after, which becomes
    // the new active source block. Cursor lands at the start of the
    // new block.
    _maybeHandleSourceEnter: function () {
      var sel = window.getSelection();
      if (!sel.rangeCount) return false;
      var range = sel.getRangeAt(0);
      if (!range.collapsed) return false;
      if (!this._sourceBlock.contains(range.startContainer)) return false;

      var cursorOffset = this._textOffsetInBlock(
        this._sourceBlock,
        range.startContainer,
        range.startOffset
      );
      var sourceText = this._sourceTextOf(this._sourceBlock);
      var firstHalf = sourceText.slice(0, cursorOffset);
      var secondHalf = sourceText.slice(cursorOffset);

      var oldBlock = this._sourceBlock;
      var parent = oldBlock.parentNode;
      if (!parent) return false;

      var isLi = oldBlock.tagName.toLowerCase() === "li";

      // A source-mode `<li>` always carries its revealed `- ` / `N. `
      // marker (plus an optional `[ ] ` / `[x] ` checkbox), so "the item
      // is empty" means "only the marker remains", not "textContent is
      // empty". Derive the marker the new split-off item should carry
      // (next number for `ol`, a fresh unchecked `[ ] ` for tasks) and
      // whether the current item has no content past the marker.
      var liMarkerPrefix = "";
      var liContentEmpty = false;
      if (isLi) {
        var liNormFirst = firstHalf.replace(/\u00a0/g, " ");
        var liNormFull = sourceText.replace(/\u00a0/g, " ");
        var markerM = liNormFirst.match(/^(- |(\d+)\. )/);
        if (markerM) {
          liMarkerPrefix = markerM[2]
            ? parseInt(markerM[2], 10) + 1 + ". "
            : "- ";
          if (/^\[[ xX]?\] /.test(liNormFirst.slice(markerM[0].length))) {
            liMarkerPrefix += "[ ] ";
          }
        } else {
          liMarkerPrefix = "- ";
        }
        var liContentRest = liNormFull
          .replace(/^(- |\d+\. )/, "")
          .replace(/^\[([ xX]?)\] /, "")
          // The caret-home placeholder is scaffolding, not content. Counted,
          // it made every "empty" task row read as occupied: Enter split
          // instead of exiting, minting a fresh item each press.
          .replace(/[\u200B\uFEFF]/g, "");
        liContentEmpty = liContentRest.length === 0;
      }

      // List item: an empty source-mode `<li>` + Enter exits the list, but
      // as the keyboard escape from a list — at the end of one and in the
      // middle of one alike, the way Obsidian reads it. Drop the empty item
      // and place a fresh `<p>` where it stood; items still below move into
      // a new list of the same kind, so a divided list visibly becomes
      // list / paragraph / list.
      if (
        isLi &&
        liContentEmpty &&
        parent.tagName &&
        (parent.tagName.toLowerCase() === "ul" ||
          parent.tagName.toLowerCase() === "ol")
      ) {
        var liExitList = parent;
        var liExitGrandparent = liExitList.parentNode;
        if (liExitGrandparent) {
          this._syntaxMutating = true;
          try {
            // Items after the empty `<li>` move into a new list of
            // the same kind so we get list/<p>/list, not list/<p>.
            var liTrailing = [];
            var liNext = oldBlock.nextElementSibling;
            while (liNext) {
              var liAfterNext = liNext.nextElementSibling;
              liTrailing.push(liNext);
              liNext = liAfterNext;
            }

            liExitList.removeChild(oldBlock);

            var liExitP = document.createElement("p");
            liExitP.appendChild(document.createElement("br"));
            liExitGrandparent.insertBefore(liExitP, liExitList.nextSibling);

            if (liTrailing.length > 0) {
              var liSecondList = document.createElement(liExitList.tagName);
              for (var lt = 0; lt < liTrailing.length; lt++) {
                liSecondList.appendChild(liTrailing[lt]);
              }
              liExitGrandparent.insertBefore(
                liSecondList,
                liExitP.nextSibling
              );
            }

            if (!liExitList.firstChild) {
              liExitGrandparent.removeChild(liExitList);
            }

            var liExitRange = document.createRange();
            liExitRange.setStart(liExitP, 0);
            liExitRange.collapse(true);
            sel.removeAllRanges();
            sel.addRange(liExitRange);
            this._sourceBlock = null;
            this._lastSourceStateKey = null;
            this._activeMatchKey = null;
          } finally {
            this._syntaxMutating = false;
          }
          this._debouncedPushVisualChange();
          this._updateCounts();
          return true;
        }
      }

      // Blockquote: empty `<p>` source block inside `<blockquote>` +
      // Enter exits the quote. Mirrors the list-item UX — Enter on a
      // non-empty line splits in place. If the empty line sits BETWEEN
      // siblings (mid-quote), split the `<blockquote>` into two so the
      // user gets `<blockquote>before</blockquote><p/><blockquote>after
      // </blockquote>` instead of leaking the "after" lines into a
      // sibling-less paragraph stuck below the original quote.
      if (
        sourceText.length === 0 &&
        oldBlock.tagName.toLowerCase() === "p" &&
        parent.tagName &&
        parent.tagName.toLowerCase() === "blockquote"
      ) {
        var bqExitQuote = parent;
        var bqExitGrandparent = bqExitQuote.parentNode;
        if (bqExitGrandparent) {
          this._syntaxMutating = true;
          try {
            // Collect anything after the empty `<p>` inside the quote
            // — those siblings become the contents of a new
            // `<blockquote>` placed below the exit paragraph.
            var bqTrailing = [];
            var bqNext = oldBlock.nextSibling;
            while (bqNext) {
              var bqAfterNext = bqNext.nextSibling;
              bqTrailing.push(bqNext);
              bqNext = bqAfterNext;
            }

            // Drop the empty `<p>` that triggered the exit.
            bqExitQuote.removeChild(oldBlock);

            // The exit paragraph itself.
            var bqExitP = document.createElement("p");
            bqExitP.appendChild(document.createElement("br"));
            bqExitGrandparent.insertBefore(
              bqExitP,
              bqExitQuote.nextSibling
            );

            // If we collected trailing nodes, move them into a fresh
            // `<blockquote>` placed AFTER the exit paragraph.
            if (bqTrailing.length > 0) {
              var bqSecond = document.createElement("blockquote");
              for (var bt = 0; bt < bqTrailing.length; bt++) {
                bqSecond.appendChild(bqTrailing[bt]);
              }
              bqExitGrandparent.insertBefore(
                bqSecond,
                bqExitP.nextSibling
              );
            }

            // Drop the original quote if the exit emptied it.
            if (!bqExitQuote.firstChild) {
              bqExitGrandparent.removeChild(bqExitQuote);
            }

            var bqExitRange = document.createRange();
            bqExitRange.setStart(bqExitP, 0);
            bqExitRange.collapse(true);
            sel.removeAllRanges();
            sel.addRange(bqExitRange);
            this._sourceBlock = null;
            this._lastSourceStateKey = null;
            this._activeMatchKey = null;
          } finally {
            this._syntaxMutating = false;
          }
          this._debouncedPushVisualChange();
          this._updateCounts();
          return true;
        }
      }

      this._syntaxMutating = true;
      try {
        // Render the old block's first-half source. For `<li>` source
        // blocks the rendered form is a `<li>` wrapping the inline
        // body (block-level patterns don't apply); for everything
        // else we route through `_renderBlockFromSource` which handles
        // heading / HR / list-block detection.
        var renderedOld;
        if (isLi) {
          // Strip the revealed `- ` / `N. ` marker (and re-form a checkbox)
          // via the shared helper so the split-off rendered <li> never
          // keeps a literal marker that would double on the next entry.
          renderedOld = this._renderListItemFromSource(firstHalf);
        } else {
          renderedOld = this._renderBlockFromSource(firstHalf);
        }
        parent.replaceChild(renderedOld, oldBlock);

        // Create the new source block. `<li>` source items beget
        // another `<li>` so the list keeps its structure; everything
        // else opens a fresh `<p>` regardless of what tag the old
        // block was (the user can type `# ` etc. to retag).
        var newBlock = document.createElement(isLi ? "li" : "p");
        newBlock.setAttribute("data-leaf-source", isLi ? "li" : "p");
        // A new `<li>` half re-reveals its own `- ` / `N. ` marker so it
        // reads the same as any other cursored list line; the caret lands
        // right after the marker, at the start of the carried-over content.
        var newSourceText = isLi ? liMarkerPrefix + secondHalf : secondHalf;
        var newCaretOffset = isLi ? liMarkerPrefix.length : 0;
        if (newSourceText.length === 0) {
          newBlock.innerHTML = "<br>";
        } else {
          newBlock.appendChild(document.createTextNode(newSourceText));
        }
        parent.insertBefore(newBlock, renderedOld.nextSibling);

        // Cursor at the start of the new block's content (past the marker).
        var newRange = document.createRange();
        if (
          newBlock.firstChild &&
          newBlock.firstChild.nodeType === Node.TEXT_NODE
        ) {
          newRange.setStart(
            newBlock.firstChild,
            Math.min(newCaretOffset, newBlock.firstChild.textContent.length)
          );
        } else {
          newRange.setStart(newBlock, 0);
        }
        newRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(newRange);

        this._sourceBlock = newBlock;
        this._lastSourceStateKey = null;
        this._activeMatchKey = null;
      } finally {
        this._syntaxMutating = false;
      }

      this._refreshSourceBlock();
      this._debouncedPushVisualChange();
      this._updateCounts();
      return true;
    },

    _exitAllSourceMode: function () {
      if (this._sourceBlock && this._sourceBlock.isConnected) {
        this._exitSourceMode(this._sourceBlock);
      }
      this._sourceBlock = null;
      this._lastSourceStateKey = null;
      this._activeMatchKey = null;
    },

    // Convert `block` (rendered HTML) → `<p data-leaf-source="origTag">`
    // containing its markdown source as plain text. Preserves the
    // cursor's logical position by walking the block, accumulating
    // source text, and recording the source-offset when we pass the
    // cursor node.
    _enterSourceMode: function (block) {
      if (this._syntaxMutating) return null;
      var sel = window.getSelection();
      if (!sel.rangeCount) return null;
      var range = sel.getRangeAt(0);

      var origTag = block.tagName.toLowerCase();
      var blockPrefix = this._blockSourcePrefix(origTag);
      // List item: surface its FULL markdown source — the `- ` / `N. ` list
      // marker (plus a `[ ] ` / `[x] ` checkbox for task items) — so the
      // whole line is editable and breakable like any other source.
      var isTaskLi =
        origTag === "li" &&
        block.classList &&
        block.classList.contains("leaf-task");
      var liMarker = "";
      if (origTag === "li") {
        var listParent = block.parentNode;
        if (
          listParent &&
          listParent.tagName &&
          listParent.tagName.toLowerCase() === "ol"
        ) {
          // Position within the list PLUS where the list starts counting —
          // revealing `1. ` for the first item of an `<ol start="19">` both
          // lied about what the item shows and, once serialized, renumbered
          // the document.
          var liOffset = Array.prototype.indexOf.call(listParent.children, block);
          var liStartAttr = parseInt(listParent.getAttribute("start"), 10);
          var liFirst = isNaN(liStartAttr) ? 1 : liStartAttr;

          liMarker = liOffset + liFirst + ". ";
        } else {
          liMarker = "- ";
        }
        if (isTaskLi) {
          liMarker +=
            block.getAttribute("data-checked") === "true" ? "[x] " : "[ ] ";
        }
      }
      // An item's nested lists are not part of its line. Serialized with it
      // they came out as text glued onto the line, and the lists themselves
      // were dropped with the old item: arrowing up into a parent item
      // flattened everything under it. They are lifted out to sit right after
      // the source item — still drawn indented, and serialized as nested under
      // it (`convertList` reads a list directly in a list that way) — and
      // `_exitSourceMode` puts them back inside the rendered item.
      var lifted = [];
      if (origTag === "li") {
        Array.prototype.slice.call(block.children).forEach(function (kid) {
          var kt = kid.tagName ? kid.tagName.toLowerCase() : "";
          if (kt === "ul" || kt === "ol") lifted.push(kid);
        });
        lifted.forEach(function (list) {
          block.removeChild(list);
        });
      }

      var trace = this._serializeBlockInline(
        block,
        range.startContainer,
        range.startOffset
      );

      var sourceText = blockPrefix + liMarker + trace.source;
      var caretOffset = blockPrefix.length + liMarker.length + trace.cursorOffset;

      // Drop a `<p data-leaf-source>` with just the raw source text as
      // a single text node; `_refreshSourceBlock` (called immediately
      // below) does the hybrid active/inactive split based on the new
      // cursor position. For `<li>` we keep the `<li>` tag so it stays
      // a valid child of its `<ul>` / `<ol>` parent and the list
      // bullet / number keeps rendering.
      var sourceBlock = document.createElement(origTag === "li" ? "li" : "p");
      sourceBlock.setAttribute("data-leaf-source", origTag);
      if (isTaskLi) {
        // Keep the task class so the bullet stays hidden while the `[ ] `
        // marker is shown as editable source.
        sourceBlock.classList.add("leaf-task");
        sourceBlock.setAttribute(
          "data-checked",
          block.getAttribute("data-checked") || "false"
        );
      }
      if (sourceText.length === 0) {
        sourceBlock.innerHTML = "<br>";
      } else {
        sourceBlock.appendChild(document.createTextNode(sourceText));
      }

      this._syntaxMutating = true;
      try {
        block.parentNode.replaceChild(sourceBlock, block);
        var liftAfter = sourceBlock;
        lifted.forEach(function (list) {
          list.setAttribute("data-leaf-lifted", "");
          liftAfter.parentNode.insertBefore(list, liftAfter.nextSibling);
          liftAfter = list;
        });

        // Park the cursor at the text-content offset; `_refreshSourceBlock`
        // will then convert that to the correct DOM target after it
        // rebuilds with marker spans + rendered inactive matches.
        var newRange = document.createRange();
        if (
          sourceBlock.firstChild &&
          sourceBlock.firstChild.nodeType === Node.TEXT_NODE
        ) {
          var clamped = Math.max(
            0,
            Math.min(caretOffset, sourceBlock.firstChild.textContent.length)
          );
          newRange.setStart(sourceBlock.firstChild, clamped);
        } else {
          newRange.setStart(sourceBlock, 0);
        }
        newRange.collapse(true);
        sel.removeAllRanges();
        sel.addRange(newRange);
      } finally {
        this._syntaxMutating = false;
      }

      this._sourceBlock = sourceBlock;
      this._lastSourceStateKey = null;
      this._refreshSourceBlock();

      return sourceBlock;
    },

    // Build the children of a source block from a flat source string
    // plus marker ranges. Plain runs become text nodes; marker runs
    // become `<span class="leaf-source-marker">` so CSS can fade them.
    // Returns a `{ node, offset }` pointing at the DOM position that
    // corresponds to `caretOffset` in the source string.
    // Build the source-block's children from a source string + scan
    // info + the index of the "active" inline match (cursor is inside
    // it). The DOM structure is identical for active and inactive
    // inline matches: each match becomes its formatted element
    // (`<strong>`, `<em>`, …) wrapping `<span class="leaf-source-marker">`
    // opening marker + body text + closing marker. CSS keys on the
    // `.leaf-source-active` class to fade-in the markers for the
    // active match and hide them for the inactive ones — so the
    // source text (including `**`) is always present in textContent,
    // and the formatting (`<strong>`) is always present in the DOM.
    // Returns the caret target inside the new DOM.
    _buildSourceFragment: function (
      parent,
      sourceText,
      scan,
      caretOffset
    ) {
      // Chrome writes a typed trailing space as NBSP, and the serializer
      // preserves it so this rebuild can't eat the space under the caret.
      // But the moment typing continues past it the NBSP is INTERIOR — and
      // an NBSP is precisely the space a browser refuses to wrap at, so a
      // line of them grew past the box edge (horizontal scrollbar, breaks
      // landing on the few real spaces) until a mode switch or blur
      // re-rendered the block. Interior NBSPs become regular spaces here —
      // same length, so every scan offset and the caret offset stay valid —
      // and the trailing run is re-pinned as NBSP at the bottom of this
      // function, which is the one place Chrome genuinely needs it.
      sourceText = sourceText.replace(/\u00a0(?![\u0020\u00a0]*$)/g, "\u0020");

      var caretTarget = null;
      var self = this;

      function noteCaret(node, offset) {
        if (caretTarget === null) caretTarget = { node: node, offset: offset };
      }

      function appendText(host, text, sourceStart) {
        if (text.length === 0) return;
        var node = document.createTextNode(text);
        host.appendChild(node);
        if (
          caretTarget === null &&
          caretOffset >= sourceStart &&
          caretOffset <= sourceStart + text.length
        ) {
          noteCaret(node, caretOffset - sourceStart);
        }
      }

      // Plain text, with each escape's backslash set apart as a marker: it
      // is syntax, shown faded like `**`, and like them it is not part of
      // the text the sessions share.
      function appendPlain(host, text, sourceStart) {
        var re = new RegExp(ESCAPE_RE.source, "g");
        var last = 0;
        var m;
        while ((m = re.exec(text)) !== null) {
          appendText(host, text.slice(last, m.index), sourceStart + last);
          appendMarker(host, "\\", sourceStart + m.index, "leaf-escape-marker");
          appendText(host, m[1], sourceStart + m.index + 1);
          last = m.index + m[0].length;
        }
        appendText(host, text.slice(last), sourceStart + last);
      }

      function appendMarker(host, text, sourceStart, extraClass) {
        if (text.length === 0) return;
        var span = document.createElement("span");
        span.className =
          "leaf-source-marker" + (extraClass ? " " + extraClass : "");
        var textNode = document.createTextNode(text);
        span.appendChild(textNode);
        host.appendChild(span);
        if (
          caretTarget === null &&
          caretOffset >= sourceStart &&
          caretOffset <= sourceStart + text.length
        ) {
          noteCaret(textNode, caretOffset - sourceStart);
        }
      }

      // Block prefix marker. For headings it's the `# ` (always faded but
      // visible). For a list item it's the `- ` / `N. ` / `- [ ] ` marker,
      // tagged `.leaf-list-marker` so CSS can hide it behind the bullet /
      // checkbox until the cursor lands on it. Task items also get a
      // (contenteditable-false) checkbox box that shows while the marker
      // is hidden.
      if (scan.blockPrefixLen > 0) {
        if (scan.listMarker) {
          if (scan.isTask) {
            var taskBox = document.createElement("span");
            taskBox.className = "leaf-task-box";
            taskBox.setAttribute("contenteditable", "false");
            parent.appendChild(taskBox);
          }
          appendMarker(
            parent,
            sourceText.slice(0, scan.blockPrefixLen),
            0,
            "leaf-list-marker"
          );
        } else {
          appendMarker(parent, sourceText.slice(0, scan.blockPrefixLen), 0);
        }
      }

      // Render the rest of the source text recursively so nested
      // matches (e.g. `**bold**` inside `~~..~~`) build the right
      // ancestor chain. A wrapper is "active" (markers shown) when
      // the cursor is in its own range OR when any ancestor wrapper
      // is active — that way a cursor anywhere inside `~~..~~` keeps
      // both its `~~` markers AND the nested `**` markers visible,
      // so arrow-key navigation can step through every delimiter
      // char without the inner markers blinking out as the cursor
      // crosses an outer marker boundary.
      function appendSegment(host, segText, segOffset, ancestorActive, inCode) {
        // Nothing inside a code span is a run of its own.
        var matches = inCode ? [] : self._scanInlineMatches(segText);
        var pos = 0;
        for (var i = 0; i < matches.length; i++) {
          var match = matches[i];
          if (match.start > pos) {
            appendPlain(host, segText.slice(pos, match.start), segOffset + pos);
          }

          var p = match.pattern;
          // An image, or an inline preserved tag: the element itself, with
          // no text of its own. Its source is read back from it by
          // `_serializeBlockInline`, so it survives every rebuild and goes
          // only when it is deleted (Leaf #31, #32).
          if (p.type === "atom") {
            var atomStart = segOffset + match.start;
            var atomEnd = segOffset + match.end;
            var atomNode = self._atomNode(match);
            if (caretTarget === null && caretOffset === atomStart) {
              noteCaret(host, host.childNodes.length);
            }
            host.appendChild(atomNode);
            if (
              caretTarget === null &&
              caretOffset > atomStart &&
              caretOffset <= atomEnd
            ) {
              noteCaret(host, host.childNodes.length);
            }
            pos = match.end;
            continue;
          }
          // Bold-italic — `***body***` — is the only pattern whose
          // markers split across two nested wrappers (`**` on strong,
          // `*` on em). Build it explicitly so each wrapper carries
          // its own `<span class="leaf-source-marker">` children; the
          // serializer's `_hasMarkerChildren` check then walks them
          // verbatim instead of synthesizing extra `*`s around the
          // em — which would otherwise compound `***body***` into
          // `****body****` and onward on every refresh.
          if (p.type === "boldItalic") {
            var biAbsStart = segOffset + match.start;
            var biAbsEnd = segOffset + match.end;
            var biActive =
              ancestorActive ||
              (caretOffset >= biAbsStart && caretOffset <= biAbsEnd);
            var biStrong = document.createElement("strong");
            var biEm = document.createElement("em");
            if (biActive) {
              biStrong.classList.add("leaf-source-active");
              biEm.classList.add("leaf-source-active");
            }
            // strong: opening `**` (chars 0–2 of the `***` delim).
            appendMarker(
              biStrong,
              segText.slice(match.start, match.start + 2),
              segOffset + match.start
            );
            biStrong.appendChild(biEm);
            // em: opening `*` (3rd char of `***`).
            appendMarker(
              biEm,
              segText.slice(match.start + 2, match.start + 3),
              segOffset + match.start + 2
            );
            // Body recursed into em.
            appendSegment(
              biEm,
              segText.slice(match.start + 3, match.end - 3),
              segOffset + match.start + 3,
              biActive
            );
            // em: closing `*`.
            appendMarker(
              biEm,
              segText.slice(match.end - 3, match.end - 2),
              segOffset + match.end - 3
            );
            // strong: closing `**`.
            appendMarker(
              biStrong,
              segText.slice(match.end - 2, match.end),
              segOffset + match.end - 2
            );
            host.appendChild(biStrong);
            pos = match.end;
            continue;
          }

          // Wiki link — `[[Target|Alias]]` shows only the alias while
          // inactive: `[[`, the target and the `|` sit in marker spans the
          // CSS hides, the alias is plain text, and the whole thing lives
          // in the same `.leaf-wikilink` span visual mode uses (so target
          // resolution decorates it, and the serializer's wikilink branch
          // emits `data-leaf-wikilink-raw` verbatim). Caret inside →
          // `.leaf-source-active` reveals every marker for raw editing.
          if (p.type === "wikilink") {
            var wAbsStart = segOffset + match.start;
            var wAbsEnd = segOffset + match.end;
            var wActive =
              ancestorActive ||
              (caretOffset >= wAbsStart && caretOffset <= wAbsEnd);
            var wSpan = document.createElement("span");
            wSpan.className = "leaf-wikilink";
            wSpan.setAttribute("data-leaf-wikilink", match.wikiTarget);
            if (match.wikiHeading) {
              wSpan.setAttribute("data-leaf-wikilink-heading", match.wikiHeading);
            }
            wSpan.setAttribute("data-leaf-wikilink-raw", match.raw);
            if (wActive) wSpan.classList.add("leaf-source-active");

            appendMarker(
              wSpan,
              segText.slice(match.start, match.start + 2),
              segOffset + match.start
            );
            if (match.wikiAlias) {
              var wAliasStart = match.end - 2 - match.wikiAlias.length;
              appendMarker(
                wSpan,
                segText.slice(match.start + 2, wAliasStart),
                segOffset + match.start + 2
              );
              appendPlain(
                wSpan,
                segText.slice(wAliasStart, match.end - 2),
                segOffset + wAliasStart
              );
            } else {
              appendPlain(
                wSpan,
                segText.slice(match.start + 2, match.end - 2),
                segOffset + match.start + 2
              );
            }
            appendMarker(
              wSpan,
              segText.slice(match.end - 2, match.end),
              segOffset + match.end - 2
            );

            host.appendChild(wSpan);
            self._scheduleWikiLinkResolve();
            pos = match.end;
            continue;
          }

          // Mention — `@[type:id|Label]` shows "@Label": the trigger and the
          // label plain, `[type:id|` and `]` in markers hidden while
          // inactive. Same span and raw attribute as visual mode's chip, so
          // the serializer's mention branch handles both.
          if (p.type === "mention") {
            var mAbsStart = segOffset + match.start;
            var mAbsEnd = segOffset + match.end;
            var mActive =
              ancestorActive ||
              (caretOffset > mAbsStart && caretOffset < mAbsEnd);
            var mSpan = document.createElement("span");
            mSpan.className = "leaf-mention";
            mSpan.setAttribute("data-leaf-mention-raw", match.raw);
            self._tagMention(mSpan, match.raw);
            if (mActive) mSpan.classList.add("leaf-source-active");
            appendPlain(mSpan, segText.slice(match.start, match.start + 1), mAbsStart);
            appendMarker(
              mSpan,
              segText.slice(match.start + 1, match.start + match.openLen),
              mAbsStart + 1
            );
            appendPlain(
              mSpan,
              segText.slice(match.start + match.openLen, match.end - 1),
              mAbsStart + match.openLen
            );
            appendMarker(mSpan, segText.slice(match.end - 1, match.end), mAbsEnd - 1);
            host.appendChild(mSpan);
            pos = match.end;
            continue;
          }

          var wrapper;
          var bodyHost;
          if (p.type === "link") {
            wrapper = document.createElement("a");
            wrapper.setAttribute("href", safeUrl(match.href, "link") || "");
            bodyHost = wrapper;
          } else if (p.isSpoiler) {
            wrapper = document.createElement("span");
            wrapper.classList.add("leaf-spoiler");
            bodyHost = wrapper;
          } else {
            wrapper = document.createElement(p.tag);
            bodyHost = wrapper;
          }

          var absStart = segOffset + match.start;
          var absEnd = segOffset + match.end;
          var isActive =
            ancestorActive ||
            (caretOffset >= absStart && caretOffset <= absEnd);
          if (isActive) {
            wrapper.classList.add("leaf-source-active");
          }

          var openLen = match.openLen != null ? match.openLen : match.delim.length;
          var closeLen = match.closeLen != null ? match.closeLen : match.delim.length;
          var openEnd = match.start + openLen;
          var closeStart = match.end - closeLen;

          // Opening marker — direct child of the outer wrapper so
          // CSS `.leaf-source-active > .leaf-source-marker` matches.
          appendMarker(
            wrapper,
            segText.slice(match.start, openEnd),
            segOffset + match.start
          );

          // Body — recurse so a nested match like `~~**bold**~~`
          // builds the `<strong>` (and its markers) inside the
          // outer `<del>`. Pass `isActive` so descendants light up
          // alongside their active ancestor.
          if (bodyHost !== wrapper) wrapper.appendChild(bodyHost);
          appendSegment(
            bodyHost,
            segText.slice(openEnd, closeStart),
            segOffset + openEnd,
            isActive,
            match.delim === "`"
          );

          // Closing marker.
          appendMarker(
            wrapper,
            segText.slice(closeStart, match.end),
            segOffset + closeStart
          );

          host.appendChild(wrapper);
          pos = match.end;
        }
        if (pos < segText.length) {
          appendPlain(host, segText.slice(pos), segOffset + pos);
        }
      }

      appendSegment(
        parent,
        sourceText.slice(scan.blockPrefixLen),
        scan.blockPrefixLen,
        false
      );

      // Cursor past everything we placed (typically end of block).
      if (caretTarget === null && parent.lastChild) {
        var last = parent.lastChild;
        var textNode =
          last.nodeType === Node.TEXT_NODE
            ? last
            : last.firstChild && last.firstChild.nodeType === Node.TEXT_NODE
              ? last.firstChild
              : null;
        if (textNode) {
          caretTarget = {
            node: textNode,
            offset: textNode.textContent.length
          };
        }
      }

      // A regular space at the very end of the block collapses in
      // contenteditable (Chrome renders it zero-width), so the caret
      // parks on top of it and the next keystroke overwrites it — e.g. a
      // freshly-revealed `- ` marker (empty body) loses its space and the
      // next char yields `-x` instead of `- x`. Pin trailing spaces as
      // NBSP so they hold width and the caret sits AFTER them. NBSP is
      // normalized back to a regular space on serialize / exit, so the
      // markdown stays clean. Same length, so the recorded caret offset
      // stays valid.
      var lastTail = this._lastTextDescendant(parent);
      if (lastTail && /\u0020$/.test(lastTail.textContent)) {
        lastTail.textContent = lastTail.textContent.replace(
          /\u0020+$/,
          function (run) {
            return run.replace(/\u0020/g, "\u00a0");
          }
        );
      }

      return caretTarget;
    },

    // Build a rendered `<li>` from a list-item source string. Strips the
    // revealed `- ` / `N. ` list marker (the <li>'s position in its
    // <ul>/<ol> already carries it — a rendered <li> must NEVER hold the
    // literal marker, or each re-entry into source mode would prepend
    // another one and accumulate `- - - …`). A `[ ] ` / `[x] ` marker
    // re-forms the checkbox box; an edited (broken) marker falls through
    // to plain text so the user can break a checkbox by editing its
    // source. Used by both `_exitSourceMode` and the Enter-split path so
    // the strip happens on every source→rendered transition.
    _renderListItemFromSource: function (sourceText) {
      var li = document.createElement("li");
      var src = sourceText || "";
      // Normalize NBSP to a regular space for MARKER detection only \u2014 the
      // body is sliced from the original so the user's spaces survive.
      var normalized = src.replace(/\u00a0/g, " ");
      var bodyStart = 0;
      var markerM = normalized.match(/^(- |\d+\. )/);
      if (markerM) {
        bodyStart = markerM[0].length;
        // A `[ ] ` / `[x] ` checkbox is only valid immediately after the
        // list marker. If the user broke the marker (deleted the `- `),
        // the brackets fall through as literal text. (`_exitSourceMode`
        // lifts a fully marker-less `<li>` out to a `<p>`; this helper is
        // reached with the marker present.)
        var taskM = normalized.slice(bodyStart).match(/^\[([ xX]?)\] /);
        if (taskM) {
          li.className = "leaf-task";
          li.setAttribute(
            "data-checked",
            taskM[1] === "x" || taskM[1] === "X" ? "true" : "false"
          );
          var box = document.createElement("span");
          box.className = "leaf-task-box";
          box.setAttribute("contenteditable", "false");
          li.appendChild(box);
          bodyStart += taskM[0].length;
        }
      }
      // Keep the body's NBSP and pin any leading / repeated regular spaces
      // the user added as NBSP, so HTML doesn't collapse them on render \u2014
      // i.e. spaces typed before/inside the item content stick.
      var text = this._preserveSpaces(src.slice(bodyStart));
      var nodes = this._buildFormattedFragment(text);
      for (var i = 0; i < nodes.length; i++) {
        li.appendChild(nodes[i]);
      }
      if (!li.firstChild) {
        li.innerHTML = "<br>";
      }
      return li;
    },

    // Pin spaces that HTML would otherwise collapse \u2014 a leading run, and any
    // run of two or more \u2014 as NBSP, so they render at their typed width.
    // Single inter-word spaces stay regular so normal line-wrapping works.
    _preserveSpaces: function (text) {
      return text
        .replace(/^[\u0020\u00a0]+/, function (run) {
          return run.replace(/\u0020/g, "\u00a0");
        })
        .replace(/[\u0020\u00a0]{2,}/g, function (run) {
          return run.replace(/\u0020/g, "\u00a0");
        });
    },

    _exitSourceMode: function (sourceBlock) {
      if (!sourceBlock || !sourceBlock.parentNode) return;
      if (this._syntaxMutating) return;

      var sourceText = this._sourceTextOf(sourceBlock);
      // Skip the placeholder `<br>` filler ZWSP that we'd left behind for
      // a never-touched empty source block.
      sourceText = sourceText.replace(/​/g, "");

      var origTag = sourceBlock.getAttribute("data-leaf-source") || "";

      // A source `<li>` whose `- ` / `N. ` marker the user deleted is no
      // longer a list item — break it out of the list into a `<p>` (like
      // Obsidian), splitting the surrounding `<ul>`/`<ol>` if it sat
      // mid-list. The user has already moved their cursor to another
      // block, so we restructure the DOM without touching the selection.
      if (origTag === "li") {
        var liNormalized = sourceText.replace(/\u00a0/g, " ");
        var hasMarker = /^(- |\d+\. )/.test(liNormalized);
        var liList = sourceBlock.parentNode;
        var liListTag =
          liList && liList.tagName ? liList.tagName.toLowerCase() : "";
        if (
          !hasMarker &&
          (liListTag === "ul" || liListTag === "ol") &&
          liList.parentNode
        ) {
          this._exitListItemToParagraph(sourceBlock, liNormalized, liList);
          return;
        }

        // An empty list item the cursor LEAVES is dropped — but only when it
        // is the last thing in the list.
        //
        // A trailing empty bullet is the residue of starting an item and
        // changing your mind, so clearing it keeps the document tidy. One with
        // items BELOW it is the opposite: a blank line somebody deliberately
        // left inside a list, and deleting it on blur meant a row could not be
        // left empty at all — it vanished the moment the caret moved away.
        //
        // Same rule as Enter (see `_nextListSibling` in the keydown handler):
        // the tidy-up applies at the end of a list, never in the middle of one.
        // A task item is exempt. An empty bullet is the residue of starting a
        // line and changing your mind, but an empty CHECKBOX is a thing in its
        // own right — it renders as a tickable box, and it is what the toolbar
        // button produces. Clearing it on blur made that button look broken:
        // clicking it appeared to do nothing unless text was selected first,
        // because the item it created was removed the moment the caret left.
        var isTaskSource = /^(- |\d+\. )\[[ xX]?\] /.test(liNormalized);

        if (hasMarker && !isTaskSource && !this._nextListSibling(sourceBlock)) {
          var liContent = liNormalized
            .replace(/^(- |\d+\. )/, "")
            .replace(/^\[([ xX]?)\] /, "");

          // A third exemption, same reasoning as the task one: the ONLY item
          // in a list IS the list. The bullet and numbered buttons create
          // exactly this — one empty item to start typing into — and tidying
          // it away on blur undid the click that made it. A trailing empty
          // among other items is still residue and still goes.
          var loneItem = liList && liList.children && liList.children.length === 1;

          if (
            liContent.trim() === "" &&
            (liListTag === "ul" || liListTag === "ol") &&
            !loneItem
          ) {
            this._syntaxMutating = true;
            try {
              liList.removeChild(sourceBlock);
              if (!liList.firstElementChild && liList.parentNode) {
                liList.parentNode.removeChild(liList);
              }
            } finally {
              this._syntaxMutating = false;
            }
            return;
          }
        }
      }

      // Editing the FIRST item's number is how a list gets renumbered by hand:
      // in CommonMark only that number counts, and the rest follow from it. It
      // is carried on the `<ol>` rather than the item, so without this the
      // number typed in source mode was stripped with the marker and the list
      // snapped back to where it started — the "it reverts the numbers"
      // complaint. Later items are deliberately ignored: their numbers are not
      // meaningful in markdown and renumbering from one of them would move
      // every item above it.
      if (origTag === "li") {
        var numList = sourceBlock.parentNode;

        if (
          numList &&
          numList.tagName &&
          numList.tagName.toLowerCase() === "ol" &&
          numList.firstElementChild === sourceBlock
        ) {
          var typedNum = sourceText.replace(/\u00a0/g, " ").match(/^(\d+)\. /);

          if (typedNum) {
            var typedStart = parseInt(typedNum[1], 10);

            if (typedStart === 1) {
              numList.removeAttribute("start");
            } else {
              numList.setAttribute("start", String(typedStart));
            }
          }
        }
      }

      var rendered;
      if (origTag === "li") {
        // List items render back as `<li>` — block-level patterns
        // (heading, HR, list) don't apply inside a list item. The shared
        // helper strips the revealed `- ` / `N. ` marker and re-forms a
        // checkbox.
        rendered = this._renderListItemFromSource(sourceText);
        // A kept-empty item renders with no content at all, which is invisible
        // and un-clickable — give it a caret home the same way every other
        // path does.
        this._ensureListItemPlaceholder(rendered);
      } else {
        rendered = this._renderBlockFromSource(sourceText);
      }

      this._syntaxMutating = true;
      try {
        sourceBlock.parentNode.replaceChild(rendered, sourceBlock);
        if (origTag === "li") this._relandLiftedLists(rendered);
      } finally {
        this._syntaxMutating = false;
      }
    },

    // The nested lists `_enterSourceMode` lifted out of an item go back
    // inside it, the item's own line rendered. Only the lifted lists right
    // after it: one the item no longer precedes (an Enter split it off)
    // stays where it is, nested under whatever item now precedes it. The
    // caret is kept where it was if it sat inside one of them — moving a node
    // collapses a selection inside it.
    _relandLiftedLists: function (li) {
      var lists = [];
      var next = li.nextElementSibling;
      while (next && next.hasAttribute && next.hasAttribute("data-leaf-lifted")) {
        lists.push(next);
        next = next.nextElementSibling;
      }
      if (!lists.length) return;

      var sel = window.getSelection();
      var keep = null;
      if (sel && sel.rangeCount) {
        var r = sel.getRangeAt(0);
        for (var i = 0; i < lists.length; i++) {
          if (lists[i].contains(r.startContainer)) {
            keep = { node: r.startContainer, offset: r.startOffset };
            break;
          }
        }
      }

      lists.forEach(function (list) {
        list.removeAttribute("data-leaf-lifted");
        li.appendChild(list);
      });

      if (keep) {
        var back = document.createRange();
        back.setStart(keep.node, Math.min(keep.offset, keep.node.nodeType === Node.TEXT_NODE ? keep.node.length : keep.node.childNodes.length));
        back.collapse(true);
        sel.removeAllRanges();
        sel.addRange(back);
      }
    },

    // Live counterpart to `_exitListItemToParagraph`: the user deleted a
    // list item's marker WHILE editing it. Convert the source `<li>` to a
    // source `<p>` in place — splitting the `<ul>`/`<ol>` if mid-list — and
    // keep the caret, so the bullet and list indent vanish immediately and
    // editing continues in the paragraph. The refresh at the end re-scans
    // the `<p>` and rebuilds its inline formatting.
    _breakSourceListItemToParagraph: function (sourceText, cursorOffset) {
      var li = this._sourceBlock;
      var list = li.parentNode;
      var grandparent = list ? list.parentNode : null;
      if (!grandparent) return;

      var p = document.createElement("p");
      p.setAttribute("data-leaf-source", "p");

      this._syntaxMutating = true;
      try {
        // Items after this one move into a fresh list below the `<p>`.
        var trailing = [];
        var next = li.nextElementSibling;
        while (next) {
          var after = next.nextElementSibling;
          trailing.push(next);
          next = after;
        }
        list.removeChild(li);
        grandparent.insertBefore(p, list.nextSibling);
        if (trailing.length > 0) {
          var second = document.createElement(list.tagName);
          for (var i = 0; i < trailing.length; i++) {
            second.appendChild(trailing[i]);
          }
          grandparent.insertBefore(second, p.nextSibling);
        }
        if (!list.firstChild) {
          grandparent.removeChild(list);
        }

        // Seed the `<p>` with the raw source + caret; the refresh below
        // re-scans it as a paragraph and rebuilds inline formatting.
        if (sourceText.length === 0) {
          p.innerHTML = "<br>";
        } else {
          p.appendChild(document.createTextNode(sourceText));
        }
        var range = document.createRange();
        if (p.firstChild && p.firstChild.nodeType === Node.TEXT_NODE) {
          range.setStart(
            p.firstChild,
            Math.min(cursorOffset, p.firstChild.textContent.length)
          );
        } else {
          range.setStart(p, 0);
        }
        range.collapse(true);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      } finally {
        this._syntaxMutating = false;
      }

      this._sourceBlock = p;
      this._lastSourceStateKey = null;
      this._activeMatchKey = null;
      this._refreshSourceBlock();
      this._debouncedPushVisualChange();
    },

    // Lift a marker-less `<li>` out of its `<ul>`/`<ol>` into a sibling
    // `<p>` carrying the item's (marker-less) content. Items that sat
    // AFTER it move into a fresh list of the same kind placed below the
    // paragraph, so the result is list / `<p>` / list rather than leaking
    // the tail into a sibling-less paragraph. Does not move the cursor.
    _exitListItemToParagraph: function (li, contentText, list) {
      var grandparent = list.parentNode;

      var p = document.createElement("p");
      var pNodes = this._buildFormattedFragment(contentText);
      for (var i = 0; i < pNodes.length; i++) {
        p.appendChild(pNodes[i]);
      }
      if (!p.firstChild) {
        p.innerHTML = "<br>";
      }

      this._syntaxMutating = true;
      try {
        // Trailing siblings → a new list of the same kind below the `<p>`.
        var trailing = [];
        var next = li.nextElementSibling;
        while (next) {
          var afterNext = next.nextElementSibling;
          trailing.push(next);
          next = afterNext;
        }

        list.removeChild(li);
        grandparent.insertBefore(p, list.nextSibling);

        if (trailing.length > 0) {
          var secondList = document.createElement(list.tagName);
          for (var t = 0; t < trailing.length; t++) {
            secondList.appendChild(trailing[t]);
          }
          grandparent.insertBefore(secondList, p.nextSibling);
        }

        if (!list.firstChild) {
          grandparent.removeChild(list);
        }
      } finally {
        this._syntaxMutating = false;
      }
    },

    // Live re-evaluation of the currently-open source block. Called on
    // every input AND on cursor moves within the block, so the block:
    //   1. Retags itself (`data-leaf-source="h2"` etc.) the instant the
    //      leading `#`s change — heading styles update live.
    //   2. Shows source markers (`**`, `*`, …) ONLY for the inline range
    //      the cursor is currently inside; other inline ranges render
    //      as their formatted element (`<strong>`, `<em>`, …) just
    //      like they will after exit.
    // Skips the rebuild when nothing user-visible would change (same
    // text, same active range) so cursor moves within a single
    // text-segment don't churn the DOM.
    _refreshSourceBlock: function () {
      if (this._syntaxMutating) return;
      if (!this._sourceBlock || !this._sourceBlock.isConnected) return;

      var sel = window.getSelection();
      if (!sel.rangeCount) return;
      var range = sel.getRangeAt(0);
      if (!this._sourceBlock.contains(range.startContainer)) return;

      // Derive source from a DOM walk rather than `textContent`. The
      // contenteditable can hold an `<a>` (from `execCommand
      // ("createLink")`) or any other inline element that doesn't
      // round-trip through plain text — `_serializeBlockInline`
      // re-emits the markdown form (`[text](url)`, `**bold**`, etc.).
      // For source-mode blocks the block-prefix marker (`#`, `# `,
      // `## `, …) lives in a `<span class="leaf-source-marker">`
      // child whose text content IS the marker; walking it emits the
      // prefix exactly once, which is also why we don't prepend
      // `_blockSourcePrefix` here — that'd double the `#`s.
      var trace = this._serializeBlockInline(
        this._sourceBlock,
        range.startContainer,
        range.startOffset
      );
      var sourceText = trace.source;
      var cursorOffset = trace.cursorOffset;
      // A selection, not a caret: remember where it ends too, so a rebuild
      // (a toolbar format, a marker reveal) hands back the same selection
      // instead of collapsing it to its start.
      var selEndOffset = -1;
      if (!range.collapsed && this._sourceBlock.contains(range.endContainer)) {
        selEndOffset = this._serializeBlockInline(
          this._sourceBlock,
          range.endContainer,
          range.endOffset
        ).cursorOffset;
      }
      var scan;
      if (this._sourceBlock.tagName.toLowerCase() === "li") {
        // The leading `- ` / `N. ` (plus an optional `[ ] ` / `[x] `
        // checkbox) is the list marker. Treat it as a block-prefix marker
        // so `_buildSourceFragment` renders it as a `.leaf-list-marker`
        // span that CSS hides — showing the bullet / checkbox in its place
        // — UNLESS the cursor is on it (`.leaf-marker-active`, set below).
        // That mirrors how inline markers (`**`, `*`) only reveal when the
        // cursor is inside them, instead of the whole row going to source.
        // (Block-level patterns like `# ` are literal text inside a list
        // item, so we run only the inline scan on the body.)
        var liM = sourceText
          .replace(/\u00a0/g, " ")
          .match(/^(- |\d+\. )(\[([ xX])\] )?/);
        var liMarkerLen = liM ? liM[0].length : 0;
        var liIsTask = !!(liM && liM[2]);
        var liChecked = liIsTask && (liM[3] === "x" || liM[3] === "X");
        var liBodyMatches = this._scanInlineMatches(
          sourceText.slice(liMarkerLen)
        );
        for (var lim = 0; lim < liBodyMatches.length; lim++) {
          liBodyMatches[lim].start += liMarkerLen;
          liBodyMatches[lim].end += liMarkerLen;
        }
        scan = {
          kind: "li",
          blockPrefixLen: liMarkerLen,
          inlineMatches: liBodyMatches,
          listMarker: liMarkerLen > 0,
          isTask: liIsTask,
          checked: liChecked,
        };
      } else {
        scan = this._scanSource(sourceText);
      }

      // Marker fully deleted — the item is no longer a list item. Break it
      // out of its `<ul>`/`<ol>` into a source `<p>` RIGHT NOW (caret
      // preserved) so the bullet AND the list indent vanish immediately,
      // instead of lingering until the cursor leaves the line.
      if (
        scan.kind === "li" &&
        !scan.listMarker &&
        this._sourceBlock.parentNode &&
        this._sourceBlock.parentNode.tagName &&
        /^(ul|ol)$/i.test(this._sourceBlock.parentNode.tagName)
      ) {
        this._breakSourceListItemToParagraph(sourceText, cursorOffset);
        return;
      }

      // Walk every enclosing inline match (nesting-aware) so the active
      // path can drive both the marker reveal and the cursor-snap on
      // arrow-key entry.
      var activePath = this._findActiveInlinePath(
        sourceText.slice(scan.blockPrefixLen),
        scan.blockPrefixLen,
        cursorOffset
      );

      // Symmetric-entry snap: when arrow-key navigation crosses into an
      // inactive nest of matches the browser skips over every hidden
      // marker layer and lands the cursor exactly at the INNERMOST
      // body boundary. One keypress eats every `*` / `~~` stop. Detect
      // it (active group just changed AND cursor sits at innermost
      // body boundary) and snap to JUST OUTSIDE the OUTERMOST wrapper.
      // Active groups are keyed by their outermost match — every
      // wrapper nested inside an active outermost is rendered active
      // too (so a cursor anywhere in `~~..~~` shows both `~~` and the
      // inner `**`), which means cursor moves within the same group
      // don't churn the DOM.
      //
      // Only for a caret that MOVED. Typing inside a run changes its offsets
      // too, so the key changes on an edit as well — and a character typed
      // just before a closer (`**bol|**`, `[[Bo|]]`) left the caret on the
      // body's edge, got snapped out, and the next keystroke landed after
      // the run. The source text changing is what tells an edit apart.
      var outermost = activePath.length > 0 ? activePath[0] : null;
      var activeKey = outermost ? outermost.start + "-" + outermost.end : "";
      var edited =
        this._lastSourceStateKey != null && sourceText !== this._lastSourceText;
      if (
        activePath.length > 0 &&
        activeKey !== this._activeMatchKey &&
        !edited &&
        selEndOffset < 0
      ) {
        var innermost = activePath[activePath.length - 1];
        var innerOpen = innermost.openLen != null
          ? innermost.openLen
          : innermost.delim.length;
        var innerClose = innermost.closeLen != null
          ? innermost.closeLen
          : innermost.delim.length;
        var bs = innermost.start + innerOpen;
        var be = innermost.end - innerClose;
        if (cursorOffset === bs) {
          cursorOffset = outermost.start;
        } else if (cursorOffset === be) {
          cursorOffset = outermost.end;
        }
      }
      this._activeMatchKey = activeKey;

      var stateKey = scan.kind + "|" + activeKey + "|" + sourceText;
      var willRebuild = stateKey !== this._lastSourceStateKey;

      // List marker reveal: show the `- ` / `N. ` / `- [ ] ` source only
      // while the cursor is on the marker's non-space chars — strictly
      // BEFORE the trailing space that separates the marker from the body.
      // So `- [ ]| text` reveals (touching `]`), but `- [ ] |text` (past the
      // space, at the body) shows the bullet / checkbox. This is a class
      // flip — no rebuild — so it runs even when the dedupe skips the
      // rebuild (the marker span / checkbox box live in the DOM the whole
      // time; only their visibility changes).
      if (scan.kind === "li") {
        this._sourceBlock.classList.toggle("leaf-task", !!scan.isTask);
        if (scan.isTask) {
          this._sourceBlock.setAttribute(
            "data-checked",
            scan.checked ? "true" : "false"
          );
        }
        // Also keep it active while the body is still empty — i.e. you're
        // typing the marker itself (`- `, `- [ ] `). Without that the marker
        // would hide the instant you finish typing it and strand the caret
        // in the now-`display:none` span, corrupting the next keystrokes.
        //
        // Task items are exempt from the empty-body half. Every Enter on a
        // checklist creates an empty item, so the rule made every new line
        // open as raw `- [ ] ` instead of the checkbox — the marker text is
        // for editing the marker, not the face of a freshly made row. The
        // stranding the rule guards against is handled for task items by
        // seating the caret in a placeholder AFTER the hidden marker (see
        // the rebuild below); revealing the marker deliberately is the
        // click in the gutter left of the box.
        var markerActive =
          !!scan.listMarker &&
          (cursorOffset < scan.blockPrefixLen ||
            (!scan.isTask && sourceText.length <= scan.blockPrefixLen));
        this._sourceBlock.classList.toggle("leaf-marker-active", markerActive);

        // The marker just hid with the caret still inside it — display:none
        // means the engine parks the visible caret before the span, so the
        // next keystroke prepends to the row, the serialization loses its
        // leading marker, and the item breaks out to a paragraph: typing
        // "- [ ] h" produced "h- [ ] " in a plain <p>. Seat the caret in a
        // placeholder AFTER the marker instead. Done here, not only in the
        // rebuild, because a class flip happens without one.
        if (scan.isTask && !markerActive) {
          var hiddenMarker = this._sourceBlock.querySelector(".leaf-source-marker");
          var homeSel = window.getSelection();

          if (
            hiddenMarker &&
            homeSel.rangeCount &&
            hiddenMarker.contains(homeSel.getRangeAt(0).startContainer)
          ) {
            var home = hiddenMarker.nextSibling;

            if (!home || home.nodeType !== 3) {
              home = document.createTextNode("\u200B");
              this._syntaxMutating = true;
              try {
                this._sourceBlock.insertBefore(home, hiddenMarker.nextSibling);
              } finally {
                this._syntaxMutating = false;
              }
            }

            var homeRange = document.createRange();
            // Past a placeholder, but before the first letter of real text:
            // the caret at the start of "Tick" used to land on "T|ick".
            homeRange.setStart(home, home.nodeValue.charAt(0) === "\u200B" ? 1 : 0);
            homeRange.collapse(true);
            homeSel.removeAllRanges();
            homeSel.addRange(homeRange);
          }
        }
        // Marker just deleted (`- ` / `N. ` gone) — the item is no longer a
        // list item (it breaks out to a `<p>` on cursor-leave). Hide the
        // bullet / number NOW so the broken formatting shows immediately,
        // instead of a stray bullet lingering until the line is left.
        this._sourceBlock.classList.toggle(
          "leaf-marker-broken",
          !scan.listMarker
        );
      }

      // Cheap dedupe: same kind + same active path + same source text
      // means the DOM we'd build is identical to what's already there.
      // Cursor moves within a single segment land here every time.
      if (!willRebuild) return;
      this._lastSourceStateKey = stateKey;
      this._lastSourceText = sourceText;

      this._syntaxMutating = true;
      try {
        this._sourceBlock.setAttribute("data-leaf-source", scan.kind);
        while (this._sourceBlock.firstChild) {
          this._sourceBlock.removeChild(this._sourceBlock.firstChild);
        }
        if (sourceText.length === 0) {
          this._sourceBlock.innerHTML = "<br>";
        } else {
          var caretTarget = this._buildSourceFragment(
            this._sourceBlock,
            sourceText,
            scan,
            cursorOffset
          );

          // A task item whose body is empty seats its caret AFTER the hidden
          // marker, in a placeholder of its own. Left where the build put it
          // — inside the marker span — the caret sits in a display:none node:
          // invisible, and the next keystrokes go somewhere the user cannot
          // see. This is what lets the marker stay hidden on a fresh
          // checklist row at all.
          if (
            scan.kind === "li" &&
            scan.isTask &&
            cursorOffset <= scan.blockPrefixLen &&
            sourceText.length <= scan.blockPrefixLen &&
            !this._sourceBlock.classList.contains("leaf-marker-active")
          ) {
            var home = document.createTextNode("\u200B");
            this._sourceBlock.appendChild(home);
            caretTarget = { node: home, offset: 1 };
          }

          if (caretTarget && caretTarget.node) {
            var newRange = document.createRange();
            newRange.setStart(caretTarget.node, caretTarget.offset);
            newRange.collapse(true);
            var endTarget =
              selEndOffset > cursorOffset
                ? this._sourceTextPosition(this._sourceBlock, selEndOffset, false)
                : null;
            if (endTarget) {
              var startTarget =
                this._sourceTextPosition(this._sourceBlock, cursorOffset, true) ||
                caretTarget;
              newRange.setStart(startTarget.node, startTarget.offset);
              newRange.setEnd(endTarget.node, endTarget.offset);
            }
            sel.removeAllRanges();
            sel.addRange(newRange);
          }
        }
      } finally {
        this._syntaxMutating = false;
      }
    },

    // Compute the character offset within a block element that
    // corresponds to (cursorNode, cursorOffset). Counts text characters
    // depth-first; element-offset cursors map to the position right
    // before the indexed child.
    _textOffsetInBlock: function (block, cursorNode, cursorOffset) {
      // An image or a chip takes room in the source and none in the text.
      if (this._hasSourceAtoms(block)) {
        return this._serializeBlockInline(block, cursorNode, cursorOffset).cursorOffset;
      }

      var offset = 0;
      var found = false;

      function walk(node) {
        if (found) return;
        if (node.nodeType === Node.TEXT_NODE) {
          if (node === cursorNode) {
            offset += cursorOffset;
            found = true;
          } else {
            offset += node.textContent.length;
          }
          return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        var children = node.childNodes;
        for (var i = 0; i < children.length; i++) {
          if (node === cursorNode && cursorOffset === i) {
            found = true;
            return;
          }
          walk(children[i]);
          if (found) return;
        }
        if (node === cursorNode && cursorOffset === children.length) {
          found = true;
        }
      }

      walk(block);
      return offset;
    },

    // Scan a source string and return `{ kind, markers }`. `kind` is the
    // block-level tag ("p", "h1"–"h6"); `markers` is an array of
    // `[start, end)` ranges marking the source-text positions that
    // should be rendered as faded markers (block prefix + balanced
    // inline delimiters).
    _scanSource: function (text) {
      // Normalize NBSP → space first. Chrome converts the typed trailing
      // space after `## ` to U+00A0 inside the contenteditable; the
      // heading regex below uses a literal space, so without the
      // normalization the prefix only matches until the user happens
      // to type a non-space character that flips NBSP back.
      text = text.replace(/\u00a0/g, " ");
      var kind = "p";
      var blockPrefixLen = 0;

      // Detect leading `#`s (1-6, not followed by a 7th) followed by a
      // REQUIRED space or tab. The negative lookahead `(?!#)` makes the
      // count exact — a 7-hash prefix leaves the block as a plain
      // paragraph.
      //
      // The separator being required is what makes `#hashtag` work at the
      // start of a line. This used to treat the space as optional, so
      // `#hashtag` rendered as `<h1>hashtag</h1>` on the client while the
      // server stored a plain paragraph — and exiting the block
      // serialized it back out as a real `# hashtag` heading, silently
      // destroying the tag.
      //
      // A bare `#` (or `##`) with nothing after it is deliberately NOT
      // treated as a heading either, even though CommonMark counts it as
      // an empty one. Accepting it made the block flash into h1 styling
      // on the first keystroke of every hashtag and then drop back out on
      // the second — the formatting should only appear once the space
      // that actually commits to a heading has been typed. The cost is
      // that a line holding nothing but hashes previews as a paragraph
      // while MDEx would render an (invisible, empty) heading.
      var headingMatch = text.match(/^(#{1,6})(?!#)[ \t]/);
      if (headingMatch) {
        kind = "h" + headingMatch[1].length;
        blockPrefixLen = headingMatch[0].length;
      }

      var inlineMatches = this._scanInlineMatches(text.slice(blockPrefixLen));
      // Shift positions to absolute (within the block's full source).
      for (var i = 0; i < inlineMatches.length; i++) {
        inlineMatches[i].start += blockPrefixLen;
        inlineMatches[i].end += blockPrefixLen;
      }

      return {
        kind: kind,
        blockPrefixLen: blockPrefixLen,
        inlineMatches: inlineMatches
      };
    },

    // Walk the inline-match tree the cursor sits in, outermost-first.
    // For nesting like `~~**bold**~~` with the cursor on "bold" this
    // returns [{del…}, {strong…}] so callers can build the active key,
    // snap to the outermost boundary on arrow-key entry, etc. Each
    // path entry carries absolute `start`/`end` positions (inside the
    // full source string) plus `delim` and `pattern` from the scan.
    _findActiveInlinePath: function (text, startOffset, caretOffset) {
      var path = [];
      var self = this;
      function recurse(segText, segOffset, inCode) {
        var matches = inCode ? [] : self._scanInlineMatches(segText);
        for (var i = 0; i < matches.length; i++) {
          var m = matches[i];
          var absStart = segOffset + m.start;
          var absEnd = segOffset + m.end;
          // An image or a chip has no inside for the caret to be in.
          if (m.pattern && m.pattern.type === "atom") continue;
          if (caretOffset >= absStart && caretOffset <= absEnd) {
            var openLen = m.openLen != null ? m.openLen : m.delim.length;
            var closeLen = m.closeLen != null ? m.closeLen : m.delim.length;
            path.push({
              start: absStart,
              end: absEnd,
              delim: m.delim,
              openLen: openLen,
              closeLen: closeLen,
              pattern: m.pattern
            });
            var bodyStart = segOffset + m.start + openLen;
            var bodyText = segText.slice(
              m.start + openLen,
              m.end - closeLen
            );
            recurse(bodyText, bodyStart, m.delim === "`");
            return;
          }
        }
      }
      recurse(text, startOffset);
      return path;
    },

    // Find every balanced inline-delimiter match (`**bold**`, `*it*`,
    // `~~strike~~`, `||spoiler||`, `` `code` ``, `***bi***`) inside
    // `text`. Returns non-overlapping match records sorted by start
    // position. Each record carries enough info (delim, pattern, body)
    // to render the match either as source-with-markers (when active)
    // or as the formatted element (when inactive).
    _scanInlineMatches: function (text) {
      // An escaped character is content: hidden from every pattern here,
      // at the same offset, and put back in what the matches carry.
      text = maskEscapes(text);
      var candidates = this._atomMatches(text);
      var patterns = this._autoFormatPatterns;
      // Wiki links first. In hybrid source mode a `[[Target|Alias]]` token
      // renders as its alias chip (the `[[`, target and `|` hidden in
      // marker spans) unless the caret is inside it — the same reveal
      // grammar `**bold**` follows. Without this the whole raw token —
      // easily 50+ chars when the target is an id — exploded into view the
      // moment the block entered source mode.
      if (this._wikiLinks && text.indexOf("[[") !== -1) {
        var wre = /\[\[([^\[\]|#]+?)(?:#([^\[\]|]+?))?(?:\|([^\[\]]+?))?\]\]/g;
        var wm;
        while ((wm = wre.exec(text)) !== null) {
          candidates.push({
            start: wm.index,
            end: wm.index + wm[0].length,
            delim: "[[",
            openLen: 2,
            closeLen: 2,
            pattern: { type: "wikilink" },
            body: wm[1],
            wikiTarget: wm[1],
            wikiHeading: wm[2] || "",
            wikiAlias: wm[3] || "",
            raw: wm[0]
          });
        }
      }
      // Mentions: `@[type:id|Label]` shows as "@Label" — the trigger and the
      // label plain, `[type:id|` and `]` in marker spans — unless the caret
      // is inside, like a wiki link. `\@[…]` is masked above, so an escaped
      // token never matches.
      if (this._mentions && (text.indexOf("@[") !== -1 || text.indexOf("#[") !== -1)) {
        var mre = new RegExp(this._MENTION_RE.source, "g");
        var mm;
        while ((mm = mre.exec(text)) !== null) {
          var bar = mm[0].lastIndexOf("|");
          candidates.push({
            start: mm.index,
            end: mm.index + mm[0].length,
            delim: mm[1] + "[",
            openLen: bar + 1,
            closeLen: 1,
            pattern: { type: "mention" },
            body: mm[4],
            raw: mm[0]
          });
        }
      }
      for (var i = 0; i < patterns.length; i++) {
        var p = patterns[i];
        if (p.type === "link") {
          // Asymmetric — opening is `[` (1 char), closing is `](url)`.
          var lFlags = p.regexAny.flags;
          if (lFlags.indexOf("g") === -1) lFlags += "g";
          var lre = new RegExp(p.regexAny.source, lFlags);
          var lm;
          while ((lm = lre.exec(text)) !== null) {
            if (lm[0].length === 0) {
              lre.lastIndex++;
              continue;
            }
            var closeLen = lm[0].length - 1 - lm[1].length; // ](url)
            candidates.push({
              start: lm.index,
              end: lm.index + lm[0].length,
              delim: "[",
              openLen: 1,
              closeLen: closeLen,
              pattern: p,
              body: lm[1],
              href: lm[2]
            });
          }
          continue;
        }
        var delim = p.type === "boldItalic" ? "***" : p.delim;
        if (!delim) continue;
        var flags = p.regexAny.flags;
        if (flags.indexOf("g") === -1) flags += "g";
        var re = new RegExp(p.regexAny.source, flags);
        var m;
        while ((m = re.exec(text)) !== null) {
          if (m[0].length === 0) {
            re.lastIndex++;
            continue;
          }
          var nm = withoutLead(m, p);
          candidates.push({
            start: nm.index,
            end: nm.index + nm[0].length,
            delim: delim,
            openLen: delim.length,
            closeLen: p.close ? p.close.length : delim.length,
            pattern: p,
            body: nm[1]
          });
        }
      }
      // Sort by start, prefer longer delims at the same start so
      // boldItalic (`***`) wins over strong (`**`).
      candidates.sort(function (a, b) {
        if (a.start !== b.start) return a.start - b.start;
        return b.delim.length - a.delim.length;
      });
      // Drop overlapping matches (first-found wins).
      var out = [];
      var lastEnd = 0;
      for (var k = 0; k < candidates.length; k++) {
        if (candidates[k].start >= lastEnd) {
          var c = candidates[k];
          if (c.href) c.href = unmaskEscapes(c.href, false);
          if (c.body) c.body = unmaskEscapes(c.body, true);
          if (c.raw) c.raw = unmaskEscapes(c.raw, true);
          if (c.wikiTarget) c.wikiTarget = unmaskEscapes(c.wikiTarget, false);
          if (c.wikiHeading) c.wikiHeading = unmaskEscapes(c.wikiHeading, false);
          if (c.wikiAlias) c.wikiAlias = unmaskEscapes(c.wikiAlias, false);
          out.push(c);
          lastEnd = c.end;
        }
      }
      return out;
    },

    // Markdown prefix for a block-level tag — heading hashes, etc. Empty
    // for paragraphs since they have no leading marker.
    _blockSourcePrefix: function (tag) {
      if (tag === "h1") return "# ";
      if (tag === "h2") return "## ";
      if (tag === "h3") return "### ";
      if (tag === "h4") return "#### ";
      if (tag === "h5") return "##### ";
      if (tag === "h6") return "###### ";
      return "";
    },

    // Walk a block's children depth-first, emitting markdown source for
    // inline content (text, `**bold**`, `*italic*`, `~~strike~~`,
    // `` `code` ``, `||spoiler||`, `[link](url)`, soft-break `<br>` as
    // `\n`). Tracks a cursor location: when we pass `cursorNode` at
    // `cursorOffset`, record the corresponding source-text offset.
    // Returns `{ source, cursorOffset }`. cursorOffset is the source
    // offset (or `source.length` if the cursor wasn't found).
    _serializeBlockInline: function (block, cursorNode, cursorOffset) {
      var source = "";
      var markers = [];
      // Where images and chips stand in the source: [start, end).
      var atoms = [];
      var cursorAt = -1;
      var self = this;
      // A block already in source form holds markdown; a rendered one holds
      // content, whose syntax characters have to be escaped on the way out.
      var escaping = !(block.hasAttribute && block.hasAttribute("data-leaf-source"));
      var codeDepth = 0;
      var linkDepth = 0;

      function noteCursor(absOffset) {
        if (cursorAt < 0) cursorAt = absOffset;
      }

      function pushMarker(text) {
        var start = source.length;
        source += text;
        markers.push([start, source.length]);
      }

      function walk(node) {
        var isElementCursor =
          node === cursorNode && node.nodeType === Node.ELEMENT_NODE;
        var children = node.childNodes;
        var prevWasBr = false;
        for (var i = 0; i < children.length; i++) {
          // Element-offset cursor lives BEFORE the child at this index.
          // Record source.length right before we serialize that child.
          if (isElementCursor && cursorOffset === i) {
            noteCursor(source.length);
          }
          var c = children[i];

          if (c.nodeType === Node.TEXT_NODE) {
            // Strip cursor-anchoring ZWSPs but preserve NBSPs verbatim —
            // `_refreshSourceBlock` rebuilds text nodes from this source
            // and Chrome needs NBSPs (not regular spaces) at trailing
            // positions, otherwise the trailing space collapses and the
            // next keystroke lands at the wrong offset (effectively
            // eating the space). `_scanSource` normalizes NBSP→space
            // for heading detection, and `_renderBlockFromSource` does
            // the same on exit, so the markdown output stays clean.
            var textPiece = c.textContent.replace(/​/g, "");
            // Earmark pretty-prints a literal "\n" text node after every
            // <br>; the <br> itself already emitted "\n", so keeping this
            // one doubles the break ("\n\n" splits the paragraph on
            // round-trip). Same guard as nodeToMarkdown's.
            if (prevWasBr) {
              textPiece = textPiece.replace(/^[\n\r\t]+/, "");
            }
            var unescaped = textPiece;
            if (escaping && codeDepth === 0) {
              textPiece = escapeInlineMarkdown(
                textPiece,
                linkDepth > 0,
                textPiece.indexOf("*") !== -1 && hasLoneAsteriskRun(block)
              );
              if (source.length === 0 || /\n$/.test(source)) {
                textPiece = escapeLineStart(textPiece);
              }
            }
            if (c === cursorNode) {
              // The caret's offset is in the text as it is shown; escaping
              // has put backslashes in front of it since.
              noteCursor(
                source.length +
                  (textPiece === unescaped
                    ? cursorOffset
                    : escapedOffset(unescaped, textPiece, cursorOffset))
              );
            }
            source += textPiece;
            prevWasBr = false;
            continue;
          }

          if (c.nodeType !== Node.ELEMENT_NODE) continue;

          var tag = c.tagName.toLowerCase();

          // Skip decoration-span debris from any old DOM state.
          if (
            c.classList &&
            c.classList.contains("leaf-syntax-decoration")
          ) {
            continue;
          }

          if (tag === "br") {
            // A solo `<br>` is the layout placeholder for an empty
            // block; emitting `\n` here would seed the source with a
            // stray newline and break round-tripping. Skip it. Real
            // soft-break `<br>`s inside non-empty paragraphs still
            // emit `\n` so multi-line content survives.
            var isPlaceholder =
              node === block && children.length === 1;
            if (isPlaceholder) {
              continue;
            }
            if (
              c.hasAttribute &&
              c.hasAttribute("data-leaf-filler")
            ) {
              continue;
            }
            source += "\n";
            prevWasBr = true;
            continue;
          }

          prevWasBr = false;

          // An inline preserved tag: the source it carries. Walked like an
          // unknown element it gave its label, and the tag was gone from
          // the document on the next keystroke (Leaf #31, #32).
          if (c.classList && c.classList.contains("leaf-atomic")) {
            if (c === cursorNode || (c.contains && c.contains(cursorNode))) {
              noteCursor(source.length);
            }
            var atomRaw = c.getAttribute("data-leaf-raw") || "";
            self._rememberAtom(atomRaw, c);
            atoms.push([source.length, source.length + atomRaw.length]);
            source += atomRaw;
            continue;
          }

          // An image has no text to walk; it is its markdown.
          if (tag === "img") {
            var imageSource = imageMarkdown(c);
            atoms.push([source.length, source.length + imageSource.length]);
            source += imageSource;
            continue;
          }

          if (tag === "a") {
            var href = c.getAttribute("href") || "";
            // A linked image is one thing, link and all.
            var linkedImage =
              c.childNodes.length === 1 &&
              c.firstChild.nodeType === Node.ELEMENT_NODE &&
              c.firstChild.tagName === "IMG";
            var linkStart = source.length;
            // If the `<a>` already carries source-mode marker spans
            // (built by `_buildSourceFragment`), walking will emit
            // their text directly — synthesizing extra `[` / `](url)`
            // via pushMarker would double up. Bare `<a>` (Earmark, or
            // `execCommand("createLink")`) has no marker children, so
            // we synthesize them.
            linkDepth++;
            if (self._hasMarkerChildren(c)) {
              walk(c);
            } else if (refLinkMarkdown(c, "") !== null) {
              // A reference-style link keeps its form (#16); its label
              // part is markup, like `](url)` is for an inline one.
              var refTail = refLinkMarkdown(c, "").slice(1);
              pushMarker("[");
              walk(c);
              pushMarker(refTail);
            } else {
              pushMarker("[");
              walk(c);
              pushMarker("](" + href + ")");
            }
            linkDepth--;
            if (linkedImage) {
              atoms.pop();
              atoms.push([linkStart, source.length]);
            }
            continue;
          }

          // A footnote marker or link definition chip: its source (#13, #16).
          if (c.hasAttribute && c.hasAttribute("data-leaf-md")) {
            if (c === cursorNode || (c.contains && c.contains(cursorNode))) {
              noteCursor(source.length);
            }
            source += c.getAttribute("data-leaf-md");
            prevWasBr = false;
            continue;
          }

          // A wiki link's SOURCE is `[[Target|Alias]]`, while its text is the
          // label. Walking it would put the label into the source and lose the
          // link — the same trap as in `convertNode`. Emit what it carries.
          //
          // Except in source form: there every character of the source sits
          // in the span as text (`[[`, the target and `|` in marker spans),
          // and it is the LIVE source — the caret is inside it, and closing a
          // link with `]]` leaves the caret at the end of the closing marker,
          // so the next keystrokes land in the span. The stored raw is the
          // source as it was when the span was built; emitting it dropped
          // everything typed since (`A [[B]] C` saved as `A [[B]]`). Walk it,
          // verbatim, which also keeps the caret where it was typed.
          if (
            c.classList &&
            c.classList.contains("leaf-wikilink") &&
            self._hasMarkerChildren(c)
          ) {
            var wasEscaping = escaping;
            escaping = false;
            walk(c);
            escaping = wasEscaping;
            continue;
          }
          if (c.classList && c.classList.contains("leaf-wikilink")) {
            // A rendered chip carries no markers, so a caret inside its label
            // has no source position of its own: it maps to the token's
            // START — the next rebuild then renders the token active with the
            // caret at its front, instead of losing the caret to the end of
            // the block.
            if (c === cursorNode || (c.contains && c.contains(cursorNode))) {
              noteCursor(source.length);
            }
            source += c.getAttribute("data-leaf-wikilink-raw") || c.textContent;
            prevWasBr = false;
            continue;
          }

          var delim = self._delimiterFor(c);
          if (delim) {
            if (delim === "`") codeDepth++;
            if (self._hasMarkerChildren(c)) {
              walk(c);
            } else {
              pushMarker(delim);
              walk(c);
              pushMarker(delim);
            }
            if (delim === "`") codeDepth--;
            continue;
          }

          // Inline HTML with no markdown form: its tags, as markers.
          if (INLINE_HTML_TAGS[tag]) {
            if (self._hasMarkerChildren(c)) {
              walk(c);
            } else {
              pushMarker("<" + tag + ">");
              walk(c);
              pushMarker("</" + tag + ">");
            }
            continue;
          }

          // Unknown inline tag — recurse into it without wrapping.
          walk(c);
        }

        // Element-offset cursor lands at the END (children.length).
        if (isElementCursor && cursorOffset === children.length) {
          noteCursor(source.length);
        }
      }

      walk(block);
      if (cursorAt < 0) cursorAt = source.length;
      return {
        source: source,
        markers: markers,
        atoms: atoms,
        cursorOffset: cursorAt
      };
    },

    // Parse a markdown source line back into a rendered block element.
    // Detects leading `#{1,6} ` for headings, `---` for HR, otherwise
    // returns a `<p>` with inline markdown parsed via the existing
    // `_buildFormattedFragment`. Broken syntax (no closing delim, weird
    // prefix like `#$ `) just stays as plain text inside a `<p>` — no
    // healing.
    _renderBlockFromSource: function (sourceText) {
      // Normalize NBSP → regular space first. Chrome auto-converts the
      // typed trailing space inside a contenteditable to U+00A0, which
      // otherwise breaks the heading regex (the literal ` ` doesn't
      // match NBSP) and drops the rendered block back to a plain `<p>`.
      var text = sourceText.replace(/\u00a0/g, " ");
      var tagName = "p";

      // A block that is exactly one preserved custom tag exits to its
      // atomic chip \u2014 the same pretty form a full reload produces \u2014 instead
      // of sitting as raw text until someone refreshes the page. The
      // toolbar's insert_markdown path already built the chip at insert
      // time; a HAND-TYPED <Hero ... /> deserves the same the moment the
      // cursor leaves the line.
      var chipHtml = this._maybeAtomicChip(text);
      if (chipHtml) {
        var chipHost = document.createElement("p");
        chipHost.innerHTML = chipHtml;
        return chipHost;
      }

      // Heading: leading `#`s (1-6, no 7th) followed by a required space
      // or tab. Kept in lockstep with `_scanSource` so the live-edit
      // display and the rendered form agree. `##h` exits to `<p>##h</p>`,
      // matching what the server actually stores.
      var headingMatch = text.match(/^(#{1,6})(?!#)[ \t](.*)$/);
      if (headingMatch) {
        tagName = "h" + headingMatch[1].length;
        text = headingMatch[2];
      }

      // Horizontal rule (only when the source block is *exactly* the
      // dashes). Otherwise treat as plain text.
      if (sourceText.match(/^-{3,}$/)) {
        return document.createElement("hr");
      }

      var block = document.createElement(tagName);
      var nodes = this._buildFormattedFragment(text);
      for (var i = 0; i < nodes.length; i++) block.appendChild(nodes[i]);

      if (!block.firstChild) {
        block.innerHTML = "<br>";
      }
      return block;
    },

    _addDelimitersTo: function (el) {
      var delim = this._delimiterFor(el);
      if (!delim) return;

      // One span per char so the cursor stops at each char boundary when
      // arrow-keying. Spans are editable plain text — no contenteditable=
      // false (which made cursor stepping unreliable across browsers).
      for (var i = delim.length - 1; i >= 0; i--) {
        var leading = document.createElement("span");
        leading.className = "leaf-syntax-decoration";
        leading.setAttribute("data-leaf-syntax-decoration", "");
        leading.textContent = delim[i];
        el.insertBefore(leading, el.firstChild);
      }
      for (var j = 0; j < delim.length; j++) {
        var trailing = document.createElement("span");
        trailing.className = "leaf-syntax-decoration";
        trailing.setAttribute("data-leaf-syntax-decoration", "");
        trailing.textContent = delim[j];
        el.appendChild(trailing);
      }
    },

    _removeDelimitersFrom: function (el) {
      if (!el) return;
      var spans = el.querySelectorAll(".leaf-syntax-decoration");
      for (var k = 0; k < spans.length; k++) {
        var s = spans[k];
        if (s.parentNode) s.parentNode.removeChild(s);
      }
    },

    // -- Sticky toolbar --

    _getStickyTopOffset: function () {
      var maxBottom = 0;
      var candidates = document.querySelectorAll(
        "header, nav, [data-navbar], .navbar"
      );
      for (var i = 0; i < candidates.length; i++) {
        var el = candidates[i];
        var style = window.getComputedStyle(el);
        var pos = style.position;
        if (
          (pos === "fixed" || pos === "sticky") &&
          parseInt(style.top, 10) <= 0
        ) {
          var bottom = el.getBoundingClientRect().bottom;
          if (bottom > maxBottom) maxBottom = bottom;
        }
      }
      return maxBottom;
    },

    // Scroll the editor (and the page, when it is the page that scrolls) just
    // enough to show the caret. A caret in an empty new block has no box of
    // its own, so the block's is used.
    _scrollCaretIntoView: function () {
      var box = this._visualEl;
      var sel = window.getSelection();
      if (!box || !sel || !sel.rangeCount) return;
      var range = sel.getRangeAt(0);
      if (!box.contains(range.startContainer)) return;

      var caretRect = function () {
        var r = range.getBoundingClientRect();
        if (r && (r.height > 0 || r.top !== 0 || r.bottom !== 0)) return r;
        var node = range.startContainer;
        var el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
        if (node.nodeType === Node.ELEMENT_NODE) {
          var child = node.childNodes[range.startOffset] || node.childNodes[range.startOffset - 1];
          if (child && child.nodeType === Node.ELEMENT_NODE) el = child;
        }
        return el ? el.getBoundingClientRect() : null;
      };
      var PAD = 8;

      var rect = caretRect();
      if (!rect) return;
      if (box.scrollHeight > box.clientHeight + 1) {
        var b = box.getBoundingClientRect();
        if (rect.bottom > b.bottom - PAD) {
          box.scrollTop += rect.bottom - b.bottom + PAD;
        } else if (rect.top < b.top + PAD) {
          box.scrollTop -= b.top + PAD - rect.top;
        }
        rect = caretRect();
        if (!rect) return;
      }

      var top = this._getStickyTopOffset ? this._getStickyTopOffset() : 0;
      if (rect.bottom > window.innerHeight - PAD) {
        window.scrollBy(0, rect.bottom - window.innerHeight + PAD);
      } else if (rect.top < top + PAD) {
        window.scrollBy(0, rect.top - top - PAD);
      }
    },

    _restoreToolbarState: function () {
      var saved = this._toolbarState;
      this._toolbarState = null;
      var toolbar = this.el.querySelector("[data-visual-toolbar]");
      if (!saved || !toolbar) return;

      if (saved.compactModes) toolbar.dataset.compactModes = saved.compactModes;
      else delete toolbar.dataset.compactModes;
      if (saved.overflowLevel) toolbar.dataset.toolbarOverflowLevel = saved.overflowLevel;
      else delete toolbar.dataset.toolbarOverflowLevel;

      // The patch may have dropped the placeholder (it is not in the
      // server's markup) or swapped the toolbar element itself.
      if (this._stickyToolbarEl !== toolbar) this._stickyToolbarEl = toolbar;
      var placeholder = this._stickyPlaceholder;
      if (placeholder && (placeholder.parentNode !== toolbar.parentNode ||
          placeholder.nextSibling !== toolbar)) {
        toolbar.parentNode.insertBefore(placeholder, toolbar);
      }
      if (saved.anchor) toolbar.classList.add("leaf-toolbar-anchor");
      if (saved.sticky) {
        toolbar.classList.add("leaf-toolbar-sticky");
        toolbar.style.width = saved.width;
        toolbar.style.top = saved.top;
      }
    },

    // The placeholder holds the toolbar's whole box — margins too — while the
    // toolbar is fixed, so sticking and unsticking never move what is below.
    _sizeStickyPlaceholder: function (toolbar, placeholder) {
      var rect = toolbar.getBoundingClientRect();
      var cs = window.getComputedStyle ? window.getComputedStyle(toolbar) : null;
      placeholder.style.height = rect.height + "px";
      placeholder.style.marginTop = cs ? cs.marginTop : "";
      placeholder.style.marginBottom = cs ? cs.marginBottom : "";
    },

    _setupStickyToolbar: function () {
      var self = this;
      this._stickyToolbarEl = this.el.querySelector("[data-visual-toolbar]");
      if (!this._stickyToolbarEl) return;

      // The browser's scroll anchoring may pick anything in the editor — a
      // paragraph under the toolbar — and "correct" the scroll by the
      // toolbar's height when it sticks or unsticks, which re-runs the check
      // against a moved layout. Nothing in the editor is a good anchor for
      // the page; the page keeps anchoring on what is around it.
      this.el.style.overflowAnchor = "none";

      // Create placeholder to prevent layout shift when toolbar becomes fixed
      this._stickyPlaceholder = document.createElement("div");
      this._stickyPlaceholder.className = "leaf-toolbar-placeholder";
      this._stickyPlaceholder.style.display = "none";
      this._stickyToolbarEl.parentNode.insertBefore(
        this._stickyPlaceholder,
        this._stickyToolbarEl
      );

      this._stickyScrollHandler = function () {
        var toolbar = self._stickyToolbarEl;
        var placeholder = self._stickyPlaceholder;

        // A toolbar the layout hides (a narrow editor shows the compact one
        // instead) has nothing to pin, and a placeholder standing in for it
        // would only push the page around.
        if (toolbar.offsetParent === null && !toolbar.classList.contains("leaf-toolbar-sticky")) {
          placeholder.style.display = "none";
          return;
        }
        var editorRect = self.el.getBoundingClientRect();
        var toolbarHeight = toolbar.offsetHeight;
        var topOffset = self._getStickyTopOffset();

        // Use placeholder position as the toolbar's natural position when sticky
        var isSticky = toolbar.classList.contains("leaf-toolbar-sticky");
        var refRect = isSticky
          ? placeholder.getBoundingClientRect()
          : toolbar.getBoundingClientRect();

        // Some slack before letting go, so a pixel or two of layout shift at
        // the editor's bottom edge cannot flip the state back and forth.
        var HYSTERESIS = 4;
        var stay = isSticky
          ? refRect.top < topOffset + HYSTERESIS &&
            editorRect.bottom > toolbarHeight + topOffset - HYSTERESIS
          : refRect.top < topOffset &&
            editorRect.bottom > toolbarHeight + topOffset;

        if (stay) {
          if (!isSticky) {
            self._sizeStickyPlaceholder(toolbar, placeholder);
            placeholder.style.display = "block";
            toolbar.style.width = self.el.offsetWidth + "px";
            toolbar.style.top = topOffset + "px";
            toolbar.classList.add("leaf-toolbar-sticky");
          } else {
            // Update width and top offset on resize
            toolbar.style.width = self.el.offsetWidth + "px";
            toolbar.style.top = topOffset + "px";
          }
        } else {
          if (isSticky) {
            toolbar.classList.remove("leaf-toolbar-sticky");
            toolbar.style.width = "";
            toolbar.style.top = "";
            placeholder.style.display = "none";
          }
        }
      };

      // Once per frame: a fast scroll fires many events between paints, and
      // each one measuring layout is wasted work.
      var check = this._stickyScrollHandler;
      var queued = false;
      this._stickyScrollListener = function () {
        if (queued) return;
        queued = true;
        (window.requestAnimationFrame || setTimeout)(function () {
          queued = false;
          if (self._stickyScrollHandler === check) check();
        });
      };

      window.addEventListener("scroll", this._stickyScrollListener, {
        passive: true,
      });
      window.addEventListener("resize", this._stickyScrollListener, {
        passive: true,
      });
    },

    _cleanupStickyToolbar: function () {
      if (this._stickyScrollListener) {
        window.removeEventListener("scroll", this._stickyScrollListener);
        window.removeEventListener("resize", this._stickyScrollListener);
        this._stickyScrollListener = null;
      }
      this._stickyScrollHandler = null;
      if (this._stickyPlaceholder && this._stickyPlaceholder.parentNode) {
        this._stickyPlaceholder.parentNode.removeChild(this._stickyPlaceholder);
        this._stickyPlaceholder = null;
      }
      if (this._stickyToolbarEl) {
        this._stickyToolbarEl.classList.remove("leaf-toolbar-sticky");
        this._stickyToolbarEl.style.width = "";
        this._stickyToolbarEl.style.top = "";
        this._stickyToolbarEl = null;
      }
    },

    // -- Fullscreen toggle --
    //
    // Uses the browser Fullscreen API (`element.requestFullscreen`) so the
    // host fills the screen at OS level — browser chrome (tabs, address
    // bar, OS task bar) hides, exactly like Fresco's nav button. Escape
    // and OS-level exit gestures are handled natively by the browser.
    //
    // Source of truth is `document.fullscreenElement`. The `fullscreenchange`
    // listener (attached in `mounted`) reflects browser state into the
    // `data-leaf-fullscreen='true'` attribute, which drives the CSS that
    // flexes the inner toolbar/body/footer layout so the editor body
    // absorbs the new height. F11, Escape, the button, and any external
    // `exitFullscreen()` call all keep our UI in sync because they all
    // route through the same change event.

    _toggleFullscreen: function () {
      if (this._fullscreenElement() === this.el) {
        this._exitFullscreen();
      } else {
        this._requestFullscreen(this.el);
      }
    },

    // Fullscreen API wrappers with Safari webkit prefix fallbacks. The
    // request is a user-gesture-only API; click handlers always satisfy
    // that, so a rejection in practice means the document or iframe
    // disallows it. We swallow errors silently — falling back to the
    // old CSS-pin path is possible but not warranted yet.
    _requestFullscreen: function (el) {
      var fn = el.requestFullscreen || el.webkitRequestFullscreen ||
        el.mozRequestFullScreen || el.msRequestFullscreen;
      if (fn) { try { return fn.call(el); } catch (_) { } }
    },

    _exitFullscreen: function () {
      var fn = document.exitFullscreen || document.webkitExitFullscreen ||
        document.mozCancelFullScreen || document.msExitFullscreen;
      if (fn) { try { return fn.call(document); } catch (_) { } }
    },

    _fullscreenElement: function () {
      return document.fullscreenElement ||
        document.webkitFullscreenElement ||
        document.mozFullScreenElement ||
        document.msFullscreenElement || null;
    },

    // =====================================================================
    // Bookmarks: a delayed edit to a passage the writer chose (#15)
    // =====================================================================
    //
    // A host action (a `toolbar_extra` button) can take a while to answer —
    // a proofreading proposal, say — and the writer keeps working meanwhile.
    // The bookmark is the selection as a range of the document's markdown,
    // with the document it was taken from. Every content push moves it past
    // edits made elsewhere and marks it stale when an edit touches it, so a
    // later `apply_bookmark` either replaces exactly that passage, or
    // reports a conflict and changes nothing.

    _BOOKMARK_LIMIT: 20,

    _createBookmark: function () {
      var range = this._selectionMarkdownRange();
      if (!range) return null;
      if (!this._bookmarks) this._bookmarks = {};
      this._bookmarkSeq = (this._bookmarkSeq || 0) + 1;
      var id = "bm-" + this._bookmarkSeq + "-" + Math.random().toString(36).slice(2, 8);
      var mark = {
        id: id,
        snapshot: range.markdown,
        start: range.start,
        end: range.end,
        selected: range.markdown.slice(range.start, range.end),
        stale: false
      };
      this._bookmarks[id] = mark;
      // Oldest first out: a host that never answers does not grow this.
      var ids = Object.keys(this._bookmarks);
      if (ids.length > this._BOOKMARK_LIMIT) delete this._bookmarks[ids[0]];
      return mark;
    },

    // The selection as offsets into `_currentMarkdown()`. A textarea's are
    // its own; in the visual surface two private-use characters are put at
    // the selection's ends in a copy of the DOM, the copy is serialized, and
    // where they land is the answer — the same serializer, so the same
    // escaping and the same block joins. Null when there is no selection in
    // the editor, or when the marks changed the serialization (they never
    // should: they are not punctuation).
    _selectionMarkdownRange: function () {
      if (this._mode === "html") return null;
      var md = this._currentMarkdown();

      if (this._mode === "markdown") {
        var ta = this._getMarkdownTextarea();
        if (!ta) return null;
        return { markdown: md, start: ta.selectionStart, end: ta.selectionEnd };
      }

      var root = this._visualEl;
      var sel = window.getSelection();
      if (!root || !sel || !sel.rangeCount) return null;
      var r = sel.getRangeAt(0);
      if (!root.contains(r.startContainer) || !root.contains(r.endContainer)) return null;

      function path(node) {
        var p = [];
        while (node && node !== root) {
          p.unshift(Array.prototype.indexOf.call(node.parentNode.childNodes, node));
          node = node.parentNode;
        }
        return p;
      }
      var clone = root.cloneNode(true);
      function at(p) {
        var n = clone;
        for (var i = 0; i < p.length; i++) n = n.childNodes[p[i]];
        return n;
      }
      function mark(node, offset, ch) {
        if (node.nodeType === Node.TEXT_NODE) {
          node.insertData(offset, ch);
        } else {
          node.insertBefore(document.createTextNode(ch), node.childNodes[offset] || null);
        }
      }
      var A = "";
      var B = "";
      // The end first: a mark inserted before it in the same node would
      // move its offset.
      mark(at(path(r.endContainer)), r.endOffset, B);
      mark(at(path(r.startContainer)), r.startOffset, A);

      var marked = htmlToMarkdown(clone.innerHTML);
      var a = marked.indexOf(A);
      var b = marked.indexOf(B);
      if (a < 0 || b < 0 || b < a) return null;
      var start = a;
      var end = b - 1;
      if (marked.replace(A, "").replace(B, "") !== md) return null;
      return { markdown: md, start: start, end: end };
    },

    // Move every bookmark from the document it last saw to `markdown`. One
    // edited region (the common prefix and suffix tell where): before the
    // passage, it shifts; after, nothing; through it, the bookmark is stale.
    // A caret bookmark with text typed exactly at it moves past that text.
    _trackBookmarks: function (markdown) {
      if (!this._bookmarks) return;
      for (var id in this._bookmarks) {
        var b = this._bookmarks[id];
        if (b.stale || b.snapshot === markdown) continue;
        var old = b.snapshot;
        var max = Math.min(old.length, markdown.length);
        var p = 0;
        while (p < max && old.charCodeAt(p) === markdown.charCodeAt(p)) p++;
        var sfx = 0;
        while (
          sfx < max - p &&
          old.charCodeAt(old.length - 1 - sfx) === markdown.charCodeAt(markdown.length - 1 - sfx)
        ) {
          sfx++;
        }
        var oldEnd = old.length - sfx;
        var delta = markdown.length - old.length;
        if (oldEnd <= b.start) {
          b.start += delta;
          b.end += delta;
        } else if (p >= b.end) {
          // After the passage: it stays where it is.
        } else {
          b.stale = true;
        }
        b.snapshot = markdown;
      }
    },

    // `send_update(Leaf, action: :apply_bookmark, bookmark: id, markdown: md)`.
    // Replaces the passage with `replacement` as one undoable edit, through
    // the ordinary change push, and tells the host how it went:
    // `{:leaf_bookmark, %{bookmark: id, status: :applied | :conflict |
    // :unknown | :unsupported}}`. Visual and hybrid need the server to draw
    // the new document; if the writer typed while it did, the passage is
    // found again and the render asked for once more.
    _applyBookmark: function (id, replacement, attempt) {
      var self = this;
      var report = function (status) {
        if (self._bookmarks) delete self._bookmarks[id];
        self.pushEventTo(self.el, "bookmark_result", { bookmark: id, status: status });
      };
      var b = this._bookmarks && this._bookmarks[id];
      if (!b) return report("unknown");
      if (this._mode === "html" || this._readonly) return report("unsupported");
      if (this._mode === "hybrid") this._exitAllSourceMode();

      var cur = this._currentMarkdown();
      this._trackBookmarks(cur);
      if (b.stale || cur.slice(b.start, b.end) !== b.selected) return report("conflict");

      if (this._mode === "markdown") {
        var ta = this._getMarkdownTextarea();
        if (!ta) return report("unsupported");
        this._historyCaptureNow("bookmark");
        // "preserve": the writer's caret stays on its text — before the
        // passage untouched, after it shifted, inside it at its end.
        ta.setRangeText(replacement, b.start, b.end, "preserve");
        this._historyCaptureNow("bookmark");
        this._syncFormInput(ta.value);
        this._debouncedPushMarkdownChange(ta.value);
        this._updateCounts();
        return report("applied");
      }

      var next = cur.slice(0, b.start) + replacement + cur.slice(b.end);
      this.pushEventTo(this.el, "bookmark_render", { markdown: next }, function (reply) {
        if (!self._bookmarks || self._bookmarks[id] !== b) return;
        if (self._currentMarkdown() !== cur) {
          // The writer typed while the server drew it: start over.
          if (attempt < 3) return self._applyBookmark(id, replacement, attempt + 1);
          return report("conflict");
        }
        self._replaceVisualDocument((reply && reply.html) || "<p><br></p>");
        report("applied");
      });
    },

    // The whole visual document replaced as one undoable edit, with the
    // writer's caret kept on its text: what changed is the stretch between
    // the old and new text's common prefix and suffix, and a caret past it
    // moves by the difference.
    _replaceVisualDocument: function (html) {
      var root = this._visualEl;
      var sel = this._historySelection();
      var oldText = root.textContent;

      this._historyCaptureNow("bookmark");
      root.innerHTML = html;
      this._normalizeRenderedHtml(root);
      this._ensureListItemPlaceholders(root);
      this._resolveWikiLinks();
      this._sourceBlock = null;
      this._dragHandleBlock = null;

      var newText = root.textContent;
      var max = Math.min(oldText.length, newText.length);
      var p = 0;
      while (p < max && oldText.charCodeAt(p) === newText.charCodeAt(p)) p++;
      var sfx = 0;
      while (
        sfx < max - p &&
        oldText.charCodeAt(oldText.length - 1 - sfx) === newText.charCodeAt(newText.length - 1 - sfx)
      ) {
        sfx++;
      }
      var oldEnd = oldText.length - sfx;
      var newEnd = newText.length - sfx;
      var move = function (o) {
        if (o <= p) return o;
        if (o >= oldEnd) return o + (newEnd - oldEnd);
        return newEnd;
      };
      if (sel && document.activeElement === root) {
        this._historyRestoreSelection(
          { mode: this._mode, selection: { start: move(sel.start), end: move(sel.end) } },
          root
        );
      }

      this._historyCaptureNow("bookmark");
      this._updateCounts();
      this._debouncedPushVisualChange();
    },

    // The writer's appearance (#12): `data-appearance`, the JSON of
    // `Leaf.Appearance.normalize/1`, applied to the writing surfaces — the
    // visual surface and the two source textareas — as inline style
    // properties through CSSOM, which a strict style policy allows. Only
    // the text reflows: no content changes, so the caret, the selection
    // and the dirty state stay as they were. Runs on mount and after every
    // patch — every patch, because a patch of a textarea the server renders
    // drops the style properties set on it. Setting an unchanged value
    // costs no layout.
    _applyAppearance: function () {
      var raw = this.el.dataset.appearance || "{}";
      var a;
      try {
        a = JSON.parse(raw) || {};
      } catch (_) {
        a = {};
      }

      var surfaces = [
        this.el.querySelector("[data-editor-visual]"),
        this._getMarkdownTextarea && this._getMarkdownTextarea(),
        this._getHtmlTextarea && this._getHtmlTextarea()
      ];

      for (var i = 0; i < surfaces.length; i++) {
        var el = surfaces[i];
        if (!el) continue;
        var st = el.style;
        // The surface's own side padding, read once before any column width
        // is applied, is the least it keeps.
        if (!el._leafBasePad) {
          st.removeProperty("padding-left");
          st.removeProperty("padding-right");
          var cs = window.getComputedStyle(el);
          el._leafBasePad = {
            left: cs.paddingLeft || "0px",
            right: cs.paddingRight || "0px"
          };
        }
        this._setStyle(st, "font-family", a.font_family);
        this._setStyle(st, "font-size", a.font_size);
        this._setStyle(st, "line-height", a.line_height);
        // The column: a maximum width for the text, centred, made from side
        // padding so the scrollbar stays at the editor's edge and the
        // toolbar keeps its width. `max()` keeps at least the default
        // padding, so on a screen narrower than the column nothing grows
        // and nothing scrolls sideways.
        if (a.column_width) {
          var half = "calc((100% - " + a.column_width + ") / 2)";
          st.setProperty("padding-left", "max(" + el._leafBasePad.left + ", " + half + ")");
          st.setProperty("padding-right", "max(" + el._leafBasePad.right + ", " + half + ")");
        } else {
          st.removeProperty("padding-left");
          st.removeProperty("padding-right");
        }
      }
    },

    _setStyle: function (style, prop, value) {
      if (value) style.setProperty(prop, value);
      else style.removeProperty(prop);
    },

    // Reflect `document.fullscreenElement` into our DOM. Called from the
    // `fullscreenchange` listener attached in `mounted`.
    _syncFullscreenState: function () {
      var on = this._fullscreenElement() === this.el;
      var btn = this.el.querySelector("[data-leaf-fullscreen-btn]");
      var enterIcon = btn && btn.querySelector("[data-leaf-fullscreen-enter]");
      var exitIcon = btn && btn.querySelector("[data-leaf-fullscreen-exit]");

      if (on) {
        this.el.setAttribute("data-leaf-fullscreen", "true");
        if (btn) btn.title = tr("Exit fullscreen");
        if (enterIcon) enterIcon.style.display = "none";
        if (exitIcon) exitIcon.style.display = "";
      } else {
        this.el.removeAttribute("data-leaf-fullscreen");
        if (btn) btn.title = tr("Toggle fullscreen");
        if (enterIcon) enterIcon.style.display = "";
        if (exitIcon) exitIcon.style.display = "none";
      }
    },

    // =====================================================================
    // Undo / redo history
    // =====================================================================
    //
    // Leaf owns its history rather than delegating to the browser's, because
    // the native stack cannot survive how this editor works:
    //
    //   * Every mode switch, every markdown→visual sync from the server and
    //     every `set_content` replaces the surface's content wholesale.
    //     Assigning `innerHTML` (or `value`) discards the native stack
    //     entirely — the same trap `replaceRange` was written to avoid on the
    //     textarea side, never addressed on the contenteditable side.
    //   * `document.execCommand("undo")` only knows about edits execCommand
    //     itself made. Leaf edits the DOM directly in many places (hybrid
    //     source blocks, atomic tags, select-all delete), and none of that was
    //     ever undoable.
    //   * The textarea and the contenteditable keep SEPARATE native stacks, so
    //     undo silently meant different things per tab and could never cross a
    //     mode switch.
    //
    // The model is one array of snapshots plus a cursor, which is what makes
    // redo fall out for free: undo walks the cursor back, redo walks it
    // forward, and a fresh edit truncates whatever was ahead.
    //
    // A snapshot stores the RAW content of whichever surface was active, so
    // restoring is a straight assignment with no conversion — markdown does
    // not have to round-trip through the server to undo a keystroke. The mode
    // rides along, so undoing across a mode switch returns you to the mode the
    // edit happened in, which is the only honest answer: the content of that
    // step only exists in that representation.

    _HISTORY_LIMIT: 200,

    _historyInit: function () {
      this._history = [];
      this._historyIndex = -1;
      this._historyTimer = null;
      // Set while restoring so the input events a restore fires cannot be
      // captured as new edits — that would append the state we just undid and
      // make undo appear to do nothing.
      this._historyRestoring = false;
      this._historyCaptureNow("init");
    },

    // Content of the surface the given mode edits. One place that knows the
    // mapping, so capture and restore cannot disagree about it.
    _historySurface: function (mode) {
      mode = mode || this._mode;

      if (mode === "markdown") return this._getMarkdownTextarea();
      if (mode === "html") return this._getHtmlTextarea();
      return this._visualEl;
    },

    _historyRead: function (mode) {
      var el = this._historySurface(mode);
      if (!el) return null;
      return mode === "markdown" || mode === "html" ? el.value : el.innerHTML;
    },

    // Debounced: a burst of typing collapses into one entry, so undo steps
    // through edits a person would recognise rather than one character at a
    // time.
    _historyCapture: function (reason) {
      if (this._historyRestoring || this._readonly) return;
      this._historyAtRest = false;

      var self = this;
      if (this._historyTimer) clearTimeout(this._historyTimer);
      this._historyTimer = setTimeout(function () {
        self._historyCaptureNow(reason);
      }, 350);
    },

    // Immediate capture. Used before anything structural — a toolbar action, a
    // select-all delete, a mode switch — so the step before it is on the stack
    // even if the debounce has not fired yet.
    _historyCaptureNow: function (reason) {
      if (this._historyRestoring || this._readonly) return;
      if (this._historyTimer) {
        clearTimeout(this._historyTimer);
        this._historyTimer = null;
      }
      if (!this._history) return;

      var content = this._historyRead(this._mode);
      if (content === null) return;

      var top = this._history[this._historyIndex];
      // Nothing changed — a toolbar action that was a no-op, or a second
      // capture for the same keystroke. Refresh the selection so undo still
      // returns the caret to where it most recently was.
      //
      // "Changed" is the document, not its markup: in hybrid mode the caret
      // entering a block redraws it in source form, which is different HTML
      // for the same markdown. Counted as an edit, it became an extra step
      // that the next undo spent restoring the same text — undo after a
      // bookmark apply (#15) "did nothing" the first time.
      var markdown = this._historyMarkdown(content);
      if (
        top &&
        top.mode === this._mode &&
        (top.content === content || (markdown !== undefined && top.markdown === markdown))
      ) {
        // The selection is an offset into THIS markup's text. Hybrid's
        // source form of the line has its markers as characters (`**`),
        // so the offset kept with the older, rendered markup put the caret
        // that many characters late after an undo.
        top.content = content;
        top.selection = this._historySelection();
        this._historyAtRest = true;
        return;
      }

      // A new edit invalidates any redo future.
      if (this._historyIndex < this._history.length - 1) {
        this._history.length = this._historyIndex + 1;
      }

      this._history.push({
        mode: this._mode,
        content: content,
        markdown: markdown,
        selection: this._historySelection(),
        reason: reason || "edit"
      });

      if (this._history.length > this._HISTORY_LIMIT) {
        // Drop the oldest. Snapshots are whole documents, so an unbounded
        // stack in a long editing session is a real memory cost.
        this._history.shift();
      }

      this._historyIndex = this._history.length - 1;
      this._historyAtRest = true;
      this._updateToolbarState();
    },

    // Before the first key of an edit: the step undo will return to is the
    // document as it is now, and the caret is where it is now. The entry
    // was taken when the last edit ended, and the caret has been moved
    // since without one; undoing the next edit put it back where the one
    // before had been made, or nowhere (Leaf #35). Once per pause, so the
    // keys that follow cost nothing.
    _historyNoteCaret: function () {
      if (!this._historyAtRest || this._historyTimer || this._historyRestoring) return;
      this._historyCaptureNow("caret");
      this._historyAtRest = false;
    },

    // The markdown a visual snapshot stands for, to tell a real edit from a
    // redraw. Undefined where it cannot be read — then only identical HTML
    // counts as unchanged, as before.
    _historyMarkdown: function (content) {
      if (this._mode === "markdown" || this._mode === "html") return content;
      try {
        return htmlToMarkdown(content);
      } catch (_) {
        return undefined;
      }
    },

    _historyCanUndo: function () {
      return !!this._history && this._historyIndex > 0;
    },

    _historyCanRedo: function () {
      return !!this._history && this._historyIndex < this._history.length - 1;
    },

    _historyUndo: function () {
      if (this._readonly) return false;
      // Flush any pending keystrokes first, or the most recent typing would
      // be skipped over instead of undone.
      this._historyCaptureNow("pre-undo");
      if (!this._historyCanUndo()) return false;

      this._historyIndex -= 1;
      this._historyApply(this._history[this._historyIndex]);
      return true;
    },

    _historyRedo: function () {
      if (this._readonly) return false;
      if (!this._historyCanRedo()) return false;

      this._historyIndex += 1;
      this._historyApply(this._history[this._historyIndex]);
      return true;
    },

    _historyApply: function (entry) {
      if (!entry) return;

      var self = this;
      this._historyRestoring = true;

      try {
        if (entry.mode !== this._mode) this._historySetMode(entry.mode);

        var el = this._historySurface(entry.mode);
        if (el) {
          if (entry.mode === "markdown" || entry.mode === "html") {
            el.value = entry.content;
          } else {
            el.innerHTML = entry.content;
          }
          this._historyRestoreSelection(entry, el);
        }
      } finally {
        // Cleared on a later tick: replacing content fires input events
        // asynchronously in some engines, and capturing those would append the
        // state we just restored.
        setTimeout(function () {
          self._historyRestoring = false;
        }, 0);
      }

      this._historyAfterApply(entry);
      this._updateToolbarState();
    },

    // Tell the server and the rest of the editor what changed, using the same
    // paths a manual edit would, so a host LiveView sees an undo exactly as it
    // sees typing.
    _historyAfterApply: function (entry) {
      if (entry.mode === "markdown") {
        var ta = this._getMarkdownTextarea();
        if (ta) this._debouncedPushMarkdownChange(ta.value);
      } else if (entry.mode === "html") {
        var html = this._getHtmlTextarea();
        if (html && this._debouncedPushHtmlChange) {
          this._debouncedPushHtmlChange(html.value);
        }
      } else {
        this._debouncedPushVisualChange();
      }

      if (this._updateCounts) this._updateCounts();
    },

    // ---- selection ------------------------------------------------------
    //
    // A textarea offset is just a number. A contenteditable caret is stored as
    // a character offset into the element's text, NOT as a node reference:
    // restoring replaces every node, so any node held from before is detached
    // by the time we would use it.

    _historySelection: function () {
      var mode = this._mode;

      if (mode === "markdown" || mode === "html") {
        var ta = this._historySurface(mode);
        if (!ta) return null;
        return { start: ta.selectionStart, end: ta.selectionEnd };
      }

      if (!this._visualEl) return null;

      var sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return null;

      var range = sel.getRangeAt(0);
      if (!this._visualEl.contains(range.startContainer)) return null;

      return {
        start: this._historyTextOffset(range.startContainer, range.startOffset),
        end: this._historyTextOffset(range.endContainer, range.endOffset)
      };
    },

    // Characters of text before (container, offset) within the editor.
    //
    // A Range does this correctly for both kinds of caret position: one inside
    // a text node, and one ON an element with a child index — which is where
    // the caret sits on any empty block. The previous version walked text
    // nodes and, when the container was an element the walk could not find,
    // called ITSELF with the same element: unconditional infinite recursion.
    // It threw "too much recursion" out of the capture that runs before every
    // toolbar action, so on an empty row the action never ran at all.
    _historyTextOffset: function (container, offset) {
      if (!container || !this._visualEl) return 0;

      try {
        var range = document.createRange();
        range.setStart(this._visualEl, 0);
        range.setEnd(container, offset);

        return range.toString().length;
      } catch (e) {
        // Container outside the editor, or an offset the node cannot take.
        return 0;
      }
    },

    _historyRestoreSelection: function (entry, el) {
      var sel = entry.selection;
      if (!sel) return;

      if (entry.mode === "markdown" || entry.mode === "html") {
        try {
          el.focus({ preventScroll: true });
          el.setSelectionRange(sel.start, sel.end);
        } catch (e) {
          /* a detached or hidden textarea — nothing to place */
        }
        return;
      }

      var start = this._historyNodeAt(sel.start);
      var end = sel.end === sel.start ? start : this._historyNodeAt(sel.end);
      if (!start) return;

      try {
        var range = document.createRange();
        range.setStart(start.node, start.offset);
        range.setEnd((end || start).node, (end || start).offset);

        var selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        this._visualEl.focus({ preventScroll: true });
      } catch (e) {
        /* content shifted under us — leave the caret where the browser put it */
      }
    },

    // Inverse of _historyTextOffset: character offset back to a text node.
    _historyNodeAt: function (offset) {
      if (!this._visualEl) return null;

      var walker = document.createTreeWalker(
        this._visualEl,
        NodeFilter.SHOW_TEXT,
        null,
        false
      );

      var count = 0;
      var node;
      var last = null;

      while ((node = walker.nextNode())) {
        var len = node.nodeValue.length;
        if (count + len >= offset) return { node: node, offset: offset - count };
        count += len;
        last = node;
      }

      if (last) return { node: last, offset: last.nodeValue.length };
      return { node: this._visualEl, offset: 0 };
    },

    // Undo can cross a mode switch, so applying an entry may have to change
    // mode first. Driving the existing tab click reuses everything that hangs
    // off a mode change — content sync, visibility, tab styling, the
    // `mode_changed` push — instead of half-reimplementing it here.
    _historySetMode: function (mode) {
      var tab = this.el.querySelector('[data-mode-tab="' + mode + '"]');

      if (tab) {
        tab.click();
        return;
      }

      // No switcher rendered (a single-mode editor, or a compact menu that is
      // closed). Fall back to the minimum that makes the surface usable.
      this._mode = mode;
      if (this._applyModeVisibility) this._applyModeVisibility(mode);
    },

    // A wholly new document — a host calling set_content. The previous
    // document's steps are not reachable from it, so keeping them would let
    // undo resurrect content the host has replaced.
    _historyReset: function () {
      this._history = [];
      this._historyIndex = -1;
      this._historyRestoring = false;
      this._historyCaptureNow("reset");
    },

    // Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z, Ctrl+Y. Shared by every surface so the
    // shortcut behaves the same in all four modes.
    _historyKeydown: function (e) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return false;

      var key = (e.key || "").toLowerCase();

      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        this._historyUndo();
        return true;
      }

      if ((key === "z" && e.shiftKey) || key === "y") {
        e.preventDefault();
        this._historyRedo();
        return true;
      }

      return false;
    },

    _execToolbarAction: function (action) {
      // Fullscreen is a view-only toggle; let it run regardless of
      // readonly state or current mode so users can expand the viewer
      // even when editing is disabled.
      if (action === "fullscreen") {
        this._toggleFullscreen();
        return;
      }

      // Export / copy are read-only operations — allowed in any mode, even
      // when editing is disabled.
      if (action === "copyMarkdown") {
        this._copyText(this._currentMarkdown());
        return;
      }
      if (action === "copyHtml") {
        this._copyText(this._currentHtml());
        return;
      }
      if (action === "downloadMarkdown") {
        this._downloadMarkdown();
        return;
      }

      if (this._readonly) return;

      // Snapshot before the action so it is undoable as one step, even if
      // the typing debounce has not fired yet.
      if (action !== "undo" && action !== "redo") {
        this._historyCaptureNow("toolbar:" + action);
      }

      if (this._mode === "markdown") {
        this._execMarkdownToolbarAction(action);
        if (action !== "undo" && action !== "redo") this._historyCapture("toolbar");
        return;
      }

      if (!this._visualEl) return;
      this._visualEl.focus({ preventScroll: true });

      // Snapshot existing formatting wrappers before the action so we can
      // diff against the post-action set to find the newly inserted one.
      // More reliable than guessing from post-action selection state.
      var preSnapshot = this._snapshotFormattingElements();

      // A selection in a hybrid source block toggles the markdown markers;
      // one inside a single bold/italic/strike wrapper is unwrapped by Leaf.
      if (
        this._MARKDOWN_INLINE[action] &&
        !(action === "bold" && this._isInsideHeading()) &&
        this._toggleInlineFormat(action)
      ) {
        if (!this._refreshHybridSourceBlockAfterToolbarAction()) {
          this._debouncedPushVisualChange();
        }
        return;
      }

      // These rebuild the caret's line as another kind of block, and used to
      // leave the caret at its end. It goes back to the letter it was on.
      var blockCaret =
        action === "bulletList" || action === "orderedList" ||
        action === "taskList" || action === "codeBlock" || action === "blockquote"
          ? this._captureBlockCaret()
          : null;

      switch (action) {
        case "bold":
          if (!this._isInsideHeading()) document.execCommand("bold", false, null);
          break;
        case "italic":
          document.execCommand("italic", false, null);
          break;
        case "strike":
          document.execCommand("strikeThrough", false, null);
          break;
        case "superscript":
          document.execCommand("superscript", false, null);
          break;
        case "subscript":
          document.execCommand("subscript", false, null);
          break;
        case "code":
          this._wrapSelectionWith("code");
          break;
        case "spoiler":
          this._toggleSpoiler();
          break;
        case "paragraph":
          this._toParagraph();
          break;
        case "heading1":
          this._toggleHeading("h1");
          break;
        case "heading2":
          this._toggleHeading("h2");
          break;
        case "heading3":
          this._toggleHeading("h3");
          break;
        case "heading4":
          this._toggleHeading("h4");
          break;
        case "heading5":
          this._toggleHeading("h5");
          break;
        case "heading6":
          this._toggleHeading("h6");
          break;
        case "bulletList":
          // Built by hand where execCommand has nothing to act on — an empty
          // line, an editor nobody has clicked into. The native command keeps
          // the cases it is better at: selections, toggling, kind-switching.
          if (!this._insertList("ul")) {
            this._renderSourceBlockKeepingSelection();
            document.execCommand("insertUnorderedList", false, null);
            this._repairBlockStructure();
          }
          break;
        case "orderedList":
          if (!this._insertList("ol")) {
            this._renderSourceBlockKeepingSelection();
            document.execCommand("insertOrderedList", false, null);
            this._repairBlockStructure();
          }
          break;
        case "indent":
          // execCommand("indent") on a list item produces invalid DOM
          // (nested list as sibling of the li, or a bare <p> inside the
          // list) that used to lose the item on serialization. Build the
          // valid li > list nesting ourselves; non-list blocks keep the
          // native behavior.
          if (!this._indentListItem()) {
            document.execCommand("indent", false, null);
          }
          break;
        case "outdent":
          if (!this._outdentListItem()) {
            document.execCommand("outdent", false, null);
          }
          break;
        case "blockquote":
          this._toggleBlockquote();
          break;
        case "codeBlock":
          this._insertCodeBlock();
          break;
        case "detailsBlock":
          this._insertDetailsBlock();
          break;
        case "taskList":
          this._insertTaskList();
          break;
        case "callout":
          this._insertCallout("note");
          break;
        case "horizontalRule":
          this._insertHorizontalRule();
          break;
        case "table":
          this._insertTable();
          break;
        case "tableAddRow":
          this._tableAddRow();
          break;
        case "tableRemoveRow":
          this._tableRemoveRow();
          break;
        case "tableAddCol":
          this._tableAddCol();
          break;
        case "tableRemoveCol":
          this._tableRemoveCol();
          break;
        case "tableAlignLeft":
          this._tableSetAlign("left");
          break;
        case "tableAlignCenter":
          this._tableSetAlign("center");
          break;
        case "tableAlignRight":
          this._tableSetAlign("right");
          break;
        case "tableToggleHeader":
          this._tableToggleHeader();
          break;
        case "link":
          if (!this._denyLinks) this._insertLink();
          break;
        case "emoji":
          this._openEmojiPicker();
          return; // skip updateToolbarState/push — picker handles it
        case "symbols":
          this._openSymbolPicker();
          return;
        case "insert-image":
          if (this._denyImages) break;
          if (this._hasUpload) {
            this.pushEventTo(this.el, "insert_request", {
              editor_id: this._editorId,
              type: "image",
            });
          } else {
            this._openImageUrlDialog();
            return;
          }
          break;
        case "insert-image-upload":
          if (this._denyImages) break;
          this.pushEventTo(this.el, "insert_request", {
            editor_id: this._editorId,
            type: "image",
          });
          break;
        case "insert-image-url":
          if (!this._denyImages) {
            this._openImageUrlDialog();
            return;
          }
          break;
        case "insert-video":
          if (!this._denyVideo) {
            this.pushEventTo(this.el, "insert_request", {
              editor_id: this._editorId,
              type: "video",
            });
          }
          break;
        case "undo":
          this._historyUndo();
          return;
        case "redo":
          this._historyRedo();
          return;
        case "removeFormat":
          this._clearFormatting();
          break;
      }

      if (blockCaret) this._restoreBlockCaret(blockCaret);

      this._updateToolbarState();
      this._debouncedPushVisualChange();
      if (!this._refreshHybridSourceBlockAfterToolbarAction()) {
        this._deferredSyntaxRefresh(preSnapshot);
      }
    },

    // Clear formatting: the inline formats come off the selection, and a
    // heading or a quote goes back to a paragraph.
    //
    // Over a list (a task list above all), a table or a code block it
    // stops at the inline formats and leaves the structure as it is. The
    // browser's `formatBlock` wrapped a selected `<ul>` in a `<p>` rather
    // than converting its items, and its `removeFormat` deleted the task
    // checkboxes (non-editable spans): the screen lost them while the
    // markdown, read from the items' own attributes, did not change, so
    // the author saw a document nobody else had. The checkboxes are put
    // back, and what the surface shows is again what it serializes to.
    _clearFormatting: function () {
      var root = this._visualEl;
      var sel = window.getSelection();
      if (!root || !sel || !sel.rangeCount) return;
      var range = sel.getRangeAt(0);
      if (!root.contains(range.commonAncestorContainer)) return;

      var structured = false;
      var tasks = [];
      var held = root.querySelectorAll("li, table, pre");
      for (var i = 0; i < held.length; i++) {
        var touched = false;
        try { touched = range.intersectsNode(held[i]); } catch (_e) { touched = false; }
        if (!touched) continue;
        structured = true;
        if (held[i].tagName === "LI" && held[i].classList.contains("leaf-task")) tasks.push(held[i]);
      }

      document.execCommand("removeFormat", false, null);

      for (var t = 0; t < tasks.length; t++) {
        var li = tasks[t];
        if (!li.isConnected || li.hasAttribute("data-leaf-source")) continue;
        var has = false;
        for (var k = li.firstChild; k; k = k.nextSibling) {
          if (k.nodeType === 1 && k.classList.contains("leaf-task-box")) { has = true; break; }
        }
        if (has) continue;
        var box = document.createElement("span");
        box.className = "leaf-task-box";
        box.setAttribute("contenteditable", "false");
        li.insertBefore(box, li.firstChild);
      }

      if (!structured) document.execCommand("formatBlock", false, "p");
    },

    // Where the caret (or selection) is, by the text before it, for a
    // toolbar action that is about to rebuild its line.
    _captureBlockCaret: function () {
      var live = this._caretSurfaceLive;
      this._caretSurfaceLive = true;
      try {
        return this._captureModeCaret(this._mode === "hybrid" ? "hybrid" : "visual");
      } finally {
        this._caretSurfaceLive = live;
      }
    },

    // Puts it back on the same text — but only inside the block the action
    // left the caret in. An action that made a NEW block (an empty list
    // item under a table, a first item on an empty line) put the caret
    // where typing should start, and that stands.
    _restoreBlockCaret: function (captured) {
      var root = this._visualEl;
      var pos = this._resolveModeCaret(captured);
      if (!root || !pos) return;
      var block = this._getCurrentBlock();
      if (!block) return;
      var units = caretVisualUnits(root);
      var a = caretVisualPoint(root, units, pos.s);
      var b = pos.e ? caretVisualPoint(root, units, pos.e) : a;
      if (!block.contains(a.node) || !block.contains(b.node)) return;
      try {
        var range = document.createRange();
        range.setStart(a.node, a.offset);
        range.setEnd(b.node, b.offset);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      } catch (_e) {
        // The caret stays where the action put it.
      }
    },

    _execMarkdownToolbarAction: function (action) {
      var gid = this._editorId.replace(/-/g, "_") + "_markdown";
      var fmt = window["markdownFormat_" + gid];
      var pfx = window["markdownLinePrefix_" + gid];
      var lnk = window["markdownLink_" + gid];
      var ins = window["markdownEditorInsert_" + gid];

      var inline = this._MARKDOWN_INLINE[action];
      if (inline) {
        this._toggleTextareaInline(inline[0], inline[1]);
        return;
      }

      switch (action) {
        case "paragraph": this._markdownParagraph(); break;
        case "heading1": if (pfx) pfx("# "); break;
        case "heading2": if (pfx) pfx("## "); break;
        case "heading3": if (pfx) pfx("### "); break;
        case "heading4": if (pfx) pfx("#### "); break;
        case "heading5": if (pfx) pfx("##### "); break;
        case "heading6": if (pfx) pfx("###### "); break;
        case "bulletList": if (pfx) pfx("- "); break;
        case "orderedList": if (pfx) pfx("1. "); break;
        case "indent": {
          // Only list lines indent: four spaces in front of a paragraph make
          // it a code block.
          var ind = window["markdownIndent_" + gid];
          if (ind && this._markdownSelectionIsList()) ind("indent");
          break;
        }
        case "outdent": { var ind = window["markdownIndent_" + gid]; if (ind) ind("outdent"); break; }
        case "blockquote": if (pfx) pfx("> "); break;
        case "codeBlock": this._toggleMarkdownCodeBlock(); break;
        case "horizontalRule": this._insertMarkdownBlock("---"); break;
        case "detailsBlock":
          this._insertMarkdownBlock("<details>\n<summary>Summary</summary>\n\nContent\n\n</details>", "Content");
          break;
        case "taskList": if (pfx) pfx("- [ ] "); break;
        case "callout": this._insertMarkdownBlock("> [!NOTE]\n> ", null, true); break;
        case "table":
          this._insertMarkdownBlock("| Header 1 | Header 2 |\n| --- | --- |\n| Cell 1 | Cell 2 |\n| Cell 3 | Cell 4 |", "Header 1");
          break;
        case "link":
          if (lnk && !this._denyLinks) {
            this._openTextPrompt({
              label: tr("Link URL"),
              value: "https://",
              anchor: this._toolbarAnchor("link"),
              onSubmit: function (url) {
                url = url.trim();
                if (url) lnk(url);
              },
            });
          }
          break;
        case "emoji": this._openEmojiPicker(); break;
        case "symbols": this._openSymbolPicker(); break;
        case "insert-image":
          if (this._denyImages) break;
          if (this._hasUpload) {
            this.pushEventTo(this.el, "insert_request", { editor_id: this._editorId, type: "image" });
          } else {
            this._openImageUrlDialog();
          }
          break;
        case "insert-image-upload":
          if (this._denyImages) break;
          this.pushEventTo(this.el, "insert_request", { editor_id: this._editorId, type: "image" });
          break;
        case "insert-image-url":
          if (!this._denyImages) this._openImageUrlDialog();
          break;
        case "insert-video":
          if (!this._denyVideo) this.pushEventTo(this.el, "insert_request", { editor_id: this._editorId, type: "video" });
          break;
        case "removeFormat": break;
        case "undo":
          this._historyUndo();
          break;
        case "redo":
          this._historyRedo();
          break;
      }
    },

    // A block (rule, callout, table, details) in markdown mode goes on lines
    // of its own, with a blank line on each side, after the line the caret
    // is on — never into the middle of it. Mid-line, `---` under text made
    // that text a heading, a fence did not open a code block, and a callout
    // swallowed the rest of the paragraph. `select` is the part of the block
    // to leave selected; otherwise the caret goes to the block's end
    // (`caretInside`) or to the line after it.
    _insertMarkdownBlock: function (block, select, caretInside) {
      var ta = this._getMarkdownTextarea();
      if (!ta || this._readonly) return;
      var v = ta.value;
      var lineStart = v.lastIndexOf("\n", ta.selectionEnd - 1) + 1;
      var lineEnd = v.indexOf("\n", ta.selectionEnd);
      if (lineEnd === -1) lineEnd = v.length;
      var blankLine = v.slice(lineStart, lineEnd).trim() === "";
      // After the whole paragraph (or table, or quote) the caret is in, not
      // after its current line: a block dropped between two of its lines
      // would cut it in half.
      if (!blankLine) {
        var gap = /\n[ \t]*\n/.exec(v.slice(lineEnd));
        lineEnd = gap ? lineEnd + gap.index : v.length;
      }
      var at = blankLine ? lineStart : lineEnd;
      var to = lineEnd;

      var before = v.slice(0, at);
      var after = v.slice(to);
      var lead = before.trim() === "" ? "" : before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
      var trail = after.trim() === "" ? "\n" : after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
      var text = lead + block + trail;
      var start = at + lead.length;
      var selStart;
      var selEnd;
      if (select && block.indexOf(select) >= 0) {
        selStart = start + block.indexOf(select);
        selEnd = selStart + select.length;
      } else if (caretInside) {
        selStart = selEnd = start + block.length;
      } else {
        selStart = selEnd = Math.min(start + block.length + 1, at + text.length);
      }
      this._replaceTextareaSpan(ta, { from: at, to: to, text: text, selStart: selStart, selEnd: selEnd });
      this._debouncedPushMarkdownChange(ta.value);
      this._updateCounts();
    },

    // Code Block in markdown mode: the selected LINES are fenced (a fence
    // only works on a line of its own), and inside a fenced block the
    // button takes the fences away again.
    _toggleMarkdownCodeBlock: function () {
      var ta = this._getMarkdownTextarea();
      if (!ta || this._readonly) return;
      var v = ta.value;
      var s = ta.selectionStart;
      var e = ta.selectionEnd;

      // Fenced already? Walk the lines, tracking the open fence.
      var fenceRe = /^[ \t]{0,3}(`{3,}|~{3,})/;
      var pos = 0;
      var open = null;
      var lines = v.split("\n");
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i];
        var end = pos + line.length;
        var m = fenceRe.exec(line);
        if (m && !open) {
          open = { from: pos, to: end, mark: m[1].charAt(0) };
        } else if (m && open && m[1].charAt(0) === open.mark && line.trim() === m[1]) {
          if (s >= open.from && e <= end) {
            // Remove the closing line, then the opening one.
            var inner = pos - 1 > open.to ? v.slice(open.to + 1, pos - 1) : "";
            var shift = open.to + 1 - open.from;
            var innerEnd = open.from + inner.length;
            var selS = Math.max(open.from, Math.min(s - shift, innerEnd));
            var selE = Math.max(selS, Math.min(e - shift, innerEnd));
            this._replaceTextareaSpan(ta, { from: open.from, to: end, text: inner, selStart: selS, selEnd: selE });
            this._debouncedPushMarkdownChange(ta.value);
            this._updateCounts();
            return;
          }
          open = null;
        }
        pos = end + 1;
      }

      // The whole of each line the selection touches becomes the code.
      var from = v.lastIndexOf("\n", s - 1) + 1;
      var to = v.indexOf("\n", Math.max(e, s));
      if (e > s && v.charAt(e - 1) === "\n") to = e - 1;
      if (to === -1) to = v.length;
      var body = v.slice(from, to);
      var before = v.slice(0, from);
      var after = v.slice(to);
      var lead = before.trim() === "" ? "" : before.endsWith("\n\n") ? "" : "\n";
      var trail = after.trim() === "" ? "\n" : after.startsWith("\n\n") ? "" : "\n";
      var text = lead + "```\n" + body + "\n```" + trail;
      var bodyAt = from + lead.length + 4;
      this._replaceTextareaSpan(ta, {
        from: from,
        to: to,
        text: text,
        selStart: body === "" ? bodyAt : bodyAt + (s - from),
        selEnd: body === "" ? bodyAt : bodyAt + (Math.min(e, to) - from)
      });
      this._debouncedPushMarkdownChange(ta.value);
      this._updateCounts();
    },

    _markdownSelectionIsList: function () {
      var ta = this._getMarkdownTextarea();
      if (!ta) return false;
      var v = ta.value;
      var from = v.lastIndexOf("\n", ta.selectionStart - 1) + 1;
      var to = v.indexOf("\n", ta.selectionEnd);
      if (to === -1) to = v.length;
      return v.slice(from, to).split("\n").every(function (line) {
        return line.trim() === "" || /^[ \t]*(?:[-*+]|\d+[.)])[ \t]/.test(line);
      });
    },

    // "Normal text" in markdown mode: the selected lines lose their heading
    // or quote marker.
    _markdownParagraph: function () {
      var ta = this._getMarkdownTextarea();
      if (!ta || this._readonly) return;
      var v = ta.value;
      var from = v.lastIndexOf("\n", ta.selectionStart - 1) + 1;
      var to = v.indexOf("\n", ta.selectionEnd);
      if (to === -1) to = v.length;
      var old = v.slice(from, to);
      var text = old.replace(/^[ \t]{0,3}(?:#{1,6}[ \t]+|>[ \t]?)/gm, "");
      if (text === old) return;
      var cut = old.length - text.length;
      this._replaceTextareaSpan(ta, {
        from: from,
        to: to,
        text: text,
        selStart: Math.max(from, ta.selectionStart - (old.split("\n").length === 1 ? cut : 0)),
        selEnd: Math.max(from, ta.selectionEnd - cut)
      });
      this._debouncedPushMarkdownChange(ta.value);
      this._updateCounts();
    },

    // The inline formats of the markdown toolbar, as the markers they write.
    _MARKDOWN_INLINE: {
      bold: ["**", "**"],
      italic: ["*", "*"],
      strike: ["~~", "~~"],
      superscript: ["<sup>", "</sup>"],
      subscript: ["<sub>", "</sub>"],
      code: ["`", "`"],
      spoiler: ["||", "||"]
    },

    // Bold, Italic, Strike (and the other inline formats) in markdown mode
    // TOGGLE, as they do in visual and hybrid mode. They used to wrap the
    // selection every time: Bold on `**word**` gave `****word****`.
    //
    // `**`, `*` and `~~` go through `_toggleInlineMarkdown`, the edit hybrid
    // mode makes, over the lines the selection is on (their block markers —
    // `# `, `- `, `> `, `1. ` — are never formatted): off inside a run of
    // that kind, on otherwise, other formats kept. The marker pairs that
    // cannot be confused with one another (`<sup>…</sup>`, `` ` ``, `||`) are
    // taken off when they sit just inside or just outside the selection. A
    // caret with no selection inserts an empty pair to type into, and takes
    // an empty pair it sits in back out.
    //
    // Only the characters that change are replaced, through the editing
    // command, so the textarea's own undo and the selection stay right.
    _toggleTextareaInline: function (before, after) {
      var ta = this._getMarkdownTextarea();
      if (!ta || this._readonly) return false;

      var v = ta.value;
      var s = ta.selectionStart;
      var e = ta.selectionEnd;
      var out = null;

      if (before === after && (before === "**" || before === "*" || before === "~~") && s < e) {
        out = this._toggleTextareaLines(v, s, e, before);
        // Nothing but whitespace (or block markers) selected.
        if (!out) return true;
      } else {
        out = this._togglePairText(v, s, e, before, after);
      }

      this._replaceTextareaSpan(ta, out);
      this._debouncedPushMarkdownChange(ta.value);
      this._updateCounts();
      return true;
    },

    // `**` / `*` / `~~` over [s, e) of a textarea's text, line by line: the
    // scanner reads runs within a line, so a selection over several lines is
    // toggled on each of them, in one direction — off when every line's part
    // is already in a run of that kind, on (where missing) otherwise. A
    // line's block markers (`# `, `- `, `> `, `1. `) are never formatted.
    // Pure; null when nothing but whitespace is selected.
    _toggleTextareaLines: function (v, s, e, delim) {
      var self = this;
      var first = v.lastIndexOf("\n", s - 1) + 1;
      var last = v.indexOf("\n", e);
      if (last === -1) last = v.length;

      var lines = [];
      var at = first;
      while (at <= last) {
        var end = v.indexOf("\n", at);
        if (end === -1 || end > last) end = last;
        var lead = v.slice(at, end).match(
          /^[ \t]*(?:(?:#{1,6}|>|[-*+](?:[ \t]+\[[ xX]\])?|\d+[.)](?:[ \t]+\[[ xX]\])?)[ \t]+)*/
        )[0].length;
        var from = at + lead;
        var body = v.slice(from, end);
        var r = self._toggleInlineMarkdown(
          body,
          Math.max(0, Math.min(s, end) - from),
          Math.max(0, Math.min(e, end) - from),
          delim,
          self._nestedInlineMatches(body, 0)
        );
        lines.push({ from: from, to: end, body: body, r: r });
        at = end + 1;
      }

      var used = lines.filter(function (l) { return l.r; });
      if (!used.length) return null;
      // A toggle that took markers away found the part inside a run already.
      var off = used.every(function (l) { return !!l.r.removed; });

      var text = "";
      var cur = first;
      var selStart = null;
      var selEnd = null;
      for (var i = 0; i < lines.length; i++) {
        var l = lines[i];
        text += v.slice(cur, l.from);
        var base = first + text.length;
        var apply = l.r && !!l.r.removed === off;
        var piece = apply ? l.r.text : l.body;
        if (l.r) {
          var a = apply ? l.r.start : Math.max(0, Math.min(s, l.to) - l.from);
          var b = apply ? l.r.end : Math.max(0, Math.min(e, l.to) - l.from);
          if (selStart === null) selStart = base + a;
          selEnd = base + b;
        }
        text += piece;
        cur = l.to;
      }
      text += v.slice(cur, last);
      return { from: first, to: last, text: text, selStart: selStart, selEnd: selEnd };
    },

    // Every inline marker pair, longest first so `***` is not read as `*`.
    _INLINE_PAIRS: [
      ["<sup>", "</sup>"],
      ["<sub>", "</sub>"],
      ["***", "***"],
      ["**", "**"],
      ["~~", "~~"],
      ["||", "||"],
      ["`", "`"],
      ["*", "*"]
    ],

    // The toggle for a pair of markers by their text alone. Pure.
    _togglePairText: function (v, s, e, before, after) {
      var bl = before.length;
      var al = after.length;
      var sel = v.slice(s, e);
      // Stray characters of a longer marker: `*` beside `**` is not italic.
      var single = before === after && before.length === 1;
      function lone(i, j) {
        return !single || (v[i - 1] !== before && v[j] !== before);
      }

      // The selection holds the markers: `**word**` selected whole.
      if (
        sel.length >= bl + al &&
        sel.slice(0, bl) === before &&
        sel.slice(sel.length - al) === after &&
        (!single || (sel[1] !== before && sel[sel.length - 2] !== before))
      ) {
        var inner = sel.slice(bl, sel.length - al);
        return { from: s, to: e, text: inner, selStart: s, selEnd: s + inner.length };
      }

      // The markers sit just outside it (or around the caret, empty) — or
      // outside other formats' pairs around it: `<sub>||word||</sub>`,
      // "word", loses the `<sub>` and keeps the spoiler.
      var L = s;
      var R = e;
      for (var guard = 0; guard < 8; guard++) {
        if (
          L >= bl &&
          v.slice(L - bl, L) === before &&
          v.slice(R, R + al) === after &&
          lone(L - bl, R + al)
        ) {
          return {
            from: L - bl,
            to: R + al,
            text: v.slice(L, R),
            selStart: s - bl,
            selEnd: e - bl
          };
        }
        var step = null;
        for (var t = 0; t < this._INLINE_PAIRS.length; t++) {
          var o = this._INLINE_PAIRS[t][0];
          var c = this._INLINE_PAIRS[t][1];
          if (L >= o.length && v.slice(L - o.length, L) === o && v.slice(R, R + c.length) === c) {
            step = [o.length, c.length];
            break;
          }
        }
        if (!step) break;
        L -= step[0];
        R += step[1];
      }

      return {
        from: s,
        to: e,
        text: before + sel + after,
        selStart: s + bl,
        selEnd: e + bl
      };
    },

    // Writes `out.text` over [out.from, out.to) and selects
    // [out.selStart, out.selEnd), replacing only what differs.
    _replaceTextareaSpan: function (ta, out) {
      var old = ta.value.slice(out.from, out.to);
      var text = out.text;
      var p = 0;
      while (p < old.length && p < text.length && old[p] === text[p]) p++;
      var q = 0;
      while (
        q < old.length - p &&
        q < text.length - p &&
        old[old.length - 1 - q] === text[text.length - 1 - q]
      ) {
        q++;
      }
      var from = out.from + p;
      var to = out.to - q;
      var piece = text.slice(p, text.length - q);
      if (from === to && piece === "") {
        ta.focus();
        ta.setSelectionRange(out.selStart, out.selEnd);
        return;
      }
      replaceRange(ta, from, to, piece, out.selStart, out.selEnd);
    },

    // Ctrl/Cmd+B, +I and +Shift+X in the markdown textarea: the same toggles
    // as the toolbar. Returns true when it handled the key.
    _maybeFormatShortcutTextarea: function (e) {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return false;
      var key = (e.key || "").toLowerCase();
      var action =
        key === "b" && !e.shiftKey ? "bold"
          : key === "i" && !e.shiftKey ? "italic"
            : key === "x" && e.shiftKey ? "strike"
              : null;
      if (!action) return false;
      e.preventDefault();
      if (this._readonly) return true;
      this._historyCaptureNow("shortcut:" + action);
      var inline = this._MARKDOWN_INLINE[action];
      this._toggleTextareaInline(inline[0], inline[1]);
      this._historyCapture("shortcut");
      return true;
    },

    _toggleHeading: function (tag) {
      // Hybrid: the active block's truth is its SOURCE TEXT. formatBlock
      // restyled the DOM while the text still read as a paragraph —
      // pretty until the next exit re-rendered the block from its text
      // and silently undid the click (typing "## " by hand worked; the
      // toolbar button didn't). Toggle the prefix in the text instead,
      // which is exactly the path typing takes.
      if (
        this._mode === "hybrid" &&
        this._sourceBlock &&
        this._sourceBlock.isConnected &&
        this._getCurrentBlock() === this._sourceBlock
      ) {
        this._toggleSourceHeadingPrefix(tag);
        return;
      }

      var block = this._getCurrentBlock();
      if (block && block.tagName && block.tagName.toLowerCase() === tag) {
        document.execCommand("formatBlock", false, "p");
      } else {
        document.execCommand("formatBlock", false, tag);
      }
    },

    // Rewrite the active source block's heading prefix: `## ` on for the
    // requested level, off when it already has that level, swapped when it
    // has another. The rebuild then restyles the block live, the same way
    // it does when the marker is typed.
    _toggleSourceHeadingPrefix: function (tag) {
      var block = this._sourceBlock;
      var sel = window.getSelection();
      var cursorOffset = 0;
      if (
        sel.rangeCount &&
        block.contains(sel.getRangeAt(0).startContainer)
      ) {
        cursorOffset = this._textOffsetInBlock(
          block,
          sel.getRangeAt(0).startContainer,
          sel.getRangeAt(0).startOffset
        );
      }

      var sourceText = (block.textContent || "")
        .replace(/\u00a0/g, " ")
        .replace(/[\u200B\uFEFF]/g, "");
      var existing = sourceText.match(/^(#{1,6})(?!#)[ \t]/);
      var level = parseInt(tag.slice(1), 10) || 1;
      var body = existing ? sourceText.slice(existing[0].length) : sourceText;
      var prefix =
        existing && existing[1].length === level
          ? ""
          : "######".slice(0, level) + " ";
      var newSource = prefix + body;

      var newCursor = Math.max(
        prefix.length,
        Math.min(
          cursorOffset + (newSource.length - sourceText.length),
          newSource.length
        )
      );

      this._syntaxMutating = true;
      try {
        while (block.firstChild) block.removeChild(block.firstChild);
        if (newSource.length === 0) {
          block.innerHTML = "<br>";
        } else {
          block.appendChild(document.createTextNode(newSource));
        }
        var range = document.createRange();
        if (block.firstChild && block.firstChild.nodeType === Node.TEXT_NODE) {
          range.setStart(block.firstChild, newCursor);
        } else {
          range.setStart(block, 0);
        }
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      } finally {
        this._syntaxMutating = false;
      }

      this._lastSourceStateKey = null;
      this._activeMatchKey = null;
      this._refreshSourceBlock();
      this._debouncedPushVisualChange();
      this._updateCounts();
    },

    _toggleBlockquote: function () {
      // As for the list commands: a line open as source is rendered first,
      // so its markers are not carried into the quote as text.
      this._renderSourceBlockKeepingSelection();
      var block = this._getCurrentBlock();
      if (
        block &&
        block.tagName &&
        block.tagName.toLowerCase() === "blockquote"
      ) {
        document.execCommand("formatBlock", false, "p");
      } else {
        document.execCommand("formatBlock", false, "blockquote");
      }
    },

    // Insert a code block (one click, no prompt — same as before). The
    // language is set afterwards via the hover overlay's language button,
    // stored as `data-language`, and round-trips as a ```lang fence.
    // Nest the caret's list item under its previous sibling, producing
    // valid `li > ol/ul > li` structure. Returns false when the caret
    // isn't in an indentable list item (caller falls back to execCommand).
    _indentListItem: function () {
      var block = this._getCurrentBlock();
      if (!block || !block.tagName || block.tagName.toLowerCase() !== "li") {
        return false;
      }
      var list = block.parentElement;
      if (!list || !/^(ul|ol)$/i.test(list.tagName)) return false;

      var prev = block.previousElementSibling;
      while (prev && prev.tagName.toLowerCase() !== "li") {
        prev = prev.previousElementSibling;
      }
      if (!prev) return false; // first item — nothing to nest under

      var listTag = list.tagName.toLowerCase();
      var nested = null;
      var last = prev.lastElementChild;
      if (last && last.tagName.toLowerCase() === listTag) {
        nested = last;
      } else {
        nested = document.createElement(listTag);
        prev.appendChild(nested);
      }

      var saved = this._captureEditorRange();
      nested.appendChild(block);
      this._savedRange = saved;
      this._restoreSavedRange();
      this._debouncedPushVisualChange();
      return true;
    },

    // Inverse of _indentListItem: lift a nested item back into the outer
    // list, right after the item that hosted it.
    _outdentListItem: function () {
      var block = this._getCurrentBlock();
      if (!block || !block.tagName || block.tagName.toLowerCase() !== "li") {
        return false;
      }
      var list = block.parentElement;
      if (!list || !/^(ul|ol)$/i.test(list.tagName)) return false;
      var hostLi = list.parentElement;
      if (!hostLi || hostLi.tagName.toLowerCase() !== "li") return false;
      var outerList = hostLi.parentElement;
      if (!outerList || !/^(ul|ol)$/i.test(outerList.tagName)) return false;

      var saved = this._captureEditorRange();
      outerList.insertBefore(block, hostLi.nextSibling);
      if (list.children.length === 0) {
        list.parentNode.removeChild(list);
      }
      this._savedRange = saved;
      this._restoreSavedRange();
      this._debouncedPushVisualChange();
      return true;
    },

    _insertCodeBlock: function () {
      // formatBlock inside a list item converts only the item's text and
      // strands the item chrome (e.g. a task checkbox) in the list.
      // Convert the whole item instead: move its text into a <pre> placed
      // after the list (replacing the list when it was the only item).
      var block = this._getCurrentBlock();
      if (block && block.tagName && block.tagName.toLowerCase() === "li") {
        var list = block.parentElement;
        if (list && list.parentNode) {
          var pre = document.createElement("pre");
          // Take the item's text minus its chrome: the task checkbox and
          // any hybrid source-mode marker span ("- [ ] " as literal text).
          var liClone = block.cloneNode(true);
          var chrome = liClone.querySelectorAll(
            ".leaf-task-box, .leaf-list-marker"
          );
          for (var ci = 0; ci < chrome.length; ci++) {
            chrome[ci].parentNode.removeChild(chrome[ci]);
          }
          pre.textContent = liClone.textContent.replace(/​/g, "");
          if (list.children.length === 1) {
            list.parentNode.replaceChild(pre, list);
          } else {
            list.parentNode.insertBefore(pre, list.nextSibling);
            list.removeChild(block);
          }
          this._placeCaretIn(pre);
          this._debouncedPushVisualChange();
          return;
        }
      }

      // Already a code block: the button takes it back to paragraphs, one
      // per line.
      var inPre = block && block.closest ? block.closest("pre") : null;
      if (inPre && this._visualEl.contains(inPre) && inPre.parentNode) {
        var lines = (inPre.textContent || "").replace(/\n$/, "").split("\n");
        var firstP = null;
        for (var li = 0; li < lines.length; li++) {
          var para = document.createElement("p");
          if (lines[li] === "") para.appendChild(document.createElement("br"));
          else para.textContent = lines[li];
          inPre.parentNode.insertBefore(para, inPre);
          if (!firstP) firstP = para;
        }
        inPre.parentNode.removeChild(inPre);
        this._forgetSourceBlock(inPre);
        if (firstP) this._placeCaretIn(firstP);
        this._debouncedPushVisualChange();
        return;
      }

      document.execCommand("formatBlock", false, "pre");

      // Code is plain text: the line's bold, links and so on do not come
      // along (they used to stay inside the <pre> as tags).
      var made = this._getCurrentBlock();
      made = made && made.closest ? made.closest("pre") : null;
      if (made && made.querySelector("*:not(br):not(code)")) {
        var brs = made.querySelectorAll("br");
        for (var bi = 0; bi < brs.length; bi++) {
          brs[bi].parentNode.replaceChild(document.createTextNode("\n"), brs[bi]);
        }
        var marks = made.querySelectorAll("[data-leaf-syntax-decoration]");
        for (var mi = 0; mi < marks.length; mi++) marks[mi].remove();
        made.textContent = made.textContent;
        this._placeCaretIn(made);
      }
    },

    // What a native list command can leave behind, put right: a list
    // INSIDE the paragraph it was made from (`<p><ol>…</ol></p>`), and — on
    // turning a list off — text sitting directly in the editor with no
    // paragraph around it, which no block rule (hybrid source, Enter, the
    // block menu) can then act on. The selection is kept.
    _repairBlockStructure: function () {
      var root = this._visualEl;
      if (!root) return;
      var sel = window.getSelection();
      var saved = null;
      if (sel.rangeCount && root.contains(sel.anchorNode)) {
        var r0 = sel.getRangeAt(0);
        saved = [r0.startContainer, r0.startOffset, r0.endContainer, r0.endOffset];
      }
      var changed = false;

      var nested = root.querySelectorAll("p > ul, p > ol");
      for (var i = 0; i < nested.length; i++) {
        var list = nested[i];
        var p = list.parentNode;
        if (!p || !p.parentNode) continue;
        var tail = null;
        while (list.nextSibling) {
          if (!tail) tail = p.cloneNode(false);
          tail.appendChild(list.nextSibling);
        }
        p.parentNode.insertBefore(list, p.nextSibling);
        if (tail && /\S/.test(tail.textContent || "")) {
          list.parentNode.insertBefore(tail, list.nextSibling);
        }
        if (!/\S/.test(p.textContent || "") && !p.querySelector("img,video,iframe")) {
          p.parentNode.removeChild(p);
        }
        changed = true;
      }

      var inline = /^(B|STRONG|I|EM|S|DEL|STRIKE|CODE|A|SPAN|SUB|SUP|U|MARK|SMALL|FONT|BR)$/;
      var node = root.firstChild;
      while (node) {
        var isInline =
          node.nodeType === 3 || (node.nodeType === 1 && inline.test(node.tagName));
        if (!isInline) {
          node = node.nextSibling;
          continue;
        }
        var run = [];
        var cur = node;
        while (
          cur &&
          (cur.nodeType === 3 || (cur.nodeType === 1 && inline.test(cur.tagName)))
        ) {
          run.push(cur);
          cur = cur.nextSibling;
          // A line break ends the line it is on.
          if (run[run.length - 1].nodeName === "BR") break;
        }
        node = cur;
        var hasText = run.some(function (n) {
          return n.nodeName !== "BR" && /\S/.test(n.textContent || "");
        });
        if (!hasText) continue;
        var wrap = document.createElement("p");
        root.insertBefore(wrap, run[0]);
        for (var k = 0; k < run.length; k++) {
          if (run[k].nodeName === "BR" && k === run.length - 1) root.removeChild(run[k]);
          else wrap.appendChild(run[k]);
        }
        changed = true;
      }

      if (changed && saved && saved[0].isConnected && saved[2].isConnected) {
        try {
          var r1 = document.createRange();
          r1.setStart(saved[0], Math.min(saved[1], saved[0].nodeType === 3 ? saved[0].length : saved[0].childNodes.length));
          r1.setEnd(saved[2], Math.min(saved[3], saved[2].nodeType === 3 ? saved[2].length : saved[2].childNodes.length));
          sel.removeAllRanges();
          sel.addRange(r1);
        } catch (_e) {
          // The selection's nodes went with the repair; the caret stays put.
        }
      }
    },

    // Before a browser command restructures the line: a hybrid block open
    // as source is rendered, the selection kept on the same text. Its
    // children are markdown source — `**` as text in marker spans — and a
    // list made from them (or unmade) carried the markers along as content:
    // `******word******` on screen, and literal asterisks once the line
    // was opened again.
    _renderSourceBlockKeepingSelection: function () {
      var block = this._sourceBlock;
      if (this._mode !== "hybrid" || !block || !block.isConnected) return;
      var sel = window.getSelection();
      if (!sel.rangeCount || !block.contains(sel.getRangeAt(0).startContainer)) return;
      this._clearSyntaxDecoration();
      // An empty line has no text to find the caret by: carried as a text
      // position it came back at the start of the NEXT block, and the
      // command (Blockquote, a list) then took that paragraph instead of
      // the empty line. It is put back into the line itself.
      if (!(block.textContent || "").replace(/[\u200B\uFEFF\s]/g, "")) {
        var parent = block.parentNode;
        var before = block.previousSibling;
        this._exitAllSourceMode();
        var line = block.isConnected ? block : before ? before.nextSibling : parent && parent.firstChild;
        if (line && line.nodeType === 1 && line.isConnected) {
          var at = document.createRange();
          at.setStart(line, 0);
          at.collapse(true);
          sel.removeAllRanges();
          sel.addRange(at);
        }
        return;
      }
      var live = this._caretSurfaceLive;
      this._caretSurfaceLive = true;
      var caret = this._captureModeCaret("hybrid");
      this._caretSurfaceLive = live;
      this._exitAllSourceMode();
      this._restoreModeCaret(this._resolveModeCaret(caret), "visual");
    },

    // The caret's block, rendered. In hybrid it is open as source — its
    // children are markdown TEXT (`**bold**` as characters) — and moving
    // those into a new list item saved the formatting as literal asterisks.
    // The block is rendered first and the element that replaced it returned.
    _renderedCurrentBlock: function () {
      var block = this._getCurrentBlock();
      if (
        !block ||
        !block.hasAttribute ||
        !block.hasAttribute("data-leaf-source") ||
        block.tagName === "LI" ||
        !block.parentNode
      ) {
        return block;
      }
      var parent = block.parentNode;
      var prev = block.previousSibling;
      if (this._sourceBlock === block) this._exitAllSourceMode();
      else this._exitSourceMode(block);
      var rendered = prev ? prev.nextSibling : parent.firstChild;
      return rendered && rendered.nodeType === 1 ? rendered : null;
    },

    // "Normal text": a heading or a quote goes back to a paragraph.
    _toParagraph: function () {
      var block = this._getCurrentBlock();
      var tag = block && block.tagName ? block.tagName.toLowerCase() : "";
      var kind = block && block.getAttribute ? block.getAttribute("data-leaf-source") : null;
      if (kind && /^h[1-6]$/.test(kind)) tag = kind;
      if (/^h[1-6]$/.test(tag)) this._toggleHeading(tag);
      else if (tag === "blockquote" || (block && block.closest("blockquote:not([data-callout])"))) {
        this._toggleBlockquote();
      }
    },

    // A list item, taken out of its list as a paragraph in the same place
    // (the list is split around it). Nested lists it held follow it.
    _listItemToParagraph: function (li) {
      var list = li.parentNode;
      if (!list || !list.parentNode) return null;
      var p;
      if (li.hasAttribute("data-leaf-source")) {
        var source = (li.textContent || "")
          .replace(/\u200B/g, "")
          .replace(/\u00a0/g, " ")
          .replace(/^(- |\d+\. )(\[[ xX]?\] )?/, "");
        p = this._renderBlockFromSource(source);
        this._forgetSourceBlock(li);
      } else {
        p = document.createElement("p");
        var kids = Array.prototype.slice.call(li.childNodes);
        for (var i = 0; i < kids.length; i++) {
          var kid = kids[i];
          if (kid.nodeType === 1 && /^(UL|OL)$/.test(kid.tagName)) continue;
          if (kid.nodeType === 1 && kid.classList.contains("leaf-task-box")) continue;
          p.appendChild(kid);
        }
        if (!/\S/.test((p.textContent || "").replace(/\u200B/g, ""))) {
          p.textContent = "";
          p.appendChild(document.createElement("br"));
        }
      }
      var after = list.cloneNode(false);
      after.removeAttribute("start");
      while (li.nextSibling) after.appendChild(li.nextSibling);
      var ref = list.nextSibling;
      var parent = list.parentNode;
      parent.insertBefore(p, ref);
      var sub = li.querySelectorAll(":scope > ul, :scope > ol");
      for (var s2 = 0; s2 < sub.length; s2++) {
        sub[s2].removeAttribute("data-leaf-lifted");
        parent.insertBefore(sub[s2], ref);
      }
      if (after.firstChild) parent.insertBefore(after, ref);
      list.removeChild(li);
      if (!list.firstElementChild) parent.removeChild(list);
      return p;
    },

    // -- Task lists (GFM checkboxes) --

    // Typing diagnostics, armed from the console with
    // `window.LEAF_DEBUG_TYPING = true`. Near-zero cost until armed.
    //
    // The signal is the trio: a keydown with no beforeinput after it means
    // the command never started (something prevented it, or focus/selection
    // was not where it looked); a beforeinput with no input means the engine
    // started the edit and abandoned it — and the mutation count says
    // whether script moved the DOM under it. No [leaf-typing] lines at all
    // while typing means the editor does not have focus.
    // Selection-driven work — source mode following the caret, the row
    // mirror — must never mutate the DOM in the middle of an editing
    // command: engines abandon the insertion when script moves the DOM
    // under them. But a fixed one-frame deferral is too blunt the other
    // way: the marker auto-format rebuild landed BETWEEN keystrokes and
    // re-seated the caret, so fast typing interleaved out of order. So the
    // window is tracked exactly — beforeinput opens it, input closes it —
    // and deferred work runs synchronously when idle, or immediately after
    // the command that blocked it.
    _afterEditingCommand: function (fn) {
      if (!this._typingCommandOpen) {
        fn();
        return;
      }

      if (!this._afterCommandQueue) this._afterCommandQueue = [];
      this._afterCommandQueue.push(fn);

      // Backstop for a command that dies without its input event — the
      // aborted edits this machinery exists to avoid causing.
      var self = this;
      setTimeout(function () {
        self._flushAfterCommand();
      }, 60);
    },

    _flushAfterCommand: function () {
      this._typingCommandOpen = false;
      var queue = this._afterCommandQueue;
      if (!queue || !queue.length) return;
      this._afterCommandQueue = [];
      for (var i = 0; i < queue.length; i++) queue[i]();
    },

    _setupCommandWindow: function () {
      if (!this._visualEl) return;
      var self = this;

      this._visualEl.addEventListener("beforeinput", function (e) {
        self._typingCommandOpen = true;

        // Text arriving in a hybrid block that is not in source form yet.
        // The block switches when `selectionchange` reports the caret in it,
        // and anything inserted before that is read as rendered CONTENT when
        // it does switch — `[` becomes `\[`. A keystroke always comes after
        // its caret move, but a programmatic insert right after a focus (a
        // host's `insert_markdown`, a script) does not. Switch first.
        if (e.inputType && e.inputType.indexOf("insert") === 0) {
          self._ensureSourceBlock();
        }

        // Typing over a selection that swallowed a task box. The box is
        // contenteditable=false, and some engines start such an insertText
        // and abandon it — the reporter's panel read "NO INPUT FOLLOWED".
        // Double-click on the first word anchors the range at the row
        // boundary, before the box; drags anchor in text, which is why
        // dragging always worked.
        //
        // Only insertText, and the edit is performed BY HAND — deleteContents
        // on the shrunk range, a text node, the caret after it. The previous
        // cure ran execCommand from inside the cancelled command's dispatch,
        // nesting one editing command inside another: characters landed in
        // neighbouring rows, and intercepting Backspace along the way broke
        // select-all-delete. Deletes and Enter stay native; engines handle
        // those over non-editable islands themselves.
        // Typing over everything. Left to the browser, the task boxes,
        // quotes and headings in the selection stay behind as empty shells
        // and the typed character lands between them; over a task box the
        // takeover below replaced one row. The document becomes that one
        // character, the way select-all + Backspace makes it empty.
        if (e.inputType === "insertText" && self._selectionCoversAllContent()) {
          e.preventDefault();
          self._typingCommandOpen = false;
          self._replaceAllContent(e.data || "");
          return;
        }

        if (e.inputType === "insertText" && self._selectionHoldsTaskBox()) {
          e.preventDefault();
          self._typingCommandOpen = false;

          // Two intents, told apart by what was selected. The WHOLE row —
          // marker and all, the triple-click shape — means the row itself is
          // being replaced: the item leaves its list and the typed text
          // stands as a plain line, the way Obsidian treats a selected
          // marker as just more text. Anything less keeps the chrome and
          // replaces only the label.
          if (self._replaceWholeListRow(e.data || "")) {
            self._taskLog("takeover: whole row replaced");
            return;
          }

          self._taskLog("takeover: insertText over box-holding range");
          self._shrinkSelectionPastTaskBoxes();
          self._taskLog("takeover: after shrink");

          try {
            var sel2 = window.getSelection();
            if (sel2 && sel2.rangeCount) {
              var editRange = sel2.getRangeAt(0);
              editRange.deleteContents();

              var inserted = document.createTextNode(e.data || "");
              editRange.insertNode(inserted);

              var after = document.createRange();
              after.setStart(inserted, inserted.length);
              after.collapse(true);
              sel2.removeAllRanges();
              sel2.addRange(after);

              self._visualEl.dispatchEvent(new Event("input", { bubbles: true }));
            }
          } catch (err) {
            /* if even this cannot edit, there is nothing left to try */
          }
          return;
        }
      });

      this._visualEl.addEventListener("input", function () {
        self._flushAfterCommand();
      });
    },

    _setupTypingDiagnostics: function () {
      if (!this._visualEl) return;
      var self = this;

      // data-debug-typing arms the diagnostics without the console AND
      // mirrors the trace into a panel on the page — asking a reporter to
      // open devtools mid-bug loses the moment; a panel they can read and
      // paste from does not.
      if (this.el && this.el.dataset && this.el.dataset.debugTyping === "true") {
        window.LEAF_DEBUG_TYPING = true;
        this._typingPanel = document.createElement("pre");
        this._typingPanel.setAttribute("data-leaf-typing-panel", "");
        // pointer-events:none — the panel floats over the page, and a
        // click meant for a row underneath must reach that row, not the
        // panel. It swallowed such clicks once, and a swallowed click looks
        // exactly like the bug being reported. The copy button is the one
        // part that stays clickable.
        this._typingPanel.style.cssText =
          "position:fixed;bottom:0;right:0;max-width:46rem;max-height:14rem;" +
          "overflow:auto;background:#111;color:#9fe870;font-size:11px;" +
          "padding:6px 8px;z-index:9999;opacity:0.92;margin:0;" +
          "pointer-events:none;";
        this._typingPanel.textContent =
          "[leaf] typing trace — reproduce, then press copy\n";
        var copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.textContent = "copy";
        copyBtn.style.cssText =
          "position:fixed;bottom:2px;right:2px;z-index:10000;font-size:10px;" +
          "padding:1px 6px;pointer-events:auto;opacity:0.92;";
        copyBtn.addEventListener("click", function () {
          try {
            navigator.clipboard.writeText(self._typingPanel.textContent);
            copyBtn.textContent = "copied";
            setTimeout(function () {
              copyBtn.textContent = "copy";
            }, 1200);
          } catch (err) {
            copyBtn.textContent = "select it manually";
            self._typingPanel.style.pointerEvents = "auto";
          }
        });
        document.body.appendChild(this._typingPanel);
        document.body.appendChild(copyBtn);
      }

      var log = function (label, details) {
        if (!window.LEAF_DEBUG_TYPING) return;
        try {
          var line = "[leaf-typing] " + label + " | " + details;
          console.log(line);
          if (self._typingPanel) {
            self._typingPanel.textContent += line + "\n";
            self._typingPanel.scrollTop = self._typingPanel.scrollHeight;
          }
        } catch (err) {
          /* consoles can be strange places */
        }
      };

      var name = function (n) {
        if (!n) return "?";
        if (n.nodeType === 3) {
          return "#text(" + JSON.stringify((n.nodeValue || "").slice(0, 24)) + ")";
        }
        var cls = n.className ? "." + String(n.className).split(" ").join(".") : "";
        return (n.tagName || n.nodeName || "?") + cls;
      };

      var describeSelection = function () {
        var sel = window.getSelection();
        if (!sel || !sel.rangeCount) return "no selection";
        var r = sel.getRangeAt(0);
        var head = sel.isCollapsed ? "caret " : "range ";
        var out = head + name(r.startContainer) + "@" + r.startOffset;
        if (!sel.isCollapsed) out += " -> " + name(r.endContainer) + "@" + r.endOffset;
        return out;
      };

      this._visualEl.addEventListener("keydown", function (e) {
        var boxFact = "";
        try {
          var s2 = window.getSelection();
          if (s2 && s2.rangeCount && !s2.isCollapsed) {
            var r2 = s2.getRangeAt(0);
            var box2 = self._visualEl.querySelector(".leaf-task-box");
            if (box2) {
              var br2 = document.createRange();
              br2.selectNode(box2);
              boxFact =
                " | boxInRange=" +
                (r2.compareBoundaryPoints(Range.START_TO_START, br2) <= 0 &&
                  r2.compareBoundaryPoints(Range.END_TO_START, br2) < 0);
            }
          }
        } catch (err2) {
          boxFact = " | boxInRange=?";
        }
        log(
          "keydown '" + e.key + "'",
          describeSelection() + boxFact + " | focus=" + name(document.activeElement)
        );
      });

      this._visualEl.addEventListener("beforeinput", function (e) {
        if (self._typingDiagObserver) self._typingDiagObserver.takeRecords();
        self._typingCommandOpen = true;
        log(
          "beforeinput " + e.inputType,
          describeSelection() + (e.defaultPrevented ? " | ALREADY PREVENTED" : "")
        );

        // A beforeinput that never reaches its input is the abort we are
        // hunting. Flagged a beat later so the pairing is visible even when
        // the engine dies silently in between.
        setTimeout(function () {
          if (self._typingCommandOpen) {
            self._typingCommandOpen = false;
            log("NO INPUT FOLLOWED", "the engine abandoned the edit");
          }
        }, 60);
      });

      this._visualEl.addEventListener("input", function (e) {
        var records = self._typingDiagObserver
          ? self._typingDiagObserver.takeRecords()
          : [];
        self._typingCommandOpen = false;
        log(
          "input " + (e.inputType || "?"),
          describeSelection() + " | mutations=" + records.length
        );
      });

      if (typeof MutationObserver === "function") {
        this._typingDiagObserver = new MutationObserver(function () {});
        this._typingDiagObserver.observe(this._visualEl, {
          subtree: true,
          childList: true,
          attributes: true,
          characterData: true
        });
      }
    },

    _setupTaskLists: function () {
      if (!this._visualEl) return;

      this._setupCommandWindow();
      this._setupTypingDiagnostics();
      this._visualEl.addEventListener("mousedown", this._onTaskMouseDown.bind(this));

      // The gestures resolve on mouseup, and a drag can end anywhere — off
      // the row, off the editor — so the up listener is document-wide.
      this._onTaskMouseUpBound = this._onTaskMouseUp.bind(this);
      document.addEventListener("mouseup", this._onTaskMouseUpBound);

      // Reveal covered rows' markers while they are inside the selection.
      // DEFERRED, never synchronous: typing over a selection makes the
      // browser delete it and insert the key in one editing command, with a
      // selectionchange fired in the middle — and a DOM mutation from inside
      // that event makes engines abandon the insertion. Marked rows got
      // unmarked mid-keystroke, and the keystroke died with it: select a
      // word, type, and nothing happened.
      this._onTaskSelectionChange = this._scheduleTaskSelectionMirror.bind(this);
      document.addEventListener("selectionchange", this._onTaskSelectionChange);
    },

    // mousedown handles only what must beat the browser to the caret: the
    // box toggle. Everything else used to be decided here too — and
    // preventDefault on mousedown is how you make a row unselectable, since
    // a drag-selection that starts in the gutter dies before it begins. The
    // gutter and stranded-caret gestures wait for mouseup and only fire when
    // no drag happened.
    _taskLog: function (label, extra) {
      if (!window.LEAF_DEBUG_TYPING) return;
      try {
        var sel = window.getSelection();
        var selDesc = !sel || !sel.rangeCount
          ? "none"
          : (sel.isCollapsed ? "caret" : "range:" + JSON.stringify(String(sel).slice(0, 30)));
        var line = "[leaf-mouse] " + label + " | sel=" + selDesc + (extra ? " | " + extra : "");
        console.log(line);
        if (this._typingPanel) {
          this._typingPanel.textContent += line + "\n";
          this._typingPanel.scrollTop = this._typingPanel.scrollHeight;
        }
      } catch (err) {
        /* consoles */
      }
    },

    // When the selection covers a list row's ENTIRE text — marker included —
    // replace the row itself: the item leaves its list and the typed text
    // stands as a plain paragraph. Any list row: "- [ ]", "- ", "3. " are
    // one rule. Returns false when the selection is anything less, leaving
    // the label-only path to handle it.
    _replaceWholeListRow: function (text) {
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount || sel.isCollapsed) return false;

      var range = sel.getRangeAt(0);
      var host = range.commonAncestorContainer;
      var li = host.nodeType === 1 ? host.closest && host.closest("li") : null;
      if (!li && host.parentNode && host.parentNode.closest) {
        li = host.parentNode.closest("li");
      }
      if (!li && host.nodeType === 1) {
        // A row-level range (li itself, or its list) — the triple-click shape.
        var lis = host.querySelectorAll ? host.querySelectorAll("li") : [];
        if (lis.length === 1) li = lis[0];
      }
      if (!li || !this._visualEl.contains(li)) return false;

      var scrub = function (t) {
        return (t || "").replace(/[\u200B\uFEFF\s\u00a0]/g, "");
      };
      if (scrub(range.toString()) !== scrub(li.textContent)) return false;

      // Text equality is not enough: on a lone-word row the label IS all the
      // text, and a double-clicked word must stay a label replacement. The
      // row is only "wholly selected" when the selection structurally holds
      // its chrome — the box, or the marker span the reveal made visible.
      var box = li.querySelector(".leaf-task-box");
      var marker = li.querySelector(".leaf-source-marker.leaf-list-marker");
      var holdsChrome =
        (box &&
          (this._rangeContainsNode(range, box) || box.contains(range.startContainer))) ||
        (marker &&
          (this._rangeContainsNode(range, marker) || marker.contains(range.startContainer)));
      if (!holdsChrome) return false;

      var list = li.parentNode;
      if (!list || !list.parentNode) return false;

      var paragraph = document.createElement("p");
      var inserted = document.createTextNode(text);
      paragraph.appendChild(inserted);
      if (text === "") paragraph.appendChild(document.createElement("br"));

      this._forgetSourceBlock(li);

      if (list.children.length === 1) {
        list.parentNode.replaceChild(paragraph, list);
      } else if (!li.previousElementSibling) {
        list.parentNode.insertBefore(paragraph, list);
        list.removeChild(li);
      } else if (!li.nextElementSibling) {
        list.parentNode.insertBefore(paragraph, list.nextSibling);
        list.removeChild(li);
      } else {
        // Mid-list: the rows below move to a second list after the paragraph.
        // A divided numbered list restarts at 1 — two separated lists are two
        // lists, and rejoining them (the merge pass) restores the numbering.
        var tail = document.createElement(list.tagName.toLowerCase());

        while (li.nextElementSibling) tail.appendChild(li.nextElementSibling);
        list.removeChild(li);
        list.parentNode.insertBefore(paragraph, list.nextSibling);
        paragraph.parentNode.insertBefore(tail, paragraph.nextSibling);
      }

      var caret = document.createRange();
      caret.setStart(inserted, inserted.length);
      caret.collapse(true);
      sel.removeAllRanges();
      sel.addRange(caret);

      this._visualEl.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    },

    // Whether the current selection's range holds a task box — the shape
    // some engines refuse to edit over.
    _selectionHoldsTaskBox: function () {
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount || sel.isCollapsed) return false;

      var range = sel.getRangeAt(0);
      if (!this._visualEl || !this._visualEl.contains(range.commonAncestorContainer)) {
        return false;
      }

      // The box, and the row's list-marker span — the revealed "- [ ] " a
      // covered row shows. NOT inline source markers (the ** around bold):
      // those are body content a replacement may legitimately eat.
      var chrome = this._visualEl.querySelectorAll(
        ".leaf-task-box, .leaf-source-marker.leaf-list-marker"
      );

      for (var i = 0; i < chrome.length; i++) {
        if (
          this._rangeContainsNode(range, chrome[i]) ||
          chrome[i].contains(range.startContainer)
        ) {
          return true;
        }
      }

      return false;
    },

    // Containment spelled with comparePoint, whose answer is unambiguous.
    // The compareBoundaryPoints spelling this replaces read a box ENTIRELY
    // AFTER the selection as contained: the takeover fired for a selection
    // in one row because the NEXT row had a box, the shrink moved the range
    // start past that next row's box — start after end, a collapsed caret in
    // the wrong row — and the typed characters followed it there.
    _rangeContainsNode: function (range, node) {
      var parent = node.parentNode;
      if (!parent) return false;

      var index = Array.prototype.indexOf.call(parent.childNodes, node);

      try {
        return (
          range.comparePoint(parent, index) === 0 &&
          range.comparePoint(parent, index + 1) === 0
        );
      } catch (err) {
        return false;
      }
    },

    // Move a selection's boundaries off any task box they contain or sit
    // before, without changing which TEXT is selected. Boundaries at element
    // level (li@0, before the box) select the same characters as boundaries
    // in the text — but only the text-level form is one every engine will
    // let an edit replace.
    _shrinkSelectionPastTaskBoxes: function () {
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount || sel.isCollapsed) return;

      var range = sel.getRangeAt(0);
      if (!this._visualEl || !this._visualEl.contains(range.commonAncestorContainer)) {
        return;
      }

      var chrome = this._visualEl.querySelectorAll(
        ".leaf-task-box, .leaf-source-marker.leaf-list-marker"
      );
      var adjusted = false;
      var newRange = range.cloneRange();

      // Document order matters: the box precedes the marker span, and moving
      // the start past the box leaves the marker contained for the next
      // pass of the same loop. A start INSIDE a chrome element — a
      // double-click that grabbed the revealed "- [ ] " — steps out the same
      // way.
      for (var i = 0; i < chrome.length; i++) {
        var piece = chrome[i];

        if (
          this._rangeContainsNode(newRange, piece) ||
          piece.contains(newRange.startContainer)
        ) {
          newRange.setStartAfter(piece);
          adjusted = true;
        }
      }

      if (!adjusted) return;

      // Anchor the start inside the first TEXT after the box when there is
      // one, so the boundary is unambiguous to the engine.
      var startNode = newRange.startContainer;
      if (startNode.nodeType !== 3) {
        var probe = startNode.childNodes[newRange.startOffset];
        if (probe && probe.nodeType === 3) newRange.setStart(probe, 0);
      }

      this._taskLog("selection shrunk past task box");
      sel.removeAllRanges();
      sel.addRange(newRange);
    },

    _onTaskMouseDown: function (e) {
      this._taskLog("mousedown detail=" + e.detail, "target=" + (e.target.className || e.target.nodeName));
      if (this._readonly) return;
      var li = e.target.closest && e.target.closest("li.leaf-task");
      if (!li) return;
      var box = li.querySelector(".leaf-task-box");
      if (!box) return;

      // Click on the box → toggle.
      if (e.target.closest(".leaf-task-box")) {
        e.preventDefault();
        e.stopPropagation();
        li.setAttribute(
          "data-checked",
          li.getAttribute("data-checked") === "true" ? "false" : "true"
        );
        this._debouncedPushVisualChange();
        return;
      }

      this._taskGesture = { li: li, x: e.clientX, y: e.clientY, detail: e.detail };
    },

    _onTaskMouseUp: function (e) {
      var gesture = this._taskGesture;
      this._taskGesture = null;
      this._taskLog("mouseup detail=" + e.detail, "gesture=" + (gesture ? "yes(detail=" + gesture.detail + ")" : "no"));
      if (!gesture || this._readonly) return;

      var li = gesture.li;
      if (!li.isConnected) return;
      var box = li.querySelector(".leaf-task-box");
      if (!box) return;

      // A double or triple click is a selection gesture by definition — and
      // in some browsers the word-selection is not committed yet at the
      // second mouseup, so "is anything selected?" answers no at exactly the
      // wrong moment. The corrector then collapsed the fresh selection to
      // after the box: the highlight still painted, but typing went to a
      // caret nobody could see. Keyboard-made selections replaced fine,
      // mouse-made ones died — and only on the first word, the one inside
      // the box's stranding zone.
      if (gesture.detail > 1 || e.detail > 1) {
        this._taskLog("gesture: stand down (multi-click)");
        return;
      }

      // Any real movement, or any selection, means this was a drag — the
      // person was selecting, and selecting must win.
      if (Math.abs(e.clientX - gesture.x) + Math.abs(e.clientY - gesture.y) > 4) return;
      var sel = window.getSelection();
      if (sel && sel.rangeCount && !sel.isCollapsed) return;

      // Click in the gutter LEFT of the box: open the raw `- [ ] ` marker
      // for editing — the one deliberate way in, since the marker hides
      // behind the checkbox everywhere else.
      var boxRect = box.getBoundingClientRect();
      if (boxRect.width > 0 && e.clientX < boxRect.left) {
        this._taskLog("gesture: gutter reveal");
        this._visualEl.focus({ preventScroll: true });
        this._revealTaskMarker(li);
        return;
      }

      // Caret left stranded on/behind the box, where nothing is typeable?
      // Move it to the label.
      var pos = this._caretFromPoint(e.clientX, e.clientY);
      if (!pos) return;
      var stranded =
        pos.node === box ||
        box.contains(pos.node) ||
        (pos.node === li && pos.offset === 0);
      if (!stranded) return;

      this._taskLog("gesture: STRANDED CORRECTION — collapsing to after the box");
      this._visualEl.focus({ preventScroll: true });
      var r = document.createRange();
      var after = box.nextSibling;
      if (after && after.nodeType === Node.TEXT_NODE) r.setStart(after, 0);
      else r.setStartAfter(box);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
    },

    // One deferred run per burst of selection changes. requestAnimationFrame
    // lands after the editing command that triggered the change has finished
    // with the DOM, which is the entire point.
    _scheduleTaskSelectionMirror: function () {
      if (this._taskMirrorScheduled) return;
      this._taskMirrorScheduled = true;

      var self = this;

      this._afterEditingCommand(function () {
        self._taskMirrorScheduled = false;
        self._mirrorTaskSelection();
      });
    },

    // Mark every list row whose text the selection covers entirely, carrying
    // the literal marker it would show in source form, so CSS can reveal
    // "- " / "3. " / "- [x] " under the sweep the way Obsidian does.
    _mirrorTaskSelection: function () {
      if (!this._visualEl) return;
      this._taskLog("mirror run");

      var marked = this._visualEl.querySelectorAll("li.leaf-row-in-selection");
      var covered = [];
      var sel = window.getSelection();

      if (
        (this._mode === "visual" || this._mode === "hybrid") &&
        sel &&
        sel.rangeCount &&
        !sel.isCollapsed
      ) {
        var range = sel.getRangeAt(0);
        if (this._visualEl.contains(range.commonAncestorContainer)) {
          covered = this._coveredListItems(range);
        }
      }

      var keep = [];
      for (var j2 = 0; j2 < covered.length; j2++) keep.push(covered[j2].li);

      for (var i = 0; i < marked.length; i++) {
        // Still covered: leave it exactly as it is. A drag extending across
        // a marked row fires selectionchange constantly, and rewriting the
        // same class is churn with no message.
        if (keep.indexOf(marked[i]) !== -1) continue;
        marked[i].classList.remove("leaf-row-in-selection");
        marked[i].removeAttribute("data-leaf-selmarker");
        // A source-mode row had its real marker revealed below; hand it
        // back. The caret-driven refresh re-reveals it if the caret is on
        // the marker — during a live selection that refresh is frozen, so
        // this flip is ours to undo.
        if (marked[i].hasAttribute("data-leaf-source")) {
          marked[i].classList.remove("leaf-marker-active");
        }
      }
      for (var j = 0; j < covered.length; j++) {
        var row = covered[j].li;
        if (!row.classList.contains("leaf-row-in-selection")) {
          row.classList.add("leaf-row-in-selection");
        }

        if (row.hasAttribute("data-leaf-source")) {
          // A row already in source form carries its real marker as hidden
          // span text. A class flip shows it — no rebuild, so the selection
          // survives — and since that text sits inside the selected range,
          // the native highlight paints it: the genuine Obsidian article.
          row.classList.add("leaf-marker-active");
        } else if (row.getAttribute("data-leaf-selmarker") !== covered[j].marker) {
          row.setAttribute("data-leaf-selmarker", covered[j].marker);
        }
      }
    },

    // Put a task item into source mode with its `- [ ] ` marker revealed and
    // the caret at the marker's start — the editing entrance the gutter click
    // opens. Everywhere else the marker stays hidden behind the checkbox.
    _revealTaskMarker: function (li) {
      if (!li || !this._visualEl) return false;

      // Get the caret into the item first: source mode follows the caret.
      var seed = this._firstTextDescendant(li);
      var range = document.createRange();

      if (seed) range.setStart(seed, 0);
      else range.setStart(li, li.childNodes.length);
      range.collapse(true);

      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);

      var sourceBlock =
        li.hasAttribute && li.hasAttribute("data-leaf-source")
          ? li
          : this._enterSourceMode(li);
      if (!sourceBlock) return false;

      var marker = sourceBlock.querySelector(".leaf-list-marker");
      var markerText = marker && marker.firstChild;
      if (!markerText || markerText.nodeType !== Node.TEXT_NODE) return false;

      // Caret onto the marker's first character: cursorOffset 0 is strictly
      // inside the marker, so the refresh reveals it.
      var reveal = document.createRange();
      reveal.setStart(markerText, 0);
      reveal.collapse(true);
      sel.removeAllRanges();
      sel.addRange(reveal);

      this._refreshSourceBlock();
      return true;
    },

    // Resolve the caret position the browser would pick for a viewport
    // point, across the two standard APIs. Returns { node, offset } or null.
    _caretFromPoint: function (x, y) {
      if (document.caretRangeFromPoint) {
        var rng = document.caretRangeFromPoint(x, y);
        return rng ? { node: rng.startContainer, offset: rng.startOffset } : null;
      }
      if (document.caretPositionFromPoint) {
        var p = document.caretPositionFromPoint(x, y);
        return p ? { node: p.offsetNode, offset: p.offset } : null;
      }
      return null;
    },

    // Insert `el` as a top-level block AFTER the block holding the caret.
    // execCommand("insertHTML") splits the current paragraph at the caret
    // (mid-word) and Chrome additionally mangles structures like
    // <details><summary> during the split — explicit DOM insertion avoids
    // both. An empty current paragraph is replaced instead of kept.
    _insertBlockAfterCurrent: function (el) {
      var block = this._getCurrentBlock();
      while (
        block &&
        block.parentElement &&
        block.parentElement !== this._visualEl
      ) {
        block = block.parentElement;
      }
      if (block && block.parentElement === this._visualEl) {
        var isEmptyPara =
          block.tagName &&
          block.tagName.toLowerCase() === "p" &&
          block.textContent.replace(/[​ \s]/g, "") === "";
        if (isEmptyPara) {
          block.parentNode.replaceChild(el, block);
        } else {
          block.parentNode.insertBefore(el, block.nextSibling);
        }
      } else {
        this._visualEl.appendChild(el);
      }
      return el;
    },

    _placeCaretIn: function (el, selectContents) {
      var range = document.createRange();
      range.selectNodeContents(el);
      if (!selectContents) range.collapse(false);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    },

    // The bullet and numbered list buttons, for where execCommand cannot go.
    //
    // execCommand("insert*List") needs a caret on content to act on: on a
    // fresh editor nobody has clicked into, or an empty line, it does nothing
    // — the button appeared dead, which is the same complaint the task-list
    // button drew before it was taught to build its item itself. This is that
    // lesson applied to the other two buttons.
    //
    // Deliberately narrow. With text actually selected, or with the caret
    // already inside a list, the native command is the better tool — it
    // converts multi-line selections in one gesture, toggles an item back out
    // of its list, and switches a list between kinds. Returning false hands
    // those cases to it.
    _insertList: function (tag) {
      if (!this._visualEl) return false;

      // Read the selection BEFORE focusing: focus can collapse it, and a
      // collapsed selection here reads as "nothing selected" — sending the
      // multi-line case down the single-item path.
      var sel = window.getSelection();

      if (
        sel &&
        sel.rangeCount > 0 &&
        !sel.getRangeAt(0).collapsed &&
        this._visualEl.contains(sel.getRangeAt(0).startContainer)
      ) {
        return false;
      }

      this._visualEl.focus();

      var block = this._renderedCurrentBlock();

      if (block && block.closest && block.closest("li, ul, ol")) return false;

      var li = document.createElement("li");
      var list = document.createElement(tag);
      list.appendChild(li);

      // Convert the current line rather than splitting it — the same shape
      // the task-list button settled on.
      var isPlainBlock =
        block &&
        block.parentElement === this._visualEl &&
        /^(p|h[1-6]|div)$/i.test(block.tagName || "");

      if (isPlainBlock) {
        // Only carry the line's children over when there is text among them.
        // An empty line's lone <br> must NOT come: a <br> blocks the
        // placeholder (it is on that helper's skip list), leaving an item
        // with no text — which hybrid's empty-line tidying then deletes the
        // moment the caret moves on. Created and gone before anyone typed.
        if (/\S/.test(block.textContent || "")) {
          while (block.firstChild) li.appendChild(block.firstChild);
        }

        block.parentNode.replaceChild(list, block);
        this._forgetSourceBlock(block);
      } else {
        this._insertBlockAfterCurrent(list);
      }

      // An empty line converts to an empty item; the placeholder is where the
      // caret sits and what the tidying rules recognise as deliberate.
      this._ensureListItemPlaceholder(li);

      this._placeCaretIn(li);
      this._debouncedPushVisualChange();
      return true;
    },

    _insertTaskList: function () {
      if (!this._visualEl) return;
      this._visualEl.focus();

      // On a task item the button turns it off again: a top-level item goes
      // back to a paragraph, a nested one to a plain bullet. (It used to add
      // a second, empty item under it.)
      var cur = this._getCurrentBlock();
      var item = cur && cur.closest ? cur.closest("li.leaf-task") : null;
      if (item && this._visualEl.contains(item)) {
        if (item.parentNode.parentNode === this._visualEl) {
          var para = this._listItemToParagraph(item);
          if (para) this._placeCaretIn(para);
        } else if (item.hasAttribute("data-leaf-source")) {
          // Open as source in hybrid: the `[ ] ` goes from its marker and the
          // row is rebuilt from the text.
          var mk = item.querySelector(".leaf-list-marker");
          if (mk) mk.textContent = mk.textContent.replace(/\[[ xX]?\][ \u00a0]$/, "");
          this._lastSourceStateKey = null;
          this._refreshSourceBlock();
        } else {
          if (item.isConnected) {
            item.classList.remove("leaf-task");
            if (!item.classList.length) item.removeAttribute("class");
            item.removeAttribute("data-checked");
            var oldBox = item.querySelector(":scope > .leaf-task-box");
            if (oldBox) oldBox.remove();
            this._ensureListItemPlaceholder(item);
            this._placeCaretIn(item);
          }
        }
        this._debouncedPushVisualChange();
        return;
      }

      var li = document.createElement("li");
      li.className = "leaf-task";
      li.setAttribute("data-checked", "false");
      var box = document.createElement("span");
      box.className = "leaf-task-box";
      box.setAttribute("contenteditable", "false");
      li.appendChild(box);

      var ul = document.createElement("ul");
      ul.appendChild(li);

      // Convert the current line into a task item — same behavior as the
      // bullet/numbered list buttons — instead of splitting the paragraph
      // at the caret and inserting an empty item between the halves.
      var block = this._renderedCurrentBlock();
      var isPlainBlock =
        block &&
        block.parentElement === this._visualEl &&
        /^(p|h[1-6]|div)$/i.test(block.tagName || "");

      if (isPlainBlock) {
        while (block.firstChild) li.appendChild(block.firstChild);
        block.parentNode.replaceChild(ul, block);
        this._forgetSourceBlock(block);
      } else {
        this._insertBlockAfterCurrent(ul);
      }

      // Converting an EMPTY line moves nothing, so the item would be left with
      // its checkbox and no text node — nowhere for the caret, and nothing to
      // type into. Both branches go through the same helper so the button
      // behaves the same on a blank line as on one with text.
      this._ensureListItemPlaceholder(li);

      this._placeCaretIn(li);
      this._debouncedPushVisualChange();
    },

    // -- Callouts / admonitions --

    _insertCallout: function (type) {
      type = type || "note";
      var title = type.charAt(0).toUpperCase() + type.slice(1);
      var bq = document.createElement("blockquote");
      bq.className = "leaf-callout leaf-callout-" + type;
      bq.setAttribute("data-callout", type);
      var titleP = document.createElement("p");
      titleP.className = "leaf-callout-title";
      titleP.setAttribute("contenteditable", "false");
      titleP.textContent = title;
      var bodyP = document.createElement("p");
      bodyP.appendChild(document.createTextNode("​"));
      bq.appendChild(titleP);
      bq.appendChild(bodyP);

      this._insertBlockAfterCurrent(bq);
      if (!bq.nextSibling) {
        var tail = document.createElement("p");
        tail.appendChild(document.createElement("br"));
        bq.parentNode.appendChild(tail);
      }
      this._placeCaretIn(bodyP);
      this._debouncedPushVisualChange();
    },

    // Insert a collapsible <details> block with an editable summary + body.
    _insertDetailsBlock: function () {
      if (!this._visualEl) return;
      var details = document.createElement("details");
      details.setAttribute("open", "");
      var summary = document.createElement("summary");
      summary.textContent = tr("Summary");
      var body = document.createElement("p");
      body.appendChild(document.createElement("br"));
      details.appendChild(summary);
      details.appendChild(body);

      this._insertBlockAfterCurrent(details);
      if (!details.nextSibling) {
        var tail = document.createElement("p");
        tail.appendChild(document.createElement("br"));
        details.parentNode.appendChild(tail);
      }
      // Select the placeholder summary so typing renames it immediately.
      this._placeCaretIn(summary, true);
      this._debouncedPushVisualChange();
    },

    // -- Emoji Picker --

    _emojiCategories: [
      { name: "Smileys", emojis: ["😀", "😃", "😄", "😁", "😆", "😅", "🤣", "😂", "🙂", "🙃", "😉", "😊", "😇", "🥰", "😍", "🤩", "😘", "😗", "😚", "😙", "🥲", "😋", "😛", "😜", "🤪", "😝", "🤑", "🤗", "🤭", "🤫", "🤔", "🫡", "🤐", "🤨", "😐", "😑", "😶", "🫥", "😏", "😒", "🙄", "😬", "🤥", "😌", "😔", "😪", "🤤", "😴", "😷", "🤒", "🤕", "🤢", "🤮", "🥴", "😵", "🤯", "🥳", "🥸", "😎", "🤓", "🧐"] },
      { name: "Gestures", emojis: ["👋", "🤚", "🖐", "✋", "🖖", "🫱", "🫲", "🫳", "🫴", "👌", "🤌", "🤏", "✌️", "🤞", "🫰", "🤟", "🤘", "🤙", "👈", "👉", "👆", "🖕", "👇", "☝️", "🫵", "👍", "👎", "✊", "👊", "🤛", "🤜", "👏", "🙌", "🫶", "👐", "🤲", "🤝", "🙏"] },
      { name: "Hearts", emojis: ["❤️", "🧡", "💛", "💚", "💙", "💜", "🖤", "🤍", "🤎", "💔", "❤️‍🔥", "❤️‍🩹", "❣️", "💕", "💞", "💓", "💗", "💖", "💘", "💝", "💟"] },
      { name: "Animals", emojis: ["🐶", "🐱", "🐭", "🐹", "🐰", "🦊", "🐻", "🐼", "🐻‍❄️", "🐨", "🐯", "🦁", "🐮", "🐷", "🐸", "🐵", "🐔", "🐧", "🐦", "🐤", "🦆", "🦅", "🦉", "🦇", "🐺", "🐗", "🐴", "🦄", "🐝", "🐛", "🦋", "🐌", "🐞"] },
      { name: "Food", emojis: ["🍎", "🍐", "🍊", "🍋", "🍌", "🍉", "🍇", "🍓", "🫐", "🍈", "🍒", "🍑", "🥭", "🍍", "🥥", "🥝", "🍅", "🥑", "🍕", "🍔", "🍟", "🌭", "🍿", "🧁", "🍰", "🎂", "🍩", "🍪", "🍫", "🍬", "☕", "🍵", "🥤", "🍺", "🍷"] },
      { name: "Travel", emojis: ["🚗", "🚕", "🚌", "🏎", "🚑", "🚒", "✈️", "🚀", "🛸", "🚁", "⛵", "🚢", "🏠", "🏢", "🏥", "🏫", "⛪", "🕌", "🗼", "🗽", "⛲", "🌋", "🏔", "🏖", "🏕"] },
      { name: "Objects", emojis: ["⌚", "📱", "💻", "⌨️", "🖥", "🖨", "🖱", "💾", "💿", "📷", "📹", "🎥", "📺", "📻", "🎙", "⏰", "🔋", "🔌", "💡", "🔦", "🕯", "💰", "💳", "💎", "🔧", "🔨", "🔩", "⚙️", "📎", "📌", "✂️", "🔑", "🗝", "🔒", "🔓"] },
      { name: "Symbols", emojis: ["✅", "❌", "❓", "❗", "💯", "🔥", "⭐", "🌟", "✨", "💫", "💥", "💢", "💤", "🎵", "🎶", "🔔", "🔕", "📣", "💬", "💭", "🏁", "🚩", "🎯", "♻️", "⚠️", "🚫", "❎", "✳️", "❇️", "🔴", "🟠", "🟡", "🟢", "🔵", "🟣", "⚫", "⚪"] }
    ],

    // Search keywords per emoji (space-separated, lowercase). Covers the
    // common/searchable ones; emojis absent here are still browsable by
    // category and still match when their category name matches the query.
    _emojiKeywords: {
      "😀":"grinning happy smile","😃":"happy smile joy","😄":"happy smile laugh",
      "😁":"grin smile happy","😆":"laugh haha","😅":"sweat laugh nervous",
      "🤣":"rofl laugh haha funny","😂":"joy laugh cry funny tears","🙂":"slight smile",
      "🙃":"upside down silly","😉":"wink","😊":"blush smile happy","😇":"angel innocent halo",
      "🥰":"love hearts adore","😍":"love heart eyes","🤩":"star struck wow excited",
      "😘":"kiss love","😋":"yum tasty tongue","😛":"tongue silly","😜":"wink tongue silly",
      "🤪":"crazy zany silly","🤑":"money mouth rich","🤗":"hug","🤔":"thinking hmm",
      "🤐":"zipper quiet secret","😐":"neutral meh","😑":"expressionless meh","😶":"no mouth quiet",
      "😏":"smirk","😒":"unamused meh","🙄":"eye roll","😬":"grimace awkward","😴":"sleep tired zzz",
      "😷":"mask sick","🤒":"sick thermometer ill","🤕":"hurt injured bandage","🤢":"sick nausea gross",
      "🤮":"vomit sick puke","🥴":"woozy drunk dizzy","😵":"dizzy dead knockout","🤯":"mind blown explode",
      "🥳":"party celebrate birthday","😎":"cool sunglasses","🤓":"nerd geek glasses","🧐":"monocle inspect",
      "👋":"wave hello hi bye","✋":"hand stop raised","👌":"ok perfect","✌️":"peace victory",
      "🤞":"fingers crossed luck","🤟":"love you hand","🤘":"rock horns","🤙":"call me shaka",
      "👈":"point left","👉":"point right","👆":"point up","👇":"point down","☝️":"point up one",
      "👍":"thumbs up like yes good approve","👎":"thumbs down dislike no bad","✊":"fist raised power",
      "👊":"fist bump punch","👏":"clap applause","🙌":"raise hands celebrate praise","🙏":"pray thanks please",
      "🤝":"handshake deal agree","❤️":"heart love red","🧡":"orange heart","💛":"yellow heart",
      "💚":"green heart","💙":"blue heart","💜":"purple heart","🖤":"black heart","🤍":"white heart",
      "💔":"broken heart","💕":"hearts love","💖":"sparkle heart love","💗":"growing heart love",
      "🐶":"dog puppy","🐱":"cat kitten","🐭":"mouse","🐹":"hamster","🐰":"rabbit bunny","🦊":"fox",
      "🐻":"bear","🐼":"panda","🐨":"koala","🐯":"tiger","🦁":"lion","🐮":"cow","🐷":"pig","🐸":"frog",
      "🐵":"monkey","🐔":"chicken","🐧":"penguin","🐦":"bird","🦆":"duck","🦅":"eagle","🦉":"owl",
      "🦄":"unicorn","🐝":"bee","🦋":"butterfly","🐌":"snail","🐞":"ladybug",
      "🍎":"apple red fruit","🍐":"pear","🍊":"orange tangerine","🍋":"lemon","🍌":"banana",
      "🍉":"watermelon","🍇":"grapes","🍓":"strawberry","🍑":"peach","🥭":"mango","🍍":"pineapple",
      "🥥":"coconut","🥝":"kiwi","🍅":"tomato","🥑":"avocado","🍕":"pizza","🍔":"burger hamburger",
      "🍟":"fries chips","🌭":"hot dog","🍿":"popcorn","🧁":"cupcake","🍰":"cake slice","🎂":"birthday cake",
      "🍩":"donut doughnut","🍪":"cookie","🍫":"chocolate","🍬":"candy sweet","☕":"coffee tea hot",
      "🍵":"tea green","🥤":"soda drink cup","🍺":"beer","🍷":"wine",
      "🚗":"car auto","🚕":"taxi cab","🚌":"bus","🚑":"ambulance","🚒":"fire truck","✈️":"plane flight travel",
      "🚀":"rocket launch space","🛸":"ufo alien","🚁":"helicopter","⛵":"sailboat boat","🚢":"ship",
      "🏠":"house home","🏢":"office building","🏥":"hospital","🏫":"school","⛪":"church","🗼":"tower",
      "🗽":"statue liberty","🌋":"volcano","🏔":"mountain","🏖":"beach","🏕":"camping tent",
      "⌚":"watch time","📱":"phone mobile","💻":"laptop computer","⌨️":"keyboard","🖥":"desktop monitor",
      "🖨":"printer","📷":"camera photo","📹":"video camera","🎥":"movie film","📺":"tv television",
      "⏰":"alarm clock time","🔋":"battery","🔌":"plug power","💡":"idea light bulb","🔦":"flashlight torch",
      "💰":"money bag cash","💳":"credit card","💎":"diamond gem","🔧":"wrench tool","🔨":"hammer tool",
      "⚙️":"gear settings cog","📎":"paperclip attach","📌":"pin","✂️":"scissors cut","🔑":"key",
      "🔒":"lock locked secure","🔓":"unlock open",
      "✅":"check tick done yes correct","❌":"cross x no wrong cancel","❓":"question","❗":"exclamation",
      "💯":"hundred percent perfect","🔥":"fire hot lit flame","⭐":"star","🌟":"star glowing","✨":"sparkles shiny",
      "💥":"explosion boom","💤":"sleep zzz","🎵":"music note","🎶":"music notes","🔔":"bell notification",
      "💬":"speech bubble chat comment","💭":"thought bubble","🚩":"flag red","🎯":"target dart bullseye",
      "♻️":"recycle","⚠️":"warning caution","🚫":"no prohibited forbidden","🔴":"red circle","🟠":"orange circle",
      "🟡":"yellow circle","🟢":"green circle","🔵":"blue circle","🟣":"purple circle","⚫":"black circle","⚪":"white circle"
    },

    // Minimal inline replacement for window.prompt (which blocks the whole
    // page and can't be styled): a small floating dialog with one text
    // input and Cancel/OK. Enter/OK submit (the raw value, possibly "");
    // Escape/Cancel/outside-click dismiss without calling onSubmit.
    // opts: { label, value, placeholder, anchor, multiline, confirmLabel,
    //         width, onSubmit(value), onCancel() }
    // `multiline` swaps the input for a monospace textarea (Enter inserts a
    // newline; Cmd/Ctrl+Enter submits) — the atomic-block source editor
    // needs room and real line breaks.
    // The toolbar control a popup opens under: the first of `selectors`
    // that is actually on screen. The toolbar keeps a second copy of most
    // buttons in its overflow menu, hidden until the row runs out of room;
    // taking whichever came first in the markup anchored the picker to a
    // button with no box at all, and it opened over the toolbar's corner
    // instead of under the button that was pressed (Leaf #25). With none
    // on screen (the button is in the closed menu), the first match is
    // returned and `_popupAnchorRect` puts the popup under the row.
    _popupButton: function (selectors) {
      var first = null;
      for (var i = 0; i < selectors.length; i++) {
        var found = this.el.querySelectorAll(selectors[i]);
        for (var j = 0; j < found.length; j++) {
          if (!first) first = found[j];
          var r = found[j].getBoundingClientRect();
          if (r.width > 0 && r.height > 0) return found[j];
        }
      }
      return first;
    },

    // Where a popup hangs from: the control's box, or for a control that is
    // not showing, the left end of the toolbar's bottom edge.
    _popupAnchorRect: function (anchor, toolbarRect) {
      var r = anchor.getBoundingClientRect();
      if (r.width > 0 || r.height > 0) return r;
      return { left: toolbarRect.left + 8, bottom: toolbarRect.bottom, top: toolbarRect.bottom, right: toolbarRect.left + 8 };
    },

    // Make `host` the box its popups are placed against. The toolbar takes
    // a class (see the stylesheet: it must not outrank the sticky rule,
    // and any inline position an older build left is cleared); anything
    // else is made relative only when it is not positioned already.
    _anchorPopupHost: function (host) {
      if (!host) return;
      if (host.hasAttribute && host.hasAttribute("data-visual-toolbar")) {
        if (host.style.position === "relative") host.style.position = "";
        host.classList.add("leaf-toolbar-anchor");
        return;
      }
      var pos = "";
      try { pos = window.getComputedStyle(host).position; } catch (_e) { pos = ""; }
      if (!pos || pos === "static") host.style.position = "relative";
    },

    _openTextPrompt: function (opts) {
      var self = this;
      this._closeTextPrompt();
      var multiline = opts.multiline === true;
      var width = opts.width || (multiline ? 380 : 280);

      var dialog = document.createElement("div");
      dialog.className = "leaf-text-prompt";
      dialog.setAttribute("contenteditable", "false");
      dialog.style.cssText =
        "position:absolute;z-index:60;background:var(--color-base-200,#e5e7eb);color:var(--color-base-content,#1f2937);border:1px solid var(--color-base-300,#d1d5db);border-radius:0.5rem;box-shadow:0 4px 16px rgba(0,0,0,0.12),0 1px 4px rgba(0,0,0,0.08);padding:0.5rem;width:" +
        width + "px;";

      var label = document.createElement("div");
      label.textContent = opts.label || "";
      label.style.cssText =
        "font-size:0.72rem;font-weight:600;margin-bottom:0.3rem;opacity:0.8;";
      dialog.appendChild(label);

      var input;
      if (multiline) {
        input = document.createElement("textarea");
        input.rows = 4;
        input.className = "textarea textarea-xs textarea-bordered w-full";
        input.style.cssText =
          "font:0.75rem/1.5 ui-monospace,SFMono-Regular,monospace;width:100%;resize:vertical;";
      } else {
        input = document.createElement("input");
        input.type = "text";
        input.className = "input input-xs input-bordered w-full";
        input.style.cssText = "font-size:0.8rem;width:100%;";
      }
      input.value = opts.value || "";
      input.placeholder = opts.placeholder || "";
      dialog.appendChild(input);

      if (multiline) {
        var hint = document.createElement("div");
        hint.textContent = "⌘/Ctrl+Enter to save · Esc to cancel";
        hint.style.cssText = "font-size:0.65rem;opacity:0.55;margin-top:0.25rem;";
        dialog.appendChild(hint);
      }

      var row = document.createElement("div");
      row.style.cssText =
        "display:flex;justify-content:flex-end;gap:0.375rem;margin-top:0.45rem;";
      var cancel = document.createElement("button");
      cancel.type = "button";
      cancel.textContent = tr("Cancel");
      cancel.className = "btn btn-xs";
      var ok = document.createElement("button");
      ok.type = "button";
      ok.textContent = opts.confirmLabel || "OK";
      ok.className = "btn btn-xs btn-primary";
      row.appendChild(cancel);
      row.appendChild(ok);
      dialog.appendChild(row);

      var finished = false;
      var finish = function (submit) {
        if (finished) return;
        finished = true;
        var value = input.value;
        self._closeTextPrompt();
        if (submit) {
          if (opts.onSubmit) opts.onSubmit(value);
        } else if (opts.onCancel) {
          opts.onCancel();
        }
      };
      ok.addEventListener("click", function (e) {
        e.preventDefault();
        finish(true);
      });
      cancel.addEventListener("click", function (e) {
        e.preventDefault();
        finish(false);
      });
      input.addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
          // In a multiline prompt a bare Enter is a newline — only the
          // modifier submits.
          if (multiline && !(e.metaKey || e.ctrlKey)) return;
          e.preventDefault();
          e.stopPropagation();
          finish(true);
        } else if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          finish(false);
        }
      });
      dialog.addEventListener("mousedown", function (e) {
        e.stopPropagation();
      });

      // Anchor under the triggering control (same pattern as the emoji /
      // symbol pickers); default to the toolbar's left edge.
      var host = this.el.querySelector("[data-visual-toolbar]") || this.el;
      this._anchorPopupHost(host);
      var hostRect = host.getBoundingClientRect();
      var left = 8;
      var top = hostRect.height + 4;
      if (opts.anchor && opts.anchor.getBoundingClientRect) {
        var r = opts.anchor.getBoundingClientRect();
        if (r.width || r.height) {
          left = Math.max(
            0,
            Math.min(r.left - hostRect.left, hostRect.width - 288)
          );
          top = r.bottom - hostRect.top + 4;
        }
      }
      dialog.style.left = left + "px";
      dialog.style.top = top + "px";
      host.appendChild(dialog);
      this._textPrompt = dialog;

      this._textPromptCloser = function (e) {
        if (!dialog.contains(e.target)) finish(false);
      };
      setTimeout(function () {
        if (self._textPrompt === dialog) {
          document.addEventListener("mousedown", self._textPromptCloser);
        }
      }, 0);
      setTimeout(function () {
        input.focus();
        input.select();
      }, 0);
    },

    _closeTextPrompt: function () {
      if (this._textPromptCloser) {
        document.removeEventListener("mousedown", this._textPromptCloser);
        this._textPromptCloser = null;
      }
      if (this._textPrompt && this._textPrompt.parentNode) {
        this._textPrompt.parentNode.removeChild(this._textPrompt);
      }
      this._textPrompt = null;
    },

    // Preferred anchor for _openTextPrompt: the visible toolbar button
    // for `action` (there are inline + overflow copies; hidden ones have
    // no box to anchor to).
    _toolbarAnchor: function (action) {
      var btns = this.el.querySelectorAll(
        '[data-toolbar-action="' + action + '"]'
      );
      for (var i = 0; i < btns.length; i++) {
        if (btns[i].offsetParent !== null) return btns[i];
      }
      return btns[0] || null;
    },

    _openEmojiPicker: function () {
      var self = this;

      // Close if already open
      if (this._emojiPicker) {
        this._closeEmojiPicker();
        return;
      }

      // Save selection so we can restore it after picking — but only a
      // selection that actually lives inside the visual editor. A stale
      // range from another surface (markdown textarea select-all, a
      // previous document state) restored blindly makes the insert
      // REPLACE whatever that range happened to cover — up to the whole
      // document.
      this._savedRange = this._captureEditorRange();

      var btn = this._popupButton(['[data-toolbar-action="emoji"]']);
      if (!btn) return;

      var picker = document.createElement("div");
      picker.className = "leaf-emoji-picker";
      picker.style.cssText = "position:absolute;z-index:50;background:var(--color-base-200, #e5e7eb);color:var(--color-base-content, #1f2937);border:1px solid var(--color-base-300, #d1d5db);border-radius:0.5rem;box-shadow:0 4px 16px rgba(0,0,0,0.12), 0 1px 4px rgba(0,0,0,0.08);padding:0.5rem;width:320px;max-height:360px;display:flex;flex-direction:column;";

      // Search input
      var searchWrap = document.createElement("div");
      searchWrap.style.cssText = "margin-bottom:0.375rem;";
      var searchInput = document.createElement("input");
      searchInput.type = "text";
      searchInput.placeholder = tr("Search emoji...");
      searchInput.className = "input input-xs input-bordered w-full";
      searchInput.style.cssText = "font-size:0.8rem;";
      searchWrap.appendChild(searchInput);
      picker.appendChild(searchWrap);

      // Category tabs
      var tabsWrap = document.createElement("div");
      tabsWrap.style.cssText = "display:flex;gap:2px;margin-bottom:0.375rem;overflow-x:auto;flex-shrink:0;padding:0.25rem 0.125rem;border-bottom:1px solid var(--color-base-300, #d1d5db);";
      picker.appendChild(tabsWrap);

      // Grid container
      var gridWrap = document.createElement("div");
      gridWrap.style.cssText = "overflow-y:auto;flex:1;";
      picker.appendChild(gridWrap);

      var categories = this._emojiCategories;
      var activeCategory = 0;

      function renderGrid(emojis) {
        gridWrap.innerHTML = "";
        var grid = document.createElement("div");
        grid.style.cssText = "display:grid;grid-template-columns:repeat(8,1fr);gap:2px;";
        emojis.forEach(function (emoji) {
          var span = document.createElement("span");
          span.textContent = emoji;
          span.style.cssText = "cursor:pointer;font-size:1.25rem;text-align:center;padding:3px;border-radius:4px;line-height:1;";
          span.addEventListener("mouseover", function () { span.style.background = "color-mix(in oklab, var(--color-base-content, #1f2937) 8%, transparent)"; });
          span.addEventListener("mouseout", function () { span.style.background = ""; });
          span.addEventListener("click", function (e) {
            e.preventDefault();
            e.stopPropagation();
            self._insertEmoji(emoji);
          });
          grid.appendChild(span);
        });
        gridWrap.appendChild(grid);
      }

      function renderTabs() {
        tabsWrap.innerHTML = "";
        categories.forEach(function (cat, i) {
          var tab = document.createElement("button");
          tab.type = "button";
          tab.textContent = cat.emojis[0];
          tab.title = cat.name;
          tab.style.cssText = "cursor:pointer;font-size:1.125rem;padding:4px 6px;border-radius:6px;border:none;background:" + (i === activeCategory ? "color-mix(in oklab, var(--color-base-content, #1f2937) 12%, transparent)" : "none") + ";line-height:1;transition:background 0.1s;";
          tab.addEventListener("click", function (e) {
            e.preventDefault();
            e.stopPropagation();
            activeCategory = i;
            searchInput.value = "";
            renderTabs();
            renderGrid(categories[i].emojis);
          });
          tabsWrap.appendChild(tab);
        });
      }

      // Search filtering: match the query against per-emoji keywords and
      // the category name. Dedupe across categories.
      searchInput.addEventListener("input", function () {
        var q = searchInput.value.toLowerCase().trim();
        if (!q) {
          tabsWrap.style.display = "";
          renderTabs();
          renderGrid(categories[activeCategory].emojis);
          return;
        }
        tabsWrap.style.display = "none";
        var matches = [];
        var seen = {};
        categories.forEach(function (cat) {
          var catMatch = cat.name.toLowerCase().indexOf(q) !== -1;
          cat.emojis.forEach(function (em) {
            if (seen[em]) return;
            var kw = self._emojiKeywords[em] || "";
            if (catMatch || kw.indexOf(q) !== -1) {
              matches.push(em);
              seen[em] = true;
            }
          });
        });
        if (matches.length === 0) {
          gridWrap.innerHTML =
            '<div style="padding:1rem;text-align:center;opacity:0.6;font-size:0.8rem;">No emoji found</div>';
        } else {
          renderGrid(matches);
        }
      });

      // Prevent picker clicks from stealing editor focus
      picker.addEventListener("mousedown", function (e) {
        e.preventDefault();
      });

      renderTabs();
      renderGrid(categories[0].emojis);

      // Position below the emoji button
      var toolbarRect = btn.closest("[data-visual-toolbar]").getBoundingClientRect();
      var rect = this._popupAnchorRect(btn, toolbarRect);
      // Kept inside the toolbar's width, so a button near the right edge
      // does not push the picker off the page.
      picker.style.left = Math.max(0, Math.min(rect.left - toolbarRect.left, toolbarRect.width - 320)) + "px";
      picker.style.top = (rect.bottom - toolbarRect.top + 4) + "px";

      this._anchorPopupHost(btn.closest("[data-visual-toolbar]"));
      btn.closest("[data-visual-toolbar]").appendChild(picker);
      this._emojiPicker = picker;

      // Close on outside click
      var closeHandler = function (e) {
        if (!picker.contains(e.target) && e.target !== btn) {
          self._closeEmojiPicker();
        }
      };
      setTimeout(function () {
        document.addEventListener("click", closeHandler);
      }, 0);
      this._emojiCloseHandler = closeHandler;

      searchInput.focus();
    },

    _closeEmojiPicker: function () {
      if (this._emojiPicker) {
        this._emojiPicker.remove();
        this._emojiPicker = null;
      }
      if (this._emojiCloseHandler) {
        document.removeEventListener("click", this._emojiCloseHandler);
        this._emojiCloseHandler = null;
      }
    },

    // -- Special characters / date-time picker (#31) --

    _symbols: [
      "—","–","…","©","®","™","°","§","¶","•","·","«","»","“","”","‘","’",
      "×","÷","±","≈","≠","≤","≥","→","←","↑","↓","⇒","∞","µ","½","¼","¾",
      "€","£","¥","¢","✓","✗","★","☆","♦","→","№","℃","℉","✔","✘","≡",
    ],

    _openSymbolPicker: function () {
      var self = this;
      if (this._symbolPicker) {
        this._closeSymbolPicker();
        return;
      }

      this._savedRange = this._captureEditorRange();

      var anchor = this._popupButton(["[data-insert-more-trigger]", '[data-toolbar-action="symbols"]']);
      var toolbar = this.el.querySelector("[data-visual-toolbar]");
      if (!anchor || !toolbar) return;

      var picker = document.createElement("div");
      picker.style.cssText =
        "position:absolute;z-index:50;background:var(--color-base-200,#e5e7eb);color:var(--color-base-content,#1f2937);border:1px solid var(--color-base-300,#d1d5db);border-radius:0.5rem;box-shadow:0 4px 16px rgba(0,0,0,0.12),0 1px 4px rgba(0,0,0,0.08);padding:0.5rem;width:300px;";

      // Date / time insert row.
      var dtRow = document.createElement("div");
      dtRow.style.cssText = "display:flex;gap:4px;margin-bottom:0.4rem;";
      [
        [tr("Insert date"), function () { return new Date().toLocaleDateString(); }],
        [tr("Insert time"), function () { return new Date().toLocaleTimeString(); }],
      ].forEach(function (d) {
        var b = document.createElement("button");
        b.type = "button";
        b.textContent = d[0];
        b.style.cssText =
          "flex:1;font-size:0.72rem;padding:0.25rem;border:1px solid var(--color-base-300,#d1d5db);border-radius:0.3rem;cursor:pointer;background:none;color:inherit;";
        b.addEventListener("mousedown", function (e) { e.preventDefault(); });
        b.addEventListener("click", function (e) {
          e.preventDefault();
          e.stopPropagation();
          self._insertEmoji(d[1]());
          self._closeSymbolPicker();
        });
        dtRow.appendChild(b);
      });
      picker.appendChild(dtRow);

      // Symbol grid.
      var grid = document.createElement("div");
      grid.style.cssText =
        "display:grid;grid-template-columns:repeat(10,1fr);gap:2px;";
      this._symbols.forEach(function (s) {
        var span = document.createElement("span");
        span.textContent = s;
        span.style.cssText =
          "cursor:pointer;text-align:center;padding:4px;border-radius:4px;font-size:1rem;line-height:1;";
        span.addEventListener("mouseover", function () {
          span.style.background =
            "color-mix(in oklab, var(--color-base-content,#1f2937) 8%, transparent)";
        });
        span.addEventListener("mouseout", function () {
          span.style.background = "";
        });
        span.addEventListener("click", function (e) {
          e.preventDefault();
          e.stopPropagation();
          self._insertEmoji(s);
          self._closeSymbolPicker();
        });
        grid.appendChild(span);
      });
      picker.appendChild(grid);

      picker.addEventListener("mousedown", function (e) {
        e.preventDefault();
      });

      var tbRect = toolbar.getBoundingClientRect();
      var rect = this._popupAnchorRect(anchor, tbRect);
      this._anchorPopupHost(toolbar);
      picker.classList.add("leaf-symbol-picker");
      picker.style.left =
        Math.max(0, Math.min(rect.left - tbRect.left, tbRect.width - 300)) + "px";
      picker.style.top = rect.bottom - tbRect.top + 4 + "px";
      toolbar.appendChild(picker);
      this._symbolPicker = picker;

      var closeHandler = function (e) {
        if (!picker.contains(e.target)) self._closeSymbolPicker();
      };
      setTimeout(function () {
        document.addEventListener("click", closeHandler);
      }, 0);
      this._symbolCloseHandler = closeHandler;
    },

    _closeSymbolPicker: function () {
      if (this._symbolPicker) {
        this._symbolPicker.remove();
        this._symbolPicker = null;
      }
      if (this._symbolCloseHandler) {
        document.removeEventListener("click", this._symbolCloseHandler);
        this._symbolCloseHandler = null;
      }
    },

    _insertEmoji: function (emoji) {
      if (this._mode === "markdown") {
        // Insert into markdown textarea
        var gid = this._editorId.replace(/-/g, "_") + "_markdown";
        var ins = window["markdownEditorInsert_" + gid];
        if (ins) ins(emoji);
        return;
      }

      // Visual mode: restore saved selection and insert
      if (this._visualEl) {
        this._visualEl.focus();
        this._restoreSavedRange();
        document.execCommand("insertText", false, emoji);
        this._debouncedPushVisualChange();
      }
    },

    // Clone the current selection range, but only when it lives inside
    // the visual editor — anything else is a stale/foreign range that
    // must not be restored later (restoring it makes the next insert
    // replace whatever it covered).
    _captureEditorRange: function () {
      if (!this._visualEl) return null;
      var sel = window.getSelection();
      if (!sel.rangeCount) return null;
      var range = sel.getRangeAt(0);
      if (!this._visualEl.contains(range.commonAncestorContainer)) {
        return null;
      }
      return range.cloneRange();
    },

    // Richer capture for flows that must survive a hybrid source-mode
    // re-render (opening a dialog blurs the editor, the decorated block
    // re-renders, and a cloned Range silently collapses even though its
    // container stays connected). Alongside the range we remember the
    // selected text + block so the selection can be re-found by content.
    _captureEditorSelection: function () {
      var range = this._captureEditorRange();
      if (!range) return null;
      var sel = window.getSelection();
      return {
        range: range,
        text: sel.isCollapsed ? "" : sel.toString(),
        block: this._getCurrentBlock(),
      };
    },

    // Restore a _captureEditorSelection snapshot. Prefer the cloned range;
    // when it comes back collapsed/dead but text was selected, re-find
    // that text (nearest occurrence in the original block, then anywhere
    // in the editor). Returns true when a non-collapsed selection was
    // wanted and re-established.
    _restoreEditorSelection: function (snap) {
      if (!snap) return false;
      this._savedRange = snap.range;
      this._restoreSavedRange();
      if (!snap.text) return true;
      var sel = window.getSelection();
      if (sel.rangeCount && !sel.isCollapsed && sel.toString() === snap.text) {
        return true;
      }
      var scopes = [];
      if (snap.block && snap.block.isConnected) scopes.push(snap.block);
      scopes.push(this._visualEl);
      for (var s = 0; s < scopes.length; s++) {
        var walker = document.createTreeWalker(
          scopes[s],
          NodeFilter.SHOW_TEXT
        );
        var n;
        while ((n = walker.nextNode())) {
          var i = n.textContent.indexOf(snap.text);
          if (i >= 0) {
            var r = document.createRange();
            r.setStart(n, i);
            r.setEnd(n, i + snap.text.length);
            sel.removeAllRanges();
            sel.addRange(r);
            return true;
          }
        }
      }
      return false;
    },

    // Restore a range captured by _captureEditorRange if it is still
    // valid; otherwise fall back to a collapsed caret at the end of the
    // editor so inserts append instead of replacing stale selections.
    _restoreSavedRange: function () {
      var range = this._savedRange;
      this._savedRange = null;
      var sel = window.getSelection();
      if (
        range &&
        range.commonAncestorContainer &&
        range.commonAncestorContainer.isConnected &&
        this._visualEl.contains(range.commonAncestorContainer)
      ) {
        sel.removeAllRanges();
        sel.addRange(range);
        return;
      }
      if (sel.rangeCount && this._visualEl.contains(sel.anchorNode)) {
        return; // current caret is already in the editor — keep it
      }
      var fallback = document.createRange();
      fallback.selectNodeContents(this._visualEl);
      fallback.collapse(false);
      sel.removeAllRanges();
      sel.addRange(fallback);
    },

    _isInsideHeading: function () {
      var block = this._getCurrentBlock();
      if (!block || !block.tagName) return false;
      return /^h[1-6]$/i.test(block.tagName);
    },

    // True when the current selection spans all of the visual editor's
    // content — the cmd+A state. Compared on range boundaries: text
    // comparison is unreliable because non-editable chrome (chip labels,
    // callout titles) renders in textContent but not always in
    // selection.toString().
    _selectionCoversAllContent: function () {
      if (!this._visualEl) return false;
      var sel = window.getSelection();
      if (!sel.rangeCount || sel.isCollapsed) return false;
      var range = sel.getRangeAt(0);
      if (!this._visualEl.contains(range.commonAncestorContainer)) {
        return false;
      }
      var full = document.createRange();
      full.selectNodeContents(this._visualEl);
      try {
        if (
          range.compareBoundaryPoints(Range.START_TO_START, full) <= 0 &&
          range.compareBoundaryPoints(Range.END_TO_END, full) >= 0
        ) {
          return true;
        }
        // Chrome's own select-all stops inside the first and the last text
        // node rather than at the editor's edges, so the comparison above
        // misses it. It is everything all the same when nothing is left
        // outside the range: no text, and nothing that stands for content.
        var before = document.createRange();
        before.setStart(this._visualEl, 0);
        before.setEnd(range.startContainer, range.startOffset);
        var after = document.createRange();
        after.setStart(range.endContainer, range.endOffset);
        after.setEnd(this._visualEl, this._visualEl.childNodes.length);
        return this._rangeHoldsNothing(before) && this._rangeHoldsNothing(after);
      } catch (_e) {
        return false;
      }
    },

    // No text in the range, and no element that is content without text: a
    // picture, a rule, a chip, a table or another whole block.
    _rangeHoldsNothing: function (range) {
      if (range.collapsed) return true;
      if (/[^\u200B\s]/.test(range.toString())) return false;
      var holds = range.cloneContents();
      if (holds.querySelector("img, hr, table, video, audio, iframe, [data-leaf-tag], [contenteditable='false']:not(.leaf-task-box)")) {
        return false;
      }
      // An empty block of its own (a blank line above the selection) is
      // content too; the shell of the block the selection starts in is not.
      return this._onlyBoundaryShells(holds);
    },

    // The copy of a range that begins or ends inside a block carries that
    // block's ancestors along as shells: one chain, each inside the last.
    _onlyBoundaryShells: function (fragment) {
      var node = fragment;
      for (;;) {
        var kids = Array.prototype.filter.call(node.childNodes, function (n) {
          return !(n.nodeType === Node.TEXT_NODE && !/[^\u200B\s]/.test(n.nodeValue));
        });
        if (!kids.length) return true;
        if (kids.length > 1) return false;
        if (kids[0].nodeType !== Node.ELEMENT_NODE) return false;
        node = kids[0];
      }
    },

    _getCurrentBlock: function () {
      var sel = window.getSelection();
      if (!sel.rangeCount) return null;
      var node = sel.anchorNode;
      while (node && node !== this._visualEl) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          var display = window.getComputedStyle(node).display;
          if (display === "block" || display === "list-item") {
            return node;
          }
        }
        node = node.parentNode;
      }
      return null;
    },

    _insertLink: function () {
      var self = this;
      var selection = window.getSelection();
      var currentHref = "";

      if (selection.rangeCount > 0) {
        var node = selection.anchorNode;
        while (node && node !== this._visualEl) {
          if (node.tagName && node.tagName.toLowerCase() === "a") {
            currentHref = node.getAttribute("href") || "";
            break;
          }
          node = node.parentNode;
        }
      }

      // The popover steals focus (unlike the modal prompt), so capture
      // the selection now and restore it before applying the command.
      var saved = this._captureEditorSelection();

      this._openTextPrompt({
        label: tr("Link URL"),
        value: currentHref || "https://",
        anchor: this._toolbarAnchor("link"),
        onSubmit: function (url) {
          url = url.trim();
          self._visualEl.focus({ preventScroll: true });
          self._restoreEditorSelection(saved);
          if (url === "") {
            document.execCommand("unlink", false, null);
          } else if (safeUrl(url, "link")) {
            document.execCommand("createLink", false, url);
          }
          if (self._mode === "hybrid") self._refreshSourceBlock();
          self._debouncedPushVisualChange();
        },
      });
    },

    _wrapSelectionWith: function (tagName) {
      var selection = window.getSelection();
      if (!selection.rangeCount) return;

      var range = selection.getRangeAt(0);
      var selectedText = range.toString();

      if (selectedText.length === 0) return;

      var parent = range.commonAncestorContainer;
      if (parent.nodeType === Node.TEXT_NODE) parent = parent.parentElement;
      if (
        parent &&
        parent.tagName &&
        parent.tagName.toLowerCase() === tagName
      ) {
        var text = document.createTextNode(parent.textContent);
        parent.parentNode.replaceChild(text, parent);
        return;
      }

      try {
        var el = document.createElement(tagName);
        range.surroundContents(el);
      } catch (_e) {
        var escaped = selectedText
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;");
        document.execCommand(
          "insertHTML",
          false,
          "<" + tagName + ">" + escaped + "</" + tagName + ">"
        );
      }
    },

    _spoilerAncestor: function (node) {
      while (node && node !== this._visualEl) {
        if (
          node.nodeType === Node.ELEMENT_NODE &&
          node.classList &&
          node.classList.contains("leaf-spoiler")
        ) {
          return node;
        }
        node = node.parentNode;
      }
      return null;
    },

    // Like _inlineFormattingAncestor but also catches the boundary case:
    // when the cursor is between a plain text node and a formatting sibling,
    // Chrome puts the anchor in the parent — so the standard ancestor walk
    // misses the formatting until the cursor steps one character in.
    _activeFormattingForCursor: function (sel) {
      if (!sel || !sel.rangeCount) return null;

      var inside = this._inlineFormattingAncestor(sel.anchorNode);
      if (inside) return inside;

      var range = sel.getRangeAt(0);
      var node = range.endContainer;
      var offset = range.endOffset;

      if (node.nodeType === Node.TEXT_NODE) {
        if (offset === node.textContent.length && node.nextSibling) {
          var nextAncestor = this._inlineFormattingAncestor(node.nextSibling);
          if (nextAncestor) return nextAncestor;
        }
        if (offset === 0 && node.previousSibling) {
          var prevAncestor = this._inlineFormattingAncestor(
            node.previousSibling,
          );
          if (prevAncestor) return prevAncestor;
        }
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        var children = node.childNodes;
        var afterChild = children[offset];
        var beforeChild = children[offset - 1];
        if (afterChild) {
          var afterAncestor = this._inlineFormattingAncestor(afterChild);
          if (afterAncestor) return afterAncestor;
        }
        if (beforeChild) {
          var beforeAncestor = this._inlineFormattingAncestor(beforeChild);
          if (beforeAncestor) return beforeAncestor;
        }
      }

      return null;
    },

    // Closest inline-formatting wrapper around `node` that the user might
    // want to escape from when arrowing past its boundary or pressing Enter
    // inside it. Includes the spoiler span as a class match.
    _inlineFormattingAncestor: function (node) {
      var tags = [
        "b",
        "strong",
        "i",
        "em",
        "s",
        "del",
        "strike",
        "code",
        "u",
        "sub",
        "sup",
        "mark",
        "a",
      ];
      while (node && node !== this._visualEl) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          var tag = node.tagName ? node.tagName.toLowerCase() : "";
          if (tags.indexOf(tag) !== -1) return node;
          if (
            node.classList &&
            node.classList.contains("leaf-spoiler")
          ) {
            return node;
          }
        }
        node = node.parentNode;
      }
      return null;
    },

    _toggleSpoiler: function () {
      var sel = window.getSelection();
      if (!sel.rangeCount) return;
      var range = sel.getRangeAt(0);

      // If cursor / selection is inside an existing spoiler, unwrap it.
      var existing = this._spoilerAncestor(range.commonAncestorContainer);
      if (existing) {
        var text = document.createTextNode(existing.textContent);
        existing.parentNode.replaceChild(text, existing);
        return;
      }

      var selected = range.toString();
      if (!selected.length) return;

      try {
        var span = document.createElement("span");
        span.className = "leaf-spoiler";
        range.surroundContents(span);
      } catch (_e) {
        var escaped = selected
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;");
        document.execCommand(
          "insertHTML",
          false,
          '<span class="leaf-spoiler">' + escaped + "</span>"
        );
      }
    },

    _insertTable: function () {
      var html =
        "<table data-leaf-seat><thead><tr><th>Header 1</th><th>Header 2</th></tr></thead>" +
        "<tbody><tr><td>Cell 1</td><td>Cell 2</td></tr>" +
        "<tr><td>Cell 3</td><td>Cell 4</td></tr></tbody></table><p><br></p>";
      document.execCommand("insertHTML", false, html);
    },

    _getTableContext: function () {
      var sel = window.getSelection();
      if (!sel.rangeCount) return null;
      var node = sel.anchorNode;
      if (node && node.nodeType === Node.TEXT_NODE) node = node.parentElement;
      var cell = node ? node.closest("td, th") : null;
      if (!cell) return null;
      var row = cell.parentElement;
      var table = cell.closest("table");
      if (!table || !this._visualEl.contains(table)) return null;
      var colIndex = Array.prototype.indexOf.call(row.children, cell);
      return { table: table, row: row, cell: cell, colIndex: colIndex };
    },

    _tableAddRow: function () {
      var ctx = this._getTableContext();
      if (!ctx) return;
      var cols = ctx.row.children.length;
      var newRow = document.createElement("tr");
      for (var i = 0; i < cols; i++) {
        var td = document.createElement("td");
        td.innerHTML = "<br>";
        newRow.appendChild(td);
      }
      // Insert after current row; if in thead, append to tbody instead
      if (ctx.row.parentElement.tagName.toLowerCase() === "thead") {
        var tbody = ctx.table.querySelector("tbody");
        if (!tbody) {
          tbody = document.createElement("tbody");
          ctx.table.appendChild(tbody);
        }
        tbody.insertBefore(newRow, tbody.firstChild);
      } else {
        ctx.row.parentNode.insertBefore(newRow, ctx.row.nextSibling);
      }
    },

    // Align the current column (markdown alignment is per-column, encoded in
    // the header row, so we stamp every cell and let the serializer read the
    // header). Pass "" to clear.
    _tableSetAlign: function (align) {
      var ctx = this._getTableContext();
      if (!ctx) return;
      var rows = ctx.table.querySelectorAll("tr");
      for (var i = 0; i < rows.length; i++) {
        var cells = rows[i].querySelectorAll("th, td");
        var cell = cells[ctx.colIndex];
        if (!cell) continue;
        if (align) {
          cell.setAttribute("data-align", align);
          cell.style.textAlign = align;
        } else {
          cell.removeAttribute("data-align");
          cell.style.textAlign = "";
        }
      }
      this._debouncedPushVisualChange();
    },

    // Toggle the first row between header (<th>) and body (<td>) cells.
    // Markdown always treats row 0 as the header, so this is the
    // round-trip-safe interpretation of a header toggle.
    _tableToggleHeader: function () {
      var ctx = this._getTableContext();
      if (!ctx) return;
      var firstRow = ctx.table.querySelector("tr");
      if (!firstRow) return;
      var isHeader = !!firstRow.querySelector("th");
      var cells = firstRow.querySelectorAll("th, td");
      for (var i = 0; i < cells.length; i++) {
        var old = cells[i];
        var tag = isHeader ? "td" : "th";
        var repl = document.createElement(tag);
        repl.innerHTML = old.innerHTML;
        if (old.getAttribute("data-align")) {
          repl.setAttribute("data-align", old.getAttribute("data-align"));
          repl.style.textAlign = old.style.textAlign;
        }
        old.parentNode.replaceChild(repl, old);
      }
      this._debouncedPushVisualChange();
    },

    // Parse pasted TSV/CSV text into a table. Returns true if it handled the
    // paste. Tabs win as the delimiter when present (spreadsheet copy);
    // otherwise commas. A single cell with no delimiter is left to normal
    // paste handling.
    _maybePasteTabular: function (text) {
      if (!text) return false;
      var rawLines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
      // Drop a trailing empty line from the clipboard.
      while (rawLines.length && rawLines[rawLines.length - 1] === "") {
        rawLines.pop();
      }
      if (rawLines.length === 0) return false;

      // Tabs are an unambiguous tabular signal (you don't type them in
      // prose), so a single tab anywhere triggers the table. Commas are
      // NOT — to avoid hijacking normal multi-line prose that happens to
      // contain commas, the CSV path requires every line to split into the
      // SAME number of fields and at least 3 columns (≥2 commas per line),
      // which prose almost never does consistently.
      var delim = text.indexOf("\t") !== -1 ? "\t" : null;
      var grid;
      var cols;
      if (delim) {
        grid = rawLines.map(function (ln) {
          return ln.split(delim);
        });
        cols = grid.reduce(function (m, r) {
          return Math.max(m, r.length);
        }, 0);
        if (cols < 2) return false;
      } else {
        if (rawLines.length < 2) return false;
        grid = rawLines.map(function (ln) {
          return ln.split(",");
        });
        var first = grid[0].length;
        if (first < 3) return false;
        var consistent = grid.every(function (r) {
          return r.length === first;
        });
        if (!consistent) return false;
        cols = first;
      }

      function esc(s) {
        return (s || "")
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;");
      }
      var html = "<table><thead><tr>";
      for (var c = 0; c < cols; c++) {
        html += "<th>" + (esc(grid[0][c]) || "<br>") + "</th>";
      }
      html += "</tr></thead><tbody>";
      for (var r = 1; r < grid.length; r++) {
        html += "<tr>";
        for (var c2 = 0; c2 < cols; c2++) {
          html += "<td>" + (esc(grid[r][c2]) || "<br>") + "</td>";
        }
        html += "</tr>";
      }
      html += "</tbody></table><p><br></p>";
      document.execCommand("insertHTML", false, html);
      this._debouncedPushVisualChange();
      return true;
    },

    _tableRemoveRow: function () {
      var ctx = this._getTableContext();
      if (!ctx) return;
      var allRows = ctx.table.querySelectorAll("tr");
      if (allRows.length <= 1) {
        // Last row — remove the entire table
        ctx.table.parentNode.removeChild(ctx.table);
        return;
      }
      // Don't allow removing the header row if it's the only one in thead
      if (ctx.row.parentElement.tagName.toLowerCase() === "thead") return;
      ctx.row.parentNode.removeChild(ctx.row);
    },

    _tableAddCol: function () {
      var ctx = this._getTableContext();
      if (!ctx) return;
      var rows = ctx.table.querySelectorAll("tr");
      var insertAt = ctx.colIndex + 1;
      for (var i = 0; i < rows.length; i++) {
        var isHeader = rows[i].parentElement.tagName.toLowerCase() === "thead";
        var newCell = document.createElement(isHeader ? "th" : "td");
        newCell.innerHTML = "<br>";
        var cells = rows[i].children;
        if (insertAt < cells.length) {
          rows[i].insertBefore(newCell, cells[insertAt]);
        } else {
          rows[i].appendChild(newCell);
        }
      }
    },

    _tableRemoveCol: function () {
      var ctx = this._getTableContext();
      if (!ctx) return;
      var rows = ctx.table.querySelectorAll("tr");
      var colCount = rows[0] ? rows[0].children.length : 0;
      if (colCount <= 1) {
        // Last column — remove the entire table
        ctx.table.parentNode.removeChild(ctx.table);
        return;
      }
      for (var i = 0; i < rows.length; i++) {
        var cell = rows[i].children[ctx.colIndex];
        if (cell) rows[i].removeChild(cell);
      }
    },

    _updateToolbarState: function () {
      var self = this;
      var block = this._getCurrentBlock();
      var blockTag =
        block && block.tagName ? block.tagName.toLowerCase() : "";
      // A hybrid block open as source is a `<p>` whatever it is; what it is
      // is on its attribute. (The heading button showed "H" on a heading.)
      var sourceKind = block && block.getAttribute ? block.getAttribute("data-leaf-source") : null;
      if (sourceKind && /^(p|h[1-6])$/.test(sourceKind)) blockTag = sourceKind;

      var buttons = this.el.querySelectorAll("[data-toolbar-action]");
      buttons.forEach(function (btn) {
        var action = btn.dataset.toolbarAction;
        var active = false;

        // Undo/redo are the only toolbar entries whose availability is knowable
        // ahead of the click, and the only ones that are frequently a no-op.
        // Reflecting it is what makes the stack legible: the button greys out
        // at the bottom of the history instead of silently doing nothing.
        if (action === "undo" || action === "redo") {
          var enabled =
            action === "undo" ? self._historyCanUndo() : self._historyCanRedo();

          btn.disabled = !enabled;
          btn.classList.toggle("btn-disabled", !enabled);
          btn.setAttribute("aria-disabled", enabled ? "false" : "true");
          return;
        }

        switch (action) {
          case "bold":
            // Heading tags compute to font-weight:700 in our editor CSS, so
            // queryCommandState("bold") reports true for headings even
            // without an explicit <b>/<strong>. Probe for the actual element
            // ancestor instead so the bold button only lights up for real
            // bold spans.
            active = !!self._formatWrapper("bold");
            break;
          case "italic":
            active = document.queryCommandState("italic");
            break;
          case "strike":
            active = document.queryCommandState("strikeThrough");
            break;
          case "superscript":
            active = !!self._formatWrapper("superscript");
            break;
          case "subscript":
            active = !!self._formatWrapper("subscript");
            break;
          case "orderedList":
            active = document.queryCommandState("insertOrderedList");
            break;
          case "bulletList":
            active = document.queryCommandState("insertUnorderedList");
            break;
          case "heading1":
            active = blockTag === "h1";
            break;
          case "heading2":
            active = blockTag === "h2";
            break;
          case "heading3":
            active = blockTag === "h3";
            break;
          case "heading4":
            active = blockTag === "h4";
            break;
          case "heading5":
            active = blockTag === "h5";
            break;
          case "heading6":
            active = blockTag === "h6";
            break;
          case "paragraph":
            active = blockTag === "p";
            break;
          case "blockquote":
            active = blockTag === "blockquote";
            break;
          case "codeBlock":
            active = blockTag === "pre";
            break;
          case "link":
            active = self._isInsideTag("a");
            break;
          case "code":
            active = blockTag !== "pre" && !!self._formatWrapper("code");
            break;
          case "spoiler":
            active = !!self._formatWrapper("spoiler");
            break;
        }

        if (active) {
          btn.classList.add("btn-active");
        } else {
          btn.classList.remove("btn-active");
        }
        if (self._TOGGLE_ACTIONS[action]) {
          btn.setAttribute("aria-pressed", active ? "true" : "false");
        }
      });

      // The tools that act on a table are offered only while the caret is in
      // one (they silently did nothing anywhere else).
      var inTable =
        (this._mode === "visual" || this._mode === "hybrid") && !!this._getTableContext();
      var tableOnly = this.el.querySelectorAll("[data-table-only]");
      for (var t = 0; t < tableOnly.length; t++) {
        tableOnly[t].classList.toggle("hidden", !inTable);
      }

      // Reflect the current heading level on the heading dropdown trigger so
      // users can see at a glance whether the cursor sits in a heading and
      // which level it is — instead of having the bold button mislead them
      // by lighting up for headings.
      var headingTrigger = this.el.querySelector("[data-heading-trigger]");
      if (headingTrigger) {
        var label = headingTrigger.querySelector("[data-heading-trigger-label]");
        var headingMatch = /^h([1-6])$/.exec(blockTag);
        if (headingMatch) {
          if (label) label.textContent = "H" + headingMatch[1];
          headingTrigger.classList.add("btn-active");
        } else {
          if (label) label.textContent = "H";
          headingTrigger.classList.remove("btn-active");
        }
      }
    },

    _TOOLBAR_SHORTCUTS: {
      bold: { key: "B" },
      italic: { key: "I" },
      strike: { key: "X", shift: true },
      link: { key: "K" },
      undo: { key: "Z" },
      redo: { key: "Z", shift: true }
    },

    // The buttons that are on or off for the text at the caret.
    _TOGGLE_ACTIONS: {
      bold: 1, italic: 1, strike: 1, superscript: 1, subscript: 1, code: 1,
      spoiler: 1, bulletList: 1, orderedList: 1, blockquote: 1, codeBlock: 1,
      link: 1, heading1: 1, heading2: 1, heading3: 1, heading4: 1,
      heading5: 1, heading6: 1, paragraph: 1
    },

    _isInsideTag: function (tagName) {
      var sel = window.getSelection();
      if (!sel.rangeCount) return false;
      var node = sel.anchorNode;
      while (node && node !== this._visualEl) {
        if (
          node.tagName &&
          node.tagName.toLowerCase() === tagName
        ) {
          return true;
        }
        node = node.parentNode;
      }
      return false;
    },

    // -- Selection toolbar (touch only) --
    //
    // A floating bubble that appears above any non-collapsed selection
    // inside the visual / hybrid editor on touch devices. Replaces the
    // need to reach for the (often-offscreen) top toolbar on a phone.
    // Four buttons: Bold, Italic, Code, Link — the most common inline
    // formats. Block-level stuff is reachable via the auto-format
    // prefixes (`# `, `- `, `> `, etc.).

    _setupSelectionToolbar: function () {
      if (!this._visualEl) return;

      var self = this;
      this._selectionToolbarEl = null;
      this._onSelectionForToolbar = function () {
        self._updateSelectionToolbar();
      };
      document.addEventListener("selectionchange", this._onSelectionForToolbar);
      this._onScrollForSelectionToolbar = function () {
        // Selection rect moves with the scroll; reposition rather
        // than dismiss so the toolbar tracks the selection.
        self._updateSelectionToolbar();
      };
      window.addEventListener("scroll", this._onScrollForSelectionToolbar, true);
    },

    // The selection toolbar is a "narrow editor" affordance — once
    // the top toolbar has slimmed down (container width ≤ 640px) we
    // surface the bubble so inline formats are one tap away. On a
    // wide layout the full toolbar is right there, so the bubble
    // would just be visual noise. Editor `id` host carries the
    // `container-type` so we measure its actual rendered width.
    _selectionToolbarEnabled: function () {
      if (!this.el) return false;
      // Opt-in layouts always show the bubble on selection; setup is only
      // wired for floating/both, so this guard just confirms intent.
      return (
        this._toolbarLayout === "floating" || this._toolbarLayout === "both"
      );
    },

    _teardownSelectionToolbar: function () {
      if (this._onSelectionForToolbar) {
        document.removeEventListener(
          "selectionchange",
          this._onSelectionForToolbar
        );
        this._onSelectionForToolbar = null;
      }
      if (this._onScrollForSelectionToolbar) {
        window.removeEventListener(
          "scroll",
          this._onScrollForSelectionToolbar,
          true
        );
        this._onScrollForSelectionToolbar = null;
      }
      this._dismissSelectionToolbar();
    },

    _updateSelectionToolbar: function () {
      var sel = window.getSelection();
      if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
        this._dismissSelectionToolbar();
        return;
      }
      if (this._mode !== "visual" && this._mode !== "hybrid") {
        this._dismissSelectionToolbar();
        return;
      }
      if (!this._selectionToolbarEnabled()) {
        this._dismissSelectionToolbar();
        return;
      }
      var range = sel.getRangeAt(0);
      if (!this._visualEl || !this._visualEl.contains(range.startContainer)) {
        this._dismissSelectionToolbar();
        return;
      }
      this._showSelectionToolbar(range);
    },

    _showSelectionToolbar: function (range) {
      if (!this._selectionToolbarEl) {
        this._selectionToolbarEl = this._buildSelectionToolbar();
        document.body.appendChild(this._selectionToolbarEl);
      }
      // Sync the active-state of each button to whatever formats the
      // current selection already has, so the user can see what's on.
      this._syncSelectionToolbarState();
      var tb = this._selectionToolbarEl;
      var rect = range.getBoundingClientRect();
      if (!rect.width && !rect.height) {
        // Collapsed-after-selection-change edge case.
        this._dismissSelectionToolbar();
        return;
      }
      // Make sure the toolbar has dimensions before we measure.
      tb.style.visibility = "hidden";
      tb.style.left = "0px";
      tb.style.top = "0px";
      var tbRect = tb.getBoundingClientRect();
      var pageScrollX = window.scrollX || window.pageXOffset || 0;
      var pageScrollY = window.scrollY || window.pageYOffset || 0;
      // Center horizontally over the selection, clamped to viewport.
      var left = rect.left + rect.width / 2 - tbRect.width / 2;
      var minLeft = 8;
      var maxLeft = window.innerWidth - tbRect.width - 8;
      if (left < minLeft) left = minLeft;
      if (left > maxLeft) left = maxLeft;
      // Above selection by default; flip below if there's no room.
      var top = rect.top - tbRect.height - 8;
      if (top < 8) {
        top = rect.bottom + 8;
      }
      tb.style.left = left + pageScrollX + "px";
      tb.style.top = top + pageScrollY + "px";
      tb.style.visibility = "visible";
    },

    _dismissSelectionToolbar: function () {
      if (this._selectionToolbarEl) {
        this._selectionToolbarEl.remove();
        this._selectionToolbarEl = null;
      }
    },

    _buildSelectionToolbar: function () {
      var self = this;
      var tb = document.createElement("div");
      tb.className = "leaf-selection-toolbar";

      function makeBtn(action, label, svg) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.setAttribute("aria-label", label);
        btn.setAttribute("data-selection-action", action);
        btn.innerHTML = svg;
        // mousedown / touchstart prevent default so the selection
        // doesn't collapse before the click handler can fire on the
        // still-active selection.
        btn.addEventListener("mousedown", function (e) {
          e.preventDefault();
        });
        btn.addEventListener("touchstart", function (e) {
          e.preventDefault();
        }, { passive: false });
        btn.addEventListener("click", function (e) {
          e.preventDefault();
          self._execSelectionAction(action);
        });
        tb.appendChild(btn);
        return btn;
      }

      makeBtn(
        "bold",
        "Bold",
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor"><path d="M6.5 3.5h4.25a3.25 3.25 0 0 1 1.83 5.94 3.5 3.5 0 0 1-1.83 6.56H6.5a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5Zm1.5 5.25h2.75a1.75 1.75 0 1 0 0-3.5H8v3.5Zm0 5.75h3a2 2 0 1 0 0-4H8v4Z"/></svg>'
      );
      makeBtn(
        "italic",
        "Italic",
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor"><path d="M8.5 4h7a.5.5 0 0 1 0 1h-2.6l-2.4 10h2a.5.5 0 0 1 0 1h-7a.5.5 0 0 1 0-1h2.6l2.4-10h-2a.5.5 0 0 1 0-1Z"/></svg>'
      );
      makeBtn(
        "code",
        "Inline code",
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor"><path d="M7.78 6.22a.75.75 0 0 1 0 1.06L5.06 10l2.72 2.72a.75.75 0 1 1-1.06 1.06l-3.25-3.25a.75.75 0 0 1 0-1.06l3.25-3.25a.75.75 0 0 1 1.06 0Zm4.44 0a.75.75 0 0 1 1.06 0l3.25 3.25a.75.75 0 0 1 0 1.06l-3.25 3.25a.75.75 0 1 1-1.06-1.06L14.94 10l-2.72-2.72a.75.75 0 0 1 0-1.06Z"/></svg>'
      );
      makeBtn(
        "link",
        "Link",
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor"><path d="M11.13 7.05a.75.75 0 0 1 1.06 0 3.75 3.75 0 0 1 0 5.3l-2.5 2.5a3.75 3.75 0 1 1-5.3-5.3l1.1-1.1a.75.75 0 1 1 1.06 1.06l-1.1 1.1a2.25 2.25 0 1 0 3.18 3.18l2.5-2.5a2.25 2.25 0 0 0 0-3.18.75.75 0 0 1 0-1.06Zm-2.26 5.9a.75.75 0 0 1-1.06 0 3.75 3.75 0 0 1 0-5.3l2.5-2.5a3.75 3.75 0 1 1 5.3 5.3l-1.1 1.1a.75.75 0 1 1-1.06-1.06l1.1-1.1a2.25 2.25 0 1 0-3.18-3.18l-2.5 2.5a2.25 2.25 0 0 0 0 3.18.75.75 0 0 1 0 1.06Z"/></svg>'
      );

      return tb;
    },

    _syncSelectionToolbarState: function () {
      if (!this._selectionToolbarEl) return;
      var tb = this._selectionToolbarEl;
      try {
        var bold = document.queryCommandState("bold");
        var italic = document.queryCommandState("italic");
        tb.querySelectorAll("[data-selection-action]").forEach(function (btn) {
          var action = btn.dataset.selectionAction;
          var active = false;
          if (action === "bold") active = bold;
          else if (action === "italic") active = italic;
          // Code / link state checks involve ancestor walks — skip for
          // now; they still fire toggles via execCommand.
          btn.classList.toggle("is-active", active);
        });
      } catch (_e) {
        /* queryCommandState can throw on some browsers — best effort */
      }
    },

    _execSelectionAction: function (action) {
      var self = this;
      if (
        (action === "bold" || action === "italic") &&
        !(action === "bold" && this._isInsideHeading()) &&
        this._toggleInlineFormat(action)
      ) {
        this._syncSelectionToolbarState();
        return;
      }
      if (action === "bold") {
        document.execCommand("bold", false, null);
      } else if (action === "italic") {
        document.execCommand("italic", false, null);
      } else if (action === "code") {
        this._wrapSelectionWith("code");
      } else if (action === "link") {
        var saved = this._captureEditorSelection();
        this._openTextPrompt({
          label: tr("Link URL"),
          value: "https://",
          anchor: this._toolbarAnchor("link"),
          onSubmit: function (url) {
            url = safeUrl(url, "link");
            if (!url) return;
            self._visualEl.focus({ preventScroll: true });
            self._restoreEditorSelection(saved);
            document.execCommand("createLink", false, url);
            self._syncSelectionToolbarState();
            self._visualEl.dispatchEvent(new Event("input", { bubbles: true }));
          },
        });
        return;
      }
      // Refresh the on/off state for the buttons after the toggle.
      this._syncSelectionToolbarState();
      // Make sure the editor sees the mutation.
      if (this._visualEl) {
        this._visualEl.dispatchEvent(new Event("input", { bubbles: true }));
      }
    },

    // -- Link popover --

    _setupLinkPopover: function () {
      if (!this._visualEl) return;
      var self = this;

      this._linkPopoverEl = null;
      this._linkPopoverAnchor = null;
      this._imagePopoverEl = null;
      this._imagePopoverTarget = null;

      this._visualEl.addEventListener("click", function (e) {
        if (self._readonly) return;

        var target = e.target;

        // Check if clicked on an <img>
        if (target.tagName && target.tagName.toLowerCase() === "img") {
          e.preventDefault();
          self._dismissLinkPopover();
          self._showImagePopover(target);
          return;
        }

        // Walk up from click target to find an <a> inside the editor
        var node = target;
        var anchor = null;
        while (node && node !== self._visualEl) {
          if (node.tagName && node.tagName.toLowerCase() === "a") {
            anchor = node;
            break;
          }
          node = node.parentNode;
        }

        if (anchor) {
          // Link popover is a visual-mode affordance only. In hybrid
          // mode the user edits links via the markdown source (cursor
          // entering the paragraph swaps it to source-mode, exposing
          // `[text](url)`). We still `preventDefault` so a click on
          // the `<a>` doesn't navigate away — the click is only
          // meant to move the caret into the link for editing.
          if (self._mode !== "visual") {
            if (!e.metaKey && !e.ctrlKey) {
              e.preventDefault();
            }
            self._dismissLinkPopover();
            self._dismissImagePopover();
            return;
          }
          e.preventDefault();
          self._dismissImagePopover();
          self._showLinkPopover(anchor);
        } else {
          self._dismissLinkPopover();
          self._dismissImagePopover();
        }
      });

      // Dismiss when clicking outside the editor + popovers
      this._onDocClickForPopover = function (e) {
        if (self._linkPopoverEl && !self._linkPopoverEl.contains(e.target) &&
          !self._visualEl.contains(e.target)) {
          self._dismissLinkPopover();
        }
        if (self._imagePopoverEl && !self._imagePopoverEl.contains(e.target) &&
          !self._visualEl.contains(e.target)) {
          self._dismissImagePopover();
        }
      };
      document.addEventListener("mousedown", this._onDocClickForPopover);
    },

    _showLinkPopover: function (anchorEl) {
      this._dismissLinkPopover();
      this._linkPopoverAnchor = anchorEl;

      var href = anchorEl.getAttribute("href") || "";
      var self = this;

      // Build popover
      var pop = document.createElement("div");
      pop.className = "leaf-link-popover";

      // Link icon
      var linkIcon = document.createElement("span");
      linkIcon.style.cssText = "display:flex;align-items:center;opacity:0.5;flex-shrink:0;";
      linkIcon.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor" width="13" height="13"><path fill-rule="evenodd" d="M8.914 6.025a.75.75 0 0 1 1.06 0 3.5 3.5 0 0 1 0 4.95l-2 2a3.5 3.5 0 0 1-5.396-4.402.75.75 0 0 1 1.251.827 2 2 0 0 0 3.085 2.514l2-2a2 2 0 0 0 0-2.828.75.75 0 0 1 0-1.06Z" clip-rule="evenodd"/><path fill-rule="evenodd" d="M7.086 9.975a.75.75 0 0 1-1.06 0 3.5 3.5 0 0 1 0-4.95l2-2a3.5 3.5 0 0 1 5.396 4.402.75.75 0 0 1-1.251-.827 2 2 0 0 0-3.085-2.514l-2 2a2 2 0 0 0 0 2.828.75.75 0 0 1 0 1.06Z" clip-rule="evenodd"/></svg>';
      pop.appendChild(linkIcon);

      // URL display/link
      var urlLink = document.createElement("a");
      urlLink.href = href;
      urlLink.target = "_blank";
      urlLink.rel = "noopener";
      urlLink.textContent = href || "(no url)";
      urlLink.title = href;
      pop.appendChild(urlLink);

      // Actions group (pill within pill)
      var actions = document.createElement("span");
      actions.className = "leaf-popover-actions";

      // Edit button
      var editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.title = tr("Edit link");
      editBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor" width="13" height="13"><path d="M13.488 2.513a1.75 1.75 0 0 0-2.475 0L3.05 10.476a.75.75 0 0 0-.188.335l-.95 3.507a.75.75 0 0 0 .92.92l3.507-.95a.75.75 0 0 0 .335-.188l7.963-7.963a1.75 1.75 0 0 0 0-2.475l-.149-.149ZM11.72 3.22a.25.25 0 0 1 .354 0l.149.149a.25.25 0 0 1 0 .354L5.106 10.84l-1.575.427.427-1.575 7.11-7.11.652-.362Z"/></svg>';
      editBtn.addEventListener("mousedown", function (e) { e.preventDefault(); });
      editBtn.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        self._openTextPrompt({
          label: tr("Edit link URL"),
          value: href,
          anchor: editBtn,
          onSubmit: function (newUrl) {
            newUrl = newUrl.trim();
            if (newUrl === "") {
              self._unwrapLink(anchorEl);
              self._dismissLinkPopover();
            } else if (safeUrl(newUrl, "link")) {
              anchorEl.setAttribute("href", newUrl);
              urlLink.href = newUrl;
              urlLink.textContent = newUrl;
              urlLink.title = newUrl;
              href = newUrl;
            }
            self._debouncedPushVisualChange();
          },
        });
      });
      actions.appendChild(editBtn);

      // Divider inside actions
      var d1 = document.createElement("span");
      d1.className = "leaf-popover-divider";
      actions.appendChild(d1);

      // Remove button
      var removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.title = tr("Remove link");
      removeBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor" width="13" height="13"><path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L6.94 8l-1.72 1.72a.75.75 0 1 0 1.06 1.06L8 9.06l1.72 1.72a.75.75 0 1 0 1.06-1.06L9.06 8l1.72-1.72a.75.75 0 0 0-1.06-1.06L8 6.94 6.28 5.22Z"/></svg>';
      removeBtn.addEventListener("mousedown", function (e) { e.preventDefault(); });
      removeBtn.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        self._unwrapLink(anchorEl);
        self._dismissLinkPopover();
        self._debouncedPushVisualChange();
      });
      actions.appendChild(removeBtn);

      pop.appendChild(actions);

      // Position below the anchor element
      this.el.style.position = "relative";
      var editorRect = this.el.getBoundingClientRect();
      var anchorRect = anchorEl.getBoundingClientRect();

      pop.style.left = (anchorRect.left - editorRect.left) + "px";
      pop.style.top = (anchorRect.bottom - editorRect.top + 8) + "px";

      this.el.appendChild(pop);
      this._linkPopoverEl = pop;
    },

    _dismissLinkPopover: function () {
      if (this._linkPopoverEl) {
        this._linkPopoverEl.remove();
        this._linkPopoverEl = null;
        this._linkPopoverAnchor = null;
      }
    },

    _unwrapLink: function (anchorEl) {
      // Replace the <a> with its text content
      var parent = anchorEl.parentNode;
      while (anchorEl.firstChild) {
        parent.insertBefore(anchorEl.firstChild, anchorEl);
      }
      parent.removeChild(anchorEl);
    },

    // -- Image URL dialog --

    _openImageUrlDialog: function () {
      this._dismissImageUrlDialog();
      var self = this;

      // Save selection so we can restore it before inserting
      var savedRange = null;
      if ((this._mode === "visual" || this._mode === "hybrid") && this._visualEl) {
        var sel = window.getSelection();
        if (sel.rangeCount > 0 && this._visualEl.contains(sel.getRangeAt(0).startContainer)) {
          // Held, not just cloned: see `_holdCaret`.
          savedRange = this._holdCaret(sel.getRangeAt(0));
        }
      }

      var dialog = document.createElement("div");
      dialog.className = "leaf-image-url-dialog";

      var urlLabel = document.createElement("label");
      urlLabel.textContent = tr("Image URL");
      dialog.appendChild(urlLabel);

      var urlInput = document.createElement("input");
      urlInput.type = "text";
      urlInput.placeholder = "https://example.com/image.jpg";
      urlInput.addEventListener("mousedown", function (e) { e.stopPropagation(); });
      dialog.appendChild(urlInput);

      var altLabel = document.createElement("label");
      altLabel.textContent = tr("Alt text (optional)");
      dialog.appendChild(altLabel);

      var altInput = document.createElement("input");
      altInput.type = "text";
      altInput.placeholder = tr("Describe the image");
      altInput.addEventListener("mousedown", function (e) { e.stopPropagation(); });
      dialog.appendChild(altInput);

      var actions = document.createElement("div");
      actions.className = "leaf-image-url-actions";

      var cancelBtn = document.createElement("button");
      cancelBtn.type = "button";
      cancelBtn.className = "leaf-image-url-cancel";
      cancelBtn.textContent = tr("Cancel");
      cancelBtn.addEventListener("click", function () {
        self._dismissImageUrlDialog();
      });
      actions.appendChild(cancelBtn);

      var insertBtn = document.createElement("button");
      insertBtn.type = "button";
      insertBtn.className = "leaf-image-url-insert";
      insertBtn.textContent = tr("Insert");
      insertBtn.addEventListener("click", function () {
        var url = safeUrl(urlInput.value, "image");
        if (!url) return;
        var alt = altInput.value.trim();
        self._dismissImageUrlDialog();
        self._insertImageByUrl(url, alt, savedRange);
      });
      actions.appendChild(insertBtn);
      dialog.appendChild(actions);

      // Enter key in inputs triggers insert
      var handleKey = function (e) {
        if (e.key === "Enter") {
          e.preventDefault();
          insertBtn.click();
        } else if (e.key === "Escape") {
          e.preventDefault();
          self._dismissImageUrlDialog();
        }
      };
      urlInput.addEventListener("keydown", handleKey);
      altInput.addEventListener("keydown", handleKey);

      // Position below the image button using fixed positioning on body
      var splitBtn = this.el.querySelector("[data-image-split-btn]");
      if (splitBtn) {
        var btnRect = splitBtn.getBoundingClientRect();
        dialog.style.left = btnRect.left + "px";
        dialog.style.top = (btnRect.bottom + 4) + "px";
      }

      // Backdrop
      var backdrop = document.createElement("div");
      backdrop.className = "leaf-image-url-backdrop";
      backdrop.addEventListener("click", function () {
        self._dismissImageUrlDialog();
      });
      document.body.appendChild(backdrop);
      this._imageUrlBackdrop = backdrop;
      this.pushEventTo(this.el, "media_ui_opened", { editor_id: this._editorId });
      document.body.appendChild(dialog);
      this._imageUrlDialog = dialog;
      urlInput.focus();
    },

    _dismissImageUrlDialog: function () {
      // Opening the dialog dismisses any previous one first; telling the host
      // the media UI closed when none was open sent it "closed" right before
      // "opened".
      var wasOpen = !!(this._imageUrlDialog || this._imageUrlBackdrop);
      // The caret held for it is let go (an insert under way has its own
      // reference): nothing is left to keep in step with remote edits.
      this._heldCarets = [];
      if (this._imageUrlDialog) {
        this._imageUrlDialog.remove();
        this._imageUrlDialog = null;
      }
      if (this._imageUrlBackdrop) {
        this._imageUrlBackdrop.remove();
        this._imageUrlBackdrop = null;
      }
      if (wasOpen) {
        this.pushEventTo(this.el, "media_ui_closed", { editor_id: this._editorId });
      }
    },


    // A caret kept across something that takes the focus away for a while
    // (a dialog). A cloned Range is not enough on its own: when the surface
    // is re-rendered meanwhile — a peer's edit in live editing, a line
    // leaving source form — the nodes it points into are thrown away, the
    // browser will not select a range in detached nodes, and the insert
    // lands where focusing the editor leaves the caret: the very start of
    // the document. So its place in the shared text is kept as well, moved
    // along by every remote edit applied in between.
    _holdCaret: function (range) {
      var held = { held: true, range: range.cloneRange(), node: range.startContainer, offset: null };
      try { held.offset = this._visibleOffset(range.startContainer, range.startOffset); } catch (_e) { held.offset = null; }
      if (!this._heldCarets) this._heldCarets = [];
      this._heldCarets.push(held);
      if (this._heldCarets.length > 4) this._heldCarets.shift();
      return held;
    },

    // The range a held caret stands for now: the original while its nodes
    // are still in the surface, else the same place found by its offset.
    _resolveHeldCaret: function (held) {
      if (this._heldCarets) {
        var i = this._heldCarets.indexOf(held);
        if (i !== -1) this._heldCarets.splice(i, 1);
      }
      var el = this._visualEl;
      var r = held.range;
      // A live range whose nodes are removed does not go stale, it is
      // moved: to the removed nodes' parent, which for a re-rendered
      // surface is the surface itself at offset 0. Still "in the editor",
      // and exactly the wrong place — so it counts only while it is still
      // in the node it was taken in.
      if (r && r.startContainer === held.node && held.node.isConnected && el && el.contains(held.node)) return r;
      if (typeof held.offset !== "number" || !el) return null;
      var point = null;
      try { point = this._visibleNodeAt(held.offset); } catch (_e) { point = null; }
      if (!point || !point.node || !el.contains(point.node)) return null;
      var out = document.createRange();
      out.setStart(point.node, Math.min(point.offset, (point.node.nodeValue || "").length));
      out.collapse(true);
      return out;
    },

    // With the caret at the very end of a line, the browser puts an
    // inserted picture AFTER the line's element: a bare `<img>` between two
    // blocks. The serializer then writes it straight against whatever
    // follows — one newline before a heading (where the server's rendering
    // reads back two, so the two sides of a live session disagree about the
    // text from then on), none at all before a paragraph. It goes back into
    // the line the caret was in, or into a paragraph of its own.
    _homeBareImage: function () {
      var root = this._visualEl;
      var sel = window.getSelection();
      if (!root || !sel || !sel.rangeCount) return;
      var at = sel.getRangeAt(0);
      if (at.startContainer !== root || at.startOffset < 1) return;
      var img = root.childNodes[at.startOffset - 1];
      if (!img || img.nodeType !== 1 || img.tagName !== "IMG") return;

      var home = img.previousSibling;
      if (home && home.nodeType === 1 && /^(P|H[1-6])$/.test(home.tagName)) {
        var last = home.lastChild;
        if (last && last.nodeType === 1 && last.tagName === "BR") home.insertBefore(img, last);
        else home.appendChild(img);
      } else {
        home = document.createElement("p");
        root.insertBefore(home, img);
        home.appendChild(img);
      }

      var after = document.createRange();
      after.setStartAfter(img);
      after.collapse(true);
      sel.removeAllRanges();
      sel.addRange(after);
    },

    _insertImageByUrl: function (url, alt, savedRange) {
      var escapedAlt = escapeAttr(alt);

      if ((this._mode === "visual" || this._mode === "hybrid") && this._visualEl) {
        this._visualEl.focus();
        // Restore saved selection
        var sel = window.getSelection();
        var range = savedRange && savedRange.held ? this._resolveHeldCaret(savedRange) : savedRange;
        if (range) {
          sel.removeAllRanges();
          sel.addRange(range);
        }
        // No caret to go back to (it was never in the editor, or its place
        // is gone): the end of the document, not wherever focusing the
        // editor happened to put it — which is its first character, inside
        // whatever the document starts with (Leaf #29).
        if (!sel.rangeCount || !this._visualEl.contains(sel.getRangeAt(0).startContainer)) {
          var endRange = document.createRange();
          endRange.selectNodeContents(this._visualEl.lastElementChild || this._visualEl);
          endRange.collapse(false);
          sel.removeAllRanges();
          sel.addRange(endRange);
        }
        // In hybrid the caret's line is shown as source, and that switch is
        // normally made by `selectionchange` — which has not run yet for a
        // caret put back just now. Inserted into the line while it is
        // still rendered, the picture was there for a few milliseconds and
        // then gone: the switch rebuilt the line from its text.
        if (this._mode === "hybrid") this._ensureSourceBlock();
        var imgHtml = '<img src="' + escapeAttr(url) + '" alt="' + escapedAlt + '" draggable="true" />';
        document.execCommand("insertHTML", false, imgHtml);
        this._homeBareImage();
        if (this._mode === "hybrid") this._refreshSourceBlock();
        this._debouncedPushVisualChange();
      } else if (this._mode === "markdown") {
        var gid = this._editorId.replace(/-/g, "_") + "_markdown";
        var ins = window["markdownEditorInsert_" + gid];
        if (ins) {
          var md = "![" + (alt || "") + "](" + url + ")";
          ins(md);
        }
      } else if (this._mode === "html") {
        var imgTa = this._getHtmlTextarea();
        if (imgTa) {
          this._insertAtTextarea(
            imgTa,
            '<img src="' + escapeAttr(url) + '" alt="' + escapedAlt + '" />'
          );
          this._debouncedPushHtmlChange(imgTa.value);
          this._updateCounts();
        }
      }
    },

    // -- Image selection + resize + popover --

    // Alignment lives on the <figure> when the image is captioned, else
    // directly on the <img>; both serialize as a data-align attribute.
    _imageAlignTarget: function (imgEl) {
      var fig = imgEl.closest && imgEl.closest("figure");
      return fig || imgEl;
    },

    _setImageAlign: function (imgEl, align) {
      var t = this._imageAlignTarget(imgEl);
      if (align) t.setAttribute("data-align", align);
      else t.removeAttribute("data-align");
    },

    _imageCaption: function (imgEl) {
      var fig = imgEl.closest && imgEl.closest("figure");
      if (!fig) return "";
      var cap = fig.querySelector("figcaption");
      return cap ? cap.textContent : "";
    },

    // Set (or clear) a caption, wrapping/unwrapping a <figure> as needed and
    // carrying any alignment across the boundary.
    _setImageCaption: function (imgEl, text) {
      text = text || "";
      var fig = imgEl.closest && imgEl.closest("figure");
      if (text.trim()) {
        if (!fig) {
          fig = document.createElement("figure");
          var align = imgEl.getAttribute("data-align");
          if (align) {
            fig.setAttribute("data-align", align);
            imgEl.removeAttribute("data-align");
          }
          if (imgEl.parentNode) {
            imgEl.parentNode.insertBefore(fig, imgEl);
            fig.appendChild(imgEl);
          }
        }
        var cap = fig.querySelector("figcaption");
        if (!cap) {
          cap = document.createElement("figcaption");
          fig.appendChild(cap);
        }
        cap.textContent = text;
      } else if (fig) {
        var falign = fig.getAttribute("data-align");
        if (falign) imgEl.setAttribute("data-align", falign);
        if (fig.parentNode) fig.parentNode.insertBefore(imgEl, fig);
        fig.remove();
      }
      this._debouncedPushVisualChange();
    },

    _showImagePopover: function (imgEl) {
      this._dismissImagePopover(true);
      this._imagePopoverTarget = imgEl;

      var src = imgEl.getAttribute("src") || "";
      var alt = imgEl.getAttribute("alt") || "";
      var self = this;

      // Mark image as selected (outline via CSS)
      imgEl.classList.add("leaf-img-selected");

      // Create resize handles
      this._resizeHandles = [];
      var corners = ["nw", "ne", "sw", "se"];
      corners.forEach(function (corner) {
        var handle = document.createElement("div");
        handle.className = "leaf-resize-handle leaf-resize-handle--" + corner;
        handle.setAttribute("data-corner", corner);
        handle.addEventListener("mousedown", function (e) {
          e.preventDefault();
          e.stopPropagation();
          self._startResize(e, imgEl, corner);
        });
        self.el.appendChild(handle);
        self._resizeHandles.push(handle);
      });

      this._positionResizeHandles(imgEl);

      // Build popover
      var pop = document.createElement("div");
      pop.className = "leaf-link-popover";

      // Image icon
      var imgIcon = document.createElement("span");
      imgIcon.style.cssText = "display:flex;align-items:center;opacity:0.5;flex-shrink:0;";
      imgIcon.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor" width="13" height="13"><path fill-rule="evenodd" d="M2 4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4Zm10.5 5.707L10.354 7.56a.5.5 0 0 0-.708 0L6.5 10.707 5.354 9.56a.5.5 0 0 0-.708 0L3.5 10.707V4a.5.5 0 0 1 .5-.5h8a.5.5 0 0 1 .5.5v5.707ZM11 6a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z" clip-rule="evenodd"/></svg>';
      pop.appendChild(imgIcon);

      // Alt text input
      var altInput = document.createElement("input");
      altInput.type = "text";
      altInput.value = alt;
      altInput.placeholder = tr("Alt text...");
      altInput.title = tr("Image alt text");
      altInput.style.cssText = [
        "background: color-mix(in oklab, var(--color-base-content, #1f2937) 8%, transparent);",
        "border: none; border-radius: 0.25rem; padding: 0.2rem 0.4rem;",
        "font-size: 0.8125rem; color: inherit; outline: none; width: 160px;",
      ].join("");
      altInput.addEventListener("mousedown", function (e) { e.stopPropagation(); });
      altInput.addEventListener("input", function () {
        imgEl.setAttribute("alt", altInput.value);
      });
      altInput.addEventListener("keydown", function (e) {
        if (e.key === "Escape") {
          self._dismissImagePopover();
        }
      });
      pop.appendChild(altInput);

      // Caption input — wraps the image in a <figure><figcaption> when set.
      var capInput = document.createElement("input");
      capInput.type = "text";
      capInput.value = self._imageCaption(imgEl);
      capInput.placeholder = tr("Caption...");
      capInput.title = tr("Image caption");
      capInput.style.cssText = [
        "background: color-mix(in oklab, var(--color-base-content, #1f2937) 8%, transparent);",
        "border: none; border-radius: 0.25rem; padding: 0.2rem 0.4rem;",
        "font-size: 0.8125rem; color: inherit; outline: none; width: 130px;",
      ].join("");
      capInput.addEventListener("mousedown", function (e) { e.stopPropagation(); });
      capInput.addEventListener("input", function () {
        self._setImageCaption(imgEl, capInput.value);
      });
      capInput.addEventListener("keydown", function (e) {
        if (e.key === "Escape") self._dismissImagePopover();
      });
      pop.appendChild(capInput);

      // Alignment buttons (left / center / right; click active to clear).
      var alignWrap = document.createElement("span");
      alignWrap.style.cssText = "display:inline-flex;gap:2px;";
      [["left", "L", tr("Align left")], ["center", "C", tr("Align center")], ["right", "R", tr("Align right")]].forEach(function (a) {
        var ab = document.createElement("button");
        ab.type = "button";
        ab.title = a[2];
        ab.textContent = a[1];
        ab.style.cssText =
          "border:none;background:none;cursor:pointer;color:inherit;font-size:0.7rem;font-weight:700;padding:0.125rem 0.3rem;border-radius:0.25rem;";
        ab.addEventListener("mousedown", function (e) { e.preventDefault(); });
        ab.addEventListener("click", function (e) {
          e.preventDefault();
          e.stopPropagation();
          var t = self._imageAlignTarget(imgEl);
          var cur = t.getAttribute("data-align");
          self._setImageAlign(imgEl, cur === a[0] ? "" : a[0]);
          self._debouncedPushVisualChange();
        });
        alignWrap.appendChild(ab);
      });
      pop.appendChild(alignWrap);

      // Actions group
      var actions = document.createElement("span");
      actions.className = "leaf-popover-actions";

      // Open in new tab button
      var openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.title = tr("Open image");
      openBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor" width="13" height="13"><path d="M8.22 2.97a.75.75 0 0 1 1.06 0l4.25 4.25a.75.75 0 0 1 0 1.06l-4.25 4.25a.75.75 0 0 1-1.06-1.06l2.97-2.97H3.75a.75.75 0 0 1 0-1.5h7.44L8.22 4.03a.75.75 0 0 1 0-1.06Z"/></svg>';
      openBtn.addEventListener("mousedown", function (e) { e.preventDefault(); });
      openBtn.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (src) window.open(src, "_blank");
      });
      actions.appendChild(openBtn);

      // Edit src button
      var editSrcBtn = document.createElement("button");
      editSrcBtn.type = "button";
      editSrcBtn.title = tr("Edit image URL");
      editSrcBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor" width="13" height="13"><path d="M13.488 2.513a1.75 1.75 0 0 0-2.475 0L3.05 10.476a.75.75 0 0 0-.188.335l-.95 3.507a.75.75 0 0 0 .92.92l3.507-.95a.75.75 0 0 0 .335-.188l7.963-7.963a1.75 1.75 0 0 0 0-2.475l-.149-.149ZM11.72 3.22a.25.25 0 0 1 .354 0l.149.149a.25.25 0 0 1 0 .354L5.106 10.84l-1.575.427.427-1.575 7.11-7.11.652-.362Z"/></svg>';
      editSrcBtn.addEventListener("mousedown", function (e) { e.preventDefault(); });
      editSrcBtn.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        self._openTextPrompt({
          label: tr("Image URL"),
          value: src,
          anchor: editSrcBtn,
          onSubmit: function (newSrc) {
            newSrc = newSrc.trim();
            if (newSrc) {
              imgEl.setAttribute("src", newSrc);
              src = newSrc;
              self._debouncedPushVisualChange();
            }
            self._showImagePopover(imgEl);
          },
          onCancel: function () {
            self._showImagePopover(imgEl);
          },
        });
      });
      actions.appendChild(editSrcBtn);

      // Divider
      var d1 = document.createElement("span");
      d1.className = "leaf-popover-divider";
      actions.appendChild(d1);

      // Remove button
      var removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.title = tr("Remove image");
      removeBtn.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="currentColor" width="13" height="13"><path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L6.94 8l-1.72 1.72a.75.75 0 1 0 1.06 1.06L8 9.06l1.72 1.72a.75.75 0 1 0 1.06-1.06L9.06 8l1.72-1.72a.75.75 0 0 0-1.06-1.06L8 6.94 6.28 5.22Z"/></svg>';
      removeBtn.addEventListener("mousedown", function (e) { e.preventDefault(); });
      removeBtn.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        imgEl.remove();
        self._dismissImagePopover();
        self._debouncedPushVisualChange();
      });
      actions.appendChild(removeBtn);

      pop.appendChild(actions);

      // Position below the image
      this.el.style.position = "relative";
      var editorRect = this.el.getBoundingClientRect();
      var imgRect = imgEl.getBoundingClientRect();

      pop.style.left = (imgRect.left - editorRect.left) + "px";
      pop.style.top = (imgRect.bottom - editorRect.top + 8) + "px";

      this.el.appendChild(pop);
      this._imagePopoverEl = pop;

      // Focus the alt input
      setTimeout(function () { altInput.focus(); altInput.select(); }, 50);
    },

    _positionResizeHandles: function (imgEl) {
      if (!this._resizeHandles || !imgEl) return;
      var editorRect = this.el.getBoundingClientRect();
      var imgRect = imgEl.getBoundingClientRect();
      var ox = imgRect.left - editorRect.left;
      var oy = imgRect.top - editorRect.top;
      var w = imgRect.width;
      var h = imgRect.height;
      var hs = 5; // half handle size

      var positions = {
        nw: { left: ox - hs, top: oy - hs },
        ne: { left: ox + w - hs, top: oy - hs },
        sw: { left: ox - hs, top: oy + h - hs },
        se: { left: ox + w - hs, top: oy + h - hs },
      };

      this._resizeHandles.forEach(function (handle) {
        var corner = handle.getAttribute("data-corner");
        var pos = positions[corner];
        handle.style.left = pos.left + "px";
        handle.style.top = pos.top + "px";
      });
    },

    _startResize: function (e, imgEl, corner) {
      var self = this;
      var startX = e.clientX;
      var startY = e.clientY;
      var startW = imgEl.offsetWidth;
      var startH = imgEl.offsetHeight;
      var aspect = startW / startH;

      function onMove(ev) {
        ev.preventDefault();
        var dx = ev.clientX - startX;
        var dy = ev.clientY - startY;
        var newW;

        // Use the axis with more movement, maintain aspect ratio
        if (corner === "se") {
          newW = Math.max(50, startW + dx);
        } else if (corner === "sw") {
          newW = Math.max(50, startW - dx);
        } else if (corner === "ne") {
          newW = Math.max(50, startW + dx);
        } else { // nw
          newW = Math.max(50, startW - dx);
        }

        var newH = newW / aspect;
        imgEl.style.width = newW + "px";
        imgEl.style.height = newH + "px";
        imgEl.setAttribute("width", Math.round(newW));
        imgEl.setAttribute("height", Math.round(newH));

        self._positionResizeHandles(imgEl);

        // Reposition popover below the image
        if (self._imagePopoverEl) {
          var editorRect = self.el.getBoundingClientRect();
          var imgRect = imgEl.getBoundingClientRect();
          self._imagePopoverEl.style.left = (imgRect.left - editorRect.left) + "px";
          self._imagePopoverEl.style.top = (imgRect.bottom - editorRect.top + 8) + "px";
        }
      }

      function onUp() {
        document.removeEventListener("mousemove", onMove);
        document.removeEventListener("mouseup", onUp);
      }

      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    },

    // -- Block & image drag-and-drop reordering --

    _setupImageDragAndDrop: function () {
      if (!this._visualEl) return;
      var self = this;

      this._dragIndicator = null;
      this._dragSourceBlock = null;
      this._dragDropTarget = null;
      this._dragHandle = null;
      this._dragHandleBlock = null;

      // Ensure existing images are draggable
      var imgs = this._visualEl.querySelectorAll("img");
      for (var i = 0; i < imgs.length; i++) {
        imgs[i].setAttribute("draggable", "true");
      }

      // Watch for new images and mark them draggable
      this._imgObserver = new MutationObserver(function (mutations) {
        mutations.forEach(function (m) {
          m.addedNodes.forEach(function (node) {
            if (node.nodeType !== Node.ELEMENT_NODE) return;
            if (node.tagName && node.tagName.toLowerCase() === "img") {
              node.setAttribute("draggable", "true");
            }
            var childImgs = node.querySelectorAll && node.querySelectorAll("img");
            if (childImgs) {
              for (var j = 0; j < childImgs.length; j++) {
                childImgs[j].setAttribute("draggable", "true");
              }
            }
          });
        });
      });
      this._imgObserver.observe(this._visualEl, { childList: true, subtree: true });

      // -- Drag handle (grip icon) for block elements --

      var handle = this._visualWrapper.querySelector("[data-drag-handle]");
      this._dragHandle = handle;

      // Show handle on mousemove over blocks
      this._visualEl.addEventListener("mousemove", function (e) {
        if (self._readonly || self._dragSourceBlock) return;
        var block = self._getHoveredBlock(e.target);
        if (!block) return;
        // Always update if stale (e.g. after innerHTML replacement) or different block
        if (block !== self._dragHandleBlock || !self._dragHandleBlock.parentNode) {
          self._dragHandleBlock = block;
          self._positionDragHandle(block);
        }
      });

      // Show handle when hovering in the left margin area (outside content but inside wrapper)
      this._visualWrapper.addEventListener("mousemove", function (e) {
        if (self._readonly || self._dragSourceBlock) return;

        // Skip if mouse is over a content block - let the visualEl handler deal with it
        var hoveredBlock = self._getHoveredBlock(e.target);
        if (hoveredBlock) return;

        // Skip if mouse is over the drag handle itself
        if (e.target.closest("[data-drag-handle]")) return;

        // Find the block nearest to the mouse cursor vertically
        var wrapperRect = self._visualWrapper.getBoundingClientRect();
        var mouseY = e.clientY - wrapperRect.top;
        var nearestBlock = self._findBlockAtY(mouseY);

        if (nearestBlock && nearestBlock !== self._dragHandleBlock) {
          self._dragHandleBlock = nearestBlock;
          self._positionDragHandle(nearestBlock);
        }
      });

      // Hide handle when mouse leaves the wrapper, unless going to the handle or a block is selected
      this._visualWrapper.addEventListener("mouseleave", function (e) {
        // Don't hide if mouse is moving to the drag handle
        if (e.relatedTarget && e.relatedTarget.matches("[data-drag-handle]")) return;

        if (!self._dragSourceBlock && !self._imagePopoverTarget) {
          self._dragHandleBlock = null;
          self._dragHandle.style.display = "none";
        }
      });

      // -- Handle mousedown (block drag via mouse, delegated so it survives morphdom) --
      this._visualWrapper.addEventListener("mousedown", function (e) {
        if (!e.target.closest("[data-drag-handle]")) return;
        var block = self._dragHandleBlock;
        if (!block || self._readonly) return;
        e.preventDefault();
        e.stopPropagation();

        self._dismissImagePopover();
        self._dismissLinkPopover();

        var startX = e.clientX;
        var startY = e.clientY;
        var moved = false;

        self._dragSourceBlock = block;
        block.classList.add("leaf-dragging");
        self._dragHandle.style.cursor = "grabbing";

        self._createDropIndicator();

        function onMouseMove(ev) {
          ev.preventDefault();
          if (
            !moved &&
            (Math.abs(ev.clientY - startY) > 4 ||
              Math.abs(ev.clientX - startX) > 4)
          ) {
            moved = true;
          }
          var target = self._findDropTarget(ev.clientY);
          if (target) {
            self._dragDropTarget = target;
            self._positionDropIndicator(target);
          }
        }

        function onMouseUp(ev) {
          document.removeEventListener("mousemove", onMouseMove);
          document.removeEventListener("mouseup", onMouseUp);
          self._dragHandle.style.cursor = "";

          // A click (no real drag) opens the block menu instead of moving.
          if (!moved) {
            self._cleanupDrag();
            self._openBlockMenu(block);
            return;
          }

          if (self._dragSourceBlock && self._dragDropTarget) {
            var sourceEl = self._dragSourceBlock;
            var targetEl = self._dragDropTarget.element;
            var position = self._dragDropTarget.position;

            var refNext = targetEl.nextSibling;
            var refParent = targetEl.parentNode;
            var targetIsSource = (sourceEl === targetEl);

            sourceEl.remove();

            if (targetIsSource) {
              if (refNext && refNext.parentNode) {
                refParent.insertBefore(sourceEl, refNext);
              } else if (refParent) {
                refParent.appendChild(sourceEl);
              }
            } else if (!targetEl.parentNode) {
              if (refNext && refNext.parentNode) {
                refParent.insertBefore(sourceEl, refNext);
              } else if (refParent) {
                refParent.appendChild(sourceEl);
              }
            } else if (position === "before") {
              targetEl.parentNode.insertBefore(sourceEl, targetEl);
            } else {
              if (targetEl.nextSibling) {
                targetEl.parentNode.insertBefore(sourceEl, targetEl.nextSibling);
              } else {
                targetEl.parentNode.appendChild(sourceEl);
              }
            }

            self._debouncedPushVisualChange();
          }

          self._cleanupDrag();
        }

        document.addEventListener("mousemove", onMouseMove);
        document.addEventListener("mouseup", onMouseUp);
      });

      // -- Image native dragstart --
      this._visualEl.addEventListener("dragstart", function (e) {
        var img = e.target;
        if (!img || img.tagName.toLowerCase() !== "img") return;
        if (self._readonly) { e.preventDefault(); return; }

        // Don't drag if popover is open (resize handles active)
        if (self._imagePopoverTarget === img) {
          e.preventDefault();
          return;
        }

        self._dismissImagePopover();
        self._dismissLinkPopover();

        // For images, the drag source is the image itself (or its parent block)
        var block = self._getContainingBlock(img);
        self._dragSourceBlock = block || img;
        (block || img).classList.add("leaf-dragging");

        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", "leaf-image-drag");

        self._createDropIndicator();
      });

      // -- Image native drag: dragover/drop/dragleave/dragend --
      this._visualEl.addEventListener("dragover", function (e) {
        if (!self._dragSourceBlock) {
          // A file from outside: the browser lets it drop only where the
          // default is prevented, and would otherwise open it as a page.
          if (self._draggedFiles(e) && !self._readonly) {
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
          }
          return;
        }
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";

        var target = self._findDropTarget(e.clientY);
        if (target) {
          self._dragDropTarget = target;
          self._positionDropIndicator(target);
        }
      });

      this._visualEl.addEventListener("dragleave", function (e) {
        if (!self._visualEl.contains(e.relatedTarget)) {
          if (self._dragIndicator) self._dragIndicator.style.display = "none";
          self._dragDropTarget = null;
        }
      });

      this._visualEl.addEventListener("drop", function (e) {
        e.preventDefault();
        if (!self._dragSourceBlock) {
          self._cleanupDrag();
          self._dropFiles(e);
          return;
        }
        if (!self._dragDropTarget) {
          self._cleanupDrag();
          return;
        }

        var sourceEl = self._dragSourceBlock;
        var targetEl = self._dragDropTarget.element;
        var position = self._dragDropTarget.position;

        var refNext = targetEl.nextSibling;
        var refParent = targetEl.parentNode;
        var targetIsSource = (sourceEl === targetEl);

        sourceEl.remove();

        if (targetIsSource) {
          if (refNext && refNext.parentNode) {
            refParent.insertBefore(sourceEl, refNext);
          } else if (refParent) {
            refParent.appendChild(sourceEl);
          }
        } else if (!targetEl.parentNode) {
          if (refNext && refNext.parentNode) {
            refParent.insertBefore(sourceEl, refNext);
          } else if (refParent) {
            refParent.appendChild(sourceEl);
          }
        } else if (position === "before") {
          targetEl.parentNode.insertBefore(sourceEl, targetEl);
        } else {
          if (targetEl.nextSibling) {
            targetEl.parentNode.insertBefore(sourceEl, targetEl.nextSibling);
          } else {
            targetEl.parentNode.appendChild(sourceEl);
          }
        }

        self._cleanupDrag();
        self._debouncedPushVisualChange();
      });

      this._visualEl.addEventListener("dragend", function () {
        self._cleanupDrag();
      });
    },

    _getHoveredBlock: function (target) {
      // Walk up from target to find the direct child of _visualEl
      var node = target;
      while (node && node.parentNode !== this._visualEl) {
        node = node.parentNode;
      }
      if (!node || node.nodeType !== Node.ELEMENT_NODE) return null;
      if (!this._isBlockTag(node)) return null;
      return node;
    },

    _getContainingBlock: function (node) {
      // Walk up from node to find the direct child of _visualEl
      var current = node;
      while (current && current.parentNode !== this._visualEl) {
        current = current.parentNode;
      }
      return current;
    },

    _isBlockTag: function (el) {
      var BLOCK_TAGS = {
        p: true, h1: true, h2: true, h3: true, h4: true, h5: true, h6: true,
        blockquote: true, pre: true, ul: true, ol: true, hr: true, img: true,
        div: true, figure: true, table: true, details: true
      };
      return el && el.tagName && BLOCK_TAGS[el.tagName.toLowerCase()];
    },

    _findBlockAtY: function (y) {
      var children = this._visualEl.childNodes;
      var best = null;
      var bestDist = Infinity;
      var wrapperRect = this._visualWrapper.getBoundingClientRect();

      for (var i = 0; i < children.length; i++) {
        var child = children[i];
        if (child.nodeType !== Node.ELEMENT_NODE) continue;
        if (!this._isBlockTag(child)) continue;

        var rect = child.getBoundingClientRect();
        var marginTop = parseFloat(window.getComputedStyle(child).marginTop) || 0;
        var blockTop = rect.top - wrapperRect.top - marginTop;
        var blockBottom = rect.bottom - wrapperRect.top;

        // If mouse is within the block's range (including margin), it's a direct hit
        if (y >= blockTop && y <= blockBottom) {
          return child;
        }

        // Otherwise find nearest by distance to closest edge
        var dist = y < blockTop ? blockTop - y : y - blockBottom;
        if (dist < bestDist) {
          bestDist = dist;
          best = child;
        }
      }

      return best;
    },

    _positionDragHandle: function (block) {
      if (!this._dragHandle) return;
      var wrapperRect = this._visualWrapper.getBoundingClientRect();
      var blockRect = block.getBoundingClientRect();
      var handleHeight = this._dragHandle.offsetHeight || 28;

      // For tall blocks (paragraphs, headings, lists) align the handle to
      // the block's top so it sits next to the first line. For short
      // blocks like a hybrid-mode `<hr>` (~18px), top-aligning puts the
      // handle above the visible content; vertically center it instead so
      // it lines up with the rule.
      var top = blockRect.top - wrapperRect.top;
      if (blockRect.height < handleHeight) {
        top += (blockRect.height - handleHeight) / 2;
      }
      var left = blockRect.left - wrapperRect.left - 30;

      this._dragHandle.style.top = top + "px";
      this._dragHandle.style.left = Math.max(0, left) + "px";
      this._dragHandle.style.display = "flex";
    },

    _createDropIndicator: function () {
      if (this._dragIndicator) this._dragIndicator.remove();
      var indicator = document.createElement("div");
      indicator.className = "leaf-drop-indicator";
      indicator.style.display = "none";
      this._visualWrapper.appendChild(indicator);
      this._dragIndicator = indicator;
    },

    // -- Code block tools (language label + copy button) --

    _setupCodeBlockTools: function () {
      if (!this._visualEl || !this._visualWrapper) return;
      var self = this;
      this._visualEl.addEventListener("mouseover", function (e) {
        var pre = e.target.closest && e.target.closest("pre");
        if (pre && self._visualEl.contains(pre)) self._showCodeTools(pre);
      });
      this._visualEl.addEventListener("mouseleave", function () {
        self._hideCodeTools();
      });
    },

    _ensureCodeTools: function () {
      // A LiveView DOM patch can wipe or detach the cached bar (leaving a
      // ghost element with no buttons) — validate before reusing it.
      if (
        this._codeTools &&
        this._codeTools.isConnected &&
        this._codeTools.querySelectorAll("button").length >= 2
      ) {
        return this._codeTools;
      }
      if (this._codeTools && this._codeTools.parentNode) {
        this._codeTools.parentNode.removeChild(this._codeTools);
      }
      this._codeTools = null;
      this._codeToolsPre = null;
      var self = this;
      var bar = document.createElement("div");
      bar.className = "leaf-code-tools";
      bar.setAttribute("contenteditable", "false");
      bar.style.cssText =
        "position:absolute;z-index:20;display:none;align-items:center;gap:0.375rem;padding:0.125rem 0.25rem;border-radius:0.375rem;background:color-mix(in oklab, var(--color-base-content,#1f2937) 8%, transparent);font-size:0.7rem;user-select:none;";

      var label = document.createElement("button");
      label.type = "button";
      label.title = tr("Set language");
      label.style.cssText =
        "border:none;background:none;cursor:pointer;color:inherit;opacity:0.7;text-transform:uppercase;letter-spacing:0.03em;font-size:0.7rem;padding:0;";
      label.addEventListener("mousedown", function (e) {
        e.preventDefault();
      });
      label.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (!self._codeToolsPre) return;
        // _codeToolsPre is cleared when the pointer leaves the block —
        // capture the target <pre> now, before the popover opens.
        var pre = self._codeToolsPre;
        var cur = pre.getAttribute("data-language") || "";
        self._openTextPrompt({
          label: tr("Code language"),
          value: cur,
          placeholder: "e.g. javascript",
          anchor: label,
          onSubmit: function (lang) {
            lang = lang.trim();
            if (!pre.isConnected) return;
            if (lang) pre.setAttribute("data-language", lang);
            else pre.removeAttribute("data-language");
            label.textContent = lang || "code";
            self._debouncedPushVisualChange();
          },
        });
      });
      bar.appendChild(label);

      var copy = document.createElement("button");
      copy.type = "button";
      copy.textContent = tr("Copy");
      copy.style.cssText =
        "border:none;background:none;cursor:pointer;color:inherit;font-size:0.7rem;padding:0.125rem 0.25rem;border-radius:0.25rem;";
      copy.addEventListener("mousedown", function (e) {
        e.preventDefault();
      });
      copy.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (self._codeToolsPre) {
          self._copyText(self._codeToolsPre.textContent || "");
          copy.textContent = tr("Copied");
          setTimeout(function () {
            copy.textContent = tr("Copy");
          }, 1200);
        }
      });
      bar.appendChild(copy);

      // Don't let hovering the bar trigger the editor's mouseleave hide.
      bar.addEventListener("mouseover", function (e) {
        e.stopPropagation();
      });

      this._visualWrapper.appendChild(bar);
      this._codeToolsLabel = label;
      this._codeTools = bar;
      return bar;
    },

    _showCodeTools: function (pre) {
      var bar = this._ensureCodeTools();
      this._codeToolsPre = pre;

      var lang = pre.getAttribute("data-language") || "";
      if (!lang) {
        var c = pre.querySelector("code");
        if (c) {
          var m = c.className.match(/language-(\S+)/);
          if (m) lang = m[1];
        }
      }
      this._codeToolsLabel.textContent = lang || "code";

      var wrapperRect = this._visualWrapper.getBoundingClientRect();
      var preRect = pre.getBoundingClientRect();
      this._visualWrapper.style.position = "relative";
      bar.style.display = "flex";
      bar.style.top = preRect.top - wrapperRect.top + 4 + "px";
      bar.style.left =
        Math.max(
          0,
          preRect.right - wrapperRect.left - bar.offsetWidth - 8
        ) + "px";
    },

    _hideCodeTools: function () {
      if (this._codeTools) this._codeTools.style.display = "none";
      this._codeToolsPre = null;
    },

    _copyText: function (text) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).catch(function () {});
        return;
      }
      // Fallback for non-secure contexts.
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch (e) {}
      document.body.removeChild(ta);
    },

    _findDropTarget: function (clientY) {
      var children = this._visualEl.childNodes;
      var blocks = [];

      for (var i = 0; i < children.length; i++) {
        var child = children[i];
        if (child.nodeType !== Node.ELEMENT_NODE) continue;
        if (this._isBlockTag(child)) {
          blocks.push(child);
        }
      }

      if (blocks.length === 0) return null;

      var best = null;
      var bestDist = Infinity;

      for (var j = 0; j < blocks.length; j++) {
        var block = blocks[j];
        // Skip the block being dragged
        if (block === this._dragSourceBlock) continue;

        var rect = block.getBoundingClientRect();

        var distTop = Math.abs(clientY - rect.top);
        if (distTop < bestDist) {
          bestDist = distTop;
          best = { element: block, position: "before" };
        }

        var distBottom = Math.abs(clientY - rect.bottom);
        if (distBottom < bestDist) {
          bestDist = distBottom;
          best = { element: block, position: "after" };
        }
      }

      // Edge: above first non-source block
      for (var k = 0; k < blocks.length; k++) {
        if (blocks[k] !== this._dragSourceBlock) {
          var firstRect = blocks[k].getBoundingClientRect();
          if (clientY < firstRect.top) {
            return this._normalizeDropTarget({
              element: blocks[k],
              position: "before",
            });
          }
          break;
        }
      }

      // Edge: below last non-source block
      for (var l = blocks.length - 1; l >= 0; l--) {
        if (blocks[l] !== this._dragSourceBlock) {
          var lastRect = blocks[l].getBoundingClientRect();
          if (clientY > lastRect.bottom) {
            return this._normalizeDropTarget({
              element: blocks[l],
              position: "after",
            });
          }
          break;
        }
      }

      return this._normalizeDropTarget(best);
    },

    // A drop slot immediately adjacent to the dragged block ("before its
    // next sibling" / "after its previous sibling") is a no-op — the
    // block would land exactly where it already is. Rendering the
    // indicator there reads as a pending move that then does nothing on
    // release. Normalize those slots to the source block itself, so the
    // line stays parked on the block's current position until the
    // pointer genuinely crosses into another block's territory.
    _normalizeDropTarget: function (target) {
      var source = this._dragSourceBlock;
      if (!target || !source || target.element === source) return target;

      var next = source.nextSibling;
      while (next && next.nodeType !== Node.ELEMENT_NODE) {
        next = next.nextSibling;
      }
      var prev = source.previousSibling;
      while (prev && prev.nodeType !== Node.ELEMENT_NODE) {
        prev = prev.previousSibling;
      }

      if (
        (target.position === "before" && target.element === next) ||
        (target.position === "after" && target.element === prev)
      ) {
        return { element: source, position: "before" };
      }
      return target;
    },

    _positionDropIndicator: function (target) {
      if (!this._dragIndicator || !target) return;

      var wrapperRect = this._visualWrapper.getBoundingClientRect();
      var blockRect = target.element.getBoundingClientRect();
      var y;

      if (target.position === "before") {
        y = blockRect.top - wrapperRect.top - 2;
      } else {
        y = blockRect.bottom - wrapperRect.top + 1;
      }

      y = Math.max(0, Math.min(y, this._visualWrapper.offsetHeight));

      this._dragIndicator.style.top = y + "px";
      this._dragIndicator.style.display = "block";
    },

    _cleanupDrag: function () {
      var movedBlock = this._dragSourceBlock;
      if (movedBlock) {
        movedBlock.classList.remove("leaf-dragging");
        this._dragSourceBlock = null;
      }
      if (this._dragIndicator) {
        this._dragIndicator.remove();
        this._dragIndicator = null;
      }
      this._dragDropTarget = null;

      // Re-show handle on the block that was just moved
      if (movedBlock && movedBlock.parentNode === this._visualEl) {
        this._dragHandleBlock = movedBlock;
        this._positionDragHandle(movedBlock);
      } else {
        this._dragHandleBlock = null;
        if (this._dragHandle) {
          this._dragHandle.style.display = "none";
        }
      }
    },

    // -- Block handle menu (convert type / duplicate / delete) --

    _openBlockMenu: function (block) {
      this._closeBlockMenu();
      if (!block || !this._dragHandle || !this._visualWrapper) return;
      var self = this;

      var menu = document.createElement("div");
      menu.className = "leaf-block-menu";
      menu.style.cssText =
        "position:absolute;z-index:60;background:var(--color-base-100,#fff);color:var(--color-base-content,#1f2937);border:1px solid var(--color-base-300,#d1d5db);border-radius:0.5rem;box-shadow:0 6px 20px rgba(0,0,0,0.18),0 1px 4px rgba(0,0,0,0.10);padding:0.25rem;min-width:160px;font-size:0.8rem;";

      var items = [
        { label: tr("Text"), convert: true, fn: function () { self._convertBlock(block, "p"); } },
        { label: tr("Heading 1"), convert: true, fn: function () { self._convertBlock(block, "h1"); } },
        { label: tr("Heading 2"), convert: true, fn: function () { self._convertBlock(block, "h2"); } },
        { label: tr("Heading 3"), convert: true, fn: function () { self._convertBlock(block, "h3"); } },
        { label: tr("Quote"), convert: true, fn: function () { self._convertBlock(block, "blockquote"); } },
        { label: tr("Code block"), convert: true, fn: function () { self._convertBlock(block, "pre"); } },
        { divider: true },
        { label: tr("Duplicate"), fn: function () { self._duplicateBlock(block); } },
        { label: tr("Delete"), danger: true, fn: function () { self._deleteBlock(block); } },
      ];
      // Nothing to convert a table, figure or rule into. By flag, not by
      // label: the labels are translated.
      if (/^(table|figure|hr|details)$/.test(block.tagName.toLowerCase())) {
        items = items.filter(function (item) {
          return !item.convert && !item.divider;
        });
      }

      items.forEach(function (item) {
        if (item.divider) {
          var hr = document.createElement("div");
          hr.style.cssText =
            "height:1px;background:var(--color-base-300,#d1d5db);margin:0.25rem 0;";
          menu.appendChild(hr);
          return;
        }
        var b = document.createElement("button");
        b.type = "button";
        b.textContent = item.label;
        b.style.cssText =
          "display:block;width:100%;text-align:left;padding:0.3rem 0.5rem;border:none;background:none;border-radius:0.3rem;cursor:pointer;color:" +
          (item.danger ? "var(--color-error,#dc2626)" : "inherit") +
          ";";
        b.addEventListener("mouseover", function () {
          b.style.background =
            "color-mix(in oklab, var(--color-base-content,#1f2937) 8%, transparent)";
        });
        b.addEventListener("mouseout", function () {
          b.style.background = "";
        });
        b.addEventListener("mousedown", function (e) {
          e.preventDefault();
        });
        b.addEventListener("click", function (e) {
          e.preventDefault();
          e.stopPropagation();
          item.fn();
          self._closeBlockMenu();
          self._debouncedPushVisualChange();
          self._updateCounts();
        });
        menu.appendChild(b);
      });

      menu.addEventListener("mousedown", function (e) {
        e.preventDefault();
      });

      // Position just right of the drag handle.
      var hRect = this._dragHandle.getBoundingClientRect();
      var wRect = this._visualWrapper.getBoundingClientRect();
      this._visualWrapper.style.position = "relative";
      menu.style.left = Math.max(0, hRect.right - wRect.left + 2) + "px";
      menu.style.top = Math.max(0, hRect.top - wRect.top) + "px";
      this._visualWrapper.appendChild(menu);
      this._blockMenu = menu;

      var closeHandler = function (e) {
        if (!menu.contains(e.target)) self._closeBlockMenu();
      };
      setTimeout(function () {
        document.addEventListener("mousedown", closeHandler);
      }, 0);
      this._blockMenuCloseHandler = closeHandler;
    },

    _closeBlockMenu: function () {
      if (this._blockMenu) {
        this._blockMenu.remove();
        this._blockMenu = null;
      }
      if (this._blockMenuCloseHandler) {
        document.removeEventListener("mousedown", this._blockMenuCloseHandler);
        this._blockMenuCloseHandler = null;
      }
    },

    // Replace a block element with a new tag, carrying its content across.
    _convertBlock: function (block, tag) {
      if (!block || !block.parentNode) return;
      var cur = block.tagName.toLowerCase();
      if (cur === tag) return;
      // A list becomes one block per item; a table, figure or rule has no
      // text form to convert into and is left alone.
      if (cur === "ul" || cur === "ol") {
        this._convertListItems(block, tag);
        return;
      }
      if (cur === "table" || cur === "figure" || cur === "hr" || cur === "details") return;

      var el = this._blockFrom(block, tag);
      block.parentNode.replaceChild(el, block);
      this._dragHandleBlock = null;
    },

    _convertListItems: function (list, tag) {
      var parent = list.parentNode;
      var items = Array.prototype.slice.call(list.childNodes);
      for (var i = 0; i < items.length; i++) {
        var li = items[i];
        if (li.nodeType !== Node.ELEMENT_NODE) continue;
        if (li.tagName.toLowerCase() !== "li") {
          parent.insertBefore(li, list);
          continue;
        }
        var nested = [];
        var chrome = [];
        for (var c = 0; c < li.childNodes.length; c++) {
          var kid = li.childNodes[c];
          if (kid.nodeType !== Node.ELEMENT_NODE) continue;
          var kidTag = kid.tagName.toLowerCase();
          if (kidTag === "ul" || kidTag === "ol") nested.push(kid);
          else if (
            kid.classList &&
            (kid.classList.contains("leaf-task-box") || kid.classList.contains("leaf-source-marker"))
          ) {
            chrome.push(kid);
          }
        }
        for (var n = 0; n < nested.length; n++) li.removeChild(nested[n]);
        for (var k = 0; k < chrome.length; k++) li.removeChild(chrome[k]);
        parent.insertBefore(this._blockFrom(li, tag), list);
        for (n = 0; n < nested.length; n++) parent.insertBefore(nested[n], list);
      }
      parent.removeChild(list);
      this._dragHandleBlock = null;
    },

    // A new block of `tag` holding `block`'s content.
    _blockFrom: function (block, tag) {
      var cur = block.tagName.toLowerCase();
      var el;
      if (tag === "blockquote") {
        el = document.createElement("blockquote");
        var p = document.createElement("p");
        p.innerHTML = cur === "pre" ? block.textContent : block.innerHTML;
        el.appendChild(p);
      } else if (tag === "pre") {
        el = document.createElement("pre");
        var code = document.createElement("code");
        code.textContent = block.textContent || "";
        el.appendChild(code);
      } else {
        el = document.createElement(tag);
        if (cur === "blockquote") {
          // unwrap inner <p> wrappers
          el.innerHTML = block.innerHTML.replace(/<\/?p[^>]*>/gi, "");
        } else if (cur === "pre") {
          el.textContent = block.textContent || "";
        } else {
          el.innerHTML = block.innerHTML;
        }
      }
      if (el.innerHTML.trim() === "") el.innerHTML = "<br>";
      return el;
    },

    _duplicateBlock: function (block) {
      if (!block || !block.parentNode) return;
      var clone = block.cloneNode(true);
      clone.classList.remove("leaf-dragging");
      if (block.nextSibling) {
        block.parentNode.insertBefore(clone, block.nextSibling);
      } else {
        block.parentNode.appendChild(clone);
      }
    },

    _deleteBlock: function (block) {
      if (!block || !block.parentNode) return;
      block.remove();
      this._dragHandleBlock = null;
      if (this._dragHandle) this._dragHandle.style.display = "none";
      // Never leave the editor with no editable block.
      if (this._visualEl && this._visualEl.innerHTML.trim() === "") {
        this._visualEl.innerHTML = "<p><br></p>";
      }
    },

    _dismissImagePopover: function (skipPush) {
      // Opening the popover moves focus into its alt-text input. Dismissing
      // it has to hand focus back, or the caret is left nowhere: keystrokes
      // go to a detached input and typing appears to do nothing. Only
      // reclaim focus if it is still inside the popover we are removing —
      // a click that landed elsewhere in the document keeps its target.
      var reclaimFocus =
        this._imagePopoverEl &&
        this._imagePopoverEl.contains(document.activeElement);
      var caretTarget = this._imagePopoverTarget;

      // Remove selection class
      if (this._imagePopoverTarget) {
        this._imagePopoverTarget.classList.remove("leaf-img-selected");
      }
      // Remove resize handles
      if (this._resizeHandles) {
        this._resizeHandles.forEach(function (h) { h.remove(); });
        this._resizeHandles = null;
      }
      // Remove popover
      if (this._imagePopoverEl) {
        this._imagePopoverEl.remove();
        this._imagePopoverEl = null;
      }
      if (this._imagePopoverTarget) {
        this._imagePopoverTarget = null;
        if (!skipPush) this._debouncedPushVisualChange();
      }

      if (reclaimFocus && this._visualEl && !this._readonly) {
        this._visualEl.focus();
        this._placeCaretAfterNode(caretTarget);
      }
    },

    // Collapse the selection immediately after `node` (typically the image
    // that was being edited), so typing continues where the writer was
    // rather than at some remembered offset.
    _placeCaretAfterNode: function (node) {
      if (!node || !node.parentNode || !this._visualEl) return;
      if (!this._visualEl.contains(node)) return;
      try {
        var range = document.createRange();
        range.setStartAfter(node);
        range.collapse(true);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      } catch (_e) {
        // A detached or otherwise unrangeable node — focus alone is enough.
      }
    },

    // -- Commands from parent --

    // Inserting a preserved tag from the host (a toolbar button). Never
    // `execCommand("insertHTML")`: where the caret is decides what the browser
    // makes of it, and in the editor the answer was wrong most of the time.
    // Inside an active hybrid line (which is showing its markdown source) or
    // an empty line the chip's markup was serialised as its VISIBLE TEXT, and
    // "HeadlineDouble-click to editHeadline text…" was saved as the post;
    // mid-line it split the paragraph; next to another chip it did nothing.
    // So the chip's position is decided here, from the block the caret is in.

    // The top-level block (a direct child of the editor) holding `node`.
    _topBlockOf: function (node) {
      var root = this._visualEl;
      if (!node || !root.contains(node) || node === root) return null;
      while (node && node.parentNode !== root) node = node.parentNode;
      return node || null;
    },

    _isBlankBlock: function (block) {
      if (!block || block.nodeType !== Node.ELEMENT_NODE) return false;
      if (block.tagName !== "P" && block.tagName !== "DIV") return false;
      if (block.querySelector("img, hr, table, .leaf-atomic, [data-leaf-raw]")) return false;
      return !/[^\s\u200B\uFEFF\u00a0]/.test(block.textContent || "");
    },

    _caretBlock: function () {
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount || !sel.anchorNode) return null;
      return this._topBlockOf(sel.anchorNode);
    },

    // A block-level component: its own block, after the line the caret is on
    // (in place of it when that line is empty), with a line after it to keep
    // typing in.
    _insertChipBlock: function (chip) {
      var root = this._visualEl;
      var holder = document.createElement("p");
      holder.innerHTML = chip;

      var block = this._caretBlock();
      if (block && this._isBlankBlock(block)) {
        this._forgetSourceBlock(block);
        root.replaceChild(holder, block);
      } else {
        root.insertBefore(holder, block ? block.nextSibling : null);
      }

      var next = holder.nextElementSibling;
      if (!next) {
        next = document.createElement("p");
        next.appendChild(document.createElement("br"));
        root.appendChild(next);
      }

      var range = document.createRange();
      range.setStart(next, 0);
      range.collapse(true);
      var sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
    },

    // An inline component (a note on a phrase): at the caret, in place of the
    // selection. On a line that is showing its source, the source is what
    // gets the tag — the line turns it into a chip when the caret leaves.
    _insertInlineChip: function (chip, raw, lead, trail) {
      lead = lead || "";
      trail = trail || "";
      var sel = window.getSelection();
      var inEditor = sel && sel.rangeCount && this._visualEl.contains(sel.anchorNode);
      var block = inEditor ? this._caretBlock() : null;

      if (!block) {
        this._insertChipBlock(chip);
        return;
      }

      if (block.hasAttribute("data-leaf-source") || block === this._sourceBlock) {
        // The line is rebuilt from its source: keep the server's chip for
        // this source, so that is what the rebuild draws.
        var drawn = document.createElement("template");
        drawn.innerHTML = chip || "";
        var drawnChip = drawn.content.firstElementChild;
        if (drawnChip && drawnChip.classList.contains("leaf-atomic-inline")) {
          this._rememberAtom(raw, drawnChip);
        }
        if (!document.execCommand("insertText", false, lead + raw + trail)) {
          var range = sel.getRangeAt(0);
          range.deleteContents();
          var text = document.createTextNode(lead + raw + trail);
          range.insertNode(text);
          range.setStartAfter(text);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
        }
        if (this._mode === "hybrid") this._refreshSourceBlock();
        return;
      }

      var r = sel.getRangeAt(0);
      r.deleteContents();
      var holder = document.createElement("template");
      holder.innerHTML = chip;
      var node = holder.content.firstChild;
      if (!node) return;
      r.insertNode(node);
      if (lead) node.parentNode.insertBefore(document.createTextNode(lead), node);
      var last = node;
      if (trail) {
        last = document.createTextNode(trail);
        node.parentNode.insertBefore(last, node.nextSibling);
      }
      var after = document.createRange();
      after.setStartAfter(last);
      after.collapse(true);
      sel.removeAllRanges();
      sel.addRange(after);
    },

    _handleCommand: function (payload) {
      switch (payload.action) {
        case "insert_image":
          var imageUrl = safeUrl(payload.url, "image");
          if (imageUrl) {
            // Into whichever surface is showing, like insert_markdown.
            this._insertImageByUrl(imageUrl, payload.alt || "", null);
            this._updateCounts();
          }
          break;

        case "set_content":
          // A new document: its predecessor's steps are not reachable from it,
          // so keeping them would let undo resurrect replaced content.
          this._historyReset();
          // Nor are its bookmarks: applying one reports `unknown`.
          this._bookmarks = {};
          var content = payload.content || "";
          var html = payload.html || "<p><br></p>";

          if (this._visualEl) {
            this._visualEl.innerHTML = html;
            this._normalizeRenderedHtml(this._visualEl);
            this._ensureListItemPlaceholders(this._visualEl);
            this._keepTrailingSpaces(content);
          }

          var markdownTextarea = this._getMarkdownTextarea();
          if (markdownTextarea) {
            markdownTextarea.value = content;
          }

          var htmlTextarea = this._getHtmlTextarea();
          if (htmlTextarea) {
            htmlTextarea.value = html;
          }

          this._sourceBlock = null;
          this._dragHandleBlock = null;

          // Re-baseline the collaboration state. The document was replaced
          // wholesale — by a host resync, a version switch, a reload — and the
          // next edit must be measured from what is here now. Diffing against
          // the old baseline would emit one enormous splice describing a
          // change nobody made, which the room would refuse, resyncing us
          // again: a loop that never settles.
          if (this._collabOperations) {
            this._lastSentMarkdown = this._currentMarkdown();
            this._lastVisibleText =
              this._mode === "markdown" || this._mode === "html"
                ? this._lastSentMarkdown
                : this._visibleText(this._visualEl);
            // Anything still unacknowledged described the document that was
            // just replaced. Rebasing incoming edits over splices from a
            // document that no longer exists places them at offsets that mean
            // nothing here.
            this._pending = [];
            this._needsResync = false;
          }

          this._syncFormInput(content);
          this._updateCounts();
          // Re-baseline the dirty snapshot: replacing the content
          // programmatically (a version switch, a collaborative sync, a
          // reload) is not a user edit, and leaving the old baseline in
          // place makes `protect_navigation` prompt about unsaved work
          // the writer never did. `_setupHostEvents` re-baselines after
          // setup for exactly this reason; this is the same situation
          // arriving later. `mark_saved: false` opts out.
          if (payload.mark_saved !== false) {
            this._savedContent = this._currentMarkdown();
          }
          break;

        case "apply_bookmark":
          this._applyBookmark(payload.bookmark, payload.markdown || "", 0);
          break;

        case "discard_bookmark":
          if (this._bookmarks) delete this._bookmarks[payload.bookmark];
          break;

        case "set_mode":
          if (payload.mode && payload.mode !== this._mode) {
            if (!this._isModeAllowed(payload.mode)) break;
            var tab = this.el.querySelector(
              '[data-mode-tab="' + payload.mode + '"]'
            );
            if (tab) tab.click();
          }
          break;

        case "replace_tag":
        case "release_tag":
        case "edit_tag_source":
          this._answerTagEdit(payload.action, payload.ref, payload.markdown);
          break;

        case "insert_markdown":
          var text = payload.text || "";
          if (this._mode === "markdown") {
            var insMd = this._getMarkdownTextarea();
            if (insMd) {
              this._insertAtTextarea(insMd, text);
              this._debouncedPushMarkdownChange(insMd.value);
              this._updateCounts();
            }
          } else if (this._mode === "html") {
            var insHtml = this._getHtmlTextarea();
            if (insHtml) {
              this._insertAtTextarea(insHtml, text);
              this._debouncedPushHtmlChange(insHtml.value);
              this._updateCounts();
            }
          } else if (this._visualEl) {
            this._visualEl.focus();
            var chip = payload.chip || this._maybeAtomicChip(text);
            if (chip) {
              // A preserved custom tag — drop it in as a finished chip.
              if (payload.layout === "inline") {
                // The spaces the host put around the tag are part of what it
                // asked for: `<Note>…</Note> ` goes in with its space.
                var chipRaw = payload.raw || text.trim();
                var chipAt = text.indexOf(chipRaw);
                this._insertInlineChip(
                  chip,
                  chipRaw,
                  chipAt > 0 ? text.slice(0, chipAt).replace(/[^ \t]/g, "") : "",
                  chipAt >= 0 ? text.slice(chipAt + chipRaw.length).replace(/[^ \t]/g, "") : ""
                );
              } else {
                this._insertChipBlock(chip);
              }
            } else {
              // Markdown, not content: the caret's block has to be in source
              // form before the text lands, or it is escaped on the switch.
              this._ensureSourceBlock();
              document.execCommand("insertText", false, text);
              if (this._mode === "hybrid") this._refreshSourceBlock();
            }
            this._debouncedPushVisualChange();
            this._updateCounts();
          }
          break;

        case "flush":
          this._flushPending(payload.ref);
          break;

        case "focus":
          this._focusAt(payload.at);
          break;

        case "mark_saved":
          // With `content`, the baseline is the text the host says it
          // stored — normally the markdown of a `flushed` or
          // `content_changed` it persisted — not whatever the editor holds
          // by the time the acknowledgment arrives. Anything typed while
          // the host was writing therefore still reads as unsaved.
          this._savedContent =
            typeof payload.content === "string"
              ? payload.content
              : this._currentMarkdown();
          break;
      }
    },
  };
})();
