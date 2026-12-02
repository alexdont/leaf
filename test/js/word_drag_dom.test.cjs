"use strict";

// A double click off the text (the empty space after a paragraph's last
// line) selects the nearest word, and dragging on selects word by word.
// Firefox selected the whole paragraph there, and the drag then moved in
// whole paragraphs.

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

test("the word at a position: inside it, at its edges, or the one before", { skip: dom.skip }, () => {
  const e = dom.editor("<p>one two, “three” with him.</p>", "visual");
  const text = e._visualEl.querySelector("p").firstChild;
  const word = (offset, touching) => {
    const w = e._wordAt(text, offset, touching);
    return w && text.nodeValue.slice(w.start, w.end);
  };

  assert.equal(word(1), "one");
  assert.equal(word(3), "one");
  assert.equal(word(4), "two");
  // After the full stop, at the paragraph's end: the last word.
  assert.equal(word(text.nodeValue.length), "him");
  // Between a comma and an opening quote: the word before.
  assert.equal(word(9), "two");

  assert.equal(word(9, true), null);
  assert.equal(word(7, true), "two");

  e.cleanup();
});

test("text with no word in it has none", { skip: dom.skip }, () => {
  const e = dom.editor("<p> … </p>", "visual");
  assert.equal(e._wordAt(e._visualEl.querySelector("p").firstChild, 1), null);
  assert.equal(e._wordAt(e._visualEl.querySelector("p"), 0), null);
  e.cleanup();
});

test("the drag selects whole words, in either direction, across paragraphs", { skip: dom.skip }, () => {
  const e = dom.editor("<p>alpha beta gamma</p><p>delta epsilon zeta</p>", "visual");
  const first = e._visualEl.querySelectorAll("p")[0].firstChild;
  const second = e._visualEl.querySelectorAll("p")[1].firstChild;
  const anchor = e._wordAt(second, 8); // "epsilon"
  let point = null;
  e._caretFromPoint = () => point;
  const selected = () => window.getSelection().toString();

  // Up, into the middle of "beta".
  point = { node: first, offset: 8 };
  e._extendWordDrag(anchor, 0, 0);
  assert.equal(selected(), "beta gammadelta epsilon");
  assert.equal(window.getSelection().anchorOffset, 13);

  // Back down past the anchor, into "zeta".
  point = { node: second, offset: 16 };
  e._extendWordDrag(anchor, 0, 0);
  assert.equal(selected(), "epsilon zeta");

  // Inside the anchor word itself: the word stays whole.
  point = { node: second, offset: 9 };
  e._extendWordDrag(anchor, 0, 0);
  assert.equal(selected(), "epsilon");

  e.cleanup();
});

test("a double click after the paragraph's full stop takes the full stop with the word", { skip: dom.skip }, () => {
  const e = dom.editor("<p>first line</p><p>talk with him. </p>", "visual");
  const first = e._visualEl.querySelectorAll("p")[0].firstChild;
  const text = e._visualEl.querySelectorAll("p")[1].firstChild;
  let point = { node: text, offset: text.nodeValue.length };
  e._caretFromPoint = () => point;
  e._pointIsOnText = () => false;

  assert.equal(e._startWordDrag(0, 0), true);
  assert.equal(window.getSelection().toString(), "him.");

  point = { node: first, offset: 7 };
  document.dispatchEvent(new window.MouseEvent("mousemove", { clientX: 0, clientY: 0 }));
  assert.equal(window.getSelection().toString(), "linetalk with him.");

  document.dispatchEvent(new window.MouseEvent("mouseup"));
  e.cleanup();
});
