"use strict";

// Leaf issues #17 to #29 (mdon, from live editing in PhoenixKit Publishing).
// The parts that are DOM work; the server halves are in
// test/leaf_issues_17_to_29_test.exs.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

function caretIn(node, offset) {
  const r = document.createRange();
  r.setStart(node, offset);
  r.collapse(true);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
}

function caretBlock(root) {
  let n = window.getSelection().getRangeAt(0).startContainer;
  while (n && n.parentNode !== root) n = n.parentNode;
  return n;
}

// ── #19: a block command on an empty line takes that line ───────────────────

test("#19: rendering an empty source line keeps the caret in it, not in the next paragraph", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>First line.</p><p data-leaf-source=\"\"><br></p><p>Last line.</p>", "hybrid");
  const empty = ed._visualEl.children[1];
  ed._sourceBlock = empty;
  ed._clearSyntaxDecoration = () => {};
  // Leaving source mode: the line is an ordinary empty paragraph again.
  ed._exitAllSourceMode = function () { empty.removeAttribute("data-leaf-source"); this._sourceBlock = null; };
  // The old path: by text position, which for a line with no text is the
  // start of whatever comes next.
  ed._captureModeCaret = () => { throw new Error("an empty line has no text position"); };
  caretIn(empty, 0);

  ed._renderSourceBlockKeepingSelection();

  assert.equal(caretBlock(ed._visualEl), empty, "the caret is still in the empty line");
  assert.equal(empty.hasAttribute("data-leaf-source"), false, "and the line was rendered");
  ed.cleanup();
});

test("#19: a line with text still goes by its text position", { skip: dom.skip }, () => {
  const ed = dom.editor("<p data-leaf-source=\"\">some text</p><p>Last line.</p>", "hybrid");
  const block = ed._visualEl.children[0];
  ed._sourceBlock = block;
  ed._clearSyntaxDecoration = () => {};
  let captured = 0, restored = 0;
  ed._captureModeCaret = () => { captured++; return { k: 3 }; };
  ed._exitAllSourceMode = () => {};
  ed._resolveModeCaret = (c) => c;
  ed._restoreModeCaret = () => { restored++; };
  caretIn(block.firstChild, 4);
  ed._renderSourceBlockKeepingSelection();
  assert.deepEqual([captured, restored], [1, 1]);
  ed.cleanup();
});

// ── #25: a popup must not unstick the toolbar ───────────────────────────────

test("#25: the toolbar is anchored by a class, never by an inline position", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>x</p>");
  const toolbar = document.createElement("div");
  toolbar.setAttribute("data-visual-toolbar", "");
  // What an older build left behind on a toolbar that had shown a picker.
  toolbar.style.position = "relative";
  document.body.appendChild(toolbar);

  ed._anchorPopupHost(toolbar);

  assert.equal(toolbar.style.position, "", "no inline position to outrank the sticky rule");
  assert.ok(toolbar.classList.contains("leaf-toolbar-anchor"));
  toolbar.remove();
  ed.cleanup();
});

test("#25: the stylesheet anchors the toolbar only while it is not stuck", { skip: dom.skip }, () => {
  dom.hook();
  const src = require("node:fs").readFileSync(require.resolve("../../priv/static/assets/leaf.js"), "utf8");
  assert.ok(
    src.includes("[data-visual-toolbar].leaf-toolbar-anchor:not(.leaf-toolbar-sticky) { position: relative; }"),
    "relative in the flow, and out of the way of `position: fixed` when stuck"
  );
  assert.equal(/data-visual-toolbar[^\n]*\.style\.position = "relative"/.test(src), false, "no site sets it inline");
  assert.equal(/toolbar\.style\.position = "relative"/.test(src), false);
});

test("#25: another host is made relative only when it is not positioned", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>x</p>");
  const a = document.createElement("div");
  const b = document.createElement("div");
  b.style.position = "absolute";
  document.body.append(a, b);
  ed._anchorPopupHost(a);
  ed._anchorPopupHost(b);
  assert.equal(a.style.position, "relative");
  assert.equal(b.style.position, "absolute", "left as it was");
  a.remove(); b.remove();
  ed.cleanup();
});

// ── #24: Clear formatting over a task list ──────────────────────────────────

function withExec(fn) {
  const calls = [];
  const had = document.execCommand;
  document.execCommand = (name, _ui, value) => { calls.push(value ? name + ":" + value : name); return fn ? fn(name, value) : true; };
  return { calls, restore: () => { document.execCommand = had; } };
}

function selectAcross(a, b) {
  const r = document.createRange();
  r.setStart(a, 0);
  r.setEnd(b, b.nodeType === 3 ? b.nodeValue.length : b.childNodes.length);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
}

test("#24: over a task list the checkboxes stay and the list is not wrapped in a paragraph", { skip: dom.skip }, () => {
  const box = '<span class="leaf-task-box" contenteditable="false"></span>';
  const ed = dom.editor(
    `<p>intro</p><ul><li class="leaf-task" data-checked="false">${box}dsf</li><li class="leaf-task" data-checked="true">${box}<strong>ssdf</strong></li></ul><p>after</p>`,
    "hybrid"
  );
  const items = ed._visualEl.querySelectorAll("li");
  selectAcross(items[0].lastChild, items[1].lastChild);
  // What the browser's removeFormat does to them: the non-editable boxes go.
  const exec = withExec((name) => {
    if (name === "removeFormat") ed._visualEl.querySelectorAll(".leaf-task-box").forEach((b) => b.remove());
    return true;
  });

  ed._clearFormatting();
  exec.restore();

  assert.deepEqual(exec.calls, ["removeFormat"], "no formatBlock over a list");
  assert.equal(ed._visualEl.querySelectorAll("li > .leaf-task-box").length, 2, "both checkboxes are back");
  assert.equal(items[0].firstChild.className, "leaf-task-box", "in front of the label");
  assert.equal(items[1].getAttribute("data-checked"), "true", "ticked stays ticked");
  assert.equal(ed._visualEl.querySelector("p ul"), null);
  ed.cleanup();
});

