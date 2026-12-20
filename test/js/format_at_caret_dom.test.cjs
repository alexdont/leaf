"use strict";

// A format button with only a caret, no selection (the maintainer: "it should
// create **|** and put the caret in the middle").
//
// - Hybrid: the markers go in as an empty pair with the caret between them;
//   the button again takes them out; a pair left empty goes when the caret
//   moves away, so `****` is never saved.
// - Visual: Code and Spoiler (which have no browser typing style) open an
//   empty run at the caret; left empty, it goes.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

// A hybrid source block holding `text`, the caret at `at`.
function hybrid(text, at) {
  const ed = dom.editor("<p>x</p>", "hybrid");
  const p = ed._visualEl.querySelector("p");
  p.textContent = "";
  p.appendChild(document.createTextNode(text));
  p.setAttribute("data-leaf-source", "p");
  ed._sourceBlock = p;
  ed._refreshSourceBlock = () => {};
  ed._debouncedPushVisualChange = () => {};
  caret(p.firstChild, at);
  return { ed, p };
}

function caret(node, at) {
  const r = document.createRange();
  r.setStart(node, at);
  r.collapse(true);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);
}

function caretOffset(p) {
  const s = window.getSelection();
  assert.equal(s.anchorNode.parentNode === p || s.anchorNode === p, true, "caret in the block");
  return s.anchorOffset;
}

const PAIRS = {
  bold: ["**", "**"],
  italic: ["*", "*"],
  strike: ["~~", "~~"],
  superscript: ["<sup>", "</sup>"],
  subscript: ["<sub>", "</sub>"],
  code: ["`", "`"],
  spoiler: ["||", "||"]
};

test("hybrid: every inline format puts its empty pair in, the caret between", { skip: dom.skip }, () => {
  for (const [kind, [open, shut]] of Object.entries(PAIRS)) {
    const { ed, p } = hybrid("Hello world", 6);
    assert.equal(ed._toggleInlineFormat(kind), true, kind + " handled");
    assert.equal(p.textContent, "Hello " + open + shut + "world", kind);
    assert.equal(caretOffset(p), 6 + open.length, kind + ": caret between the markers");
    ed.cleanup();
  }
});

test("hybrid: on an empty line too", { skip: dom.skip }, () => {
  const { ed, p } = hybrid("", 0);
  assert.equal(ed._toggleInlineFormat("bold"), true);
  assert.equal(p.textContent, "****");
  assert.equal(caretOffset(p), 2);
  ed.cleanup();
});

test("hybrid: the same button again takes the empty pair out", { skip: dom.skip }, () => {
  for (const kind of Object.keys(PAIRS)) {
    const { ed, p } = hybrid("Hello world", 6);
    ed._toggleInlineFormat(kind);
    ed._toggleInlineFormat(kind);
    assert.equal(p.textContent, "Hello world", kind);
    assert.equal(caretOffset(p), 6, kind + ": caret back");
    assert.equal(ed._emptyPair, null);
    ed.cleanup();
  }
});

test("hybrid: Italic in an empty bold pair adds to it, and comes off on its own", { skip: dom.skip }, () => {
  const { ed, p } = hybrid("ab", 1);
  ed._toggleInlineFormat("bold");
  ed._toggleInlineFormat("italic");
  assert.equal(p.textContent, "a******b");
  assert.equal(caretOffset(p), 4, "caret in the middle of the six");
  ed._toggleInlineFormat("italic");
  assert.equal(p.textContent, "a****b", "bold stays");
  assert.equal(caretOffset(p), 3);
  ed._toggleInlineFormat("bold");
  assert.equal(p.textContent, "ab");
  ed.cleanup();
});

test("hybrid: a pair left empty goes when the caret moves away; one typed into stays", { skip: dom.skip }, () => {
  let { ed, p } = hybrid("Hello world", 6);
  ed._toggleInlineFormat("bold");
  ed._dropEmptyPair();
  assert.equal(p.textContent, "Hello ****world", "caret still between: kept");
  caret(p.firstChild, 13); // in "world"
  ed._dropEmptyPair();
  assert.equal(p.textContent, "Hello world", "moved away: gone");
  assert.equal(caretOffset(p), 9, "caret stays on the same letter");
  ed.cleanup();

  ({ ed, p } = hybrid("Hello world", 6));
  ed._toggleInlineFormat("code");
  p.firstChild.insertData(7, "x");
  caret(p.firstChild, 0);
  ed._dropEmptyPair();
  assert.equal(p.textContent, "Hello `x`world", "typed into: a run like any other");
  assert.equal(ed._emptyPair, null);
  ed.cleanup();
});

