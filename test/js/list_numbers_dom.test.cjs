"use strict";

// Editable list numbers.
//
// Markdown keeps only a list's FIRST number; every later one is renumbered.
// So a number typed on an item is kept by making it a first number:
//   - on a list's first item it is where the list starts;
//   - on any other item a new list starts there, at that number, and the
//     items after it count on;
//   - the number an item shows already changes nothing, and the number that
//     continues the list right above joins the two again.
// Lists that touch are saved taking turns between `.` and `)` (a delimiter
// change is a new list in CommonMark); a gap keeps them apart already.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

const shape = (e) =>
  [...e._visualEl.children]
    .map((b) => b.tagName === "OL"
      ? "ol" + (b.getAttribute("start") ? "@" + b.getAttribute("start") : "") + "(" + [...b.children].map((li) => li.textContent).join(",") + ")"
      : b.tagName.toLowerCase())
    .join(" ");

test("a number on the first item is where the list starts", { skip: dom.skip }, () => {
  const e = dom.editor("<ol><li>a</li><li>b</li></ol>", "visual");
  assert.ok(e._setListItemNumber(e._visualEl.querySelector("li"), 23));
  assert.equal(shape(e), "ol@23(a,b)");
  assert.ok(e._setListItemNumber(e._visualEl.querySelector("li"), 1));
  assert.equal(shape(e), "ol(a,b)", "1 is the default: no start attribute");
  e.cleanup();
});

test("a number on a later item starts a new list there", { skip: dom.skip }, () => {
  const e = dom.editor("<ol><li>a</li><li>b</li><li>c</li><li>d</li></ol>", "visual");
  const c = e._visualEl.querySelectorAll("li")[2];
  assert.ok(e._setListItemNumber(c, 10));
  assert.equal(shape(e), "ol(a,b) ol@10(c,d)");
  e.cleanup();
});

test("the number an item already shows changes nothing", { skip: dom.skip }, () => {
  const e = dom.editor('<ol start="5"><li>a</li><li>b</li><li>c</li></ol>', "visual");
  assert.equal(e._setListItemNumber(e._visualEl.querySelectorAll("li")[2], 7), false);
  assert.equal(shape(e), "ol@5(a,b,c)");
  e.cleanup();
});

test("the number that continues the list above joins the two again", { skip: dom.skip }, () => {
  const e = dom.editor('<ol><li>a</li><li>b</li></ol><ol start="10"><li>c</li><li>d</li></ol>', "visual");
  assert.ok(e._setListItemNumber(e._visualEl.querySelectorAll("li")[2], 3));
  assert.equal(shape(e), "ol(a,b,c,d)");
  e.cleanup();
});

test("after a gap the first number is the list's own, continuing or not", { skip: dom.skip }, () => {
  const e = dom.editor("<ol><li>a</li><li>b</li></ol><p><br></p><ol><li>c</li></ol>", "visual");
  assert.ok(e._setListItemNumber(e._visualEl.querySelectorAll("li")[2], 3));
  assert.equal(shape(e), "ol(a,b) p ol@3(c)", "a gap is never joined over");
  e.cleanup();
});

test("lists that touch are saved taking turns between . and )", { skip: dom.skip }, () => {
  const e = dom.editor(
    '<ol><li>a</li><li>b</li></ol><ol start="10"><li>c</li><li>d</li></ol><ol start="20"><li>e</li></ol><p><br></p><ol start="4"><li>f</li></ol>',
    "visual"
  );
  const md = e._currentMarkdown();
  assert.match(md, /1\. a\n2\. b\n+10\) c\n11\) d\n+20\. e\n/);
  assert.match(md, /\n4\. f/, "after a gap: back to .");
  e.cleanup();
});

test("hybrid: a number being retyped (`. three`) is still the item's marker", { skip: dom.skip }, () => {
  const e = dom.editor("<ol><li>one</li><li>three</li></ol>", "hybrid");
  const li = e._visualEl.querySelectorAll("li")[1];
  assert.equal(e._sourceBlockPrefixLen(li, ". three"), 2, "not a broken-off paragraph");
  assert.equal(e._sourceBlockPrefixLen(li, "10) three"), 4);
  e.cleanup();
});

