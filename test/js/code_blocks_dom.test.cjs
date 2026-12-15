"use strict";

// Code blocks: getting code back out of one, typing in one, and hybrid
// mode's fences.
//
// - Remove Formatting, Backspace at the block's start and the code-block
//   button make the code paragraphs, one per line (Remove Formatting only
//   the lines it covers). Nothing did before: removeFormat broke the block
//   apart around the selected line, Backspace joined the first line onto the
//   paragraph above as inline code.
// - Enter is a new line in the code (it left the block, its <code> taken
//   for inline code); Enter on an empty last line leaves it. Tab indents.
// - Hybrid shows ```lang / ``` while the caret is in the block, as it shows
//   `# ` on a heading: the language is edited there, and a fence taken
//   apart makes the code paragraphs.
// - Saved code keeps its first line's indentation (it was trimmed), and a
//   fence longer than any it contains.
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

function key(e, k, extra) {
  let prevented = false;
  const ev = Object.assign({ key: k, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault() { prevented = true; }, stopPropagation() {} }, extra || {});
  const handled = e._codeBlockKeydown(ev);
  return handled && prevented;
}

const blocks = (e) =>
  [...e._visualEl.children].map((b) => b.tagName.toLowerCase() + ":" + JSON.stringify(b.textContent)).join(" ");

const PRE = '<p>Intro</p><pre><code class="language-js">one\n  two\nthree\n</code></pre><p>End</p>';

test("saved code keeps its first line's indentation, and outlasts its own fences", { skip: dom.skip }, () => {
  const e = dom.editor('<pre><code class="language-py">    indented\nx\n</code></pre>', "visual");
  assert.equal(e._currentMarkdown(), "```py\n    indented\nx\n```");
  e.cleanup();
  const f = dom.editor("<pre><code>a\n```\nb\n</code></pre>", "visual");
  assert.equal(f._currentMarkdown(), "````\na\n```\nb\n````");
  f.cleanup();
});

test("Remove Formatting with the caret in a code block makes all its lines paragraphs", { skip: dom.skip }, () => {
  const e = dom.editor(PRE, "visual");
  caretIn(e._visualEl.querySelector("code").firstChild, 5);
  e._clearFormatting();
  assert.equal(blocks(e), 'p:"Intro" p:"one" p:"  two" p:"three" p:"End"');
  e.cleanup();
});

test("Remove Formatting over one line makes that line a paragraph; the rest stays code", { skip: dom.skip }, () => {
  const e = dom.editor(PRE, "visual");
  const t = e._visualEl.querySelector("code").firstChild;
  const r = document.createRange();
  r.setStart(t, 4);
  r.setEnd(t, 9);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);
  const had = document.execCommand;
  document.execCommand = () => true; // the rest of the clear: the browser's
  e._clearFormatting();
  document.execCommand = had;
  assert.equal(blocks(e), 'p:"Intro" pre:"one\\n" p:"  two" pre:"three\\n" p:"End"');
  assert.equal(e._visualEl.querySelectorAll("pre code.language-js").length, 2, "both parts keep the language");
  e.cleanup();
});

test("Backspace at a code block's start makes it paragraphs", { skip: dom.skip }, () => {
  const e = dom.editor(PRE, "visual");
  caretIn(e._visualEl.querySelector("code").firstChild, 0);
  assert.ok(key(e, "Backspace"));
  assert.equal(blocks(e), 'p:"Intro" p:"one" p:"  two" p:"three" p:"End"');
  e.cleanup();
});

test("Enter is a new line in the code, at a line's end too", { skip: dom.skip }, () => {
  const e = dom.editor(PRE, "visual");
  const code = e._visualEl.querySelector("code");
  caretIn(code.firstChild, 3);
  assert.ok(key(e, "Enter"));
  assert.equal(code.textContent, "one\n\n  two\nthree\n");
  assert.equal(e._visualEl.querySelectorAll("pre").length, 1, "still one block");
  e.cleanup();
});

