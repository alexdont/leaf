"use strict";

// The toolbar review: buttons that did not toggle, or left the document in
// a shape nothing else could work with.
//
// - Code and Spoiler wrapped the word a second time, Superscript and
//   Subscript never came off, and none of the four lit up: a word that was
//   just wrapped is selected from OUTSIDE its new element.
// - Numbered List put the list inside the paragraph; turning a list off
//   left bare text in the editor.
// - Code Block and Task List did not turn off again.
// - Markdown mode: a block (rule, callout, table, fence) went into the
//   middle of the line, where it means something else.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

function selectNode(node) {
  const r = document.createRange();
  r.selectNode(node);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
}

function caretIn(node, offset) {
  const r = document.createRange();
  r.setStart(node, offset);
  r.collapse(true);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
}

function live(html, mode = "visual") {
  const ed = dom.editor(html, mode);
  const proto = Object.getPrototypeOf(ed);
  ed._updateToolbarState = () => {};
  ed._forgetSourceBlock = proto._forgetSourceBlock || (() => {});
  return ed;
}

// ── Inline formats ──────────────────────────────────────────────────────────

for (const [kind, open, close] of [
  ["code", "<code>", "</code>"],
  ["superscript", "<sup>", "</sup>"],
  ["subscript", "<sub>", "</sub>"],
  ["spoiler", '<span class="leaf-spoiler">', "</span>"],
]) {
  test(`${kind}: a word selected from outside its element is seen as formatted, and comes off`, { skip: dom.skip }, () => {
    const ed = live(`<p>one ${open}word${close} two</p>`);
    const p = ed._visualEl.firstChild;
    // What wrapping leaves selected: the element itself, from its parent.
    selectNode(p.childNodes[1]);
    assert.ok(ed._formatWrapper(kind), "the button is on");
    assert.equal(ed._toggleInlineFormat(kind), true);
    assert.equal(p.innerHTML, "one word two");
    assert.equal(window.getSelection().toString(), "word", "the word stays selected");
    assert.equal(ed._formatWrapper(kind), null);
    ed.cleanup();
  });
}

test("part of a run comes off, the rest keeps the format", { skip: dom.skip }, () => {
  const ed = live("<p><code>one two</code></p>");
  const text = ed._visualEl.querySelector("code").firstChild;
  const r = document.createRange();
  r.setStart(text, 4);
  r.setEnd(text, 7);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);
  assert.equal(ed._toggleInlineFormat("code"), true);
  assert.equal(ed._visualEl.firstChild.innerHTML, "<code>one </code>two");
  ed.cleanup();
});

test("a caret inside code, a spoiler, superscript or subscript takes the whole run off", { skip: dom.skip }, () => {
  const ed = live("<p>a <sup>bc</sup> d</p>");
  caretIn(ed._visualEl.querySelector("sup").firstChild, 1);
  assert.equal(ed._toggleInlineFormat("superscript"), true);
  assert.equal(ed._visualEl.firstChild.innerHTML, "a bc d");
  ed.cleanup();
});

test("a caret in bold is left to the browser, and code inside a code block is not inline code", { skip: dom.skip }, () => {
  const ed = live("<p><strong>bold</strong></p><pre><code>x = 1</code></pre>");
  caretIn(ed._visualEl.querySelector("strong").firstChild, 2);
  assert.equal(ed._unwrapFormattingAtCaret("bold"), false);
  caretIn(ed._visualEl.querySelector("code").firstChild, 2);
  assert.equal(ed._unwrapFormattingAtCaret("code"), false);
  assert.ok(ed._visualEl.querySelector("pre code"));
  ed.cleanup();
});

test("hybrid's marker decorations around a selected run go with the format", { skip: dom.skip }, () => {
  const ed = live(
    '<p>a <code><span data-leaf-syntax-decoration="">`</span>word<span data-leaf-syntax-decoration="">`</span></code> b</p>',
    "hybrid"
  );
  selectNode(ed._visualEl.querySelector("code"));
  assert.equal(ed._toggleInlineFormat("code"), true);
  assert.equal(ed._visualEl.firstChild.innerHTML, "a word b");
  ed.cleanup();
});