test("hybrid: a pair left empty in a block the caret left goes too", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>Hello world</p><p>other</p>", "hybrid");
  const [p, q] = ed._visualEl.querySelectorAll("p");
  p.setAttribute("data-leaf-source", "p");
  ed._sourceBlock = p;
  ed._refreshSourceBlock = () => {};
  ed._debouncedPushVisualChange = () => {};
  caret(p.firstChild, 6);
  ed._toggleInlineFormat("strike");
  caret(q.firstChild, 2);
  ed._dropEmptyPair();
  assert.equal(p.textContent, "Hello world");
  assert.equal(window.getSelection().anchorNode, q.firstChild, "caret left where it went");
  ed.cleanup();
});

test("hybrid: in a list item the pair goes after the marker", { skip: dom.skip }, () => {
  const ed = dom.editor("<ul><li>x</li></ul>", "hybrid");
  const li = ed._visualEl.querySelector("li");
  li.textContent = "- ";
  li.setAttribute("data-leaf-source", "li");
  ed._sourceBlock = li;
  ed._refreshSourceBlock = () => {};
  ed._debouncedPushVisualChange = () => {};
  caret(li.firstChild, 0);
  ed._toggleInlineFormat("bold");
  assert.equal(li.textContent, "- ****");
  assert.equal(window.getSelection().anchorOffset, 4);
  ed.cleanup();
});

test("visual: Code and Spoiler open an empty run with the caret in it", { skip: dom.skip }, () => {
  for (const [kind, sel] of [["code", "code"], ["spoiler", "span.leaf-spoiler"]]) {
    const ed = dom.editor("<p>Hello world</p>", "visual");
    const p = ed._visualEl.querySelector("p");
    caret(p.firstChild, 6);
    if (kind === "code") ed._wrapSelectionWith("code");
    else ed._toggleSpoiler();
    const run = p.querySelector(sel);
    assert.ok(run, kind + " run made");
    assert.ok(run.contains(window.getSelection().anchorNode), kind + ": caret inside it");
    window.getSelection().anchorNode.insertData(1, "XY");
    assert.equal(ed._currentMarkdown().trim(), kind === "code" ? "Hello `XY`world" : "Hello ||XY||world", kind + ": typed text is in it");
    ed.cleanup();
  }
});

test("visual: an empty run left behind goes, and saves as nothing meanwhile", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>Hello world</p>", "visual");
  const p = ed._visualEl.querySelector("p");
  caret(p.firstChild, 6);
  ed._wrapSelectionWith("code");
  assert.equal(ed._currentMarkdown().trim(), "Hello world", "no empty `` in the markdown");
  ed._dropEmptyRun();
  assert.ok(p.querySelector("code"), "caret still in it: kept");
  caret(p.lastChild, 2);
  ed._dropEmptyRun();
  assert.equal(p.querySelector("code"), null, "left: gone");
  assert.equal(p.innerHTML, "Hello world");
  ed.cleanup();
});

test("visual: a typed-into run keeps its text and loses the caret holder", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>Hello world</p>", "visual");
  const p = ed._visualEl.querySelector("p");
  caret(p.firstChild, 6);
  ed._toggleSpoiler();
  window.getSelection().anchorNode.insertData(1, "s");
  caret(p.lastChild, 1);
  ed._dropEmptyRun();
  assert.equal(p.querySelector(".leaf-spoiler").textContent, "s");
  ed.cleanup();
});

test("visual: the button again on its empty run takes it out", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>Hello world</p>", "visual");
  const p = ed._visualEl.querySelector("p");
  caret(p.firstChild, 6);
  ed._wrapSelectionWith("code");
  assert.equal(ed._unwrapFormattingAtCaret("code"), true);
  assert.equal(p.querySelector("code"), null);
  assert.equal(p.textContent, "Hello world");
  ed.cleanup();
});