test("#24: a heading or a quote still goes back to a paragraph", { skip: dom.skip }, () => {
  const ed = dom.editor("<h2>A <strong>bold</strong> heading</h2><p>next</p>");
  const h = ed._visualEl.firstChild;
  selectAcross(h.firstChild, h.lastChild);
  const exec = withExec();
  ed._clearFormatting();
  exec.restore();
  assert.deepEqual(exec.calls, ["removeFormat", "formatBlock:p"]);
  ed.cleanup();
});

// A code block is the exception, since: Remove Formatting is how its code
// becomes plain text again (see code_blocks_dom.test.cjs).
test("#24: a table keeps its structure too", { skip: dom.skip }, () => {
  for (const html of ["<table><tbody><tr><td><em>cell</em></td></tr></tbody></table>"]) {
    const ed = dom.editor(html);
    const leaf = ed._visualEl.querySelector("em, code");
    selectAcross(leaf.firstChild, leaf.firstChild);
    const exec = withExec();
    ed._clearFormatting();
    exec.restore();
    assert.deepEqual(exec.calls, ["removeFormat"], html);
    ed.cleanup();
  }
});

test("#24: the toolbar's Clear formatting goes through it", { skip: dom.skip }, () => {
  dom.hook();
  const src = require("node:fs").readFileSync(require.resolve("../../priv/static/assets/leaf.js"), "utf8");
  assert.ok(/case "removeFormat":\s+this\._clearFormatting\(\);/.test(src));
});

// ── #17: the server's table alignment is read back ──────────────────────────

test("#17: a column aligned by the server's `align` attribute keeps its alignment", { skip: dom.skip }, () => {
  const ed = dom.editor(
    '<table><thead><tr><th align="left">A</th><th align="center">B</th><th align="right">C</th><th>D</th></tr></thead>' +
    '<tbody><tr><td align="left">1</td><td align="center">2</td><td align="right">3</td><td>4</td></tr></tbody></table>'
  );
  assert.equal(ed._currentMarkdown(), "| A | B | C | D |\n| :--- | :---: | ---: | --- |\n| 1 | 2 | 3 | 4 |");
  ed.cleanup();
});

test("#17: an alignment set from the toolbar (a style) still wins", { skip: dom.skip }, () => {
  const ed = dom.editor(
    '<table><thead><tr><th align="left" style="text-align: right">A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table>'
  );
  assert.ok(ed._currentMarkdown().includes("| ---: |"));
  ed.cleanup();
});

// ── #20: the first edit after load is an operation ──────────────────────────

function collab(html, mode = "visual") {
  const ed = dom.editor(html, mode);
  ed._collabOperations = true;
  ed._applyingRemote = false;
  ed._lastSentMarkdown = undefined;
  ed._lastVisibleText = undefined;
  ed.sent = [];
  ed.pushEventTo = (_el, name, payload) => ed.sent.push([name, payload]);
  return ed;
}

test("#20: with the baseline taken at mount, the first keystroke is sent", { skip: dom.skip }, () => {
  const ed = collab("<p>Hello world.</p>");
  ed._collabBaseline();
  assert.equal(ed._lastSentMarkdown, "Hello world.");
  assert.equal(ed._lastVisibleText, ed._visibleText(ed._visualEl));

  ed._visualEl.firstChild.firstChild.nodeValue = "Hello world.X";
  ed._emitOperation(ed._currentMarkdown());

  assert.equal(ed.sent.length, 1, "it used to become the baseline and never leave");
  const [name, op] = ed.sent[0];
  assert.equal(name, "operation");
  assert.deepEqual([op.at, op.remove, op.insert, op.base_length], [12, 0, "X", 12]);
  assert.deepEqual(op.rendered, { at: 12, remove: 0, insert: "X" }, "with its rendered half");
  ed.cleanup();
});

test("#20: the baseline is taken once, and not at all without operations", { skip: dom.skip }, () => {
  const ed = collab("<p>one</p>");
  ed._collabBaseline();
  ed._visualEl.firstChild.firstChild.nodeValue = "one two";
  ed._collabBaseline();
  assert.equal(ed._lastSentMarkdown, "one", "a later call does not swallow an edit");
  ed._collabBaseline(true);
  assert.equal(ed._lastSentMarkdown, "one two", "unless it is forced");

  const off = collab("<p>one</p>");
  off._collabOperations = false;
  off._collabBaseline();
  assert.equal(off._lastSentMarkdown, undefined);
  ed.cleanup(); off.cleanup();
});

test("#20: mount takes the baseline before it announces itself", { skip: dom.skip }, () => {
  const src = require("node:fs").readFileSync(require.resolve("../../priv/static/assets/leaf.js"), "utf8");
  const mounted = src.slice(src.indexOf("    mounted() {"), src.indexOf("    reconnected() {"));
  const base = mounted.indexOf("this._collabBaseline();");
  assert.ok(base > 0 && base < mounted.lastIndexOf("this._announceState();"), "synchronously, ahead of the ready timeout");
});

// ── #18, #23: every session counts the same characters ──────────────────────

