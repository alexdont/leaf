"use strict";

// A list button over a selection with an empty line in it — the last item
// of one list, the gap, the first item of the next. The browser's command
// made the empty line an empty item, saved as a bare `- `, on a line that
// did not even show as selected. The command now runs once per run of
// lines between the gaps, and the gaps stay as they are.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

function run(e, from, to) {
  const calls = [];
  const real = document.execCommand;
  document.execCommand = (cmd) => { calls.push([cmd, window.getSelection().toString()]); return true; };
  const r = document.createRange();
  r.setStart(from, 0);
  r.setEnd(to, to.nodeValue.length);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
  try { e._listCommandKeepingGaps("insertUnorderedList"); } finally { document.execCommand = real; }
  return calls;
}

test("the command runs on each side of a gap, never on the gap", { skip: dom.skip }, () => {
  const e = dom.editor("<ol><li>one</li><li>two</li></ol><p><br></p><ol><li>three</li><li>four</li></ol>", "visual");
  const lis = e._visualEl.querySelectorAll("li");
  const calls = run(e, lis[1].firstChild, lis[2].firstChild);
  assert.deepEqual(calls, [["insertUnorderedList", "three"], ["insertUnorderedList", "two"]]);
  assert.equal(window.getSelection().toString(), "twothree", "the whole selection is back");
  e.cleanup();
});

test("an empty line at the edge of the selection is left out", { skip: dom.skip }, () => {
  const e = dom.editor("<p>intro</p><p><br></p><p>body</p>", "visual");
  const ps = e._visualEl.querySelectorAll("p");
  const calls = run(e, ps[0].firstChild, ps[2].firstChild);
  assert.deepEqual(calls.map((c) => c[1]), ["body", "intro"]);
  e.cleanup();
});

test("no empty line: one command over the selection as it is", { skip: dom.skip }, () => {
  const e = dom.editor("<ol><li>one</li><li>two</li><li>three</li></ol>", "visual");
  const lis = e._visualEl.querySelectorAll("li");
  const calls = run(e, lis[0].firstChild, lis[1].firstChild);
  assert.deepEqual(calls, [["insertUnorderedList", "onetwo"]]);
  e.cleanup();
});