// --------------------------------------------------------------------------
// A space typed at the end of a run (`**test |**`): markdown does not close a
// run after a space, so the run dropped back to plain text the moment the
// space went in. And Backspace there threw the caret out past the `**`.

// A real hybrid source block, refreshed by the editor itself, that got to
// `text` with the caret at `at` by typing its last character (the character
// before the caret), as it does in use.
function live(text, at) {
  const ed = dom.editor("<p>x</p>", "hybrid");
  const p = ed._visualEl.querySelector("p");
  const before = text.slice(0, at - 1) + text.slice(at);
  p.textContent = "";
  p.appendChild(document.createTextNode(before));
  p.setAttribute("data-leaf-source", "p");
  ed._sourceBlock = p;
  // The harness stubs these two; here they are what is under test.
  delete ed._refreshSourceBlock;
  delete ed._maybeHandleSourceDelete;
  ed._debouncedPushVisualChange = () => {};
  ed._updateCounts = () => {};
  caret(p.firstChild, 0);
  ed._lastSourceStateKey = null;
  ed._refreshSourceBlock();
  // Type the character: into the text node where the caret is.
  const rebuilt = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
  let n;
  let seen = 0;
  while ((n = rebuilt.nextNode())) {
    if (seen + n.nodeValue.length >= at - 1) break;
    seen += n.nodeValue.length;
  }
  n.insertData(at - 1 - seen, text[at - 1]);
  caret(n, at - seen);
  ed._refreshSourceBlock();
  assert.equal(p.textContent, text, "typed into place");
  return { ed, p };
}

function caretAt(p) {
  const s = window.getSelection();
  const pre = document.createRange();
  pre.setStart(p, 0);
  pre.setEnd(s.anchorNode, s.anchorOffset);
  const o = pre.toString().length;
  const t = p.textContent;
  return t.slice(0, o) + "|" + t.slice(o);
}

test("a space typed at a run's end keeps the run while the caret is there", { skip: dom.skip }, () => {
  const { ed, p } = live("Hello **test **world", 13);
  assert.ok(p.querySelector("strong"), "still bold");
  assert.equal(p.querySelector("strong").textContent, "**test **");
  assert.equal(caretAt(p), "Hello **test |**world", "caret before the closer");
  assert.equal(p.textContent, "Hello **test **world", "the text itself is untouched");
  ed.cleanup();
});

test("the mask is only for a closer: an opener after a space is left alone", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>x</p>", "hybrid");
  const p = ed._visualEl.querySelector("p");
  assert.equal(ed._maskPendingSpace(p, "Hello **test **world", 13), "Hello **testx**world");
  assert.equal(ed._maskPendingSpace(p, "a **b** c", 8), "a **b** c", "caret before plain text");
  assert.equal(ed._maskPendingSpace(p, "a |**b**", 2), "a |**b**", "before an opener, not a closer");
  assert.equal(ed._maskPendingSpace(p, "a **b**", 7), "a **b**", "after a closed run");
  assert.equal(ed._maskPendingSpace(p, "x ~~", 2), "x ~~", "no run to close");
  ed.cleanup();
});

test("the run stays as typed, and bold, while the caret moves on along the line", { skip: dom.skip }, () => {
  const { ed, p } = live("Hello **test   **world", 15);
  caret(p.lastChild, 2); // in "world", past the closer
  ed._refreshSourceBlock();
  assert.equal(p.textContent, "Hello **test   **world", "nothing moved");
  assert.equal(caretAt(p), "Hello **test   **wo|rld");
  assert.ok(p.querySelector("strong"), "still bold");
  ed.cleanup();
});

test("saving an open line writes its spaces past the closer", { skip: dom.skip }, () => {
  const { ed, p } = live("Hello **test   **world", 15);
  assert.equal(ed._currentMarkdown(), "Hello **test**   world");
  ed.cleanup();
});

test("closing the line moves every run's spaces out", { skip: dom.skip }, () => {
  const { ed, p } = live("a **b  ** c *d *e", 7);
  ed._maskPendingSpace(p, "a **b  ** c *d *e", 7);
  const settled = ed._settlePendingSpace(p, "a **b  ** c *d *e");
  assert.equal(settled && settled.text, "a **b**   c *d* e");
  assert.equal(ed._settlePendingSpace(p, "a **b** c"), null, "settled once");
  ed.cleanup();
});