test("#18: empty paragraphs are not lines of the shared text", { skip: dom.skip }, () => {
  // What five Enters leave on the author's screen, and what a peer has.
  const author = dom.editor("<p>Hello world.</p><p><br></p><p><br></p><p><br></p><p>abc</p><p>Second.</p>", "hybrid");
  const peer = dom.editor("<p>Hello world.</p><p>abc</p><p>Second.</p>", "hybrid");
  assert.equal(author._visibleText(author._visualEl), "Hello world.\nabc\nSecond.");
  assert.equal(author._visibleText(author._visualEl), peer._visibleText(peer._visualEl));
  // And an offset means the same node in both.
  const at = "Hello world.\nabc".length;
  assert.equal(author._visibleNodeAt(at).node.nodeValue, "abc");
  assert.equal(peer._visibleNodeAt(at).node.nodeValue, "abc");
  author.cleanup(); peer.cleanup();
});

test("#18: a paragraph that holds something is still a line", { skip: dom.skip }, () => {
  const ed = dom.editor('<p>a</p><p><img src="x.png"></p><p>\u00a0</p><div><br></div><ul><li><br></li></ul><p>b</p>', "hybrid");
  // The image paragraph and the empty list item keep their lines (an item is
  // in the markdown, and an image is content); the NBSP paragraph and the
  // empty div do not.
  assert.equal(ed._emptyParagraph(ed._visualEl.children[1]), false);
  assert.equal(ed._emptyParagraph(ed._visualEl.children[2]), true);
  assert.equal(ed._emptyParagraph(ed._visualEl.children[3]), true);
  assert.equal(ed._emptyParagraph(ed._visualEl.querySelector("li")), false);
  assert.equal(ed._emptyParagraph(ed._visualEl), false, "never the surface itself");
  ed.cleanup();
});

test("#23: the newline Shift+Enter leaves at the end of a source line is not text", { skip: dom.skip }, () => {
  const author = dom.editor('<p data-leaf-source="">Hello world.\n<br data-leaf-filler=""></p><p>Second.</p>', "hybrid");
  const peer = dom.editor("<p>Hello world.</p><p>Second.</p>", "hybrid");
  assert.equal(author._visibleText(author._visualEl), peer._visibleText(peer._visualEl));
  // A break with text after it still is.
  const two = dom.editor('<p data-leaf-source="">one\ntwo</p>', "hybrid");
  assert.equal(two._visibleText(two._visualEl), "one\ntwo");
  author.cleanup(); peer.cleanup(); two.cleanup();
});

// ── #21, #22: what may be written straight into the text ────────────────────

test("#21: markdown punctuation is never written in as text", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>one two three</p>", "hybrid");
  for (const insert of ["**two**", "*two*", "~~two~~", "`two`", "||two||", "[x](y)", "_", "#", "\\"]) {
    assert.equal(ed._canFastPath({ at: 4, remove: 3, insert }), false, insert);
  }
  assert.equal(ed._canFastPath({ at: 4, remove: 0, insert: "x" }), true, "plain typing still is");
  assert.equal(ed._canFastPath({ at: 4, remove: 3, insert: "" }), true, "and plain deleting");
  ed.cleanup();
});

test("#21: nor is punctuation that is there as text removed blind", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>one *two three</p>", "hybrid");
  assert.equal(ed._canFastPath({ at: 4, remove: 1, insert: "" }), false);
  ed.cleanup();
});

for (const [name, html] of [
  ["code", "<p>a <code>code</code> b</p>"],
  ["bold", "<p>a <strong>bold</strong> b</p>"],
  ["a link", '<p>a <a href="https://e.com/">link</a> b</p>'],
  ["a spoiler", '<p>a <span class="leaf-spoiler">spoil</span> b</p>'],
]) {
  test(`#22: an edit at the edge of ${name} is left to the host's html`, { skip: dom.skip }, () => {
    const ed = dom.editor(html, "hybrid");
    const inner = ed._visualEl.querySelector("code, strong, a, span").firstChild.nodeValue.length;
    assert.equal(ed._canFastPath({ at: 2 + inner, remove: 0, insert: "x" }), false, "right after it");
    assert.equal(ed._canFastPath({ at: 2, remove: 0, insert: "x" }), false, "right before it");
    assert.equal(ed._canFastPath({ at: 3, remove: 0, insert: "x" }), true, "inside it is unambiguous");
    assert.equal(ed._canFastPath({ at: 1, remove: 0, insert: "x" }), true, "so is the text before");
    ed.cleanup();
  });
}

test("#22: the end of a plain line is not a seam", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>plain line</p><p>next</p>", "hybrid");
  assert.equal(ed._canFastPath({ at: 10, remove: 0, insert: "x" }), true);
  ed.cleanup();
});

// ── #23: a direct write is checked against the room's text ──────────────────

function remote(html, mode = "hybrid") {
  const ed = collab(html, mode);
  ed._pending = [];
  ed._normalizeRenderedHtml = () => {};
  ed._ensureListItemPlaceholders = () => {};
  ed._resolveWikiLinks = () => {};
  ed._renderPeerCursors = () => {};
  ed._restoreVisualCaret = () => {};
  return ed;
}

test("#23: a direct write that leaves the wrong text is replaced by the host's html", { skip: dom.skip }, () => {
  // This editor's surface has drifted: it shows a paragraph the room does
  // not have, so offset 13 is somewhere else here.
  const ed = remote("<p>Hello world.</p><p>stray</p><p>Second.</p>");
  const payload = {
    content: "Hello world.\n\nSexcond.", html: "<p>Hello world.</p><p>Sexcond.</p>",
    rendered: { at: 15, remove: 0, insert: "x" }, revision: 3,
  };
  ed._applyRemoteOperation(payload);
  assert.equal(ed._visualEl.innerHTML, "<p>Hello world.</p><p>Sexcond.</p>", "the room's document, not the guess");
  ed.cleanup();
});