test("the number box sets the number it is given", { skip: dom.skip }, () => {
  const e = dom.editor("<ol><li>a</li><li>b</li><li>c</li></ol>", "visual");
  let opts = null;
  e._openTextPrompt = (o) => { opts = o; };
  e._openListNumberPrompt(e._visualEl.querySelectorAll("li")[1]);
  assert.equal(opts.value, "2", "opens on the number it shows");
  opts.onSubmit(" 10 ");
  assert.equal(shape(e), "ol(a) ol@10(b,c)");
  opts.onSubmit("not a number");
  assert.equal(shape(e), "ol(a) ol@10(b,c)", "ignored");
  e.cleanup();
});

test("typing nearby does not join a list the writer started apart", { skip: dom.skip }, () => {
  const e = dom.editor("<ol><li>a</li><li>b</li><li>c</li></ol>", "visual");
  e._setListItemNumber(e._visualEl.querySelectorAll("li")[2], 10);
  e._mergeAdjacentLists();
  assert.equal(shape(e), "ol(a,b) ol@10(c)");
  e._setListItemNumber(e._visualEl.querySelectorAll("li")[2], 1);
  e._mergeAdjacentLists();
  assert.equal(shape(e), "ol(a,b) ol@1(c)", "restarting at 1 is apart too");
  e.cleanup();
});

test("lists that merely touch still join, as a divider deleted between them", { skip: dom.skip }, () => {
  const e = dom.editor("<ol><li>a</li><li>b</li></ol><ol><li>c</li></ol>", "visual");
  e._mergeAdjacentLists();
  assert.equal(shape(e), "ol(a,b,c)");
  e.cleanup();
});

test("touching lists in rendered html were written apart: the later one keeps its start", { skip: dom.skip }, () => {
  const e = dom.editor("<p>x</p>", "visual");
  const el = document.createElement("div");
  el.innerHTML = "<ol><li>a</li></ol><ol><li>b</li></ol><p>t</p><ol><li>c</li></ol>";
  e._normalizeRenderedHtml(el);
  const ols = el.querySelectorAll("ol");
  assert.equal(ols[1].getAttribute("start"), "1");
  assert.equal(ols[2].hasAttribute("start"), false, "after a paragraph: joins when it goes");
  e.cleanup();
});

test("hybrid: a caret left at the end of a hidden marker goes to the item's first character", { skip: dom.skip }, () => {
  const e = dom.editor("<ol><li>one</li><li>two</li></ol>", "hybrid");
  const li = e._visualEl.querySelectorAll("li")[1];
  li.setAttribute("data-leaf-source", "li");
  li.innerHTML = '<span class="leaf-source-marker leaf-list-marker">2. </span>two';
  const sel = window.getSelection();
  const r = document.createRange();
  r.setStart(li.firstChild.firstChild, 3);
  r.collapse(true);
  sel.removeAllRanges();
  sel.addRange(r);
  e._caretOutOfHiddenMarker();
  assert.equal(sel.anchorNode.textContent, "two");
  assert.equal(sel.anchorOffset, 0);

  // On a revealed marker (the caret was moved onto it) it stays put.
  li.classList.add("leaf-marker-active");
  r.setStart(li.firstChild.firstChild, 1);
  r.collapse(true);
  sel.removeAllRanges();
  sel.addRange(r);
  e._caretOutOfHiddenMarker();
  assert.equal(sel.anchorNode.textContent, "2. ");
  e.cleanup();
});

test("the number box gives the caret back to the editor", { skip: dom.skip }, () => {
  const e = dom.editor("<ol><li>a</li><li>b</li><li>c</li></ol>", "visual");
  let opts = null;
  e._openTextPrompt = (o) => { opts = o; };
  const b = e._visualEl.querySelectorAll("li")[1];
  e._openListNumberPrompt(b);
  document.body.focus();
  window.getSelection().removeAllRanges();
  opts.onSubmit("10");
  const sel = window.getSelection();
  assert.ok(sel.rangeCount && b.contains(sel.anchorNode), "caret in the item it numbered");
  window.getSelection().removeAllRanges();
  opts.onCancel();
  assert.ok(sel.rangeCount && b.contains(sel.anchorNode), "also on Escape");
  e.cleanup();
});
