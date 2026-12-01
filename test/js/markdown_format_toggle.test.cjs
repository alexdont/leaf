"use strict";

// Bold / Italic / Strike (and the other inline formats) toggle in markdown
// mode, and combine with one another in every mode.
//
// - Markdown mode (reported by the maintainer): Bold on `**word**` wrapped it
//   again (`****word****`) instead of taking the bold off, from the toolbar;
//   Ctrl+B did nothing at all in the textarea.
// - Every mode: taking one format off a word that carries another one
//   inside it split the run around the other's markers — Bold, Strike, then
//   Bold again gave `**~~**word**~~**`.
// - Ctrl+Shift+X (strikethrough) never fired: with Shift held the key is
//   reported as "X".
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

// Applies `seq` (delimiters) to the word `word` of `text`, as the hybrid
// source toggle does, and returns each step's text with the selection shown
// as [brackets].
function steps(text, word, seq) {
  const ed = dom.editor("<p>x</p>", "hybrid");
  let s = text.indexOf(word);
  let e = s + word.length;
  const out = [];
  for (const d of seq) {
    const r = ed._toggleInlineMarkdown(text, s, e, d, ed._nestedInlineMatches(text, 0));
    text = r.text;
    s = r.start;
    e = r.end;
    out.push(text.slice(0, s) + "[" + text.slice(s, e) + "]" + text.slice(e));
  }
  ed.cleanup();
  return out;
}

test("formats combine and come off in any order, the others kept", { skip: dom.skip }, () => {
  assert.deepEqual(steps("a word b", "word", ["**", "~~", "**", "~~"]), [
    "a **[word]** b",
    "a **~~[word]~~** b",
    "a ~~[word]~~ b",
    "a [word] b"
  ]);
  assert.deepEqual(steps("a word b", "word", ["~~", "**", "~~", "**"]), [
    "a ~~[word]~~ b",
    "a ~~**[word]**~~ b",
    "a **[word]** b",
    "a [word] b"
  ]);
  assert.deepEqual(steps("a word b", "word", ["**", "*", "~~", "**", "*", "~~"]), [
    "a **[word]** b",
    "a ***[word]*** b",
    "a ***~~[word]~~*** b",
    "a *~~[word]~~* b",
    "a ~~[word]~~ b",
    "a [word] b"
  ]);
  assert.deepEqual(steps("a word b", "word", ["*", "**", "~~", "*", "~~", "**"]).slice(3), [
    "a **~~[word]~~** b",
    "a **[word]** b",
    "a [word] b"
  ]);
});

test("a format comes off past a superscript, subscript or spoiler inside it", { skip: dom.skip }, () => {
  assert.deepEqual(steps("a **<sub>word</sub>** b", "word", ["**"]), ["a <sub>[word]</sub> b"]);
  assert.deepEqual(steps("a ~~||word||~~ b", "word", ["~~"]), ["a ||[word]|| b"]);
});

test("text beside the selection inside the run still keeps the format", { skip: dom.skip }, () => {
  assert.deepEqual(steps("**one ~~two~~**", "two", ["**"]), ["**one** ~~[two]~~"]);
});

// ── Markdown mode: the textarea ─────────────────────────────────────────────

function textarea(value, s, e) {
  const ed = dom.editor("<p>x</p>", "markdown");
  const ta = document.createElement("textarea");
  document.body.appendChild(ta);
  ta.value = value;
  ta.setSelectionRange(s, e === undefined ? s : e);
  let pushed = null;
  Object.assign(ed, {
    _getMarkdownTextarea: () => ta,
    _debouncedPushMarkdownChange: (v) => { pushed = v; }
  });
  const shown = () =>
    ta.value.slice(0, ta.selectionStart) + "[" +
    ta.value.slice(ta.selectionStart, ta.selectionEnd) + "]" +
    ta.value.slice(ta.selectionEnd);
  return {
    ed, ta, shown,
    pushed: () => pushed,
    select: (w, nth = 0) => {
      let i = -1;
      for (let k = 0; k <= nth; k++) i = ta.value.indexOf(w, i + 1);
      ta.setSelectionRange(i, i + w.length);
    },
    act: (action) => { ed._execMarkdownToolbarAction(action); return shown(); },
    key: (key, mods = {}) => {
      const ev = new window.KeyboardEvent("keydown", Object.assign({ key, ctrlKey: true, cancelable: true }, mods));
      const handled = ed._maybeFormatShortcutTextarea(ev);
      return { handled, prevented: ev.defaultPrevented, shown: shown() };
    },
    cleanup: () => { ta.remove(); ed.cleanup(); }
  };
}