test("leaving the block: the space goes out on the way", { skip: dom.skip }, () => {
  const { ed, p } = live("Hello *two words *world", 17);
  assert.ok(p.querySelector("em"), "italic while typing");
  const settled = ed._settlePendingSpace(p, "Hello *two words *world", -1);
  assert.deepEqual(settled && settled.text, "Hello *two words* world");
  ed.cleanup();
});

test("Backspace at a run's end keeps the caret inside it", { skip: dom.skip }, () => {
  for (const [text, at, want] of [
    ["Hello **test x**world", 14, "Hello **test |**world"],
    ["Hello **test **world", 13, "Hello **test|**world"],
    ["Hello *ab*world", 9, "Hello *a|*world"]
  ]) {
    const { ed, p } = live(text, at);
    assert.equal(ed._maybeHandleSourceDelete(true, false), true, text);
    assert.equal(caretAt(p), want, text);
    ed.cleanup();
  }
});

// --------------------------------------------------------------------------
// Backspace at the start of a line joins it to the line above as markdown.
// Left to the browser, the line's raw `**` went in as text and were saved
// escaped: `first line\*\*bold test\*\*`.

test("Backspace at a line's start joins it, as markdown, to the line above", { skip: dom.skip }, () => {
  for (const [above, want] of [
    ["<p>first line</p>", "first line**bold test** after"],
    ["<h2>Title</h2>", "## Title**bold test** after"],
    ["<p>first <em>it</em></p>", "first *it***bold test** after"]
  ]) {
    const ed = dom.editor(above + "<p>x</p>", "hybrid");
    const p = ed._visualEl.lastElementChild;
    p.textContent = "";
    p.appendChild(document.createTextNode("**bold test** after"));
    p.setAttribute("data-leaf-source", "p");
    ed._sourceBlock = p;
    delete ed._refreshSourceBlock;
    delete ed._maybeHandleSourceDelete;
    ed._enterSourceMode = Object.getPrototypeOf(ed)._enterSourceMode || ed._enterSourceMode;
    ed._debouncedPushVisualChange = () => {};
    ed._updateCounts = () => {};
    ed._historyCaptureNow = () => {};
    caret(p.firstChild, 0);
    assert.equal(ed._maybeHandleSourceDelete(true, false), true, above);
    assert.equal(ed._visualEl.children.length, 1, "one line left");
    const line = ed._visualEl.firstElementChild;
    assert.equal(line.textContent, want, above);
    assert.equal(ed._sourceBlock, line, "open as source");
    const md = ed._currentMarkdown();
    assert.ok(!md.includes("\\*"), "no escaped stars: " + md);
    ed.cleanup();
  }
});

// --------------------------------------------------------------------------
// The Task List button on a bullet or numbered item makes it a task item in
// place. It used to add a new, empty task list under the line.

test("Task List turns a bullet item into a task item where it is", { skip: dom.skip }, () => {
  const ed = dom.editor("<ul><li>one</li><li>two</li></ul>", "visual");
  const two = ed._visualEl.querySelectorAll("li")[1];
  caret(two.firstChild, 3);
  ed._getCurrentBlock = () => two;
  ed._visualEl.focus = () => {}; // jsdom moves the caret on focus; browsers keep it
  ed._insertTaskList();
  assert.equal(ed._visualEl.querySelectorAll("li").length, 2, "no new item");
  assert.ok(two.classList.contains("leaf-task"));
  assert.equal(two.getAttribute("data-checked"), "false");
  assert.ok(two.querySelector(":scope > .leaf-task-box"));
  assert.equal(window.getSelection().anchorNode.parentNode, two, "caret stays in the item");
  ed.cleanup();
});

