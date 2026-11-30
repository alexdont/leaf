"use strict";

// Issue #10: `action: :mark_saved` with `content` baselines the dirty
// snapshot on the text the host stored, not on what the editor holds when
// the acknowledgment arrives.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

// The shared helper stubs `_computeDirty`; it is what is under test here.
function ed(html) {
  const e = dom.editor(html);
  delete e._computeDirty;
  return e;
}

function dirty(e) {
  return e._computeDirty(e._currentMarkdown());
}

test("acknowledging the flushed snapshot clears dirty", { skip: dom.skip }, () => {
  const e = ed("<p>one</p>");
  e._savedContent = "";
  const flushed = e._currentMarkdown();
  assert.equal(dirty(e), true);

  e._handleCommand({ action: "mark_saved", content: flushed });
  assert.equal(dirty(e), false);
  e.cleanup();
});

test("text typed after the snapshot stays dirty", { skip: dom.skip }, () => {
  const e = ed("<p>one</p>");
  e._savedContent = "";
  const flushed = e._currentMarkdown();

  // The writer keeps typing while the host is storing `flushed`.
  e._visualEl.innerHTML = "<p>one two</p>";
  e._handleCommand({ action: "mark_saved", content: flushed });
  assert.equal(dirty(e), true, "the later text was never saved");

  // Once that text is stored and acknowledged too, the editor is clean.
  e._handleCommand({ action: "mark_saved", content: e._currentMarkdown() });
  assert.equal(dirty(e), false);
  e.cleanup();
});

test("without content the current text is the baseline, as before", { skip: dom.skip }, () => {
  const e = ed("<p>one</p>");
  e._savedContent = "";
  e._visualEl.innerHTML = "<p>one two</p>";

  e._handleCommand({ action: "mark_saved" });
  assert.equal(dirty(e), false);
  e.cleanup();
});

test("an empty string is a snapshot, not a missing one", { skip: dom.skip }, () => {
  const e = ed("<p>one</p>");
  e._savedContent = e._currentMarkdown();

  e._handleCommand({ action: "mark_saved", content: "" });
  assert.equal(dirty(e), true);
  e.cleanup();
});