// ── Blocks ─────────────────────────────────────────────────────────────────

test("a list made inside its paragraph is moved out of it", { skip: dom.skip }, () => {
  const ed = live("<h1>t</h1><p><ol><li>one</li></ol></p><p>after</p>");
  // The parser will not nest a list in a <p>; the browser's command does.
  const p = document.createElement("p");
  const ol = document.createElement("ol");
  ol.innerHTML = "<li>one</li>";
  p.appendChild(ol);
  ed._visualEl.innerHTML = "<h1>t</h1>";
  ed._visualEl.appendChild(p);
  caretIn(ol.firstChild.firstChild, 1);
  ed._repairBlockStructure();
  assert.equal(ed._visualEl.innerHTML, "<h1>t</h1><ol><li>one</li></ol>");
  assert.equal(window.getSelection().anchorNode.nodeValue, "one", "the caret is kept");
  ed.cleanup();
});

test("text left bare in the editor gets its paragraph", { skip: dom.skip }, () => {
  const ed = live("<h1>t</h1>");
  ed._visualEl.innerHTML = "<h1>t</h1>one <strong>two</strong> three<br>next<ul><li>x</li></ul>";
  ed._repairBlockStructure();
  assert.equal(
    ed._visualEl.innerHTML,
    "<h1>t</h1><p>one <strong>two</strong> three</p><p>next</p><ul><li>x</li></ul>"
  );
  ed.cleanup();
});

test("a well-formed document is left exactly as it is", { skip: dom.skip }, () => {
  const html = "<h1>t</h1><p>one <em>two</em></p><ul><li>x<ul><li>y</li></ul></li></ul><p><br></p>";
  const ed = live(html);
  ed._repairBlockStructure();
  assert.equal(ed._visualEl.innerHTML, html);
  ed.cleanup();
});

test("Code Block on a code block gives its lines back as paragraphs", { skip: dom.skip }, () => {
  const ed = live("<p>a</p><pre><code>one\n\ntwo</code></pre><p>b</p>");
  ed._getCurrentBlock = () => ed._visualEl.querySelector("pre");
  ed._placeCaretIn = () => {};
  ed._insertCodeBlock();
  assert.equal(ed._visualEl.innerHTML, "<p>a</p><p>one</p><p><br></p><p>two</p><p>b</p>");
  ed.cleanup();
});

test("Task List on a task item turns it back into a paragraph, in place", { skip: dom.skip }, () => {
  const ed = live(
    '<ul><li>a</li><li class="leaf-task" data-checked="false"><span class="leaf-task-box" contenteditable="false"></span>do <em>it</em></li><li>b</li></ul>'
  );
  const li = ed._visualEl.querySelector("li.leaf-task");
  ed._visualEl.focus = () => {};
  ed._getCurrentBlock = () => li;
  ed._placeCaretIn = () => {};
  ed._insertTaskList();
  assert.equal(ed._visualEl.innerHTML, "<ul><li>a</li></ul><p>do <em>it</em></p><ul><li>b</li></ul>");
  ed.cleanup();
});

test("a nested task item becomes a plain bullet", { skip: dom.skip }, () => {
  const ed = live(
    '<ul><li>a<ul><li class="leaf-task" data-checked="true"><span class="leaf-task-box" contenteditable="false"></span>sub</li></ul></li></ul>'
  );
  const li = ed._visualEl.querySelector("li.leaf-task");
  ed._visualEl.focus = () => {};
  ed._getCurrentBlock = () => li;
  ed._placeCaretIn = () => {};
  ed._ensureListItemPlaceholder = () => {};
  ed._insertTaskList();
  assert.equal(ed._visualEl.innerHTML, "<ul><li>a<ul><li>sub</li></ul></li></ul>");
  ed.cleanup();
});

