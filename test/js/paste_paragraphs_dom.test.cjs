"use strict";

// Plain text in paragraphs pastes as paragraphs.
//
// An essay copied as plain text — paragraphs with a blank line between them
// — went to the browser's own paste, which put it all in ONE <p> with its
// blank lines as <br><br>. Clicking anywhere in it opened the whole essay as
// source, and a double space between two words (shown collapsed when
// rendered, as written in source) rewrapped it every time. It now renders
// through the server like pasted markdown, its word gaps collapsed.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

function editor(rendered) {
  const e = dom.editor("<p><br></p>", "hybrid");
  e.pushed = [];
  e.pushEventTo = (_el, name, payload, reply) => { e.pushed.push([name, payload]); if (reply) reply({ html: rendered }); };
  e._normalizeRenderedHtml = () => {};
  e._ensureListItemPlaceholders = () => {};
  e._updateSourceBlock = () => {};
  e._clipboardImageFile = () => null;
  e._maybePasteTabular = () => false;
  dom.caretAtEndOf(e._visualEl.firstChild);
  return e;
}

function paste(e, text) {
  const inserted = [];
  const real = document.execCommand;
  const ev = new window.Event("paste", { bubbles: true, cancelable: true });
  ev.clipboardData = { getData: (t) => (t === "text/plain" ? text : ""), items: [], files: [] };
  document.execCommand = (cmd, _ui, value) => { inserted.push([cmd, value]); return true; };
  try { e._onPaste(ev); } finally { document.execCommand = real; }
  return { ev, inserted };
}

test("paragraphs separated by blank lines become separate paragraphs", { skip: dom.skip }, () => {
  const e = editor("<p>First one.</p><p>Second one.</p>");
  const { ev } = paste(e, " First one.\n\nSecond one. \n");

  assert.ok(ev.defaultPrevented, "not left to the browser's one-block paste");
  // A line's leading spaces go: four of them would make it code.
  assert.deepEqual(e.pushed[0], ["render_paste", { text: "First one.\n\nSecond one. \n" }]);
  assert.equal(e._visualEl.querySelectorAll("p").length, 2);
  e.cleanup();
});

test("double spaces between words are pasted as one", { skip: dom.skip }, () => {
  const e = editor("<p>a b</p><p>c d</p>");
  paste(e, "open stand  I was\n\npaired up  \twith");

  assert.deepEqual(e.pushed[0], ["render_paste", { text: "open stand I was\n\npaired up with" }]);
  e.cleanup();
});

test("code, inline code and line indents keep their spaces", { skip: dom.skip }, () => {
  const e = editor("<p>x</p>");
  const text = "Intro  text\n\n```\na  =  1\n```\n\n    b  =  2\n\nuse `x  y` here\n  - nested  item";
  paste(e, text);

  assert.equal(
    e.pushed[0][1].text,
    "Intro text\n\n```\na  =  1\n```\n\n    b  =  2\n\nuse `x  y` here\n  - nested item"
  );
  e.cleanup();
});

test("text without a blank line still takes the browser's paste", { skip: dom.skip }, () => {
  const e = editor("<p>x</p>");
  const { ev } = paste(e, "one line\nanother line");

  assert.ok(!ev.defaultPrevented);
  assert.equal(e.pushed.length, 0);
  e.cleanup();
});

// Found in the release review.

test("prose is pasted as text: tags and stars are escaped, not rendered", { skip: dom.skip }, () => {
  const e = editor("<p>x</p>");
  paste(e, "Hello <world> and *star*\n\nSecond 2*3*4 | a | b\n\n    four spaces");
  assert.equal(
    e.pushed[0][1].text,
    "Hello \\<world> and \\*star\\*\n\nSecond 2\\*3\\*4 \\| a \\| b\n\nfour spaces"
  );
  e.cleanup();
});

test("markdown blocks are still pasted as markdown", { skip: dom.skip }, () => {
  const e = editor("<ul><li>a</li><li>b</li></ul>");
  paste(e, "- *a*\n- b");
  assert.equal(e.pushed[0][1].text, "- *a*\n- b");
  e.cleanup();
});

test("paragraphs pasted into a table cell do not split the table", { skip: dom.skip }, () => {
  const e = editor("<p>x</p>");
  e._visualEl.innerHTML = "<table><thead><tr><th>h</th></tr></thead><tbody><tr><td>abcd</td></tr></tbody></table>";
  dom.caretAtEndOf(e._visualEl.querySelector("td"));
  const { ev } = paste(e, "one\n\ntwo");
  assert.equal(e.pushed.length, 0, "not rendered as blocks");
  assert.ok(!ev.defaultPrevented, "left to the browser's paste, as in 0.14.2");
  assert.equal(e._visualEl.querySelectorAll("table").length, 1);
  e.cleanup();
});