test("#23: a direct write that leaves the right text stays a direct write", { skip: dom.skip }, () => {
  const ed = remote("<p>Hello world.</p><p>Second.</p>");
  const text = ed._visualEl.lastChild.firstChild;
  ed._applyRemoteOperation({
    content: "Hello world.\n\nSexcond.", html: "<p>Hello world.</p><p>Sexcond.</p>",
    rendered: { at: 15, remove: 0, insert: "x" }, revision: 3,
  });
  assert.equal(ed._visualEl.lastChild.firstChild, text, "the same text node: nothing was re-rendered");
  assert.equal(text.nodeValue, "Sexcond.");
  ed.cleanup();
});

test("#23: with an edit of our own in flight there is nothing to check against", { skip: dom.skip }, () => {
  const ed = remote("<p>Hello world.</p>");
  const other = { content: "something else", revision: 5 };
  ed._pending = [{ seq: 1, rendered: null }];
  assert.equal(ed._fastPathMissed(other, 4), false);
  ed._pending = [];
  assert.equal(ed._fastPathMissed(other, 4), true);
  // Where the host's own html does not come back as the host's text, the
  // comparison means nothing and is not made (no re-render per keystroke).
  ed._renderDrift = true;
  assert.equal(ed._fastPathMissed(other, 4), false);
  ed.cleanup();
});

test("#23: a peer's earlier edit arriving after our own was acknowledged does not wipe ours", { skip: dom.skip }, () => {
  // We typed X; the room made it version 6 and told us so. A peer's Z, made
  // version 5 just before, is only now delivered: its text is the document
  // WITHOUT our X. That is not this editor being wrong.
  const ed = remote("<p>Hello world.X</p>");
  ed._collabRevision = 6;
  ed._pending = [];
  ed._applyRemoteOperation({
    content: "ZHello world.", html: "<p>ZHello world.</p>",
    rendered: { at: 0, remove: 0, insert: "Z" }, revision: 5, by: "B", seq: 1,
  });
  assert.equal(ed._visualEl.textContent, "ZHello world.X", "both edits are on the screen");
  assert.equal(ed._lastSentMarkdown, "ZHello world.X");

  // The check is only made against a version newer than any heard of.
  assert.equal(ed._newerThan({ revision: 5 }, 6), false);
  assert.equal(ed._newerThan({ revision: 6 }, 6), false);
  assert.equal(ed._newerThan({ revision: 7 }, 6), true);
  assert.equal(ed._newerThan({ revision: 1 }, null), true, "nothing heard yet");
  assert.equal(ed._newerThan({}, 3), false, "a payload that does not say");
  ed.cleanup();
});

test("#23: a key struck in the instant after a remote edit is not wiped by the next one", { skip: dom.skip }, () => {
  const ed = remote("<p>Hello world.</p>");
  ed._collabRevision = 4;
  ed._lastSentMarkdown = "Hello world.";
  // Still inside the previous remote edit's window, so the Q typed just
  // now has not been sent.
  ed._applyingRemote = true;
  ed._visualEl.firstChild.firstChild.nodeValue = "Hello world.Q";
  ed._applyRemoteOperation({
    content: "ZHello world.", html: "<p>ZHello world.</p>",
    rendered: { at: 0, remove: 0, insert: "Z" }, revision: 5, by: "B", seq: 1,
  });
  assert.equal(ed._visualEl.textContent, "ZHello world.Q", "the peer's Z is in, and our Q is still there");
  ed.cleanup();
});

test("#23: texts are compared without the whitespace html does not keep", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>x</p>");
  assert.equal(ed._sameText("a\n\nb", "a\n\n\nb "), true);
  assert.equal(ed._sameText("a b", "ab"), false);
  ed.cleanup();
});

// ── #23: a caret is not moved twice by one edit ─────────────────────────────

test("#23: a caret reported after an edit is left alone when that edit arrives", { skip: dom.skip }, () => {
  const ed = remote("<p>Hello world.</p>");
  // A typed "x" at 6 and reported the caret at 7 with that edit in it (their
  // third operation); the caret reached us before the operation did.
  ed._peerCursors = [
    { id: "A", offset: 7, anchor: 7, seq: 3, revision: 4 },
    { id: "C", offset: 9, anchor: 9, seq: 0, revision: 4 },
    { id: "old", offset: 9, anchor: 9 },
  ];
  ed._applyRemoteOperation({
    content: "Hello xworld.", html: "<p>Hello xworld.</p>",
    rendered: { at: 6, remove: 0, insert: "x" }, revision: 5, by: "A", seq: 3,
  });
  const at = Object.fromEntries(ed._peerCursors.map((c) => [c.id, c.offset]));
  assert.equal(at.A, 7, "the author's caret already stood after it");
  assert.equal(at.C, 10, "someone else's, measured before it, moves");
  assert.equal(at.old, 10, "and one that says nothing about itself moves as it always did");
  ed.cleanup();
});

test("#23: a caret the host reports late is brought up to date", { skip: dom.skip }, () => {
  const ed = remote("<p>Hello world.</p>");
  ed._peerCursors = [];
  ed._applyRemoteOperation({
    content: "Hello xworld.", html: "<p>Hello xworld.</p>",
    rendered: { at: 6, remove: 0, insert: "x" }, revision: 5, by: "A", seq: 3,
  });
  const out = ed._rebasePeerCursors([
    { id: "C", offset: 9, anchor: 9, revision: 4, seq: 0 },   // measured before the edit
    { id: "D", offset: 9, anchor: 9, revision: 5, seq: 0 },   // measured after it
    { id: "A", offset: 7, anchor: 7, revision: 4, seq: 3 },   // the author, after making it
    { id: "A2", offset: 9, anchor: 9 },                        // an older build: untouched
  ]);
  assert.deepEqual(out.map((c) => c.offset), [10, 9, 7, 9]);
  ed.cleanup();
});

