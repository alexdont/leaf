"use strict";

// `**this is a *test* of a sentence**` is bold with an italic word in it.
// The hybrid matcher did not allow a `*` inside bold, so the inner `*test*`
// matched alone and the outer `**` stayed as text: putting the caret in such
// a line and leaving it turned the bold into `\*\*…\*\*`.

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

function scan(e, text) {
  return e._scanInlineMatches(text).map((m) => [m.pattern.tag || m.pattern.type, text.slice(m.start, m.end)]);
}

test("bold may hold italic, and italic may hold bold", { skip: dom.skip }, () => {
  const e = dom.editor("<p>x</p>", "hybrid");

  assert.deepEqual(scan(e, "**this is a *test* of a sentence**"), [
    ["strong", "**this is a *test* of a sentence**"],
  ]);
  assert.deepEqual(scan(e, "this is a *test* of a sentence"), [["em", "*test*"]]);

  assert.deepEqual(scan(e, "*this is a **test** of a sentence*"), [
    ["em", "*this is a **test** of a sentence*"],
  ]);

  e.cleanup();
});

test("separate runs on one line stay separate", { skip: dom.skip }, () => {
  const e = dom.editor("<p>x</p>", "hybrid");

  assert.deepEqual(scan(e, "**a** and *b* and **c**"), [
    ["strong", "**a**"],
    ["em", "*b*"],
    ["strong", "**c**"],
  ]);
  assert.deepEqual(scan(e, "*a* then **b** then *c*"), [
    ["em", "*a*"],
    ["strong", "**b**"],
    ["em", "*c*"],
  ]);
  assert.deepEqual(scan(e, "***both***"), [["boldItalic", "***both***"]]);

  e.cleanup();
});

// Two more that the same round trip showed. `2 * 3 * 4` typed in hybrid
// mode made the 3 italic: markdown does not read an asterisk with a space
// inside it as emphasis, and neither does the matcher now. And bold that
// ran over a soft line break was turned to literal asterisks by a visit of
// the caret, because a match could not hold a line break.
test("an asterisk with a space inside it opens or closes nothing", { skip: dom.skip }, () => {
  const e = dom.editor("<p>x</p>", "hybrid");

  assert.deepEqual(scan(e, "2 * 3 * 4"), []);
  assert.deepEqual(scan(e, "2 ** 3 ** 4"), []);
  assert.deepEqual(scan(e, "** not bold **"), []);
  assert.deepEqual(scan(e, "a *b* c"), [["em", "*b*"]]);
  assert.deepEqual(scan(e, "*two words*"), [["em", "*two words*"]]);

  e.cleanup();
});

test("bold and italic may run over a soft line break", { skip: dom.skip }, () => {
  const e = dom.editor("<p>x</p>", "hybrid");

  assert.deepEqual(scan(e, "one **open\ntwo close** and *it\nacross*"), [
    ["strong", "**open\ntwo close**"],
    ["em", "*it\nacross*"],
  ]);

  e.cleanup();
});
