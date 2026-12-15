"use strict";

// The email preset (`preset={:email}`): its slash menu, the Button (a link
// drawn as a button, `<a href class="leaf-button">`) and variables
// (`{{key}}`).
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

const VARS = [{ key: "first_name", label: "First name" }, { key: "order_id", label: "Order" }];

function emailEditor(html, mode) {
  const e = dom.editor(html || "<p>x</p>", mode || "visual");
  e.el.dataset.leafPreset = "email";
  e.el.dataset.leafVariables = JSON.stringify(VARS);
  e._readEmailOptions();
  return e;
}

// A markdown-mode editor over a real textarea.
function markdownEditor(value, caret) {
  const e = emailEditor("", "markdown");
  const ta = document.createElement("textarea");
  document.body.appendChild(ta);
  ta.value = value;
  ta.selectionStart = ta.selectionEnd = caret == null ? value.length : caret;
  e._getMarkdownTextarea = () => ta;
  e._debouncedPushMarkdownChange = () => {};
  e.ta = ta;
  const clean = e.cleanup;
  e.cleanup = () => { ta.remove(); clean(); };
  return e;
}

// Answer the next prompt with `values`.
function answerPrompt(e, values) {
  e._openTextPrompt = (opts) => {
    e.lastPrompt = opts;
    if (values) opts.onSubmit(values);
  };
}

test("email slash menu: the email tools, the Button on a line of its own, the variables everywhere", { skip: dom.skip }, () => {
  const e = emailEditor();
  const block = e._slashCommands("block").map((c) => c.action);
  for (const a of ["heading1", "heading2", "bold", "italic", "link", "bulletList", "orderedList",
                   "insert-image", "horizontalRule", "emailButton", "variable:first_name", "variable:order_id"]) {
    assert.ok(block.includes(a), "block has " + a);
  }
  for (const a of ["table", "codeBlock", "taskList", "callout", "detailsBlock", "blockquote",
                   "heading4", "strike", "code", "spoiler", "emoji", "symbols", "insert-video"]) {
    assert.ok(!block.includes(a), "block has no " + a);
  }
  const inline = e._slashCommands("inline").map((c) => c.action);
  assert.ok(!inline.includes("emailButton"), "no Button mid-line");
  assert.ok(inline.includes("variable:first_name"), "variables mid-line");
  const v = e._slashCommands("block").find((c) => c.action === "variable:first_name");
  assert.equal(v.label, "First name");
  assert.equal(v.hint, "{{first_name}}");
  e.cleanup();
});

test("email slash menu: no Button where links are denied", { skip: dom.skip }, () => {
  const e = emailEditor();
  e._denyLinks = true;
  const block = e._slashCommands("block").map((c) => c.action);
  assert.ok(!block.includes("emailButton"));
  assert.ok(!block.includes("link"));
  e.cleanup();
});

test("other presets keep their full slash menu", { skip: dom.skip }, () => {
  const e = dom.editor("<p>x</p>", "visual");
  e._readEmailOptions();
  const block = e._slashCommands("block").map((c) => c.action);
  assert.ok(block.includes("table") && block.includes("codeBlock"));
  assert.ok(!block.includes("emailButton"));
  e.cleanup();
});

test("a Button's source escapes its text and its link", { skip: dom.skip }, () => {
  const e = emailEditor();
  assert.equal(
    e._emailButtonSource('Fish & <chips>', 'https://x.test/?a=1&b="2"'),
    '<a href="https://x.test/?a=1&amp;b=&quot;2&quot;" class="leaf-button">Fish &amp; &lt;chips&gt;</a>'
  );
  assert.deepEqual(e._emailButtonParts('<a href="https://x.test/?a=1&amp;b=2" class="leaf-button">Fish &amp; chips</a>'),
    { label: "Fish & chips", url: "https://x.test/?a=1&b=2" });
  e.cleanup();
});