test("Task List takes a numbered item out into a checklist, splitting its list", { skip: dom.skip }, () => {
  const ed = dom.editor("<ol><li>one</li><li>two</li><li>three</li></ol>", "visual");
  const two = ed._visualEl.querySelectorAll("li")[1];
  caret(two.firstChild, 1);
  ed._getCurrentBlock = () => two;
  ed._visualEl.focus = () => {}; // jsdom moves the caret on focus; browsers keep it
  ed._insertTaskList();
  const lists = [...ed._visualEl.children].map((l) => l.tagName + ":" + l.textContent + (l.getAttribute("start") ? "@" + l.getAttribute("start") : ""));
  assert.deepEqual(lists, ["OL:one", "UL:two", "OL:three@3"]);
  assert.equal(window.getSelection().anchorNode.textContent, "two");
  assert.equal(window.getSelection().anchorOffset, 1, "caret on the same letter");
  ed.cleanup();
});

// Back again: Bullet / Numbered on a task item make it a plain item in place.
// Bullet used to take the line out of the list altogether (it saw a bullet
// list already there), and Numbered left it drawn as a checkbox.

function taskEditor() {
  const ed = dom.editor(
    '<ul><li class="leaf-task" data-checked="false"><span class="leaf-task-box" contenteditable="false"></span>one</li>' +
      '<li class="leaf-task" data-checked="true"><span class="leaf-task-box" contenteditable="false"></span>two</li>' +
      '<li class="leaf-task" data-checked="false"><span class="leaf-task-box" contenteditable="false"></span>three</li></ul>',
    "visual"
  );
  const two = ed._visualEl.querySelectorAll("li")[1];
  caret(two.lastChild, 2);
  ed._getCurrentBlock = () => two;
  return { ed, two };
}

test("Bullet on a task item makes it a plain bullet item where it is", { skip: dom.skip }, () => {
  const { ed, two } = taskEditor();
  assert.equal(ed._tasksToListItems("ul"), true);
  assert.equal(two.parentNode.tagName, "UL", "still in the list");
  assert.ok(!two.classList.contains("leaf-task"));
  assert.ok(!two.hasAttribute("data-checked"));
  assert.ok(!two.querySelector(".leaf-task-box"), "no checkbox");
  assert.equal(ed._visualEl.querySelectorAll("li.leaf-task").length, 2, "the others stay tasks");
  assert.equal(window.getSelection().anchorOffset, 2, "caret on the same letter");
  ed.cleanup();
});

test("Numbered on a task item moves it to a numbered list, splitting the checklist", { skip: dom.skip }, () => {
  const { ed, two } = taskEditor();
  assert.equal(ed._tasksToListItems("ol"), true);
  const lists = [...ed._visualEl.children].map((l) => l.tagName + ":" + l.textContent);
  assert.deepEqual(lists, ["UL:one", "OL:two", "UL:three"]);
  assert.ok(!two.classList.contains("leaf-task"));
  assert.ok(!two.querySelector(".leaf-task-box"));
  assert.equal(window.getSelection().anchorNode.textContent, "two");
  const md = ed._currentMarkdown();
  assert.ok(/^1\. two$/m.test(md), md);
  ed.cleanup();
});

test("Bullet / Numbered off a task item do what they always did", { skip: dom.skip }, () => {
  const ed = dom.editor("<ul><li>plain</li></ul>", "visual");
  const li = ed._visualEl.querySelector("li");
  caret(li.firstChild, 1);
  ed._getCurrentBlock = () => li;
  assert.equal(ed._tasksToListItems("ol"), false);
  assert.equal(ed._visualEl.querySelector("li"), li);
  ed.cleanup();
});

