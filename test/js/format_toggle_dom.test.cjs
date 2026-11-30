"use strict";

// Toggling Bold / Italic / Strike on a selection.
//
// - Hybrid mode (reported by the maintainer): Ctrl+B on a selection bolded it
//   but dropped the selection, and Ctrl+B again on the reselected word left
//   it bold — `execCommand` split the `<strong>` around its own `**` marker
//   spans and the halves serialized back to `**word**`. A source block now
//   toggles the markers in the markdown itself.
// - Leaf #11: a double-click selection whose ends sit just outside the
//   `<strong>` was read as "not all bold" by the browser command, so Bold
//   bolded again instead of unbolding. Such a selection is now unwrapped by
//   Leaf.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

function toggle(text, s, e, delim) {
  const ed = dom.editor("<p>x</p>", "hybrid");
  const out = ed._toggleInlineMarkdown(text, s, e, delim, ed._scanInlineMatches(text));
  ed.cleanup();
  return out && { text: out.text, selected: out.text.slice(out.start, out.end) };
}

test("wraps a plain selection and keeps it on the same text", { skip: dom.skip }, () => {
  assert.deepEqual(toggle("a plain b", 2, 7, "**"), { text: "a **plain** b", selected: "plain" });
  assert.deepEqual(toggle("a plain b", 2, 7, "*"), { text: "a *plain* b", selected: "plain" });
  assert.deepEqual(toggle("a plain b", 2, 7, "~~"), { text: "a ~~plain~~ b", selected: "plain" });
});

test("edge whitespace stays outside the markers", { skip: dom.skip }, () => {
  assert.deepEqual(toggle("a plain b", 1, 8, "**"), { text: "a **plain** b", selected: "plain" });
});

test("unwraps a selected run, with or without its markers", { skip: dom.skip }, () => {
  assert.deepEqual(toggle("a **plain** b", 4, 9, "**"), { text: "a plain b", selected: "plain" });
  assert.deepEqual(toggle("a **plain** b", 2, 11, "**"), { text: "a plain b", selected: "plain" });
  assert.deepEqual(toggle("a *plain* b", 3, 8, "*"), { text: "a plain b", selected: "plain" });
});

test("unbolding part of a run keeps the rest bold", { skip: dom.skip }, () => {
  assert.deepEqual(toggle("**one two**", 6, 9, "**"), { text: "**one** two", selected: "two" });
  assert.deepEqual(toggle("**one two three**", 6, 9, "**"), {
    text: "**one** two **three**",
    selected: "two"
  });
});

test("a half-bold selection turns all bold", { skip: dom.skip }, () => {
  assert.deepEqual(toggle("x **bold** and more", 0, 19, "**"), {
    text: "**x bold and more**",
    selected: "x bold and more"
  });
});

test("bold-italic loses only the toggled half", { skip: dom.skip }, () => {
  assert.deepEqual(toggle("***bi***", 3, 5, "**"), { text: "*bi*", selected: "bi" });
  assert.deepEqual(toggle("***bi***", 3, 5, "*"), { text: "**bi**", selected: "bi" });
});

test("a whitespace-only selection is nothing to format", { skip: dom.skip }, () => {
  assert.equal(toggle("a  b", 1, 3, "**"), null);
});

// A hybrid source block, as `_refreshSourceBlock` builds it, with the word
// selected: Ctrl+B twice is bold, then plain, and the selection survives both.
test("Ctrl+B twice in a hybrid source block", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>a plain b</p>", "hybrid");
  const p = ed._visualEl.querySelector("p");
  ed._sourceBlock = p;
  p.setAttribute("data-leaf-source", "p");
  delete ed._refreshSourceBlock;
  let pushed = 0;
  ed._debouncedPushVisualChange = () => pushed++;

  const select = (word) => {
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      if (n.parentElement.closest(".leaf-source-marker")) continue;
      const i = n.nodeValue.indexOf(word);
      if (i < 0) continue;
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + word.length);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(r);
      return;
    }
    throw new Error("no " + word);
  };

  select("plain");
  assert.equal(ed._toggleInlineFormat("bold"), true);
  assert.equal(p.textContent, "a **plain** b");
  assert.equal(window.getSelection().toString(), "plain");

  select("plain");
  assert.equal(ed._toggleInlineFormat("bold"), true);
  assert.equal(p.textContent, "a plain b");
  assert.equal(window.getSelection().toString(), "plain");
  assert.equal(pushed, 2);
  ed.cleanup();
});

// Leaf #11: the selection starts at the end of the text before the
// `<strong>` and ends at the start of the text after it.
test("unbolds a word whose selection ends sit just outside the strong", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>A <strong>bold</strong> word.</p>");
  const p = ed._visualEl.querySelector("p");
  const r = document.createRange();
  r.setStart(p.firstChild, 2);
  r.setEnd(p.lastChild, 0);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);

  assert.equal(ed._toggleInlineFormat("bold"), true);
  assert.equal(p.innerHTML, "A bold word.");
  assert.equal(window.getSelection().toString(), "bold");
  ed.cleanup();
});

test("unbolding the middle of a strong keeps both ends bold", { skip: dom.skip }, () => {
  const ed = dom.editor("<p><strong>one <em>two</em> three</strong></p>");
  const em = ed._visualEl.querySelector("em");
  const r = document.createRange();
  r.selectNodeContents(em);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);

  assert.equal(ed._toggleInlineFormat("bold"), true);
  assert.equal(
    ed._visualEl.querySelector("p").innerHTML,
    "<strong>one </strong><em>two</em><strong> three</strong>"
  );
  ed.cleanup();
});

test("a selection reaching past the strong is left to the browser", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>A <strong>bold</strong> word.</p>");
  const p = ed._visualEl.querySelector("p");
  const r = document.createRange();
  r.setStart(p.firstChild, 0);
  r.setEnd(p.lastChild, 3);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);

  assert.equal(ed._toggleInlineFormat("bold"), false);
  ed.cleanup();
});

function toggleNested(text, s, e, delim) {
  const ed = dom.editor("<p>x</p>", "hybrid");
  const out = ed._toggleInlineMarkdown(text, s, e, delim, ed._nestedInlineMatches(text, 0));
  ed.cleanup();
  return out && out.text;
}

test("unbolds a run inside a link's text", { skip: dom.skip }, () => {
  const t = "A [link **word**](https://x.example) here";
  const at = t.indexOf("word");
  assert.equal(toggleNested(t, at, at + 4, "**"), "A [link word](https://x.example) here");
});

test("unitalicises a run inside a strikethrough", { skip: dom.skip }, () => {
  const t = "~~a *b* c~~";
  assert.equal(toggleNested(t, 5, 6, "*"), "~~a b c~~");
});