test("#23: an edit waiting on its timer is sent before the caret that follows it", { skip: dom.skip }, () => {
  const ed = collab("<p>Hello world.</p>");
  ed._collabAwareness = true;
  ed._collabBaseline();
  ed._visualEl.firstChild.firstChild.nodeValue = "Hello world.X";
  ed._operationTimer = setTimeout(() => {}, 10000);
  caretIn(ed._visualEl.firstChild.firstChild, 13);
  ed._emitAwareness();
  assert.deepEqual(ed.sent.map((m) => m[0]), ["operation", "awareness"]);
  assert.equal(ed.sent[1][1].seq, 1, "and the caret says it includes that edit");
  assert.equal(ed._operationTimer, null);
  ed.cleanup();
});

// ── #27: a blurred person's caret, kept ─────────────────────────────────────

test("#27: an away caret is drawn faint, and dropped when its time runs out", { skip: dom.skip }, (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const ed = dom.editor("<p>Hello world.</p>");
  const layer = document.createElement("div");
  ed._peerCursorLayer = () => layer;
  ed._rectAtVisibleOffset = () => ({ left: 0, top: 0, height: 16 });
  ed._style = (el, styles) => Object.assign(el.style, styles);
  ed._renderPeerCursors([
    { id: "A", offset: 3, anchor: 3, focused: false, hide_in_ms: 500, color: "#f00" },
    { id: "B", offset: 5, anchor: 5, focused: true, color: "#00f" },
  ]);
  ed._armPeerCursorExpiry();
  const carets = layer.querySelectorAll(".leaf-peer-caret");
  assert.equal(carets.length, 2);
  assert.ok(carets[0].classList.contains("leaf-peer-caret-away"));
  assert.equal(carets[0].style.opacity, "0.4");
  assert.equal(carets[1].classList.contains("leaf-peer-caret-away"), false);
  t.mock.timers.tick(600);
  assert.deepEqual(ed._peerCursors.map((c) => c.id), ["B"], "the away one has gone");
  ed.cleanup();
});

// ── #29: an insert after a dialog goes where the caret was ──────────────────

test("#29: a caret held for a dialog survives the surface being re-rendered", { skip: dom.skip }, () => {
  const ed = remote("<h1>Heading</h1><p>first</p><p>sdafgh</p>");
  const text = ed._visualEl.lastChild.firstChild;
  const r = document.createRange();
  r.setStart(text, 3);
  r.collapse(true);
  const held = ed._holdCaret(r);

  // A peer types "xy" in the first paragraph; this editor takes the host's
  // html for it, which replaces every node the saved range pointed into.
  ed._canFastPath = () => false;
  ed._applyRemoteOperation({
    content: "# Heading\n\nfixyrst\n\nsdafgh", html: "<h1>Heading</h1><p>fixyrst</p><p>sdafgh</p>",
    rendered: { at: 10, remove: 0, insert: "xy" }, revision: 2,
  });
  assert.equal(text.isConnected, false, "the old nodes are gone");

  const back = ed._resolveHeldCaret(held);
  assert.ok(back, "the caret is found again");
  assert.equal(back.startContainer.nodeValue, "sdafgh");
  assert.equal(back.startOffset, 3, "at the same place in the text, moved along by the peer's edit");
  assert.equal((ed._heldCarets || []).length, 0, "and no longer held");
  ed.cleanup();
});

test("#29: while nothing re-rendered, the original range is used", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>one two</p>");
  const r = document.createRange();
  r.setStart(ed._visualEl.firstChild.firstChild, 4);
  r.collapse(true);
  const held = ed._holdCaret(r);
  const back = ed._resolveHeldCaret(held);
  assert.equal(back.startContainer, ed._visualEl.firstChild.firstChild);
  assert.equal(back.startOffset, 4);
  ed.cleanup();
});

test("#29: with no caret to return to, an image goes to the end, not the first character", { skip: dom.skip }, () => {
  const ed = dom.editor("<h1>Heading</h1><p>last</p>");
  ed._visualEl.focus = () => {};
  window.getSelection().removeAllRanges();
  let where = null;
  const had = document.execCommand;
  document.execCommand = () => { const g = window.getSelection().getRangeAt(0); where = [g.startContainer, g.startOffset]; return true; };
  ed._insertImageByUrl("https://example.com/a.png", "", null);
  document.execCommand = had;
  assert.equal(where[0], ed._visualEl.lastChild, "in the last block");
  assert.equal(where[1], ed._visualEl.lastChild.childNodes.length, "at its end");
  ed.cleanup();
});

// ── #28: the host edits a preserved tag with a form of its own ──────────────

function tags(html, spec) {
  const ed = dom.editor(html);
  ed.el.dataset.tagEdit = spec;
  ed.sent = [];
  ed.pushEventTo = (_el, name, payload) => ed.sent.push([name, payload]);
  ed._selectAtomicChip = function (c) { this._selectedAtomic = c; };
  return ed;
}
const chip = (tag, raw) =>
  `<p><span class="leaf-atomic leaf-atomic-block" contenteditable="false" data-leaf-tag="${tag}" data-leaf-raw="${raw.replace(/"/g, "&quot;")}">${tag}</span></p>`;
const VIDEO = '<Video url="https://a.example/v" />';

