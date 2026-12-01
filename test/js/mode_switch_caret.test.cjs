"use strict";

// The caret stays where it was across a mode switch (asked for by the
// maintainer): it used to be left behind, and the new surface started at the
// very beginning. Every pair of visual, hybrid, markdown and HTML carries it,
// and a selection with it.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

const HTML =
  "<h1>Title here</h1>" +
  "<p>One <strong>bold</strong> word and <a href=\"https://example.com/x\">a link</a> &amp; more.</p>" +
  "<ul><li>first item</li><li>second item</li></ul>";
const MD =
  "# Title here\n\nOne **bold** word and [a link](https://example.com/x) &amp; more.\n\n" +
  "- first item\n- second item\n";

// An editor whose visual surface holds HTML and whose textareas exist.
function setup(mode, html = HTML) {
  const ed = dom.editor(html, mode);
  const md = document.createElement("textarea");
  const ht = document.createElement("textarea");
  document.body.append(md, ht);
  Object.assign(ed, {
    _getMarkdownTextarea: () => md,
    _getHtmlTextarea: () => ht,
    _caretSurfaceLive: true,
  });
  const cleanup = ed.cleanup;
  ed.cleanup = () => { md.remove(); ht.remove(); cleanup(); };
  return { ed, md, ht, root: ed._visualEl, cleanup: () => ed.cleanup() };
}

function placeVisual(root, word, at, len = 0) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = w.nextNode())) {
    const i = n.nodeValue.indexOf(word);
    if (i >= 0) {
      const r = document.createRange();
      r.setStart(n, i + at);
      r.setEnd(n, i + at + len);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
      return;
    }
  }
  throw new Error("no " + word);
}

// The rendered text with the selection shown as [brackets].
function shownVisual(root) {
  const sel = window.getSelection();
  const r = sel.getRangeAt(0);
  const pre = document.createRange();
  pre.setStart(root, 0);
  pre.setEnd(r.startContainer, r.startOffset);
  const before = pre.toString();
  const inside = r.toString();
  return before + "⟦" + inside + "⟧" + root.textContent.slice(before.length + inside.length);
}

function shownText(ta) {
  const v = ta.value;
  return v.slice(0, ta.selectionStart) + "⟦" + v.slice(ta.selectionStart, ta.selectionEnd) + "⟧" + v.slice(ta.selectionEnd);
}

function selectText(ta, needle, at, len = 0) {
  const i = ta.value.indexOf(needle) + at;
  ta.setSelectionRange(i, i + len);
}

test("visual → markdown: inside a format, at a line start, at a line end, a selection", { skip: dom.skip }, () => {
  const t = setup("visual");
  const go = () => {
    t.md.value = MD;
    t.ed._restoreModeCaret(t.ed._captureModeCaret("visual"), "markdown");
    return shownText(t.md).split("\n").find((l) => l.includes("⟦"));
  };
  placeVisual(t.root, "bold", 2);
  assert.equal(go(), "One **bo⟦⟧ld** word and [a link](https://example.com/x) &amp; more.");
  placeVisual(t.root, "second", 0);
  assert.equal(go(), "- ⟦⟧second item", "after the list marker, not before it");
  placeVisual(t.root, "Title here", 10);
  assert.equal(go(), "# Title here⟦⟧");
  placeVisual(t.root, "more.", 0);
  assert.equal(go(), "One **bold** word and [a link](https://example.com/x) &amp; ⟦⟧more.", "the link target and the entity are skipped");
  placeVisual(t.root, "a link", 2, 4);
  assert.equal(go(), "One **bold** word and [a ⟦link⟧](https://example.com/x) &amp; more.");
  assert.equal(document.activeElement, t.md, "the textarea is focused");
  t.cleanup();
});

test("markdown → visual, and HTML → visual", { skip: dom.skip }, () => {
  const t = setup("markdown");
  t.md.value = MD;
  selectText(t.md, "**bold**", 4);
  t.ed._restoreModeCaret(t.ed._captureModeCaret("markdown"), "visual");
  assert.match(shownVisual(t.root), /One bo⟦⟧ld word/);
  selectText(t.md, "- first", 2);
  t.ed._restoreModeCaret(t.ed._captureModeCaret("markdown"), "visual");
  assert.match(shownVisual(t.root), /more\.⟦⟧first item/, "at the start of the item");
  assert.equal(window.getSelection().anchorNode.parentNode.tagName, "LI");

  t.ht.value = HTML;
  selectText(t.ht, "link</a>", 0, 4);
  t.ed._restoreModeCaret(t.ed._captureModeCaret("html"), "hybrid");
  assert.match(shownVisual(t.root), /a ⟦link⟧ & more/);
  t.cleanup();
});