test("Enter on an empty last line leaves the block, taking the empty line with it", { skip: dom.skip }, () => {
  const e = dom.editor(PRE, "visual");
  const code = e._visualEl.querySelector("code");
  caretIn(code.firstChild, "one\n  two\nthree".length);
  key(e, "Enter");
  assert.equal(code.textContent, "one\n  two\nthree\n\n");
  key(e, "Enter");
  assert.equal(code.textContent, "one\n  two\nthree\n");
  assert.equal(blocks(e), 'p:"Intro" pre:"one\\n  two\\nthree\\n" p:"" p:"End"');
  e.cleanup();
});

test("Enter in an empty code block makes it a paragraph", { skip: dom.skip }, () => {
  const e = dom.editor("<pre><code>\n</code></pre>", "visual");
  caretIn(e._visualEl.querySelector("code").firstChild, 0);
  key(e, "Enter");
  assert.equal(blocks(e), 'p:""');
  e.cleanup();
});

test("Tab indents the code by two spaces; Shift+Tab takes them off", { skip: dom.skip }, () => {
  const e = dom.editor(PRE, "visual");
  const code = e._visualEl.querySelector("code");
  caretIn(code.firstChild, 0);
  assert.ok(key(e, "Tab"));
  assert.equal(code.textContent, "  one\n  two\nthree\n");
  key(e, "Tab", { shiftKey: true });
  assert.equal(code.textContent, "one\n  two\nthree\n");
  e.cleanup();
});

test("ArrowDown at the end of a code block with nothing below makes a line to type on", { skip: dom.skip }, () => {
  const e = dom.editor("<p>Intro</p><pre><code>a\nb\n</code></pre>", "visual");
  caretIn(e._visualEl.querySelector("code").firstChild, 2);
  assert.ok(key(e, "ArrowDown"));
  assert.equal(blocks(e), 'p:"Intro" pre:"a\\nb\\n" p:""');
  e.cleanup();
});

test("a code block's <code> is not inline code (no backticks added to it)", { skip: dom.skip }, () => {
  const e = dom.editor("<p>a <code>x</code></p><pre><code>y\n</code></pre>", "visual");
  const [inline, block] = e._visualEl.querySelectorAll("code");
  assert.equal(e._isFormattingElement(inline), true);
  assert.equal(e._isFormattingElement(block), false);
  e.cleanup();
});

test("hybrid: the fences show while the caret is in the block, and go when it leaves", { skip: dom.skip }, () => {
  const e = dom.editor(PRE, "hybrid");
  const pre = e._visualEl.querySelector("pre");
  caretIn(e._visualEl.querySelector("code").firstChild, 1);
  e._syncCodeFences();
  assert.equal(pre.textContent, "```js\none\n  two\nthree\n```");
  assert.equal(e._currentMarkdown(), "Intro\n\n```js\none\n  two\nthree\n```\n\nEnd", "saved as it was");
  caretIn(e._visualEl.querySelector("p").firstChild, 1);
  e._syncCodeFences();
  assert.equal(pre.textContent, "one\n  two\nthree\n");
  assert.equal(pre.hasAttribute("data-leaf-fence"), false);
  e.cleanup();
});