test("#28: which tags the host edits", { skip: dom.skip }, () => {
  const all = tags(chip("Video", VIDEO) + chip("Note", "<Note>n</Note>"), "*");
  const some = tags(chip("Video", VIDEO) + chip("Note", "<Note>n</Note>"), "video,image");
  const none = tags(chip("Video", VIDEO), "");
  const [v, n] = all._visualEl.querySelectorAll(".leaf-atomic");
  assert.equal(all._hostEditsTag(v), true);
  assert.equal(all._hostEditsTag(n), true);
  const [sv, sn] = some._visualEl.querySelectorAll(".leaf-atomic");
  assert.equal(some._hostEditsTag(sv), true, "names are matched without case");
  assert.equal(some._hostEditsTag(sn), false, "a tag not listed keeps Leaf's editor");
  assert.equal(none._hostEditsTag(none._visualEl.querySelector(".leaf-atomic")), false, "off by default");
  all._readonly = true;
  assert.equal(all._hostEditsTag(v), false, "nothing is edited in a read-only editor");
  all.cleanup(); some.cleanup(); none.cleanup();
});

test("#28: asking the host, and its replacement going in", { skip: dom.skip }, () => {
  const ed = tags("<p>before</p>" + chip("Video", VIDEO) + "<p>after</p>", "*");
  const block = ed._visualEl.querySelector(".leaf-atomic");
  const ref = ed._requestTagEdit(block);
  assert.deepEqual(ed.sent[0], ["tag_edit", { editor_id: "test-editor", ref, raw: VIDEO, tag: "Video" }]);

  ed.sent.length = 0;
  ed._answerTagEdit("replace_tag", ref, '<Video url="https://b.example/v" caption="New" />');
  const now = ed._visualEl.querySelector(".leaf-atomic");
  assert.equal(now.getAttribute("data-leaf-raw"), '<Video url="https://b.example/v" caption="New" />');
  assert.equal(block.isConnected, false, "the old block is gone");
  assert.deepEqual(ed.sent.map((m) => m[0]), ["render_preserved", "tag_replaced"], "the rich preview is asked for, and the host told");
  assert.equal(ed.sent[1][1].status, "applied");
  assert.ok(ed._currentMarkdown().includes('caption="New"'), "and it is in the document");

  ed._answerTagEdit("replace_tag", ref, VIDEO);
  assert.equal(ed.sent[ed.sent.length - 1][1].status, "unknown", "a ref answers once");
  ed.cleanup();
});

test("#28: a block edited or deleted meanwhile is a conflict, and nothing changes", { skip: dom.skip }, () => {
  const ed = tags(chip("Video", VIDEO), "*");
  const block = ed._visualEl.querySelector(".leaf-atomic");
  let ref = ed._requestTagEdit(block);
  block.setAttribute("data-leaf-raw", '<Video url="https://changed.example/" />');
  ed._answerTagEdit("replace_tag", ref, '<Video url="x" />');
  assert.equal(ed.sent[ed.sent.length - 1][1].status, "conflict");
  assert.equal(block.getAttribute("data-leaf-raw"), '<Video url="https://changed.example/" />');

  ref = ed._requestTagEdit(block);
  block.parentNode.remove();
  ed._answerTagEdit("replace_tag", ref, '<Video url="x" />');
  assert.equal(ed.sent[ed.sent.length - 1][1].status, "conflict", "deleted");
  ed.cleanup();
});

test("#28: a re-render in between (a peer's edit) is not a conflict", { skip: dom.skip }, () => {
  const ed = tags("<p>x</p>" + chip("Video", VIDEO) + chip("Video", VIDEO), "*");
  const second = ed._visualEl.querySelectorAll(".leaf-atomic")[1];
  const ref = ed._requestTagEdit(second);
  // The whole surface replaced by the same document, plus a peer's word.
  ed._visualEl.innerHTML = "<p>x peer</p>" + chip("Video", VIDEO) + chip("Video", VIDEO);
  ed._answerTagEdit("replace_tag", ref, '<Video url="https://new.example/" />');
  assert.equal(ed.sent[ed.sent.length - 1][1].status, "applied");
  const raws = [...ed._visualEl.querySelectorAll(".leaf-atomic")].map((c) => c.getAttribute("data-leaf-raw"));
  assert.deepEqual(raws, [VIDEO, '<Video url="https://new.example/" />'], "the second of the two identical blocks, as asked");
  ed.cleanup();
});

test("#28: of two identical blocks, the one asked about being deleted is a conflict", { skip: dom.skip }, () => {
  const ed = tags(chip("Video", VIDEO) + chip("Video", VIDEO), "*");
  const first = ed._visualEl.querySelectorAll(".leaf-atomic")[0];
  const ref = ed._requestTagEdit(first);
  // A peer deletes it; the surface is re-rendered with the survivor only.
  ed._visualEl.innerHTML = chip("Video", VIDEO);
  ed._answerTagEdit("replace_tag", ref, '<Video url="https://new.example/" />');
  assert.equal(ed.sent[ed.sent.length - 1][1].status, "conflict", "not applied to the other block");
  assert.equal(ed._visualEl.querySelector(".leaf-atomic").getAttribute("data-leaf-raw"), VIDEO);
  ed.cleanup();
});

test("#28: release forgets, and the source editor can be asked for after all", { skip: dom.skip }, () => {
  const ed = tags(chip("Video", VIDEO), "*");
  const block = ed._visualEl.querySelector(".leaf-atomic");
  let opened = null;
  ed._openAtomicEditor = (c) => { opened = c; };
  let ref = ed._requestTagEdit(block);
  ed.sent.length = 0;
  ed._answerTagEdit("release_tag", ref);
  assert.equal(ed.sent.length, 0, "nothing to report");
  assert.equal(ed._tagRefs[ref], undefined);
  ref = ed._requestTagEdit(block);
  ed._answerTagEdit("edit_tag_source", ref);
  assert.equal(opened, block);
  ed.cleanup();
});