test("markdown ↔ HTML goes through the HTML's text", { skip: dom.skip }, () => {
  const t = setup("markdown");
  t.md.value = MD;
  t.ht.value = HTML;
  selectText(t.md, "&amp; more", 6);
  t.ed._restoreModeCaret(t.ed._captureModeCaret("markdown"), "html");
  assert.match(shownText(t.ht), /<\/a> &amp; ⟦⟧more/);
  selectText(t.ht, "second", 3);
  t.ed._restoreModeCaret(t.ed._captureModeCaret("html"), "markdown");
  assert.match(shownText(t.md), /- sec⟦⟧ond item/);
  t.cleanup();
});

test("a hybrid block open as source is read as markdown", { skip: dom.skip }, () => {
  const t = setup("hybrid");
  // The block's source, as hybrid shows it; rendered again by the switch.
  const source = "One **bold** word and [a link](https://example.com/x) & more.";
  const caret = { kind: "source", before: 9, text: source, s: source.indexOf("word"), e: source.indexOf("word") };
  const resolved = t.ed._resolveModeCaret(caret);
  t.ed._restoreModeCaret(resolved, "visual");
  assert.match(shownVisual(t.root), /bold ⟦⟧word/);
  t.cleanup();
});

test("nothing is carried when no surface held the caret", { skip: dom.skip }, () => {
  const t = setup("markdown");
  const wrap = document.createElement("div");
  wrap.appendChild(t.md);
  document.body.appendChild(wrap);
  t.ed.el = wrap;
  t.ed._setupModeCaret();
  t.md.value = MD;
  assert.equal(t.ed._captureModeCaret("markdown"), null, "never focused");
  t.md.focus();
  assert.notEqual(t.ed._captureModeCaret("markdown"), null);
  const outside = document.createElement("input");
  document.body.appendChild(outside);
  outside.focus();
  assert.equal(t.ed._captureModeCaret("markdown"), null, "focus went elsewhere on the page");
  t.ed._unlistenDocument();
  outside.remove();
  wrap.remove();
  t.cleanup();
});

test("from markdown the caret waits for the server's HTML, for that mode only", { skip: dom.skip }, () => {
  const t = setup("visual");
  let placed = null;
  t.ed._restoreModeCaret = (caret, mode) => { placed = mode; };
  t.ed._pendingModeCaret = { caret: {}, mode: "visual", at: Date.now() };
  t.ed._takePendingModeCaret(["html"]);
  assert.equal(placed, null);
  assert.equal(t.ed._pendingModeCaret, null, "an answer for another surface drops it");
  t.ed._pendingModeCaret = { caret: {}, mode: "visual", at: Date.now() };
  t.ed._takePendingModeCaret(["visual", "hybrid"]);
  assert.equal(placed, "visual");
  t.cleanup();
});

test("the mode tab carries it: visual → markdown → (server) → visual", { skip: dom.skip }, () => {
  const t = setup("visual");
  const tabs = document.createElement("div");
  tabs.innerHTML = '<button data-mode-tab="visual"></button><button data-mode-tab="markdown"></button>';
  const wrap = document.createElement("div");
  wrap.append(tabs, t.root, t.md);
  document.body.appendChild(wrap);
  let pushed = null;
  Object.assign(t.ed, {
    el: wrap,
    _isModeAllowed: () => true,
    _applyModeVisibility: () => {},
    pushEventTo: (_el, event, payload) => { if (event === "sync_markdown_to_visual") pushed = payload.markdown; },
  });
  t.ed._setupModeSwitcher();
  placeVisual(t.root, "second", 3);
  tabs.querySelector('[data-mode-tab="markdown"]').click();
  assert.match(shownText(t.md), /- sec⟦⟧ond item/);

  selectText(t.md, "first", 5);
  tabs.querySelector('[data-mode-tab="visual"]').click();
  assert.ok(pushed, "markdown went to the server");
  // The server's answer: the same document, rendered again.
  t.root.innerHTML = HTML;
  t.ed._takePendingModeCaret(["visual", "hybrid"]);
  assert.match(shownVisual(t.root), /first⟦⟧ itemsecond/);
  wrap.remove();
  t.cleanup();
});

test("units: what each shape shows a reader", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>x</p>");
  const md = (s) => ed._caretMarkdownUnits(s).map((u) => u.ch).join("");
  assert.equal(md("a ![alt](i.png) [b](http://x.y) \\*c\\* &lt;d&gt; <sub>e</sub>"), "a[b*c*<d>e", "a link's target goes, its brackets are markers");
  assert.equal(md("```elixir\ncode\n```\n<https://x.io>"), "codehttps://x.io");
  const html = (s) => ed._caretHtmlUnits(s).map((u) => u.ch).join("");
  assert.equal(html('<p class="a>b">x &amp; y</p><!-- c --><br/>z'), "x&yz");
  ed.cleanup();
});