// The list buttons light by the caret's item: a checklist is a bullet list to
// the browser, so Bullet used to light on a task item instead of Task List.
test("Task List, not Bullet, lights on a task item", { skip: dom.skip }, () => {
  const ed = dom.editor(
    '<ul><li>bullet</li></ul><ol><li>numbered</li></ol>' +
      '<ul><li class="leaf-task" data-checked="false"><span class="leaf-task-box" contenteditable="false"></span>task</li></ul><p>plain</p>',
    "visual"
  );
  delete ed._updateToolbarState;
  const bar = document.createElement("div");
  for (const a of ["bulletList", "orderedList", "taskList"]) {
    const b = document.createElement("button");
    b.setAttribute("data-toolbar-action", a);
    bar.appendChild(b);
  }
  ed.el = bar;
  ed._getTableContext = () => null;
  ed._formatWrapper = () => null;
  const hadQuery = document.queryCommandState;
  document.queryCommandState = () => false; // not in jsdom
  const lit = () =>
    ["bulletList", "orderedList", "taskList"].filter((a) =>
      bar.querySelector(`[data-toolbar-action="${a}"]`).classList.contains("btn-active")
    );
  const blocks = [...ed._visualEl.children];
  const want = [["bulletList"], ["orderedList"], ["taskList"], []];
  blocks.forEach((blk, i) => {
    const li = blk.querySelector("li") || blk;
    caret(li.lastChild, 1);
    ed._getCurrentBlock = () => li;
    ed._updateToolbarState();
    assert.deepEqual(lit(), want[i], blk.textContent);
    assert.equal(bar.querySelector('[data-toolbar-action="taskList"]').getAttribute("aria-pressed"), i === 2 ? "true" : "false");
  });
  document.queryCommandState = hadQuery;
  ed.cleanup();
});

// --------------------------------------------------------------------------
// Found in the release review.

function selectText(node, from, to) {
  const r = document.createRange();
  r.setStart(node, from);
  r.setEnd(node, to);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);
}

test("a selection in a nested item converts that item, not its parent", { skip: dom.skip }, () => {
  const ed = dom.editor("<ul><li>parent<ul><li>child word</li></ul></li><li>other</li></ul>", "visual");
  const child = ed._visualEl.querySelector("li li");
  selectText(child.firstChild, 6, 10); // "word"
  ed._getCurrentBlock = () => child;
  ed._visualEl.focus = () => {};
  ed._insertTaskList();
  assert.equal(ed._currentMarkdown(), "- parent\n  - [ ] child word\n- other");
  ed.cleanup();

  // A checked parent keeps its checkbox when its child goes back to a bullet.
  const ed2 = dom.editor(
    '<ul><li class="leaf-task" data-checked="true"><span class="leaf-task-box" contenteditable="false"></span>parent' +
      '<ul><li class="leaf-task" data-checked="false"><span class="leaf-task-box" contenteditable="false"></span>child word</li></ul></li></ul>',
    "visual"
  );
  const child2 = ed2._visualEl.querySelector("li li");
  selectText(child2.lastChild, 6, 10);
  ed2._getCurrentBlock = () => child2;
  assert.equal(ed2._tasksToListItems("ul"), true);
  assert.equal(ed2._currentMarkdown(), "- [x] parent\n  - child word");
  ed2.cleanup();
});

test("a selection over two items converts both", { skip: dom.skip }, () => {
  const ed = dom.editor("<ul><li>one</li><li>two</li><li>three</li></ul>", "visual");
  const [one, two] = ed._visualEl.querySelectorAll("li");
  const r = document.createRange();
  r.setStart(one.firstChild, 1);
  r.setEnd(two.firstChild, 2);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);
  ed._getCurrentBlock = () => one;
  ed._visualEl.focus = () => {};
  ed._insertTaskList();
  assert.equal(ed._currentMarkdown(), "- [ ] one\n- [ ] two\n- three");
  ed.cleanup();
});

test("an empty pair dropped with the caret between its markers leaves the caret where it began", { skip: dom.skip }, () => {
  const { ed, p } = hybrid("Hello ****world", 7); // `*|***`: one ArrowLeft from `**|**`
  ed._emptyPair = { block: p, at: 6, open: "**", shut: "**" };
  ed._dropEmptyPair();
  assert.equal(p.textContent, "Hello world");
  assert.equal(caretOffset(p), 6);
  ed.cleanup();
});

test("Backspace joining a line whose run ends in a typed space keeps it bold", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>above</p><p>x</p><p>below</p>", "hybrid");
  const p = ed._visualEl.children[1];
  p.textContent = "";
  p.appendChild(document.createTextNode("**test **"));
  p.setAttribute("data-leaf-source", "p");
  ed._sourceBlock = p;
  delete ed._refreshSourceBlock;
  delete ed._maybeHandleSourceDelete;
  ed._debouncedPushVisualChange = () => {};
  ed._updateCounts = () => {};
  ed._pendingSpace = { block: p }; // the space was typed at the run's end
  caret(p.firstChild, 0);
  assert.equal(ed._maybeHandleSourceDelete(true, false), true);
  assert.equal(ed._sourceBlock.textContent.replace(/\u00a0/g, " "), "above**test** ");
  assert.ok(!ed._currentMarkdown().includes("\\*"), ed._currentMarkdown());
  ed.cleanup();
});