test("#28: Enter on a selected block asks the host too; elsewhere it still opens a line", { skip: dom.skip }, () => {
  const ed = tags(chip("Video", VIDEO) + chip("Note", "<Note>n</Note>"), "video");
  const [video, note] = ed._visualEl.querySelectorAll(".leaf-atomic");
  ed._placeCaretIn = () => {};
  const enter = () => ({ key: "Enter", shiftKey: false, preventDefault() {} });
  ed._selectedAtomic = video;
  assert.equal(ed._atomicSelectionKeydown(enter()), true);
  assert.equal(ed.sent[0][0], "tag_edit");
  ed.sent.length = 0;
  ed._selectedAtomic = note;
  ed._atomicSelectionKeydown(enter());
  assert.equal(ed.sent.filter((m) => m[0] === "tag_edit").length, 0);
  assert.equal(note.parentNode.nextSibling.tagName, "P", "a new line after the block, as before");
  ed.cleanup();
});

test("#29: a picture the browser left between two blocks goes back into the line", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>sdafgh</p><h1>j</h1>");
  const root = ed._visualEl;
  const img = document.createElement("img");
  root.insertBefore(img, root.lastChild);
  // Where insertHTML leaves the caret: in the surface, after the picture.
  const r = document.createRange();
  r.setStart(root, 2);
  r.collapse(true);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);

  ed._homeBareImage();

  assert.equal(root.innerHTML, "<p>sdafgh<img></p><h1>j</h1>");
  const at = window.getSelection().getRangeAt(0);
  assert.equal(at.startContainer, root.firstChild, "the caret is after it, in the line");
  assert.equal(ed._currentMarkdown(), "sdafgh![]()\n\n# j", "a blank line before the heading, as the server reads it back");
  ed.cleanup();
});

test("#29: with no line before it, it gets a paragraph of its own; one already in a line is left alone", { skip: dom.skip }, () => {
  const ed = dom.editor("<ul><li>x</li></ul><p>next</p>");
  const root = ed._visualEl;
  const img = document.createElement("img");
  root.insertBefore(img, root.lastChild);
  const r = document.createRange();
  r.setStart(root, 2);
  r.collapse(true);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);
  ed._homeBareImage();
  assert.equal(root.innerHTML, "<ul><li>x</li></ul><p><img></p><p>next</p>");

  const inLine = dom.editor("<p>a<img>b</p>");
  const p = inLine._visualEl.firstChild;
  r.setStart(p, 2);
  r.collapse(true);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);
  inLine._homeBareImage();
  assert.equal(inLine._visualEl.innerHTML, "<p>a<img>b</p>");
  ed.cleanup(); inLine.cleanup();
});

test("#29: a held caret is moved by what changed on screen, not by the sender's account of it", { skip: dom.skip }, () => {
  const ed = remote("<p>first and</p><p> para</p><p>sdafgh</p>");
  const text = ed._visualEl.lastChild.firstChild;
  const r = document.createRange();
  r.setStart(text, 6);
  r.collapse(true);
  const held = ed._holdCaret(r);
  const before = held.offset;
  const textBefore = ed._visibleText(ed._visualEl);
  // The peer types "n" in front of " para". The sender's account of it is
  // deliberately wrong here (three characters): the held caret must go by
  // what this screen shows.
  ed._canFastPath = () => false;
  ed._applyRemoteOperation({
    content: "first and\n\nn para\n\nsdafgh", html: "<p>first and</p><p>n para</p><p>sdafgh</p>",
    rendered: { at: 10, remove: 0, insert: "nnn" }, revision: 2,
  });
  const grew = ed._visibleText(ed._visualEl).length - textBefore.length;
  assert.equal(held.offset - before, grew, "by as much as the text before it grew");
  const back = ed._resolveHeldCaret(held);
  assert.equal(back.startContainer.nodeValue, "sdafgh");
  assert.equal(back.startOffset, 6, "still at the end of its word");
  ed.cleanup();
});

test("#25: a popup hangs from the button that is on screen, not its hidden twin", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>x</p>");
  const hidden = document.createElement("button");
  const shown = document.createElement("button");
  hidden.setAttribute("data-toolbar-action", "emoji");
  shown.setAttribute("data-toolbar-action", "emoji");
  hidden.getBoundingClientRect = () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 });
  shown.getBoundingClientRect = () => ({ left: 300, top: 4, right: 332, bottom: 36, width: 32, height: 32 });
  ed.el.append(hidden, shown);
  assert.equal(ed._popupButton(['[data-toolbar-action="emoji"]']), shown);
  shown.remove();
  assert.equal(ed._popupButton(['[data-toolbar-action="emoji"]']), hidden, "with none on screen, the one there is");
  // …and then the popup goes under the toolbar's row rather than over its corner.
  const under = ed._popupAnchorRect(hidden, { left: 100, top: 0, bottom: 40, width: 800 });
  assert.equal(under.bottom, 40);
  assert.equal(under.left, 108);
  assert.equal(ed._popupButton(['[data-nothing]']), null);
  hidden.remove();
  ed.cleanup();
});

// ── #18: an empty line is part of the document ──────────────────────────────

const md = (html, mode = "visual") => { const ed = dom.editor(html, mode); const out = ed._currentMarkdown(); ed.cleanup(); return out; };

