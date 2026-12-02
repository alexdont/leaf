"use strict";

// A paste from a web page must not bring the page's source formatting in.
//
// A site's markup is indented and wrapped: `<p>\n      Text…\n    </p>`. A
// browser shows none of that whitespace, but the clipboard carries it, and
// the block the caret is in shows its text as written (pre-wrap). So three
// paragraphs copied from a news article (Firefox, macOS) pasted with an
// empty line and an indent in front of each one. The paste is collapsed the
// way the page it came from was shown.

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

function paste(e, data) {
  const inserted = [];
  document.execCommand = (cmd, _ui, value) => {
    inserted.push(value === undefined ? [cmd] : [cmd, value]);
    return true;
  };
  e._onPaste({
    type: "paste",
    clipboardData: { items: [], files: [], getData: (kind) => data[kind] || "" },
    preventDefault() {},
  });
  return inserted;
}

const ARTICLE =
  '<p class="paragraph" data-uri="x">\n            First one, with <a href="https://example.com/a">a link</a>, and more.\n    </p>\n\n' +
  '    <p class="paragraph" data-uri="y">\n            Second\n            one.\n    </p>';

test("indented paragraphs from a web page paste as their text only", { skip: dom.skip }, () => {
  const e = dom.editor("<p><br></p>", "hybrid");
  const inserted = paste(e, { "text/html": ARTICLE, "text/plain": "First one\n\nSecond one." });

  assert.deepEqual(inserted, [
    ["insertHTML", 'First one, with <a href="https://example.com/a">a link</a>, and more.'],
    ["insertParagraph"],
    ["insertHTML", "Second one."],
  ]);

  e.cleanup();
});

test("spaces between words and around inline formatting are kept, once", { skip: dom.skip }, () => {
  const e = dom.editor("<p><br></p>", "hybrid");
  const inserted = paste(e, {
    "text/html": "<p>one  <b>two</b>\n<i> three</i> <br>\n  four</p>",
    "text/plain": "one two three\nfour",
  });

  assert.deepEqual(inserted, [["insertHTML", "one <b>two</b> <i>three</i><br>four"]]);

  e.cleanup();
});

test("the spaces at the edges of a copied piece of a line stay", { skip: dom.skip }, () => {
  const e = dom.editor("<p>x</p>", "hybrid");
  const inserted = paste(e, { "text/html": " <b>word</b> and ", "text/plain": " word and " });

  assert.deepEqual(inserted, [["insertHTML", " <b>word</b> and "]]);

  e.cleanup();
});

test("code blocks, and text styled to keep its whitespace, are not touched", { skip: dom.skip }, () => {
  const e = dom.editor("<p><br></p>", "hybrid");
  const inserted = paste(e, {
    "text/html":
      '<p>\n  intro\n</p>\n<pre>a\n    b</pre>\n<p><span style="white-space: pre-wrap">two  spaces</span></p>',
    "text/plain": "intro\na\n    b\ntwo  spaces",
  });

  assert.deepEqual(inserted, [
    ["insertHTML", "<p>intro</p><pre>a\n    b</pre><p>two  spaces</p>"],
  ]);

  e.cleanup();
});

// The same paste showed two more things, both from the paragraph breaks the
// lines are put in with. A break made at the end of bold text carries the
// bold over (`<p><b><br></b></p>`), so every line after a bold one came out
// bold; and a break made in the block that shows its source copies that mark
// onto each new paragraph.
test("an empty copy of the line above's formatting is dropped from the new line", { skip: dom.skip }, () => {
  const e = dom.editor("<p>one <b>bold</b></p><p><b><br></b></p>", "visual");
  const b = e._visualEl.querySelectorAll("p")[1].firstChild;
  const range = document.createRange();
  range.setStart(b, 0);
  range.collapse(true);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(range);

  e._dropEmptyInlineAtCaret();

  assert.equal(e._visualEl.innerHTML, "<p>one <b>bold</b></p><p><br></p>");
  const sel = window.getSelection();
  assert.equal(sel.anchorNode, e._visualEl.querySelectorAll("p")[1]);
  assert.equal(sel.anchorOffset, 0);

  e.cleanup();
});

test("formatting that still holds text is left alone", { skip: dom.skip }, () => {
  const e = dom.editor("<p>a</p><p><b>tail</b></p>", "visual");
  const text = e._visualEl.querySelectorAll("p")[1].firstChild.firstChild;
  const range = document.createRange();
  range.setStart(text, 0);
  range.collapse(true);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(range);

  e._dropEmptyInlineAtCaret();

  assert.equal(e._visualEl.innerHTML, "<p>a</p><p><b>tail</b></p>");
  e.cleanup();
});

test("the caret steps out past the end of the formatting it is in", { skip: dom.skip }, () => {
  const e = dom.editor("<p>one <b>bold</b></p>", "visual");
  const text = e._visualEl.querySelector("b").firstChild;
  const range = document.createRange();
  range.setStart(text, 4);
  range.collapse(true);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(range);

  e._caretOutOfInlineEnd();

  const sel = window.getSelection();
  assert.equal(sel.anchorNode, e._visualEl.querySelector("p"));
  assert.equal(sel.anchorOffset, 2);

  e.cleanup();
});

// Google Docs carries bold in styles, and wraps the whole copy in a
// `<b style="font-weight:normal">`. With the styles simply stripped the bold
// was lost and the wrapper turned into a real <b> around the paragraphs.
test("formatting carried in styles is kept, and a not-bold <b> wrapper is dropped", { skip: dom.skip }, () => {
  const e = dom.editor("<p><br></p>", "hybrid");
  const inserted = paste(e, {
    "text/html":
      '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1">' +
      '<p dir="ltr" style="margin:0"><span style="font-weight:400;white-space:pre-wrap;">Plain  two </span>' +
      '<span style="font-weight:700;white-space:pre-wrap;">bold</span>' +
      '<span style="font-style:italic;text-decoration:line-through;"> both</span></p>' +
      '<p dir="ltr"><span style="white-space:pre-wrap;">Second</span></p></b>',
    "text/plain": "Plain  two bold both\nSecond",
  });

  assert.deepEqual(inserted, [
    ["insertHTML", "Plain  two <b>bold</b><del><i> both</i></del>"],
    ["insertParagraph"],
    ["insertHTML", "Second"],
  ]);

  e.cleanup();
});