// Clear formatting in hybrid: inside inline code, stars are the code's own.
test("clear formatting leaves the characters in inline code", { skip: dom.skip }, () => {
  const e = dom.editor("<p>x</p>", "hybrid");
  const clear = (t) => e._clearMarkersInSource(t, 0, t.length).body;
  assert.equal(clear("`2**3**4`"), "2\\*\\*3\\*\\*4");
  assert.equal(clear("`a*b*c` d"), "a\\*b\\*c d");
  assert.equal(clear("`x` **`y`**"), "x y");
  assert.equal(clear("**bold** and *it*"), "bold and it");
  e.cleanup();
});

// ALEX-170: Ctrl+B to stop bold after typing a word. The caret sat before
// the run's closing `**`, and a second empty pair went in there, so what was
// typed next landed between stray markers (`**bold** after****`).
test("hybrid: at a run's end the button steps the caret out, the text unchanged", { skip: dom.skip }, () => {
  for (const [kind, open] of [["bold", "**"], ["italic", "*"], ["strike", "~~"], ["code", "`"], ["spoiler", "||"]]) {
    const text = "plain " + open + "bold" + open;
    const { ed, p } = hybrid(text, text.length - open.length);
    assert.equal(ed._toggleInlineFormat(kind), true, kind);
    assert.equal(p.textContent, text, kind + ": no markers added");
    assert.equal(caretOffset(p), text.length, kind + ": caret past the closer");
    ed.cleanup();
  }
});

test("hybrid: the button again just past the run steps back in", { skip: dom.skip }, () => {
  const text = "plain **bold** after";
  const { ed, p } = hybrid(text, 14);
  ed._toggleInlineFormat("bold");
  assert.equal(p.textContent, text);
  assert.equal(caretOffset(p), 12, "before the closer again");
  ed._toggleInlineFormat("bold");
  assert.equal(caretOffset(p), 14, "and out");
  ed.cleanup();
});

test("hybrid: at a run's start the caret steps out before the opener", { skip: dom.skip }, () => {
  const { ed, p } = hybrid("a **bold** b", 4);
  ed._toggleInlineFormat("bold");
  assert.equal(p.textContent, "a **bold** b");
  assert.equal(caretOffset(p), 2);
  ed.cleanup();
});

test("hybrid: inside a run the button splits it; again, it joins back", { skip: dom.skip }, () => {
  const { ed, p } = hybrid("**bold**", 4);
  ed._toggleInlineFormat("bold");
  assert.equal(p.textContent, "**bo****ld**");
  assert.equal(caretOffset(p), 6, "between the closer and the new opener");
  ed._toggleInlineFormat("bold");
  assert.equal(p.textContent, "**bold**");
  assert.equal(caretOffset(p), 4);
  ed.cleanup();
});

test("hybrid: a split left with nothing typed joins back when the caret moves", { skip: dom.skip }, () => {
  const { ed, p } = hybrid("**bold**", 4);
  ed._toggleInlineFormat("bold");
  caret(p.firstChild, 0);
  ed._dropEmptyPair();
  assert.equal(p.textContent, "**bold**");
  ed.cleanup();
});

test("hybrid: a split typed into keeps the typed text out of the format", { skip: dom.skip }, () => {
  const { ed, p } = hybrid("**bold**", 4);
  ed._toggleInlineFormat("bold");
  p.firstChild.insertData(6, "x");
  caret(p.firstChild, 7);
  ed._dropEmptyPair();
  assert.equal(p.textContent, "**bo**x**ld**");
  ed.cleanup();
});

test("hybrid: away from any run the button still opens an empty pair", { skip: dom.skip }, () => {
  const { ed, p } = hybrid("**bold** plain", 12);
  ed._toggleInlineFormat("bold");
  assert.equal(p.textContent, "**bold** pla****in");
  ed.cleanup();
});
