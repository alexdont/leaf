"use strict";

// An unclosed `**` is not syntax, and stays as typed.
//
// Type `**test` in hybrid mode and move to another line: the bold was never
// closed, so the line is those characters. It was written back as
// `\*\*test`, which is the same text to a reader of the markdown but not to
// the writer: the backslashes showed when the caret came back, and the `**`
// typed at the end later closed nothing. Emphasis takes two runs of
// asterisks, so a block with only one is left alone.

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

function markdownOf(html) {
  const e = dom.editor(html, "visual");
  const md = e._currentMarkdown();
  e.cleanup();
  return md;
}

test("a lone run of asterisks is written as typed", { skip: dom.skip }, () => {
  assert.equal(markdownOf("<p>**test</p>"), "**test");
  assert.equal(markdownOf("<p>test**</p>"), "test**");
  assert.equal(markdownOf("<p>2 * 3</p>"), "2 * 3");
  assert.equal(markdownOf("<p>one</p><p>**two</p><p>three**</p>"), "one\n\n**two\n\nthree**");
});

test("two runs could pair up, so they are escaped", { skip: dom.skip }, () => {
  assert.equal(markdownOf("<p>**test**</p>"), "\\*\\*test\\*\\*");
  assert.equal(markdownOf("<p>price *is* 5</p>"), "price \\*is\\* 5");
  assert.equal(markdownOf("<p>**a<br>b**</p>"), "\\*\\*a\nb\\*\\*");
});

test("next to real emphasis it is escaped", { skip: dom.skip }, () => {
  assert.equal(markdownOf("<p><strong>bold x** more</strong></p>"), "**bold x\\*\\* more**");
  assert.equal(markdownOf("<p>**x and <em>it</em></p>"), "\\*\\*x and *it*");
});

test("where it would start a list item or stand as a rule it is escaped", { skip: dom.skip }, () => {
  assert.equal(markdownOf("<p>* item</p>"), "\\* item");
  assert.equal(markdownOf("<p>***</p>"), "\\*\\*\\*");
  assert.equal(markdownOf("<p>*</p>"), "\\*");
});

test("the line's source, when the caret comes back to it, has no backslashes either", { skip: dom.skip }, () => {
  const e = dom.editor("<p>**test</p>", "hybrid");
  const p = e._visualEl.querySelector("p");
  assert.equal(e._serializeBlockInline(p, null, 0).source, "**test");
  e.cleanup();
});