test("hybrid: the language is changed on the opening fence", { skip: dom.skip }, () => {
  const e = dom.editor(PRE, "hybrid");
  caretIn(e._visualEl.querySelector("code").firstChild, 1);
  e._syncCodeFences();
  const open = e._visualEl.querySelector(".leaf-code-fence");
  open.firstChild.nodeValue = "```python\n";
  assert.match(e._currentMarkdown(), /```python\none/);
  caretIn(e._visualEl.querySelector("p").firstChild, 1);
  e._syncCodeFences();
  const pre = e._visualEl.querySelector("pre");
  assert.equal(pre.getAttribute("data-language"), "python");
  assert.equal(pre.querySelector("code").className, "language-python");
  e.cleanup();
});

test("hybrid: a fence taken apart stops being code; only what was deleted goes", { skip: dom.skip }, () => {
  const e = dom.editor(PRE, "hybrid");
  caretIn(e._visualEl.querySelector("code").firstChild, 1);
  e._syncCodeFences();
  e._visualEl.querySelector(".leaf-code-fence").firstChild.nodeValue = "``js\n";
  caretIn(e._visualEl.querySelector("p").firstChild, 1);
  e._syncCodeFences();
  assert.equal(blocks(e), 'p:"Intro" p:"``js" p:"one" p:"  two" p:"three" p:"```" p:"End"');
  const md = e._currentMarkdown();
  assert.match(md, /^Intro\n\n\\`\\`js\n\n/, "what is left of the opening fence, kept as text");
  assert.match(md, /\n\n\\`\\`\\`\n\nEnd$/, "the closing fence, untouched, kept as text");
  e.cleanup();
});

test("code made text is read as markdown: a list in it is a list, not `1\\. one`", { skip: dom.skip }, () => {
  const e = dom.editor('<p>Intro</p><pre><code>1. one\n2. two\n</code></pre>', "visual");
  let sent = null;
  e.pushEventTo = (_el, event, payload, reply) => {
    sent = { event, text: payload.text };
    reply({ html: "<ol>\n<li>one</li>\n<li>two</li>\n</ol>\n" });
  };
  caretIn(e._visualEl.querySelector("code").firstChild, 0);
  e._clearFormatting();
  assert.deepEqual(sent, { event: "render_paste", text: "1. one\n2. two" });
  assert.equal(blocks(e), 'p:"Intro" ol:"onetwo"');
  assert.equal(e._currentMarkdown(), "Intro\n\n1. one\n2. two");
  e.cleanup();
});

test("a fence taken apart: only its code is sent for rendering; what is left of the fences stays as it is", { skip: dom.skip }, () => {
  const e = dom.editor('<p>Intro</p><pre><code class="language-js">1. one\n</code></pre>', "hybrid");
  let sent = null;
  e.pushEventTo = (_el, _event, payload) => { sent = payload.text; };
  caretIn(e._visualEl.querySelector("code").firstChild, 1);
  e._syncCodeFences();
  e._visualEl.querySelector(".leaf-code-fence").firstChild.nodeValue = "``js\n";
  caretIn(e._visualEl.querySelector("p").firstChild, 1);
  e._syncCodeFences();
  assert.equal(sent, "1. one");
  assert.equal(blocks(e), 'p:"Intro" p:"``js" p:"1. one" p:"```"');
  e.cleanup();
});

test("putting the backtick back makes the code block again, from the blocks' markdown", { skip: dom.skip }, () => {
  const e = dom.editor("<p>Intro</p><p>```js</p><ol><li>one</li><li>two</li></ol><p>```</p><p>End</p>", "hybrid");
  assert.ok(e._joinCodeFence(e._visualEl.children[1]));
  assert.equal(blocks(e), 'p:"Intro" pre:"1. one\\n2. two\\n" p:"End"');
  const pre = e._visualEl.querySelector("pre");
  assert.equal(pre.getAttribute("data-language"), "js");
  assert.equal(e._currentMarkdown(), "Intro\n\n```js\n1. one\n2. two\n```\n\nEnd");
  e.cleanup();
});

test("a fence line without a partner stays text", { skip: dom.skip }, () => {
  const e = dom.editor("<p>``js</p><p>one</p><p>```</p>", "hybrid");
  assert.equal(e._joinCodeFence(e._visualEl.children[0]), false, "two backticks are no fence");
  assert.equal(e._joinCodeFence(e._visualEl.children[2]), false, "a closing fence with no opening one");
  e.cleanup();
});

test("hybrid: a fence line is shown as typed, not escaped", { skip: dom.skip }, () => {
  const e = dom.editor("<p>``js</p>", "hybrid");
  const p = e._visualEl.firstChild;
  caretIn(p.firstChild, 1);
  const src = e._enterSourceMode(p);
  assert.equal((src || p).textContent, "``js");
  e.cleanup();
});

test("hybrid: text typed in front of the closing fence is one more line of code", { skip: dom.skip }, () => {
  const e = dom.editor(PRE, "hybrid");
  caretIn(e._visualEl.querySelector("code").firstChild, 1);
  e._syncCodeFences();
  const fences = e._visualEl.querySelectorAll(".leaf-code-fence");
  fences[1].firstChild.nodeValue = "four```";
  caretIn(e._visualEl.querySelector("p").firstChild, 1);
  e._syncCodeFences();
  assert.equal(blocks(e), 'p:"Intro" pre:"one\\n  two\\nthree\\nfour\\n" p:"End"');
  e.cleanup();
});

test("hybrid: Backspace right after the opening fence makes the code paragraphs (it joined the first line onto the fence)", { skip: dom.skip }, () => {
  const e = dom.editor(PRE, "hybrid");
  caretIn(e._visualEl.querySelector("code").firstChild, 1);
  e._syncCodeFences();
  const open = e._visualEl.querySelector(".leaf-code-fence");
  caretIn(open.nextSibling, 0);
  assert.ok(key(e, "Backspace"));
  assert.equal(blocks(e), 'p:"Intro" p:"one" p:"  two" p:"three" p:"End"');
  e.cleanup();
});

test("a caret left in the editor itself beside a stray <br> goes back to the end of the block before", { skip: dom.skip }, () => {
  const e = dom.editor("<p>Intro</p>", "visual");
  e._visualEl.appendChild(document.createElement("br"));
  caretIn(e._visualEl, 1);
  assert.ok(e._caretBackIntoABlock());
  assert.equal(e._visualEl.innerHTML, "<p>Intro</p>");
  const s = window.getSelection();
  assert.equal(s.anchorNode.textContent, "Intro");
  assert.equal(s.anchorOffset, 5);
  e.cleanup();
});

test("hybrid, live: a fence broken as it is typed ends the block at once, the caret staying on what is left of it", { skip: dom.skip }, () => {
  const e = dom.editor(PRE, "hybrid");
  e.pushEventTo = () => {};
  caretIn(e._visualEl.querySelector("code").firstChild, 1);
  e._syncCodeFences();
  const open = e._visualEl.querySelector(".leaf-code-fence");
  open.firstChild.nodeValue = "``js\n";
  caretIn(open.firstChild, 2);
  assert.equal(e._liveCodeFence(), true);
  assert.equal(blocks(e), 'p:"Intro" p:"``js" p:"one" p:"  two" p:"three" p:"```" p:"End"');
  const s = window.getSelection();
  assert.equal(s.anchorNode.textContent, "``js");
  assert.equal(s.anchorOffset, 2);
  e.cleanup();
});

test("hybrid, live: the backtick typed back makes the block at once, the caret on its fence", { skip: dom.skip }, () => {
  const e = dom.editor("<p>Intro</p><p>```js</p><ol><li>one</li></ol><p>```</p><p>End</p>", "hybrid");
  const p = e._visualEl.children[1];
  caretIn(p.firstChild, 3);
  assert.equal(e._liveCodeFence(), true);
  const pre = e._visualEl.querySelector("pre");
  assert.ok(pre && pre.hasAttribute("data-leaf-fence"), "a code block, fences shown");
  assert.equal(pre.textContent, "```js\n1. one\n```");
  const s = window.getSelection();
  assert.ok(pre.querySelector(".leaf-code-fence").contains(s.anchorNode), "caret on the opening fence");
  assert.equal(s.anchorOffset, 3);
  e.cleanup();
});

test("hybrid: arriving by ArrowDown puts the caret before the opening fence; by ArrowUp after the closing one", { skip: dom.skip }, () => {
  for (const [key, want] of [["ArrowDown", "start"], ["ArrowUp", "end"]]) {
    const e = dom.editor(PRE, "hybrid");
    caretIn(e._visualEl.querySelector("code").firstChild, 5);
    e._lastArrow = { key, at: Date.now() };
    e._syncCodeFences();
    const fences = e._visualEl.querySelectorAll(".leaf-code-fence");
    const s = window.getSelection();
    if (want === "start") {
      assert.ok(fences[0].contains(s.anchorNode));
      assert.equal(s.anchorOffset, 0);
    } else {
      assert.ok(fences[1].contains(s.anchorNode));
      assert.equal(s.anchorOffset, fences[1].textContent.length);
    }
    e.cleanup();
  }
});

test("ArrowUp from the line below a code block goes into it (Chrome jumped over it)", { skip: dom.skip }, () => {
  const e = dom.editor(PRE, "visual");
  const end = e._visualEl.lastElementChild;
  caretIn(end.firstChild, 2);
  let prevented = false;
  assert.ok(e._arrowIntoCodeBlock({ key: "ArrowUp", preventDefault() { prevented = true; } }));
  assert.ok(prevented);
  const s = window.getSelection();
  assert.ok(e._visualEl.querySelector("pre").contains(s.anchorNode), "in the code");
  assert.equal(e._textOffsetWithin(e._visualEl.querySelector("code"), s.anchorNode, s.anchorOffset), "one\n  two\nthree".length, "at the end of its last line");
  caretIn(e._visualEl.firstElementChild.firstChild, 2);
  assert.ok(e._arrowIntoCodeBlock({ key: "ArrowDown", preventDefault() {} }));
  assert.equal(window.getSelection().anchorOffset, 0, "from above: at its start");
  e.cleanup();
});

test("the code-block button over several lines makes one block of all of them", { skip: dom.skip }, () => {
  const e = dom.editor("<p>Intro</p><p>one</p><ul><li>two</li><li>three</li></ul><p>four</p><p>End</p>", "visual");
  const r = document.createRange();
  r.setStart(e._visualEl.children[1].firstChild, 1);
  r.setEnd(e._visualEl.children[3].firstChild, 2);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);
  e._insertCodeBlock();
  assert.equal(blocks(e), 'p:"Intro" pre:"one\\n- two\\n- three\\nfour\\n" p:"End"', "a line each, no blank lines between");
  assert.equal(e._currentMarkdown(), "Intro\n\n```\none\n- two\n- three\nfour\n```\n\nEnd");
  e.cleanup();
});

test("…and over several items of one list, the list", { skip: dom.skip }, () => {
  const e = dom.editor("<ol><li>one</li><li>two</li></ol><p>End</p>", "visual");
  const r = document.createRange();
  const lis = e._visualEl.querySelectorAll("li");
  r.setStart(lis[0].firstChild, 0);
  r.setEnd(lis[1].firstChild, 3);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);
  e._insertCodeBlock();
  assert.equal(blocks(e), 'pre:"1. one\\n2. two\\n" p:"End"');
  e.cleanup();
});

