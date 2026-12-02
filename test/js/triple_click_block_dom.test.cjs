"use strict";

// A triple click selects the whole paragraph, whatever the browser does by
// itself. Firefox selects one LINE where line breaks are kept as written
// (the block that shows its source), so a paragraph with a soft break lost
// the rest, and a triple click on an empty line of it selected nothing.

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

function selected() {
  return window.getSelection().toString();
}

test("the paragraph's whole text is selected, across its line breaks", { skip: dom.skip }, () => {
  const e = dom.editor('<p>before</p><p data-leaf-source="p">\nline one\nline <b>two</b></p><p>after</p>', "hybrid");
  const p = e._visualEl.querySelectorAll("p")[1];

  assert.equal(e._selectClickedBlock(p.querySelector("b").firstChild), true);
  assert.equal(selected(), "\nline one\nline two");

  const range = window.getSelection().getRangeAt(0);
  assert.equal(range.startContainer, p);
  assert.equal(range.endContainer, p);

  e.cleanup();
});

test("a list item is selected without the list nested in it", { skip: dom.skip }, () => {
  const e = dom.editor("<ul><li>outer<ul><li>inner</li></ul></li></ul>", "visual");
  const outer = e._visualEl.querySelector("li");

  assert.equal(e._selectClickedBlock(outer.firstChild), true);
  assert.equal(selected(), "outer");

  assert.equal(e._selectClickedBlock(outer.querySelector("li").firstChild), true);
  assert.equal(selected(), "inner");

  e.cleanup();
});

test("a table cell is selected, not its row", { skip: dom.skip }, () => {
  const e = dom.editor("<table><tbody><tr><td>one</td><td>two</td></tr></tbody></table>", "visual");
  assert.equal(e._selectClickedBlock(e._visualEl.querySelectorAll("td")[1].firstChild), true);
  assert.equal(selected(), "two");
  e.cleanup();
});

test("code blocks, empty lines and the editor's own padding are left to the browser", { skip: dom.skip }, () => {
  const e = dom.editor("<pre><code>a\nb</code></pre><p><br></p>", "visual");
  assert.equal(e._selectClickedBlock(e._visualEl.querySelector("code").firstChild), false);
  assert.equal(e._selectClickedBlock(e._visualEl.querySelector("p")), false);
  assert.equal(e._selectClickedBlock(e._visualEl), false);
  e.cleanup();
});

// One click more selects everything, and what is typed, deleted or pasted
// over everything replaces it. Chrome's own select-all stops inside the
// first and last text nodes, which the "covers everything" check missed; and
// typing over everything left the task boxes and quotes behind as shells.
// The harness stubs the check out for the tests it is not the subject of.
function editorWithRealCheck(html) {
  const e = dom.editor(html, "visual");
  delete e._selectionCoversAllContent;
  return e;
}

function select(startNode, startOffset, endNode, endOffset) {
  const range = document.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, endOffset);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(range);
}

const DOC =
  '<h1>Title</h1><ul><li class="leaf-task" data-checked="false">' +
  '<span class="leaf-task-box" contenteditable="false"></span>task</li></ul>' +
  "<blockquote><p>quote</p></blockquote>";

test("a selection from the first character to the last covers everything", { skip: dom.skip }, () => {
  const e = editorWithRealCheck(DOC);
  const first = e._visualEl.querySelector("h1").firstChild;
  const last = e._visualEl.querySelector("blockquote p").firstChild;

  select(first, 0, last, 5);
  assert.equal(e._selectionCoversAllContent(), true);

  select(first, 1, last, 5);
  assert.equal(e._selectionCoversAllContent(), false);

  select(first, 0, last, 4);
  assert.equal(e._selectionCoversAllContent(), false);

  e.cleanup();
});

test("a block, a picture or an empty line outside the selection is not covered", { skip: dom.skip }, () => {
  const e = editorWithRealCheck('<p><img src="https://x/a.png"></p><p>text</p><p><br></p>');
  const text = e._visualEl.querySelectorAll("p")[1].firstChild;

  select(text, 0, text, 4);
  assert.equal(e._selectionCoversAllContent(), false);

  e.cleanup();
});

test("the fourth click's selection is everything", { skip: dom.skip }, () => {
  const e = editorWithRealCheck(DOC);
  e._selectWholeDocument();
  assert.equal(e._selectionCoversAllContent(), true);
  e.cleanup();
});

test("replacing everything leaves one paragraph with the caret at its end", { skip: dom.skip }, () => {
  const e = editorWithRealCheck(DOC);
  e._selectWholeDocument();
  e._replaceAllContent("X");

  assert.equal(e._visualEl.innerHTML, "<p>X</p>");
  const sel = window.getSelection();
  assert.equal(sel.anchorNode, e._visualEl.firstChild.firstChild);
  assert.equal(sel.anchorOffset, 1);

  e._replaceAllContent("");
  assert.equal(e._visualEl.innerHTML, "<p><br></p>");

  e.cleanup();
});