test("the toolbar's Bold takes the bold off again, and keeps the selection", { skip: dom.skip }, () => {
  const t = textarea("one word here", 4, 8);
  assert.equal(t.act("bold"), "one **[word]** here");
  assert.equal(t.act("bold"), "one [word] here");
  assert.equal(t.pushed(), "one word here", "the change is sent");
  t.cleanup();
});

test("Ctrl+B, Ctrl+I and Ctrl+Shift+X toggle in the textarea", { skip: dom.skip }, () => {
  const t = textarea("one word here", 4, 8);
  assert.deepEqual(t.key("b"), { handled: true, prevented: true, shown: "one **[word]** here" });
  assert.equal(t.key("i").shown, "one ***[word]*** here");
  assert.equal(t.key("X", { shiftKey: true }).shown, "one ***~~[word]~~*** here");
  assert.equal(t.key("b").shown, "one *~~[word]~~* here");
  assert.equal(t.key("I", { metaKey: true, ctrlKey: false }).shown, "one ~~[word]~~ here", "Cmd, and a capital key");
  assert.equal(t.key("x", { shiftKey: true }).shown, "one [word] here");
  assert.equal(t.key("c").handled, false, "other shortcuts are left alone");
  assert.equal(t.key("b", { altKey: true }).handled, false);
  t.cleanup();
});

test("a read-only textarea is not changed by the shortcut", { skip: dom.skip }, () => {
  const t = textarea("one word here", 4, 8);
  t.ed._readonly = true;
  assert.deepEqual(t.key("b"), { handled: true, prevented: true, shown: "one [word] here" });
  t.cleanup();
});

test("a line's block markers are never formatted", { skip: dom.skip }, () => {
  const t = textarea("# Title\n- item\n> quote\n1. num\n- [ ] task", 0, 0);
  t.ta.setSelectionRange(0, 7);
  assert.equal(t.act("bold"), "# **[Title]**\n- item\n> quote\n1. num\n- [ ] task");
  t.ta.setSelectionRange(0, t.ta.value.length);
  t.act("bold");
  assert.equal(t.ta.value, "# **Title**\n- **item**\n> **quote**\n1. **num**\n- [ ] **task**");
  t.act("bold");
  assert.equal(t.ta.value, "# Title\n- item\n> quote\n1. num\n- [ ] task", "and all of it comes off again");
  t.cleanup();
});

test("several lines toggle together, in one direction", { skip: dom.skip }, () => {
  const t = textarea("line one\nline two", 5, 13);
  assert.equal(t.act("bold"), "line **[one**\n**line]** two");
  assert.equal(t.act("bold"), "line [one\nline] two");
  // One line already bold, one not: both end up bold, nothing doubled.
  t.ta.value = "**one** two\nthree";
  t.ta.setSelectionRange(0, t.ta.value.length);
  t.act("bold");
  assert.equal(t.ta.value, "**one two**\n**three**");
  // Both inside bold: both lose it.
  t.ta.setSelectionRange(6, 17);
  t.act("bold");
  assert.equal(t.ta.value, "**one** two\nthr**ee**");
  t.cleanup();
});

test("whitespace alone is left as it is", { skip: dom.skip }, () => {
  const t = textarea("a   b", 1, 4);
  assert.equal(t.act("bold"), "a[   ]b");
  t.cleanup();
});

