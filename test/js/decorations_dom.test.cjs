"use strict";

// Decorations on the editor handle: words a plugin underlines (a grammar
// check), drawn with the CSS Custom Highlight API, kept by their words across
// edits and redraws, dropped when the words are gone, pressed for a card,
// and replaced as one undo step. Also textBlocks(), what a checker reads.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");
const { skip } = dom;

function decoEditor(html) {
  const e = dom.editor(html, "visual");
  const wrap = document.createElement("div");
  document.body.appendChild(wrap);
  wrap.appendChild(e._visualEl);
  e.el = wrap;
  e.sent = [];
  e.captures = 0;
  e._historyCaptureNow = () => { e.captures++; };
  e._exitAllSourceMode = () => {};
  e.pushEventTo = (_el, event, payload) => e.sent.push([event, payload]);
  // The Highlight API, as a browser has it.
  window.Highlight = class {
    constructor() { this.ranges = []; }
    add(r) { this.ranges.push(r); }
  };
  window.CSS = { highlights: new Map() };
  e._setupHolds();
  e._setupDecorations();
  const cleanup = e.cleanup;
  e.cleanup = () => {
    e._decoTeardown();
    e._holdTeardown();
    cleanup();
    wrap.remove();
    delete window.Highlight;
    delete window.CSS;
  };
  e.api = e._publicApi();
  return e;
}

const blocks = (e) => Array.from(e._visualEl.children);
const painted = (key) => {
  const h = window.CSS.highlights.get(key);
  return h ? h.ranges.map((r) => r.toString()) : [];
};

test("textBlocks: the text a checker reads, without code, rules or chips", { skip }, () => {
  const e = decoEditor(
    "<h2>Title</h2><p>Teh <strong>cat</strong>.</p><pre><code>x = 1</code></pre><hr>" +
      "<ul><li>one</li><li>two</li></ul><p><br></p><div contenteditable=\"false\">chip</div>"
  );
  assert.deepEqual(e.api.textBlocks(), [
    { block: 0, text: "Title", tag: "h2" },
    { block: 1, text: "Teh cat.", tag: "p" },
    { block: 4, text: "one\ntwo", tag: "ul" }
  ]);
  e.cleanup();
});

test("decorate underlines words by quote or offsets, one highlight per set and kind", { skip }, () => {
  const e = decoEditor("<p>Teh <strong>cat</strong> wasnt here, wasnt it.</p><p>Fine.</p>");
  const n = e.api.decorate("check", [
    { id: "a", block: 0, quote: "Teh", kind: "spelling", data: { fix: "The" } },
    { id: "b", block: 0, quote: "wasnt", occurrence: 1, kind: "grammar" },
    { id: "c", block: 0, start: 4, end: 7, kind: "style" },
    { id: "gone", block: 0, quote: "nowhere", kind: "spelling" },
    { id: "nb", block: 9, quote: "x" }
  ]);
  assert.equal(n, 3);
  assert.deepEqual(painted("leaf-check-spelling"), ["Teh"]);
  assert.deepEqual(painted("leaf-check-style"), ["cat"]);
  const b = e.api.decorations("check").find((d) => d.id === "b");
  assert.equal(b.start, "Teh cat wasnt here, ".length, "the second one");
  assert.deepEqual(e.api.decorations("check").find((d) => d.id === "a").data, { fix: "The" });
  // The document is untouched, and so is what the host is sent.
  assert.equal(e._visualEl.innerHTML, "<p>Teh <strong>cat</strong> wasnt here, wasnt it.</p><p>Fine.</p>");
  e.cleanup();
});

test("kept by its words across an edit; dropped, with onDrop, when they change", { skip }, () => {
  const e = decoEditor("<p>Teh cat sat.</p>");
  const dropped = [];
  e.api.decorate("check", [
    { id: "a", block: 0, quote: "Teh", kind: "spelling" },
    { id: "b", block: 0, quote: "sat", kind: "grammar" }
  ], { onDrop: (item) => dropped.push(item.id) });
  // Text typed before it: it moves with its words.
  blocks(e)[0].firstChild.insertData(0, "So ");
  e._decoRefresh();
  assert.equal(e.api.decorations("check").find((d) => d.id === "a").start, 3);
  // Its words edited: gone.
  const t = blocks(e)[0].firstChild;
  t.data = t.data.replace("sat", "sits");
  e._decoRefresh();
  assert.deepEqual(dropped, ["b"]);
  assert.deepEqual(e.api.decorations("check").map((d) => d.id), ["a"]);
  assert.deepEqual(painted("leaf-check-grammar"), []);
  e.cleanup();
});

test("a whole redraw (an undo, an answer) finds them again by position and words", { skip }, () => {
  const e = decoEditor("<p>One.</p><p>Teh cat.</p>");
  e.api.decorate("check", [{ id: "a", block: 1, quote: "Teh", kind: "spelling" }]);
  e._visualEl.innerHTML = "<p>One.</p><p>Teh cat.</p>";
  e._holdRefresh();
  assert.deepEqual(painted("leaf-check-spelling"), ["Teh"]);
  e.cleanup();
});