test("…an empty line that was typed stays an empty line in the code", { skip: dom.skip }, () => {
  const e = dom.editor("<p>a</p><p><br></p><p>b</p>", "visual");
  const r = document.createRange();
  r.setStart(e._visualEl.children[0].firstChild, 0);
  r.setEnd(e._visualEl.children[2].firstChild, 1);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);
  e._insertCodeBlock();
  assert.equal(blocks(e), 'pre:"a\\n\\nb\\n"');
  e.cleanup();
});

test("Backspace on an empty first line of code takes that line, not the block", { skip: dom.skip }, () => {
  for (const mode of ["visual", "hybrid"]) {
    const e = dom.editor("<p>Intro</p><pre><code>\n- one\n- two\n</code></pre>", mode);
    const code = e._visualEl.querySelector("code");
    if (mode === "hybrid") {
      caretIn(code.firstChild, 1);
      e._syncCodeFences();
      caretIn(e._visualEl.querySelector(".leaf-code-fence").nextSibling, 0);
    } else {
      caretIn(code.firstChild, 0);
    }
    assert.ok(key(e, "Backspace"), mode);
    assert.equal(e._visualEl.querySelectorAll("pre").length, 1, mode + ": still a code block");
    assert.deepEqual(e._codeBlockLines(e._visualEl.querySelector("pre")), ["- one", "- two"], mode);
    e.cleanup();
  }
});