test("markdown mode: Insert Button puts it on a line of its own", { skip: dom.skip }, () => {
  const e = markdownEditor("Hello there");
  e._toolbarAnchor = () => null;
  answerPrompt(e, { label: "Shop now", url: "https://shop.test" });
  e._execToolbarAction("emailButton");
  assert.equal(e.lastPrompt.fields.length, 2);
  assert.equal(e.ta.value, 'Hello there\n\n<a href="https://shop.test" class="leaf-button">Shop now</a>\n');
  e.cleanup();
});

test("a Button's link may be a {{variable}}; a javascript: one, or none, is refused", { skip: dom.skip }, () => {
  for (const [url, ok] of [["{{unsubscribe_url}}", true], ["javascript:alert(1)", false], ["https://", false], ["", false]]) {
    const e = markdownEditor("");
    e._toolbarAnchor = () => null;
    answerPrompt(e, { label: "Go", url });
    e._execToolbarAction("emailButton");
    assert.equal(e.ta.value.includes("leaf-button"), ok, url);
    e.cleanup();
  }
  const e = markdownEditor("");
  e._toolbarAnchor = () => null;
  answerPrompt(e, { label: "  ", url: "https://x.test" });
  e._execToolbarAction("emailButton");
  assert.equal(e.ta.value, "", "no text, no button");
  e.cleanup();
});

test("double-click a Button: the dialog has its text and link, and saving rewrites its source", { skip: dom.skip }, () => {
  const raw = '<a href="https://old.test" class="leaf-button">Old</a>';
  const e = emailEditor('<p><span class="leaf-atomic leaf-atomic-block" contenteditable="false" data-leaf-tag="a"></span></p>');
  const chip = e._visualEl.querySelector(".leaf-atomic");
  chip.setAttribute("data-leaf-raw", raw);
  assert.equal(e._isEmailButtonChip(chip), true);
  let pushed = null;
  e.pushEventTo = (_el, name, payload) => { pushed = [name, payload]; };
  answerPrompt(e, null);
  e._openEmailButtonDialog(chip);
  assert.deepEqual(e.lastPrompt.fields.map((f) => f.value), ["Old", "https://old.test"]);
  e.lastPrompt.onSubmit({ label: "New", url: "https://new.test" });
  const now = e._visualEl.querySelector(".leaf-atomic");
  assert.equal(now.getAttribute("data-leaf-raw"), '<a href="https://new.test" class="leaf-button">New</a>');
  assert.equal(now.querySelector(".leaf-atomic-name").textContent, "Button");
  assert.equal(pushed[0], "render_preserved");
  e.cleanup();
});

test("a chip of another preset is not a Button", { skip: dom.skip }, () => {
  const e = dom.editor('<p><span class="leaf-atomic" data-leaf-tag="a"></span></p>', "visual");
  e._readEmailOptions();
  assert.equal(e._isEmailButtonChip(e._visualEl.querySelector(".leaf-atomic")), false);
  e.cleanup();
});

test("a variable goes in at the caret as {{key}}; a key that is not one is ignored", { skip: dom.skip }, () => {
  const e = markdownEditor("Hello !", 6);
  e._execToolbarAction("variable:first_name");
  assert.equal(e.ta.value, "Hello {{first_name}}!");
  e._execToolbarAction("variable:bad key}}");
  assert.equal(e.ta.value, "Hello {{first_name}}!");
  e.cleanup();
});

test("the variables menu lists the host's variables and inserts the one clicked", { skip: dom.skip }, () => {
  const e = markdownEditor("", 0);
  e._toolbarAnchor = () => null;
  e._anchorPopupHost = () => {};
  e._execToolbarAction("variables");
  const items = [...document.querySelectorAll(".leaf-variable-picker [data-variable]")];
  assert.deepEqual(items.map((b) => b.dataset.variable), ["first_name", "order_id"]);
  assert.equal(items[1].textContent, "Order{{order_id}}");
  items[1].click();
  assert.equal(e.ta.value, "{{order_id}}");
  assert.equal(document.querySelector(".leaf-variable-picker"), null, "closed");
  e.cleanup();
});
