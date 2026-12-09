"use strict";

// A list button over several items in hybrid mode.
//
// Items two and three of a numbered list selected, Bullet list pressed: in
// hybrid the item holding the selection's start is open as source, and the
// list buttons render it first. That carried the caret alone across the
// rebuild, so the command turned just item two into a bullet. Afterwards the
// caret captured for the "put it back" step was again the caret alone, and
// the selection collapsed. Both now keep the whole selection.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

function setup() {
  const e = dom.editor("<ol><li>one</li><li>two</li><li>three</li><li>four</li></ol>", "hybrid");
  const lis = e._visualEl.querySelectorAll("li");
  dom.caretAtEndOf(lis[1]);
  const src = (e._sourceBlock = e._enterSourceMode(lis[1]));
  const text = [...src.childNodes].reverse().find((n) => n.nodeType === 3 && /two/.test(n.nodeValue));
  const end = e._visualEl.querySelectorAll("li")[2].firstChild;
  const r = document.createRange();
  r.setStart(text, text.nodeValue.indexOf("two"));
  r.setEnd(end, end.nodeValue.length);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  return e;
}

test("rendering the open item keeps a selection that reaches the next one", { skip: dom.skip }, () => {
  const e = setup();
  assert.ok(e._sourceBlock, "item two is open as source");
  e._caretSurfaceLive = true;
  e._renderSourceBlockKeepingSelection();
  const r = window.getSelection().getRangeAt(0);
  const lis = e._visualEl.querySelectorAll("li");
  assert.ok(lis[1].contains(r.startContainer), "starts in item two");
  assert.ok(lis[2].contains(r.endContainer), "ends in item three");
  assert.equal(r.toString(), "twothree", "all of both items");
  e.cleanup();
});

test("no caret is put back over a selection leaving the open item", { skip: dom.skip }, () => {
  const e = setup();
  assert.equal(e._captureBlockCaret(), null);
  e.cleanup();
});