test("code, superscript, subscript and spoiler toggle, alone and stacked", { skip: dom.skip }, () => {
  const t = textarea("one word here", 4, 8);
  assert.equal(t.act("code"), "one `[word]` here");
  assert.equal(t.act("code"), "one [word] here");
  assert.equal(t.act("subscript"), "one <sub>[word]</sub> here");
  assert.equal(t.act("spoiler"), "one <sub>||[word]||</sub> here");
  assert.equal(t.act("bold"), "one <sub>||**[word]**||</sub> here");
  assert.equal(t.act("superscript"), "one <sub>||**<sup>[word]</sup>**||</sub> here");
  // Off from the outside in, past the formats inside each.
  assert.equal(t.act("subscript"), "one ||**<sup>[word]</sup>**|| here");
  assert.equal(t.act("bold"), "one ||<sup>[word]</sup>|| here");
  assert.equal(t.act("spoiler"), "one <sup>[word]</sup> here");
  assert.equal(t.act("superscript"), "one [word] here");
  t.cleanup();
});

test("a selection that holds the markers loses them", { skip: dom.skip }, () => {
  const t = textarea("one <sup>word</sup> here", 0, 0);
  t.select("<sup>word</sup>");
  assert.equal(t.act("superscript"), "one [word] here");
  t.select("one");
  assert.equal(t.act("code"), "`[one]` word here");
  t.select("`one`");
  assert.equal(t.act("code"), "[one] word here");
  t.cleanup();
});

test("a caret gets an empty pair to type into, and an empty pair comes out", { skip: dom.skip }, () => {
  const t = textarea("ab", 1);
  assert.equal(t.act("bold"), "a**[]**b");
  assert.equal(t.act("bold"), "a[]b");
  assert.equal(t.act("italic"), "a*[]*b");
  assert.equal(t.act("italic"), "a[]b");
  t.cleanup();
});

test("a single `*` is not mistaken for half of a `**`", { skip: dom.skip }, () => {
  const t = textarea("a ****b", 4);
  // The caret sits between `**` and `**`: Italic adds its own pair.
  assert.equal(t.act("italic"), "a ***[]***b");
  t.cleanup();
});

test("a code block still wraps the selection in a fence", { skip: dom.skip }, () => {
  const t = textarea("x", 0, 1);
  t.ed._registerMarkdownHelpers();
  t.act("codeBlock");
  assert.equal(t.ta.value, "```\nx\n```");
  delete window.markdownFormat_test_editor_markdown;
  t.cleanup();
});

// ── Visual / hybrid: the strikethrough shortcut ────────────────────────────

test("Ctrl+Shift+X reaches the strikethrough toggle (the key is reported as \"X\")", { skip: dom.skip }, () => {
  const ed = dom.editor("<p>x</p>", "visual");
  const seen = [];
  ed._isInsideHeading = () => false;
  ed._toggleInlineFormat = (kind) => { seen.push(kind); return true; };
  for (const [key, mods] of [["X", { shiftKey: true }], ["b", {}], ["B", { metaKey: true, ctrlKey: false }], ["i", {}]]) {
    const ev = new window.KeyboardEvent("keydown", Object.assign({ key, ctrlKey: true, cancelable: true, bubbles: true }, mods));
    ed._onVisualKeydown(ev);
  }
  assert.deepEqual(seen, ["strike", "bold", "bold", "italic"]);
  ed.cleanup();
});

test("the textarea's own keydown listener runs the shortcut", { skip: dom.skip }, () => {
  const t = textarea("one word here", 4, 8);
  t.ed._maybeSubmit = () => false;
  t.ed._setupMarkdownTextarea();
  const ev = new window.KeyboardEvent("keydown", { key: "b", ctrlKey: true, cancelable: true, bubbles: true });
  t.ta.dispatchEvent(ev);
  assert.equal(t.shown(), "one **[word]** here");
  assert.equal(ev.defaultPrevented, true, "the browser does not also act on it");
  t.cleanup();
});
