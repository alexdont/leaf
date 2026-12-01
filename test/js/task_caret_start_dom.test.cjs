"use strict";

// Hybrid: a caret at the very start of a task item's text stays there when
// the item opens as source. It landed one letter in ("T|ick"): the caret,
// moved out of the hidden `- [ ] ` marker into the text after it, was given
// the offset meant for the zero-width placeholder that is put there when the
// item has no text.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

function openAt(html, offset) {
  const ed = dom.editor(html, "hybrid");
  ed._refreshSourceBlock = Object.getPrototypeOf(ed)._refreshSourceBlock;
  const li = ed._visualEl.querySelector("li");
  const text = li.lastChild;
  const r = document.createRange();
  r.setStart(text, Math.min(offset, text.nodeValue.length));
  r.collapse(true);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);
  ed._sourceBlock = ed._enterSourceMode(li);
  ed._refreshSourceBlock();
  const sel = window.getSelection();
  return { ed, node: sel.anchorNode, offset: sel.anchorOffset };
}

const TASK = '<ul><li class="leaf-task" data-checked="false"><span class="leaf-task-box" contenteditable="false"></span>Tick this</li></ul>';

test("the caret at the start of a task item's text stays before its first letter", { skip: dom.skip }, () => {
  const t = openAt(TASK, 0);
  assert.equal(t.node.nodeValue, "Tick this");
  assert.equal(t.offset, 0);
  assert.equal(t.ed._sourceBlock.classList.contains("leaf-marker-active"), false, "the checkbox still shows");
  t.ed.cleanup();
});

test("further in, it stays where it was", { skip: dom.skip }, () => {
  const t = openAt(TASK, 2);
  assert.equal(t.node.nodeValue, "Tick this");
  assert.equal(t.offset, 2);
  t.ed.cleanup();
});
