"use strict";

// Clear formatting (the Tx button) over a selection.
//
// In hybrid mode the line the caret is on holds its formats as markdown
// markers typed into its text, so the browser's `removeFormat` took off the
// <strong> around them and the rebuild read the markers straight back: the
// button did nothing. And the browser leaves some formats on anywhere:
// strikethrough as <del>, highlight, keyboard, inline code, spoilers.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

test("markers come off the selected text of a markdown line", { skip: dom.skip }, () => {
  const e = dom.editor("<p>x</p>", "hybrid");
  const text = "plain **bold** and *italic* and ~~gone~~ and <u>under</u> end";
  const r = e._clearMarkersInSource(text, 0, text.length);
  assert.equal(r.body, "plain bold and italic and gone and under end");
  assert.equal(r.s, 0);
  assert.equal(r.e, r.body.length);
  e.cleanup();
});

test("a run going past the selection keeps its markers on the rest", { skip: dom.skip }, () => {
  const e = dom.editor("<p>x</p>", "hybrid");
  const text = "keep **very bold text** end";
  const s = text.indexOf("very");
  const r = e._clearMarkersInSource(text, s, s + 4);
  assert.equal(r.body, "keep very **bold text** end");
  assert.equal(r.body.slice(r.s, r.e), "very");
  e.cleanup();
});

test("nested runs all come off, links stay", { skip: dom.skip }, () => {
  const e = dom.editor("<p>x</p>", "hybrid");
  const text = "**~~both~~** and [a link](https://example.com) and `code`";
  const r = e._clearMarkersInSource(text, 0, text.length);
  assert.equal(r.body, "both and [a link](https://example.com) and code");
  e.cleanup();
});

test("nothing formatted in the selection: nothing changes", { skip: dom.skip }, () => {
  const e = dom.editor("<p>x</p>", "hybrid");
  const r = e._clearMarkersInSource("plain **bold**", 0, 5);
  assert.equal(r.changed, false);
  assert.equal(r.body, "plain **bold**");
  e.cleanup();
});

test("formats the browser leaves on are unwrapped, split at the selection", { skip: dom.skip }, () => {
  const e = dom.editor("<p>a <del>gone</del> <mark>lit</mark> <kbd>K</kbd> <code>c</code> <span class=\"leaf-spoiler\">s</span> z <del>keepme</del></p>", "visual");
  const p = e._visualEl.firstChild;
  const last = p.querySelectorAll("del")[1].firstChild;
  const range = document.createRange();
  range.setStart(p, 0);
  range.setEnd(last, 4); // "keep" of "keepme"
  e._unwrapLeftoverFormats(range);
  assert.equal(p.innerHTML, "a gone lit K c s z keep<del>me</del>");
  e.cleanup();
});

test("code inside a code block is the block's own and stays", { skip: dom.skip }, () => {
  const e = dom.editor("<pre><code>x = 1</code></pre>", "visual");
  const range = document.createRange();
  range.selectNodeContents(e._visualEl);
  e._unwrapLeftoverFormats(range);
  assert.equal(e._visualEl.innerHTML, "<pre><code>x = 1</code></pre>");
  e.cleanup();
});