test("a selection from the end of the line above, or over an empty line, adds no empty first line", { skip: dom.skip }, () => {
  for (const html of ["<p>Intro</p><ul><li>a</li><li>b</li></ul>", "<p><br></p><ul><li>a</li><li>b</li></ul>"]) {
    const e = dom.editor(html, "visual");
    const r = document.createRange();
    const firstP = e._visualEl.children[0];
    if (firstP.firstChild.nodeType === 3) r.setStart(firstP.firstChild, firstP.firstChild.length);
    else r.setStart(firstP, 0);
    r.setEnd(e._visualEl.querySelectorAll("li")[1].firstChild, 1);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(r);
    e._insertCodeBlock();
    const pre = e._visualEl.querySelector("pre");
    assert.deepEqual(e._codeBlockLines(pre), ["- a", "- b"], html);
    e.cleanup();
  }
});

// Found in the release review: Shift+Tab with the caret inside a line's
// indent sent the caret up to the end of the line above.
test("Shift+Tab with the caret in the indent keeps it on its line", { skip: dom.skip }, () => {
  const e = dom.editor("<pre><code>one\n  two\n</code></pre>", "visual");
  const code = e._visualEl.querySelector("code");
  const r = document.createRange();
  r.setStart(code.firstChild, 5); // "one\n |  two"
  r.collapse(true);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);
  let prevented = false;
  e._codeBlockKeydown({ key: "Tab", shiftKey: true, ctrlKey: false, metaKey: false, altKey: false, preventDefault() { prevented = true; }, stopPropagation() {} });
  assert.ok(prevented);
  assert.equal(code.textContent, "one\ntwo\n");
  const s = window.getSelection();
  const pre = document.createRange();
  pre.setStart(code, 0);
  pre.setEnd(s.anchorNode, s.anchorOffset);
  assert.equal(pre.toString().length, 4, "at the start of its own line");
  e.cleanup();
});

