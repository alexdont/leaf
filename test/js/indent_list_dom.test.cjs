"use strict";

// Indent / outdent of a list item, by the toolbar buttons and by Tab.
//
// - In hybrid the item is open as source with its number typed in it
//   (`2. two`), and a list's first number is its start: indented into a new
//   sub-list, item two came out "2." instead of "1.". It is rendered first.
// - Tab ran the browser's own indent, which nests a list straight in the
//   list; it now does what the buttons do.
// - The caret was kept as a live Range, which collapsed to where the item
//   had been (the start of the next item) when the item moved.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

function caretIn(node, offset) {
  const r = document.createRange();
  r.setStart(node, offset);
  r.collapse(true);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
}

test("hybrid: an item open as source indents as the first of a new sub-list, numbered 1", { skip: dom.skip }, () => {
  const e = dom.editor("<ol><li>one</li><li>two</li><li>three</li></ol>", "hybrid");
  const li = e._visualEl.querySelectorAll("li")[1];
  dom.caretAtEndOf(li);
  e._caretSurfaceLive = true;
  e._sourceBlock = e._enterSourceMode(li);
  dom.caretAtEndOf(e._sourceBlock);

  assert.ok(e._indentListItem());
  const nested = e._visualEl.querySelector("li > ol");
  assert.ok(nested, dom.readable(e._visualEl));
  assert.equal(nested.getAttribute("start"), null, "no start=2 carried in");
  assert.equal(nested.textContent.replace(/^\d+\. /, ""), "two");
  e.cleanup();
});

test("the caret stays in the item it was in, not the next one", { skip: dom.skip }, () => {
  const e = dom.editor("<ol><li>one</li><li>two</li><li>three</li></ol>", "visual");
  const two = e._visualEl.querySelectorAll("li")[1];
  caretIn(two.firstChild, 3);
  assert.ok(e._indentListItem());
  let r = window.getSelection().getRangeAt(0);
  assert.equal(r.startContainer, two.firstChild);
  assert.equal(r.startOffset, 3);

  assert.ok(e._outdentListItem());
  r = window.getSelection().getRangeAt(0);
  assert.equal(r.startContainer, two.firstChild, "and back out");
  assert.equal(e._visualEl.innerHTML, "<ol><li>one</li><li>two</li><li>three</li></ol>");
  e.cleanup();
});

test("Tab in a list item runs the Indent button; Shift+Tab the Outdent one", { skip: dom.skip }, () => {
  const e = dom.editor("<ol><li>one</li><li>two</li></ol>", "visual");
  const run = [];
  e._execToolbarAction = (a) => run.push(a);
  caretIn(e._visualEl.querySelectorAll("li")[1].firstChild, 1);
  const tab = (shiftKey) => {
    const ev = new window.KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true });
    e._onVisualKeydown(ev);
    return ev.defaultPrevented;
  };
  assert.ok(tab(false));
  assert.ok(tab(true));
  assert.deepEqual(run, ["indent", "outdent"]);
  e.cleanup();
});

test("a first item, with nothing to nest under, stays as it is", { skip: dom.skip }, () => {
  const e = dom.editor("<ol><li>one</li><li>two</li></ol>", "visual");
  const calls = [];
  const real = document.execCommand;
  document.execCommand = (cmd) => { calls.push(cmd); return true; };
  e._visualEl.focus();
  caretIn(e._visualEl.querySelector("li").firstChild, 1);
  e._visualEl.focus = () => {};
  try { e._execToolbarAction("indent"); } finally { document.execCommand = real; }
  assert.ok(!calls.includes("indent"), "no native indent: " + calls);
  assert.equal(e._visualEl.innerHTML, "<ol><li>one</li><li>two</li></ol>");
  e.cleanup();
});

// Enter at the end of an item makes an empty one open as source: its only
// text is its own hidden `3. ` marker. It read as not empty, the caret was
// carried across the render as a text position and came back in the NEXT
// item, and Tab indented that one. At the end of the list the render also
// tidied the empty item away, and Tab made a blockquote of the line below.
function emptySourceItem(e, index, marker) {
  const li = e._visualEl.querySelectorAll("li")[index];
  li.setAttribute("data-leaf-source", "li");
  li.innerHTML = `<span class="leaf-source-marker leaf-list-marker">${marker}</span>`;
  e._sourceBlock = li;
  caretIn(li.firstChild.firstChild, marker.length);
  e._visualEl.focus = () => {};
  return li;
}

test("hybrid: Tab on a new empty item in the middle indents it, not the next one", { skip: dom.skip }, () => {
  const e = dom.editor("<ol><li>one</li><li>two</li><li><br></li><li>three</li></ol>", "hybrid");
  emptySourceItem(e, 2, "3. ");
  e._execToolbarAction("indent");
  const top = [...e._visualEl.querySelector("ol").children].map((li) => li.firstChild && li.firstChild.textContent);
  assert.deepEqual(top, ["one", "two", "three"]);
  const two = e._visualEl.querySelector("ol").children[1];
  assert.equal(two.querySelectorAll(":scope > ol > li").length, 1, "the empty item is under two");
  e.cleanup();
});

test("hybrid: Tab on a new empty LAST item keeps it and indents it", { skip: dom.skip }, () => {
  const e = dom.editor("<ol><li>one</li><li>two</li><li><br></li></ol><p>End</p>", "hybrid");
  emptySourceItem(e, 2, "3. ");
  e._execToolbarAction("indent");
  assert.equal(e._visualEl.querySelector("blockquote"), null);
  const two = e._visualEl.querySelector("ol").children[1];
  assert.equal(e._visualEl.querySelector("ol").children.length, 2);
  assert.equal(two.querySelectorAll(":scope > ol > li").length, 1, "the empty item is under two");
  e.cleanup();
});