test("#18: each empty line is one more newline between two paragraphs", { skip: dom.skip }, () => {
  assert.equal(md("<p>A</p><p>B</p>"), "A\n\nB", "none: as ever");
  assert.equal(md("<p>A</p><p><br></p><p>B</p>"), "A\n\n\nB", "one");
  assert.equal(md("<p>A</p><p><br></p><p><br></p><p>B</p>"), "A\n\n\n\nB", "two");
  assert.equal(md("<p>A</p><p></p><p>\u200b</p><p> </p><p>B</p>"), "A\n\n\n\n\nB", "however the browser left them empty");
});

test("#18: empty lines below the last line are kept, above the first they are not", { skip: dom.skip }, () => {
  assert.equal(md("<p>A</p><p><br></p>"), "A\n\n\n", "one below");
  assert.equal(md("<p>A</p><p><br></p><p><br></p><p><br></p>"), "A\n\n\n\n\n", "three below");
  assert.equal(md("<p><br></p><p><br></p><p>A</p>"), "A", "above: dropped");
  assert.equal(md("<p><br></p>"), "", "an empty document is empty");
  assert.equal(md("<p><br></p><p><br></p>"), "");
});

test("#18: after any kind of block, and before any", { skip: dom.skip }, () => {
  assert.equal(md("<ul><li>a</li></ul><p><br></p><p>B</p>"), "- a\n\n\nB");
  assert.equal(md("<h2>T</h2><p><br></p><ul><li>a</li></ul>"), "## T\n\n\n- a");
  assert.equal(md("<pre><code>x</code></pre><p><br></p><p><br></p>").replace(/^```[\s\S]*```/, "CODE"), "CODE\n\n\n\n");
  assert.equal(md("<ul><li>a</li></ul><p><br></p><ul><li>b</li></ul>"), "- a\n\n\n- b", "two lists with a line between stay two");
});

test("#18: only an empty line of the document itself counts", { skip: dom.skip }, () => {
  // Inside a quote, an item or a cell an empty paragraph is that block's
  // own affair, written as it always was.
  const quote = md("<blockquote><p>q</p><p><br></p></blockquote><p>B</p>");
  assert.equal(quote.includes("\uE002"), false);
  assert.equal(/\n{3}/.test(quote), false, "no extra line from inside a quote");
  // A paragraph holding a picture or a component is not empty.
  assert.equal(md('<p>A</p><p><img src="x.png" alt=""></p><p>B</p>'), "A\n\n![](x.png)\n\nB");
  // The marker never reaches the markdown.
  for (const html of ["<p><br></p><p>A</p><p><br></p>", "<p>A</p><p><br></p><p>B</p>", "<blockquote><p><br></p></blockquote>"]) {
    assert.equal(md(html).includes("\uE002"), false, html);
  }
});

test("#18: a line open as source in hybrid mode counts the same", { skip: dom.skip }, () => {
  assert.equal(md('<p>A</p><p data-leaf-source=""><br></p><p>B</p>', "hybrid"), "A\n\n\nB");
});

// ── a caret on an empty line, and carets through a patch ────────────────────

function awareOn(html) {
  const ed = collab(html);
  ed._collabAwareness = true;
  ed._collabBaseline();
  return ed;
}

test("a caret moved onto an empty line is reported, with which line it is", { skip: dom.skip }, () => {
  const ed = awareOn("<p>Hello world.</p><p><br></p><p><br></p><p>Second.</p>");
  const kids = ed._visualEl.children;
  caretIn(kids[0].firstChild, 12);
  ed._emitAwareness();
  // Onto the first empty line: the same offset as the end of the text
  // above, which used to look like no move at all.
  caretIn(kids[1], 0);
  ed._emitAwareness();
  caretIn(kids[2], 0);
  ed._emitAwareness();
  caretIn(kids[3].firstChild, 0);
  ed._emitAwareness();
  const sent = ed.sent.filter((m) => m[0] === "awareness").map((m) => [m[1].offset, m[1].gap]);
  assert.deepEqual(sent, [[12, null], [12, 1], [12, 2], [13, null]]);
  ed.cleanup();
});

test("no gap for a selection, for text, or above the first line", { skip: dom.skip }, () => {
  const ed = awareOn("<p><br></p><p>A</p><p><br></p>");
  const kids = ed._visualEl.children;
  caretIn(kids[0], 0);
  assert.equal(ed._caretGap(), 0, "above the first line: only its author has it");
  caretIn(kids[1].firstChild, 1);
  assert.equal(ed._caretGap(), 0);
  caretIn(kids[2], 0);
  assert.equal(ed._caretGap(), 1);
  ed.cleanup();
});

test("a peer's caret on an empty line is drawn on that line", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>Hello world.</p><p><br></p><p><br></p><p>Second.</p>");
  const kids = ed._visualEl.children;
  kids[1].getBoundingClientRect = () => ({ left: 10, top: 40, height: 20, width: 300 });
  kids[2].getBoundingClientRect = () => ({ left: 10, top: 60, height: 20, width: 300 });
  assert.deepEqual(ed._rectInEmptyLine(12, 1), { left: 10, top: 40, height: 20, width: 0 });
  assert.deepEqual(ed._rectInEmptyLine(12, 2), { left: 10, top: 60, height: 20, width: 0 });
  assert.equal(ed._rectInEmptyLine(12, 3), null, "no third empty line here: drawn at the offset instead");
  ed.cleanup();
});

test("carets wiped by a patch are drawn again before anything is painted", { skip: dom.skip }, () => {
  const src = require("node:fs").readFileSync(require.resolve("../../priv/static/assets/leaf.js"), "utf8");
  const updated = src.slice(src.indexOf("    updated() {"), src.indexOf("    updated() {") + 1400);
  assert.ok(/!\(this\._peerLayer && this\._peerLayer\.isConnected\)\) \{\s+this\._renderPeerCursors\(this\._peerCursors\);/.test(updated));
});
