"use strict";

// Leaf #31-#39, found on 0.14.1 in PhoenixKit Publishing.

const { test } = require("node:test");
const assert = require("node:assert/strict");
const dom = require("./support/dom.cjs");

const skip = dom.skip;

function md(e) {
  return window.LeafEditorHelpers
    ? window.LeafEditorHelpers.htmlToMarkdown(e._visualEl.innerHTML)
    : e._currentMarkdown();
}

// A hybrid editor whose source engine runs for real.
function hybrid(html, tags) {
  const e = dom.editor(html, "hybrid");
  const base = dom.hook();
  e._refreshSourceBlock = base._refreshSourceBlock;
  e._updateSourceBlock = base._updateSourceBlock;
  e._preserveTags = tags || [];
  return e;
}

function caretAt(node, offset) {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

// Put the caret at the end of `block` (which opens it as source), type
// `text` there, and leave the block.
function visit(e, block, text) {
  caretAt(block, block.childNodes.length);
  const source = e._enterSourceMode(block);
  const sel = window.getSelection();
  const range = sel.getRangeAt(0);
  const typed = document.createTextNode(text);
  range.insertNode(typed);
  caretAt(typed, text.length);
  e._refreshSourceBlock();
  const open = e._sourceBlock;
  const openHtml = open.innerHTML;
  e._exitSourceMode(open);
  e._sourceBlock = null;
  return { source, openHtml };
}

// ---- #31 ---------------------------------------------------------------

test("#31: inline HTML survives an edit of its paragraph in hybrid mode", { skip }, () => {
  const e = hybrid("<p>x <sup>2</sup> and <sub>3</sub> end</p>");
  visit(e, e._visualEl.firstChild, "Q");

  assert.equal(e._visualEl.innerHTML, "<p>x <sup>2</sup> and <sub>3</sub> endQ</p>");
  e.cleanup();
});

test("#31: underline, highlight and key tags survive too", { skip }, () => {
  const e = hybrid("<p>a <u>b</u> <mark>c</mark> <kbd>d</kbd> e</p>");
  visit(e, e._visualEl.firstChild, "Q");

  assert.equal(
    e._visualEl.innerHTML,
    "<p>a <u>b</u> <mark>c</mark> <kbd>d</kbd> eQ</p>"
  );
  e.cleanup();
});

test("#31: the tags are markers of the run while the paragraph is open", { skip }, () => {
  const e = hybrid("<p>x <sup>2</sup> end</p>");
  const seen = visit(e, e._visualEl.firstChild, "Q");

  const holder = document.createElement("div");
  holder.innerHTML = seen.openHtml;
  const sup = holder.querySelector("sup");
  assert.ok(sup, "drawn as a <sup> while open");
  assert.equal(sup.textContent, "<sup>2</sup>");
  assert.equal(sup.querySelectorAll(".leaf-source-marker").length, 2);
  e.cleanup();
});

test("#31: an inline image survives an edit of its paragraph", { skip }, () => {
  const e = hybrid('<p>Pic <img src="https://example.com/a.png" alt="alt"> here</p>');
  const seen = visit(e, e._visualEl.firstChild, "W");

  assert.ok(/<img/.test(seen.openHtml), "the picture is shown while the paragraph is open");
  const p = e._visualEl.firstChild;
  const img = p.querySelector("img");
  assert.ok(img, "still there after leaving");
  assert.equal(img.getAttribute("src"), "https://example.com/a.png");
  assert.equal(img.getAttribute("alt"), "alt");
  assert.equal(p.textContent, "Pic  hereW");
  e.cleanup();
});

test("#31: a sized image keeps its size, and a linked one its link", { skip }, () => {
  const e = hybrid(
    '<p>A <img src="/a.png" alt="" width="120" data-align="left"> B ' +
      '<a href="https://example.com/"><img src="/b.png" alt="b"></a> C</p>'
  );
  visit(e, e._visualEl.firstChild, "!");

  const imgs = e._visualEl.querySelectorAll("img");
  assert.equal(imgs.length, 2);
  assert.equal(imgs[0].getAttribute("width"), "120");
  assert.equal(imgs[0].getAttribute("data-align"), "left");
  assert.equal(imgs[1].parentNode.tagName, "A");
  assert.equal(imgs[1].parentNode.getAttribute("href"), "https://example.com/");
  e.cleanup();
});

test("#31: an image inside a code span is text", { skip }, () => {
  const e = hybrid("<p>x</p>");
  const block = e._renderBlockFromSource("see `![a](/b.png)` there");

  assert.equal(block.querySelector("img"), null);
  assert.equal(block.querySelector("code").textContent, "![a](/b.png)");
  e.cleanup();
});

test("#31: an image with a script URL stays text", { skip }, () => {
  const e = hybrid("<p>x</p>");
  const block = e._renderBlockFromSource("bad ![a](javascript:alert(1)) one");

  assert.equal(block.querySelector("img"), null);
  e.cleanup();
});

// ---- #32 ---------------------------------------------------------------

test("#32: <sup> text in a source block becomes a superscript, not escaped text", { skip }, () => {
  const e = hybrid("<p>x</p>");
  const block = e._renderBlockFromSource("sup <sup>word</sup> end");

  assert.equal(block.innerHTML, "sup <sup>word</sup> end");
  e._visualEl.innerHTML = "";
  e._visualEl.appendChild(block);
  assert.equal(md(e).trim(), "sup <sup>word</sup> end");
  e.cleanup();
});

test("#32: a superscript holds other formatting", { skip }, () => {
  const e = hybrid("<p>x</p>");
  const block = e._renderBlockFromSource("a <sup>**b** c</sup> d");

  assert.equal(block.innerHTML, "a <sup><strong>b</strong> c</sup> d");
  e.cleanup();
});

test("#32: an inline preserved tag keeps its chip through an edit", { skip }, () => {
  const chip =
    '<span class="leaf-atomic leaf-atomic-inline" contenteditable="false" ' +
    'data-leaf-raw="<Note note=&quot;n&quot;>the phrase</Note>" data-leaf-tag="Note">' +
    '<span class="leaf-atomic-name">Note</span><span class="leaf-atomic-value">the phrase</span></span>';
  const e = hybrid("<p>Text with " + chip + " inside it.</p>", ["note"]);
  const seen = visit(e, e._visualEl.firstChild, "Q");

  assert.ok(/leaf-atomic-inline/.test(seen.openHtml), "a chip while the paragraph is open");
  const kept = e._visualEl.querySelector(".leaf-atomic");
  assert.ok(kept, "a chip after leaving");
  assert.equal(kept.getAttribute("data-leaf-raw"), '<Note note="n">the phrase</Note>');
  assert.equal(
    md(e).trim(),
    'Text with <Note note="n">the phrase</Note> inside it.Q'
  );
  e.cleanup();
});

test("#32: a tag typed into a line is a chip; alone on its line it waits", { skip }, () => {
  const e = hybrid("<p>x</p>", ["note"]);

  const inline = e._scanInlineMatches('a <Note note="n">p</Note> b');
  assert.equal(inline.length, 1);
  assert.equal(inline[0].pattern.type, "atom");
  assert.equal(inline[0].raw, '<Note note="n">p</Note>');

  assert.deepEqual(e._scanInlineMatches('<Note note="n">p</Note>'), []);
  assert.deepEqual(e._scanInlineMatches("a <Other>p</Other> b"), []);
  e.cleanup();
});

test("#31: offsets count an image as its source", { skip }, () => {
  const e = hybrid('<p>ab <img src="/a.png" alt="x"> cd</p>');
  const p = e._visualEl.firstChild;
  caretAt(p.lastChild, 3);
  e._enterSourceMode(p);

  const block = e._sourceBlock;
  const sel = window.getSelection().getRangeAt(0);
  // "ab ![x](/a.png) cd": the caret is at its end.
  assert.equal(e._textOffsetInBlock(block, sel.startContainer, sel.startOffset), 18);
  assert.equal(e._sourceTextOf(block), "ab ![x](/a.png) cd");

  const after = e._sourceTextPosition(block, 16, true);
  assert.equal(after.node.nodeValue.slice(after.offset), "cd");
  e.cleanup();
});

// ---- #31: deleting next to an image --------------------------------------

test("#31: Backspace after an image removes the image whole", { skip }, () => {
  const e = hybrid('<p>ab <img src="/a.png" alt="x"> cd</p>');
  e._maybeHandleSourceDelete = dom.hook()._maybeHandleSourceDelete;
  const p = e._visualEl.firstChild;
  caretAt(p.lastChild, 0);
  e._enterSourceMode(p);

  assert.equal(e._maybeHandleSourceDelete(true, false), true);
  assert.equal(e._sourceTextOf(e._sourceBlock), "ab  cd");
  assert.equal(e._sourceBlock.querySelector("img"), null);
  e.cleanup();
});

// ---- #33 ---------------------------------------------------------------

const VIDEO =
  '<p><span class="leaf-atomic leaf-atomic-block" contenteditable="false" ' +
  'data-leaf-raw="<Video url=&quot;&quot;>cap</Video>" data-leaf-tag="Video">' +
  '<span class="leaf-atomic-name">Video</span></span></p>';

function key(name, opts) {
  return new window.KeyboardEvent(
    "keydown",
    Object.assign({ key: name, bubbles: true, cancelable: true }, opts || {})
  );
}

test("#33: Backspace at the start of the line after a block selects the block", { skip }, () => {
  const e = dom.editor("<p>Intro.</p>" + VIDEO + "<p>sdafgh</p>");
  const after = e._visualEl.lastChild;
  caretAt(after.firstChild, 0);

  const ev = key("Backspace");
  assert.equal(e._maybeSelectChipBeside(ev), true);
  assert.ok(ev.defaultPrevented);
  const chip = e._visualEl.querySelector(".leaf-atomic");
  assert.ok(chip.classList.contains("leaf-atomic-selected"));
  assert.equal(e._visualEl.children.length, 3, "nothing deleted, nothing joined");

  // The second press deletes the block and only the block.
  assert.equal(e._atomicSelectionKeydown(key("Backspace")), true);
  assert.equal(e._visualEl.querySelector(".leaf-atomic"), null);
  assert.equal(e._visualEl.firstChild.textContent, "Intro.");
  assert.equal(e._visualEl.lastChild.textContent, "sdafgh");
  e.cleanup();
});

test("#33: Delete at the end of the line before a block selects it too", { skip }, () => {
  const e = dom.editor("<p>Intro.</p>" + VIDEO + "<p>sdafgh</p>");
  caretAt(e._visualEl.firstChild.firstChild, 6);

  assert.equal(e._maybeSelectChipBeside(key("Delete")), true);
  assert.ok(e._visualEl.querySelector(".leaf-atomic-selected"));
  e.cleanup();
});

test("#33: not in the middle of a line, and not next to an ordinary paragraph", { skip }, () => {
  const e = dom.editor("<p>Intro.</p>" + VIDEO + "<p>sdafgh</p><p>more</p>");
  const ps = e._visualEl.children;

  caretAt(ps[2].firstChild, 3);
  assert.equal(e._maybeSelectChipBeside(key("Backspace")), false);

  caretAt(ps[3].firstChild, 0);
  assert.equal(e._maybeSelectChipBeside(key("Backspace")), false);

  caretAt(ps[2].firstChild, 0);
  assert.equal(e._maybeSelectChipBeside(key("Backspace", { ctrlKey: true })), false);
  e.cleanup();
});

test("#33: an empty line after a block is removed, and the block selected", { skip }, () => {
  const e = dom.editor("<p>Intro.</p>" + VIDEO + "<p><br></p><p>more</p>");
  caretAt(e._visualEl.children[2], 0);

  assert.equal(e._maybeSelectChipBeside(key("Backspace")), true);
  assert.equal(e._visualEl.children.length, 3);
  assert.ok(e._visualEl.querySelector(".leaf-atomic-selected"));
  e.cleanup();
});

// ---- #35 ---------------------------------------------------------------

function markdownOf(html) {
  const e = dom.editor(html);
  const out = e._currentMarkdown();
  e.cleanup();
  return out;
}

const TABLE =
  "<thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table>";

test("#35: an unchanged table is written back as it was written", { skip }, () => {
  const src = "| a | b |\n|---|---|\n| 1 | 2 |";
  assert.equal(
    markdownOf('<table data-leaf-src="' + src.replace(/\n/g, "&#10;") + '">' + TABLE + "<p>next</p>"),
    src + "\n\nnext"
  );

  const tight = "|a|b|\n|:--|--:|\n|1|2|";
  const aligned = TABLE.replace("<th>a", '<th align="left">a').replace("<th>b", '<th align="right">b');
  assert.equal(
    markdownOf('<table data-leaf-src="' + tight.replace(/\n/g, "&#10;") + '">' + aligned),
    tight
  );
});

test("#35: a changed table is written in the editor's form", { skip }, () => {
  const src = "| a | b |\n|---|---|\n| 1 | 2 |";
  assert.equal(
    markdownOf(
      '<table data-leaf-src="' + src.replace(/\n/g, "&#10;") + '">' + TABLE.replace("<td>2", "<td>changed")
    ),
    "| a | b |\n| --- | --- |\n| 1 | changed |"
  );
  // No source kept: as before.
  assert.equal(markdownOf("<table>" + TABLE), "| a | b |\n| --- | --- |\n| 1 | 2 |");
});

test("#35: blank lines inside a code block are kept", { skip }, () => {
  assert.equal(
    markdownOf("<pre><code>a\n\n\n\nb</code></pre><p>next</p>"),
    "```\na\n\n\n\nb\n```\n\nnext"
  );
  // Outside one they are still one blank line.
  assert.equal(markdownOf("<p>a</p>\n\n\n\n<p>b</p>"), "a\n\nb");
});

test("#35: a space before a line break is not stored", { skip }, () => {
  assert.equal(markdownOf("<p>Hello <br>xworld.</p>"), "Hello\nxworld.");
  // A bare list marker keeps its space.
  assert.equal(markdownOf("<ul><li>one</li><li></li><li>three</li></ul>"), "- one\n- \n- three");
  // Spaces in code are the code's.
  assert.equal(markdownOf("<pre><code>a  \nb</code></pre>"), "```\na  \nb\n```");
});

test("#35: the line that comes with an inserted rule is not an empty line", { skip }, () => {
  assert.equal(markdownOf("<p>intro</p><hr data-leaf-seat><p><br></p><p>next</p>"), "intro\n\n---\n\nnext");
  // One the writer made is.
  assert.equal(markdownOf("<p>intro</p><hr><p><br></p><p>next</p>"), "intro\n\n---\n\n\nnext");
});

test("#35: an unused seat goes when the caret leaves; a used one stays", { skip }, () => {
  const e = dom.editor("<p>intro</p><hr data-leaf-seat><p><br></p><p>next</p>");
  caretAt(e._visualEl.children[2], 0);
  e._tidySeats();
  assert.equal(e._visualEl.children.length, 4, "kept while the caret is in it");

  caretAt(e._visualEl.lastChild.firstChild, 1);
  e._tidySeats();
  assert.equal(e._visualEl.innerHTML, "<p>intro</p><hr><p>next</p>");
  e.cleanup();

  const last = dom.editor("<p>intro</p><hr data-leaf-seat><p><br></p>");
  caretAt(last._visualEl.firstChild.firstChild, 1);
  last._tidySeats();
  assert.equal(last._visualEl.children.length, 3, "at the end of the document it stays");
  last.cleanup();
});

test("#35: Backspace at the start of a nested item's text takes it out one level", { skip }, () => {
  const e = hybrid("<ul><li>one<ul><li>two<ul><li>three</li></ul></li></ul></li></ul>");
  const base = dom.hook();
  e._maybeHandleSourceDelete = base._maybeHandleSourceDelete;
  const three = e._visualEl.querySelector("ul ul ul li");
  caretAt(three.firstChild, 0);
  e._enterSourceMode(three);

  assert.equal(e._maybeHandleSourceDelete(true, false), true);
  assert.equal(e._currentMarkdown(), "- one\n  - two\n  - three");
  e.cleanup();
});

test("#35: Backspace at the start of a top-level item's text makes it a paragraph", { skip }, () => {
  const e = hybrid("<ul><li>one</li><li>two</li><li>three</li></ul>");
  e._maybeHandleSourceDelete = dom.hook()._maybeHandleSourceDelete;
  const two = e._visualEl.querySelectorAll("li")[1];
  caretAt(two.firstChild, 0);
  e._enterSourceMode(two);

  assert.equal(e._maybeHandleSourceDelete(true, false), true);
  assert.equal(e._currentMarkdown(), "- one\n\ntwo\n\n- three");
  e.cleanup();
});

test("#35: undo's step keeps the caret of the moment the edit began", { skip }, () => {
  const e = dom.editor("<p>first</p><p>second</p>");
  const base = dom.hook();
  e._historyCaptureNow = base._historyCaptureNow;
  e._historyCapture = base._historyCapture;
  e._historyInit();
  caretAt(e._visualEl.lastChild.firstChild, 6);
  e._historyCaptureNow("start");
  const before = JSON.stringify(e._history[e._historyIndex].selection);

  // The caret moves with no edit, and then a key is pressed.
  caretAt(e._visualEl.firstChild.firstChild, 5);
  e._historyNoteCaret();
  const after = JSON.stringify(e._history[e._historyIndex].selection);

  assert.equal(e._history.length, 1, "no step of its own");
  assert.notEqual(after, before, "the step now holds the caret where the edit begins");
  e.cleanup();
});

// ---- #36 ---------------------------------------------------------------

test("#36: a selected block is parked again when the browser dropped the selection", { skip }, () => {
  const e = dom.editor("<p>Intro.</p>" + VIDEO + "<p>after</p>");
  const chip = e._visualEl.querySelector(".leaf-atomic");
  e._selectAtomicChip(chip);

  window.getSelection().removeAllRanges();
  assert.equal(e._reparkAtomicSelection(), true);
  const r = window.getSelection().getRangeAt(0);
  assert.equal(r.startContainer.childNodes[r.startOffset], chip);

  // Still parked: nothing to do.
  assert.equal(e._reparkAtomicSelection(), false);

  // A selection made somewhere else since is left alone.
  const text = e._visualEl.lastChild.firstChild;
  const other = document.createRange();
  other.setStart(text, 0);
  other.setEnd(text, 3);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(other);
  assert.equal(e._reparkAtomicSelection(), false);
  e.cleanup();
});
