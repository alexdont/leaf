"use strict";

// A toolbar button pressed after the focus went elsewhere (a click on the
// page, or into another editor on the same page) formats what the editor had
// selected when it lost focus. It used to act at the very start of the
// document: focusing the surface again puts the caret there, so Italic on a
// selected word wrote a stray `**` before the first line.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

// An editor over `html` with its blur bookkeeping wired, and something
// outside it to take the focus and the selection.
function setup(html) {
  const ed = dom.editor(html, "visual");
  ed._listenDocument = () => {};
  ed._setupModeCaret();
  const outside = document.createElement("p");
  outside.textContent = "elsewhere on the page";
  document.body.appendChild(outside);
  const cleanup = ed.cleanup;
  ed.cleanup = () => {
    outside.remove();
    cleanup();
  };
  return { ed, outside };
}

function select(node, from, to) {
  const r = document.createRange();
  r.setStart(node, from);
  r.setEnd(node, to);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
}

// Runs `action` the way a browser would: focusing the surface puts the caret
// at its start, and the format command acts on the selection it finds. What
// the command saw is returned.
function press(ed, action) {
  const seen = [];
  const real = document.execCommand;
  ed._visualEl.focus = () => {
    const sel = window.getSelection();
    if (sel.rangeCount && ed._visualEl.contains(sel.anchorNode)) return;
    const r = document.createRange();
    r.setStart(ed._visualEl.querySelector("p").firstChild, 0);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
  };
  document.execCommand = (cmd) => {
    const sel = window.getSelection();
    seen.push({ cmd, text: sel.toString(), offset: sel.anchorOffset, inside: ed._visualEl.contains(sel.anchorNode) });
    return true;
  };
  try { ed._execToolbarAction(action); } finally { document.execCommand = real; }
  return seen;
}

// The editor loses focus: its focusout runs while the selection is still in
// it, then the selection moves to what took the focus.
function blurTo(ed, outside) {
  ed._visualEl.dispatchEvent(new window.FocusEvent("focusout", { bubbles: true }));
  select(outside.firstChild, 0, 4);
}

test("a format button after a blur acts on the word that was selected", { skip: dom.skip }, () => {
  for (const kind of ["bold", "italic"]) {
    const { ed, outside } = setup("<p>Hello world</p>");
    const text = ed._visualEl.querySelector("p").firstChild;
    select(text, 6, 11);
    blurTo(ed, outside);

    const seen = press(ed, kind);

    assert.deepEqual(
      seen.map((c) => [c.cmd, c.text, c.inside]),
      [[kind, "world", true]],
      kind + ": the command acts on the word that was selected"
    );
    ed.cleanup();
  }
});

test("when the selected nodes were replaced meanwhile, the same place is found by its offsets", { skip: dom.skip }, () => {
  const { ed, outside } = setup("<p>Hello world</p>");
  select(ed._visualEl.querySelector("p").firstChild, 6, 11);
  blurTo(ed, outside);
  // A re-render while the editor was blurred (Hybrid redraws the line it
  // leaves, a peer's edit in live editing): same text, new nodes.
  ed._visualEl.innerHTML = "<p>Hello world</p>";

  ed._restoreBlurredSelection();

  const sel = window.getSelection();
  assert.equal(sel.toString(), "world");
  assert.equal(ed._visualEl.contains(sel.anchorNode), true);
  ed.cleanup();
});

test("a caret after a blur stays where it was, not at the start", { skip: dom.skip }, () => {
  const { ed, outside } = setup("<p>Hello world</p>");
  const text = ed._visualEl.querySelector("p").firstChild;
  select(text, 6, 6);
  blurTo(ed, outside);

  const seen = press(ed, "bold");

  assert.deepEqual(seen.map((c) => [c.cmd, c.offset, c.inside]), [["bold", 6, true]]);
  ed.cleanup();
});

test("a selection already in the editor is left alone", { skip: dom.skip }, () => {
  const { ed, outside } = setup("<p>Hello world</p>");
  const text = ed._visualEl.querySelector("p").firstChild;
  select(text, 6, 11);
  blurTo(ed, outside);
  // Back in the editor, a different word selected now.
  select(ed._visualEl.querySelector("p").firstChild, 0, 5);

  const seen = press(ed, "bold");

  assert.deepEqual(seen.map((c) => [c.cmd, c.text]), [["bold", "Hello"]]);
  ed.cleanup();
});

test("two editors on one page: each button restores its own editor's selection", { skip: dom.skip }, () => {
  const a = setup("<p>Alpha text</p>");
  const b = setup("<p>Bravo words</p>");
  const aText = a.ed._visualEl.querySelector("p").firstChild;
  const bText = b.ed._visualEl.querySelector("p").firstChild;

  // A word selected in each editor in turn, the focus going on each time.
  select(aText, 0, 5);
  blurTo(a.ed, a.outside);
  select(bText, 6, 11);
  blurTo(b.ed, b.outside);

  const inB = press(b.ed, "bold");
  assert.deepEqual(inB.map((c) => [c.cmd, c.text, c.inside]), [["bold", "words", true]]);

  blurTo(b.ed, b.outside);
  const inA = press(a.ed, "italic");
  assert.deepEqual(inA.map((c) => [c.cmd, c.text, c.inside]), [["italic", "Alpha", true]]);

  a.ed.cleanup();
  b.ed.cleanup();
});
