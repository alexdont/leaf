"use strict";

// A hand-typed preserved tag becomes its atomic chip when the cursor
// leaves the line — the same pretty form a full page reload produces.
// Before this, only the toolbar's insert path built chips live; a typed
// <Embed ... /> sat as raw text until someone refreshed the page.

const test = require("node:test");
const assert = require("node:assert/strict");

const { skip, editor } = require("./support/dom.cjs");

function chipEditor() {
  const e = editor("<p>x</p>", "hybrid");
  e._preserveTags = ["embed", "hero"];
  return e;
}

test("a typed self-closing tag exits to its chip", { skip }, () => {
  const e = chipEditor();
  const block = e._renderBlockFromSource('<Embed src="/demos/leaf" title="Try it" />');

  const chip = block.querySelector(".leaf-atomic");
  assert.ok(chip, "atomic chip rendered");
  assert.equal(chip.getAttribute("contenteditable"), "false");
  assert.equal(
    chip.getAttribute("data-leaf-raw"),
    '<Embed src="/demos/leaf" title="Try it" />',
    "the verbatim source rides the chip for serialization"
  );
  e.cleanup();
});

test("a typed block-form tag exits to its chip", { skip }, () => {
  const e = chipEditor();
  const block = e._renderBlockFromSource("<Hero title=\"Hi\">body words</Hero>");

  assert.ok(block.querySelector(".leaf-atomic"), "atomic chip rendered");
  e.cleanup();
});

test("an unlisted tag stays plain text", { skip }, () => {
  const e = chipEditor();
  const block = e._renderBlockFromSource('<Widget src="/x" />');

  assert.equal(block.querySelector(".leaf-atomic"), null);
  assert.ok(block.textContent.includes("<Widget"), "raw text preserved");
  e.cleanup();
});

test("a tag inside prose exits to an inline chip, with the prose around it", { skip }, () => {
  const e = chipEditor();
  const block = e._renderBlockFromSource('before <Embed src="/x" /> after');

  // The server draws a tag inside a line as an inline chip. Left as text
  // here it was written back escaped (`\\<Embed`), and the tag was lost
  // (Leaf #32).
  const chip = block.querySelector(".leaf-atomic");
  assert.ok(chip, "inline chip rendered");
  assert.ok(chip.classList.contains("leaf-atomic-inline"));
  assert.equal(chip.getAttribute("data-leaf-raw"), '<Embed src="/x" />');
  assert.equal(block.firstChild.nodeValue, "before ");
  assert.equal(block.lastChild.nodeValue, " after");
  e.cleanup();
});