test("hidden, not dropped, while its block is open as source", { skip }, () => {
  const e = decoEditor("<p><strong>Big</strong> wasnt.</p>");
  const dropped = [];
  e.api.decorate("check", [{ id: "a", block: 0, quote: "Big wasnt", kind: "grammar" }], {
    onDrop: () => dropped.push(1)
  });
  blocks(e)[0].setAttribute("data-leaf-source", "");
  blocks(e)[0].innerHTML = "**Big** wasnt.";
  e._decoRefresh();
  assert.deepEqual(dropped, []);
  assert.deepEqual(painted("leaf-check-grammar"), []);
  blocks(e)[0].removeAttribute("data-leaf-source");
  blocks(e)[0].innerHTML = "<strong>Big</strong> wasnt.";
  e._decoRefresh();
  assert.deepEqual(painted("leaf-check-grammar"), ["Big wasnt"]);
  e.cleanup();
});

test("replaceDecorated puts the fix in as one undo step, keeping the formatting", { skip }, () => {
  const e = decoEditor("<p>The <strong>clints</strong> wasnt sure.</p>");
  e.api.decorate("check", [
    { id: "a", block: 0, quote: "clints", kind: "spelling" },
    { id: "b", block: 0, quote: "wasnt", kind: "grammar" }
  ]);
  assert.equal(e.api.replaceDecorated("check", "a", "clients"), true);
  assert.equal(blocks(e)[0].innerHTML, "The <strong>clients</strong> wasnt sure.");
  assert.equal(e.captures, 2, "before and after: one undo step");
  // The other one still sits on its words.
  assert.deepEqual(painted("leaf-check-grammar"), ["wasnt"]);
  assert.equal(e.api.replaceDecorated("check", "b", "weren't"), true);
  assert.equal(blocks(e)[0].innerHTML, "The <strong>clients</strong> weren't sure.");
  assert.deepEqual(e.api.decorations("check"), []);
  assert.equal(e.api.replaceDecorated("check", "b", "x"), false, "gone");
  e._readonly = true;
  e.api.decorate("check", [{ id: "c", block: 0, quote: "sure", kind: "style" }]);
  assert.equal(e.api.replaceDecorated("check", "c", "certain"), false, "read-only");
  e.cleanup();
});

test("an empty replacement removes the words", { skip }, () => {
  const e = decoEditor("<p>It is is fine.</p>");
  e.api.decorate("check", [{ id: "a", block: 0, quote: "is ", occurrence: 1, kind: "grammar" }]);
  e.api.replaceDecorated("check", "a", "");
  assert.equal(blocks(e)[0].textContent, "It is fine.");
  e.cleanup();
});

test("a press on underlined words calls onClick with the item and its box", { skip }, async () => {
  const e = decoEditor("<p>Teh cat.</p>");
  const clicks = [];
  e.api.decorate("check", [{ id: "a", block: 0, quote: "Teh", kind: "spelling" }], {
    onClick: (item, rect) => clicks.push([item.id, item.text, rect.left])
  });
  const proto = window.Range.prototype;
  const had = proto.getClientRects;
  proto.getClientRects = function () {
    return this.toString() === "Teh" ? [{ left: 10, top: 10, right: 40, bottom: 30 }] : [];
  };
  try {
    const press = (x, y) =>
      e._visualEl.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true, clientX: x, clientY: y }));
    press(200, 20);
    const ev = new window.MouseEvent("mousedown", { bubbles: true, cancelable: true, clientX: 20, clientY: 20 });
    e._visualEl.dispatchEvent(ev);
    assert.equal(ev.defaultPrevented, true, "the caret does not move into the words");
    await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual(clicks, [["a", "Teh", 10]]);
  } finally {
    proto.getClientRects = had;
  }
  e.cleanup();
});

test("undecorate takes one or the whole set away; teardown clears the highlights", { skip }, () => {
  const e = decoEditor("<p>Teh cat wasnt.</p>");
  e.api.decorate("check", [
    { id: "a", block: 0, quote: "Teh", kind: "spelling" },
    { id: "b", block: 0, quote: "wasnt", kind: "spelling" }
  ]);
  e.api.undecorate("check", "a");
  assert.deepEqual(painted("leaf-check-spelling"), ["wasnt"]);
  e.api.undecorate("check");
  assert.equal(window.CSS.highlights.size, 0);
  e.api.decorate("check", [{ id: "b", block: 0, quote: "wasnt", kind: "spelling" }]);
  e._decoTeardown();
  assert.equal(window.CSS.highlights.size, 0);
  e.cleanup();
});

test("a press on words with no onClick is the editor's as usual", { skip }, () => {
  const e = decoEditor("<p>Teh cat.</p>");
  e.api.decorate("check", [{ id: "a", block: 0, quote: "Teh", kind: "spelling" }]);
  const proto = window.Range.prototype;
  const had = proto.getClientRects;
  proto.getClientRects = function () {
    return this.toString() === "Teh" ? [{ left: 10, top: 10, right: 40, bottom: 30 }] : [];
  };
  try {
    const ev = new window.MouseEvent("mousedown", { bubbles: true, cancelable: true, clientX: 20, clientY: 20 });
    e._visualEl.dispatchEvent(ev);
    assert.equal(ev.defaultPrevented, false);
  } finally {
    proto.getClientRects = had;
  }
  e.cleanup();
});
