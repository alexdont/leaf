"use strict";

// ALEX-153 (found checking it): Enter in a hybrid source block cut the
// markdown at the caret, so a line ending in bold kept `**bold end` and the
// next line began with its closing `**`. The split now keeps every run
// whole on each side.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

function split(text, c, prefix) {
  const ed = dom.editor("<p>x</p>", "hybrid");
  const out = ed._balancedSourceSplit(text, c, prefix || 0);
  ed.cleanup();
  return out;
}

test("at a run's end the closer stays on the line", { skip: dom.skip }, () => {
  const t = "start **bold end**";
  assert.deepEqual(split(t, t.length - 2), { first: t, second: "", reopened: 0 });
  assert.deepEqual(split(t, t.length - 1), { first: t, second: "", reopened: 0 }, "between the closer's stars");
});

test("at a run's start the opener goes with the run", { skip: dom.skip }, () => {
  assert.deepEqual(split("a **b** c", 4), { first: "a ", second: "**b** c", reopened: 0 });
});

test("inside a run: closed here, opened again on the next line", { skip: dom.skip }, () => {
  assert.deepEqual(split("**bold**", 4), { first: "**bo**", second: "**ld**", reopened: 2 });
  assert.deepEqual(split("x *it* y", 4), { first: "x *i*", second: "*t* y", reopened: 1 });
  assert.deepEqual(split("~~gone~~", 4), { first: "~~go~~", second: "~~ne~~", reopened: 2 });
});

test("spaces at a cut through a run go, so both halves stay formatted", { skip: dom.skip }, () => {
  assert.deepEqual(split("**one two**", 5), { first: "**one**", second: "**two**", reopened: 2 });
  assert.deepEqual(split("**one two**", 6), { first: "**one**", second: "**two**", reopened: 2 });
});

test("nested runs: closed inner first, opened outer first", { skip: dom.skip }, () => {
  const out = split("**a ~~bc~~ d**", 7);
  assert.equal(out.first, "**a ~~b~~**");
  assert.equal(out.second, "**~~c~~ d**");
  assert.equal(out.reopened, 4);
});

test("a link keeps its address on both halves", { skip: dom.skip }, () => {
  const out = split("[link text](https://x.io)", 5);
  assert.equal(out.first, "[link](https://x.io)");
  assert.equal(out.second, "[text](https://x.io)");
});

test("outside any run, and in a list item's marker, a plain cut", { skip: dom.skip }, () => {
  assert.deepEqual(split("one **two** three", 13), { first: "one **two** t", second: "hree", reopened: 0 });
  assert.deepEqual(split("- item", 1, 2), { first: "-", second: " item", reopened: 0 });
});

test("Enter at the end of a bold line: the line keeps its bold, the next is plain", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>x</p>", "hybrid");
  const p = ed._visualEl.querySelector("p");
  p.textContent = "start **bold end**";
  p.setAttribute("data-leaf-source", "p");
  ed._sourceBlock = p;
  ed._refreshSourceBlock = () => {};
  ed._debouncedPushVisualChange = () => {};
  const r = document.createRange();
  r.setStart(p.firstChild, 16);
  r.collapse(true);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);
  assert.equal(ed._maybeHandleSourceEnter(), true);
  const blocks = [...ed._visualEl.children];
  assert.equal(blocks[0].querySelector("strong").textContent, "bold end");
  assert.ok(!/\*/.test(blocks[0].textContent), blocks[0].innerHTML);
  assert.equal(blocks[1].textContent.replace(/[​\n]/g, ""), "");
  ed.cleanup();
});