// A click into a code block shows its fences only after a double click's
// time: shown at once, the ``` line pushed the code down a line between the
// two clicks, and the second landed on the line above (a space, or another
// word).
test("hybrid: a click into a code block shows its fences after a moment, not under the pointer", { skip: dom.skip }, () => {
  const e = dom.editor(PRE, "hybrid");
  const pre = e._visualEl.querySelector("pre");
  e._fenceHoldUntil = Date.now() + 10000; // as a mousedown in the block sets it
  caretIn(e._visualEl.querySelector("code").firstChild, 1);
  e._syncCodeFences();
  assert.equal(pre.hasAttribute("data-leaf-fence"), false, "not yet");
  e._fenceHoldUntil = Date.now() - 1; // the hold is over
  e._syncCodeFences();
  assert.equal(pre.hasAttribute("data-leaf-fence"), true, "then shown");
  e.cleanup();
});

// The rendered blocks come back after the caret was put where it was: it
// stays on the same character (it went to the end of the block).
test("code made text: the caret stays on its character when the rendered blocks come", { skip: dom.skip }, () => {
  const e = dom.editor("<p>Intro</p><pre><code>say **big** words\n</code></pre>", "visual");
  let reply = null;
  e.pushEventTo = (_el, _event, _payload, cb) => { reply = cb; };
  const pre = e._visualEl.querySelector("pre");
  const paras = e._codeLinesToParagraphs(pre, 0, 0);
  const t = paras[0].firstChild;
  const sel = window.getSelection();
  const at = (node, o) => { const r = document.createRange(); r.setStart(node, o); r.collapse(true); sel.removeAllRanges(); sel.addRange(r); };
  at(t, t.nodeValue.indexOf("ords")); // say **big** w|ords
  reply({ html: "<p>say <strong>big</strong> words</p>" });
  const r = sel.getRangeAt(0);
  const p = e._visualEl.querySelectorAll("p")[1];
  const before = document.createRange(); before.setStart(p, 0); before.setEnd(r.startContainer, r.startOffset);
  assert.equal(before.toString(), "say big w", "caret before \"ords\"");
  e.cleanup();
});

test("code made text: a caret after a space stays after it", { skip: dom.skip }, () => {
  const e = dom.editor("<p>Intro</p><pre><code>say **big** words\n</code></pre>", "visual");
  let reply = null;
  e.pushEventTo = (_el, _event, _payload, cb) => { reply = cb; };
  const paras = e._codeLinesToParagraphs(e._visualEl.querySelector("pre"), 0, 0);
  const t = paras[0].firstChild;
  const sel = window.getSelection();
  const r0 = document.createRange(); r0.setStart(t, t.nodeValue.indexOf("words")); r0.collapse(true); sel.removeAllRanges(); sel.addRange(r0);
  reply({ html: "<p>say <strong>big</strong> words</p>" });
  const r = sel.getRangeAt(0);
  const p = e._visualEl.querySelectorAll("p")[1];
  const before = document.createRange(); before.setStart(p, 0); before.setEnd(r.startContainer, r.startOffset);
  assert.equal(before.toString(), "say big ", "caret before \"words\"");
  e.cleanup();
});