test("a wrapper inside a block open as source is not decorated a second time", { skip: dom.skip }, async () => {
  const ed = live('<ul><li data-leaf-source="li"><strong>word</strong></li></ul>', "hybrid");
  const proto = Object.getPrototypeOf(ed);
  ed._deferredSyntaxRefresh = proto._deferredSyntaxRefresh;
  const strong = ed._visualEl.querySelector("strong");
  const added = [];
  Object.assign(ed, {
    _clearSyntaxDecoration: () => {},
    _findFormattingChainForCursor: () => [strong],
    _addDelimitersTo: (el) => added.push(el),
  });
  caretIn(strong.firstChild, 1);
  ed._deferredSyntaxRefresh(new Set());
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(added, []);
  ed.cleanup();
});

// ── Markdown mode ──────────────────────────────────────────────────────────

function textarea(value, s, e) {
  const ed = dom.editor("<p>x</p>", "markdown");
  const ta = document.createElement("textarea");
  document.body.appendChild(ta);
  ta.value = value;
  ta.setSelectionRange(s, e === undefined ? s : e);
  Object.assign(ed, {
    _getMarkdownTextarea: () => ta,
    _debouncedPushMarkdownChange: () => {},
  });
  return {
    ed,
    ta,
    act: (a) => { ed._execMarkdownToolbarAction(a); return ta.value; },
    shown: () => ta.value.slice(0, ta.selectionStart) + "⟦" + ta.value.slice(ta.selectionStart, ta.selectionEnd) + "⟧" + ta.value.slice(ta.selectionEnd),
    cleanup: () => { ta.remove(); ed.cleanup(); },
  };
}

test("a rule goes after the paragraph, with a blank line on each side", { skip: dom.skip }, () => {
  const t = textarea("one two\nsame para\n\nnext", 4, 7);
  assert.equal(t.act("horizontalRule"), "one two\nsame para\n\n---\n\nnext");
  t.cleanup();
});

test("a callout does not swallow what follows, and the caret is inside it", { skip: dom.skip }, () => {
  const t = textarea("one\nnext line", 2);
  t.act("callout");
  assert.equal(t.shown(), "one\nnext line\n\n> [!NOTE]\n> ⟦⟧\n");
  t.cleanup();
});

test("a table on an empty line uses that line, and its first header is selected", { skip: dom.skip }, () => {
  const t = textarea("one\n\n\n\ntwo", 5);
  t.act("table");
  assert.match(t.shown(), /^one\n\n\| ⟦Header 1⟧ \| Header 2 \|\n\| --- \| --- \|\n[^]*Cell 4 \|\n\ntwo$/);
  t.cleanup();
});

test("a second table goes after the first, not into it", { skip: dom.skip }, () => {
  const t = textarea("x", 1);
  t.act("table");
  const once = t.ta.value;
  t.act("table");
  assert.equal(t.ta.value.split("| Header 1 | Header 2 |\n| --- | --- |\n| Cell 1 | Cell 2 |\n| Cell 3 | Cell 4 |").length, 3);
  assert.ok(t.ta.value.startsWith(once.trimEnd()));
  t.cleanup();
});

test("Code Block fences whole lines, and takes the fences off again", { skip: dom.skip }, () => {
  const t = textarea("before\n\nClick here and type.\n\nafter", 14, 18);
  assert.equal(t.act("codeBlock"), "before\n\n```\nClick here and type.\n```\n\nafter");
  assert.equal(t.shown().includes("⟦here⟧"), true, "the selection is kept");
  assert.equal(t.act("codeBlock"), "before\n\nClick here and type.\n\nafter");
  assert.equal(t.shown().includes("⟦here⟧"), true);
  t.cleanup();
});

test("Code Block with a caret on an empty line opens an empty block to type into", { skip: dom.skip }, () => {
  const t = textarea("a\n\n", 3);
  t.act("codeBlock");
  assert.equal(t.shown(), "a\n\n```\n⟦⟧\n```\n");
  assert.equal(t.act("codeBlock"), "a\n\n\n");
  t.cleanup();
});

test("only list lines indent", { skip: dom.skip }, () => {
  const t = textarea("plain text\n- item", 3);
  t.ed._registerMarkdownHelpers();
  assert.equal(t.act("indent"), "plain text\n- item", "a paragraph is left alone");
  t.ta.setSelectionRange(13, 13);
  assert.notEqual(t.act("indent"), "plain text\n- item");
  assert.match(t.ta.value, /^plain text\n\s+- item$/);
  t.cleanup();
});

test("Normal text takes the heading or quote marker off", { skip: dom.skip }, () => {
  const t = textarea("## Title\n> quoted\nplain", 5);
  assert.equal(t.act("paragraph"), "Title\n> quoted\nplain");
  t.ta.setSelectionRange(8, 8);
  assert.equal(t.act("paragraph"), "Title\nquoted\nplain");
  assert.equal(t.act("paragraph"), "Title\nquoted\nplain");
  t.cleanup();
});

// ── A list made and unmade keeps the line's formatting (hybrid) ────────────
//
// Reported by the maintainer: bullet a line with bold in it, un-bullet it,
// and the word came out as `******word******`. The line was open as source,
// its `**` in marker spans, and the browser's list command carried those
// along as content; marker decorations were then added on top at each press
// and never taken off.

test("a block open as source is rendered before a browser command, the selection kept", { skip: dom.skip }, () => {
  const ed = live(
    '<p data-leaf-source="p">Some <strong><span class="leaf-source-marker">**</span>bold<span class="leaf-source-marker">**</span></strong> words</p>',
    "hybrid"
  );
  const block = ed._visualEl.firstChild;
  ed._sourceBlock = block;
  ed._visualEl.focus = () => {};
  const r = document.createRange();
  r.selectNodeContents(block);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);

  ed._renderSourceBlockKeepingSelection();

  assert.equal(ed._visualEl.innerHTML, "<p>Some <strong>bold</strong> words</p>");
  assert.equal(window.getSelection().toString(), "Some bold words");
  assert.equal(ed._sourceBlock, null);
  ed.cleanup();
});

test("a caret in the source block lands on the same letter of the rendered line", { skip: dom.skip }, () => {
  const ed = live(
    '<p data-leaf-source="p">Some <strong><span class="leaf-source-marker">**</span>bold<span class="leaf-source-marker">**</span></strong> words</p>',
    "hybrid"
  );
  const block = ed._visualEl.firstChild;
  ed._sourceBlock = block;
  ed._visualEl.focus = () => {};
  caretIn(block.lastChild, 3); // " wo|rds"
  ed._renderSourceBlockKeepingSelection();
  const sel = window.getSelection();
  assert.equal(sel.anchorNode.nodeValue.slice(0, sel.anchorOffset), " wo");
  ed.cleanup();
});

const DECO = '<span data-leaf-syntax-decoration="">*</span>';

test("decorations nothing remembers are cleared with the rest", { skip: dom.skip }, () => {
  const ed = live(`<p>a <strong>${DECO}${DECO}word${DECO}${DECO}</strong> b</p>`, "hybrid");
  ed._decoratedAncestors = [];
  ed._clearSyntaxDecoration();
  assert.equal(ed._visualEl.innerHTML, "<p>a <strong>word</strong> b</p>");
  ed.cleanup();
});

test("decorations go once the caret is on another line; the caret's own line and headings keep theirs", { skip: dom.skip }, () => {
  const ed = live(
    `<h2>${DECO}Title</h2><p>a <strong>${DECO}left${DECO}</strong></p><p>b <em>${DECO}here${DECO}</em> c</p>`,
    "hybrid"
  );
  const own = ed._visualEl.lastChild;
  ed._getCurrentBlock = () => own;
  caretIn(own.lastChild, 1);
  ed._sweepSyntaxDecorations();
  assert.equal(
    ed._visualEl.innerHTML,
    `<h2>${DECO}Title</h2><p>a <strong>left</strong></p><p>b <em>${DECO}here${DECO}</em> c</p>`
  );
  ed.cleanup();
});

test("a selection in progress is never disturbed by the sweep", { skip: dom.skip }, () => {
  const html = `<p>a <strong>${DECO}left${DECO}</strong></p><p>other</p>`;
  const ed = live(html, "hybrid");
  selectNode(ed._visualEl.lastChild.firstChild);
  ed._sweepSyntaxDecorations();
  assert.equal(ed._visualEl.innerHTML, html);
  ed.cleanup();
});