test("code made text: a selection stays over the same words when the rendered blocks come", { skip: dom.skip }, () => {
  const e = dom.editor("<p>Intro</p><pre><code>say **big** words\n</code></pre>", "visual");
  let reply = null;
  e.pushEventTo = (_el, _event, _payload, cb) => { reply = cb; };
  const paras = e._codeLinesToParagraphs(e._visualEl.querySelector("pre"), 0, 0);
  const t = paras[0].firstChild;
  const sel = window.getSelection();
  const r0 = document.createRange();
  r0.setStart(t, t.nodeValue.indexOf("words")); r0.setEnd(t, t.nodeValue.length);
  sel.removeAllRanges(); sel.addRange(r0);
  reply({ html: "<p>say <strong>big</strong> words</p>" });
  assert.equal(String(window.getSelection()), "words");
  e.cleanup();
});

// The fences hybrid shows around a code block are not text the caret is
// counted in: they go when the block is made text again, and the caret came
// back three characters (the ```) too far.
test("hybrid: the caret in a code block is read the same with its fences shown", { skip: dom.skip }, () => {
  const e = dom.editor(PRE, "hybrid");
  const pre = e._visualEl.querySelector("pre");
  const code = () => e._visualEl.querySelector("code");
  const firstCodeText = () => [...code().childNodes].find((n) => n.nodeType === 3);
  caretIn(firstCodeText(), 2);
  const hidden = e._captureBlockCaret();
  e._fenceHoldUntil = 0;
  e._syncCodeFences();
  assert.equal(pre.hasAttribute("data-leaf-fence"), true);
  caretIn(firstCodeText(), 2);
  assert.equal(firstCodeText().nodeValue.slice(0, 2), "on", "caret is after \"on\" both times");
  assert.deepEqual(e._captureBlockCaret(), hidden);
  e.cleanup();
});

// Enter right after the closing fence (```|) opens a new line below the
// block, as after any other block. It was taken for a new code line, past
// the fence, so nothing happened. Right before the opening fence (|```js)
// it opens one above. Either way the block and its code stay as they were.
test("hybrid: Enter after the closing fence makes a new line below the block; before the opening fence, above it", { skip: dom.skip }, () => {
  for (const [where, want] of [
    ["end", 'p:"Intro" pre:"one\\n  two\\nthree\\n" p:"" p:"End"'],
    ["start", 'p:"Intro" p:"" pre:"one\\n  two\\nthree\\n" p:"End"']
  ]) {
    const e = dom.editor(PRE, "hybrid");
    caretIn(e._visualEl.querySelector("code").firstChild, 1);
    e._syncCodeFences();
    const fences = e._visualEl.querySelectorAll(".leaf-code-fence");
    assert.equal(fences.length, 2, "fences shown");
    if (where === "end") caretIn(fences[1].firstChild, fences[1].textContent.length);
    else caretIn(fences[0].firstChild, 0);
    assert.equal(key(e, "Enter"), true, where + ": handled");
    const s = window.getSelection();
    const p = s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement;
    assert.equal(p.tagName, "P", where + ": caret in a paragraph");
    assert.equal(p.textContent, "", where + ": an empty one");
    e._syncCodeFences();
    assert.equal(blocks(e), want, where);
    assert.equal(e._currentMarkdown().includes("```js\none\n  two\nthree\n```"), true, where + ": code unchanged");
    e.cleanup();
  }
});

// The cases next to it keep their meaning: Enter in the middle of the
// closing fence, or before it, is still a line in the code.
test("hybrid: Enter just before the closing fence is still a new code line", { skip: dom.skip }, () => {
  const e = dom.editor(PRE, "hybrid");
  caretIn(e._visualEl.querySelector("code").firstChild, 1);
  e._syncCodeFences();
  const close = e._visualEl.querySelectorAll(".leaf-code-fence")[1];
  const code = e._visualEl.querySelector("code");
  const before = code.textContent;
  // The closing span starts with its own "\n" when the code has none.
  const at = close.textContent.indexOf("`");
  caretIn(close.firstChild, at);
  key(e, "Enter");
  assert.equal(e._visualEl.querySelectorAll("pre").length, 1);
  assert.equal(code.textContent.length, before.length + 1, "one newline added inside the block");
  e.cleanup();
});