// ── The caret through a block change ───────────────────────────────────────
//
// Reported by the maintainer: caret in the middle of a line, bullet it, take
// the bullet off — the caret was at the end of the line. The list buttons
// (and Code Block) put it there when they rebuilt the line.

function caretText(root) {
  const sel = window.getSelection();
  const pre = document.createRange();
  pre.setStart(root, 0);
  pre.setEnd(sel.anchorNode, sel.anchorOffset);
  const before = pre.toString().replace(/​/g, "");
  return before + "|" + root.textContent.replace(/​/g, "").slice(before.length);
}

test("the caret is put back on its letter after the line becomes a list item", { skip: dom.skip }, () => {
  const ed = live("<p>one <strong>two</strong> three</p><p>next</p>");
  const p = ed._visualEl.firstChild;
  caretIn(p.lastChild, 3); // " th|ree"
  const kept = ed._captureBlockCaret();
  // What the list button does: the line's children move into an item and
  // the caret is left at its end.
  const ul = document.createElement("ul");
  const li = document.createElement("li");
  while (p.firstChild) li.appendChild(p.firstChild);
  ul.appendChild(li);
  p.replaceWith(ul);
  caretIn(li.lastChild, li.lastChild.length);
  ed._getCurrentBlock = () => li;
  ed._restoreBlockCaret(kept);
  assert.equal(caretText(ed._visualEl), "one two th|reenext");
  ed.cleanup();
});

test("a selection is put back as a selection", { skip: dom.skip }, () => {
  const ed = live("<p>one two three</p>");
  const text = ed._visualEl.firstChild.firstChild;
  const r = document.createRange();
  r.setStart(text, 4);
  r.setEnd(text, 7);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);
  const kept = ed._captureBlockCaret();
  const pre = document.createElement("pre");
  pre.textContent = "one two three";
  ed._visualEl.firstChild.replaceWith(pre);
  caretIn(pre.firstChild, 13);
  ed._getCurrentBlock = () => pre;
  ed._restoreBlockCaret(kept);
  assert.equal(window.getSelection().toString(), "two");
  ed.cleanup();
});

test("the caret an action put in a NEW block stays there", { skip: dom.skip }, () => {
  const ed = live("<p>one two</p>");
  caretIn(ed._visualEl.firstChild.firstChild, 3);
  const kept = ed._captureBlockCaret();
  const ul = document.createElement("ul");
  ul.innerHTML = "<li>​</li>";
  ed._visualEl.appendChild(ul);
  const li = ul.firstChild;
  caretIn(li.firstChild, 1);
  ed._getCurrentBlock = () => li;
  ed._restoreBlockCaret(kept);
  assert.equal(window.getSelection().anchorNode, li.firstChild, "not pulled back to the old line");
  ed.cleanup();
});

test("undo: the remembered caret offset goes with the markup it was measured on", { skip: dom.skip }, () => {
  // Hybrid redraws the caret's line as source — same markdown, more
  // characters (`**`). The history kept the older markup with the newer
  // offset, and an undo put the caret that many characters late.
  const ed = live("<p>a <strong>bold</strong> word</p>", "hybrid");
  const proto = Object.getPrototypeOf(ed);
  ed._historyCaptureNow = proto._historyCaptureNow;
  ed._historyMarkdown = () => "a **bold** word";
  ed._history = [];
  ed._historyIndex = -1;
  caretIn(ed._visualEl.firstChild.lastChild, 2);
  ed._historyCaptureNow("first");
  assert.equal(ed._history.length, 1);

  const source = '<p data-leaf-source="p">a <strong><span class="leaf-source-marker">**</span>bold<span class="leaf-source-marker">**</span></strong> word</p>';
  ed._visualEl.innerHTML = source;
  caretIn(ed._visualEl.firstChild.lastChild, 2);
  ed._historyCaptureNow("toolbar:bulletList");

  assert.equal(ed._history.length, 1, "a redraw is not an edit");
  assert.equal(ed._history[0].content, source);
  assert.equal(ed._history[0].selection.start, "a **bold** w".length);
  ed.cleanup();
});
