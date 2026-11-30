"use strict";

// The browser half of Leaf #12 (appearance), #13 (footnotes), #15
// (bookmarks), #16 (reference-style links), and the hybrid history fix the
// bookmark work turned up. #10 is in mark_saved_dom; Bold/Italic toggling
// (#11 and the hybrid Ctrl+B report) in format_toggle_dom.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert/strict");
const dom = require("./support/dom.cjs");

const skip = dom.skip;

// What the server draws for the issue's documents (Leaf.Markdown, see
// leaf_issues_10_to_16_test.exs).
const FOOTNOTES =
  '<p>A small press stood here.<sup class="leaf-footnote-ref" contenteditable="false" data-leaf-md="[^source]">source</sup></p>' +
  '<p><span class="leaf-footnote-def" contenteditable="false" data-leaf-md="[^source]:">source</span> The ledger records its location.</p>';

const REFERENCES =
  '<p>See the <a href="https://example.com/press" data-leaf-ref="press" data-leaf-ref-form="full" data-leaf-ref-href="https://example.com/press">source</a>, ' +
  '<a href="https://example.com/press" data-leaf-ref="press" data-leaf-ref-form="shortcut" data-leaf-ref-href="https://example.com/press">press</a> and ' +
  '<a href="https://example.com/press" data-leaf-ref="Press" data-leaf-ref-form="collapsed" data-leaf-ref-href="https://example.com/press">Press</a>.</p>' +
  '<p><span class="leaf-link-def" contenteditable="false" data-leaf-md="[press]: https://example.com/press">[press]: https://example.com/press</span></p>';

test("#13: footnotes come back as they were, not escaped", { skip }, () => {
  const e = dom.editor(FOOTNOTES);
  assert.equal(
    e._currentMarkdown(),
    "A small press stood here.[^source]\n\n[^source]: The ledger records its location."
  );
  e.cleanup();
});

test("#16: reference links keep their form and their definition", { skip }, () => {
  const e = dom.editor(REFERENCES);
  assert.equal(
    e._currentMarkdown(),
    "See the [source][press], [press] and [Press][].\n\n[press]: https://example.com/press"
  );
  e.cleanup();
});

test("#16: a link whose text or href changed is written as it now is", { skip }, () => {
  const e = dom.editor(REFERENCES);
  const [full, shortcut] = e._visualEl.querySelectorAll("a");
  shortcut.textContent = "the press";
  full.setAttribute("href", "https://example.com/other");
  const md = e._currentMarkdown();
  assert.match(md, /See the \[source\]\(https:\/\/example\.com\/other\)/);
  assert.match(md, /\[the press\]\[press\]/);
  e.cleanup();
});

test("#13/#16: a block leaving hybrid source form is drawn as the server draws it", { skip }, () => {
  const e = dom.editor(REFERENCES, "hybrid");
  const nodes = e._textWithReferences("Read [source][press].[^1]");
  const a = nodes.find((n) => n.nodeName === "A");
  assert.equal(a.getAttribute("href"), "https://example.com/press");
  assert.equal(a.getAttribute("data-leaf-ref-form"), "full");
  const sup = nodes.find((n) => n.nodeName === "SUP");
  assert.equal(sup.getAttribute("data-leaf-md"), "[^1]");

  const def = e._textWithReferences("[^1]: A note.");
  assert.equal(def[0].getAttribute("data-leaf-md"), "[^1]:");
  assert.equal(def[1].textContent, " A note.");

  const linkDef = e._textWithReferences("[x]: https://x.example");
  assert.equal(linkDef[0].className, "leaf-link-def");

  // Not defined, an image, plain text: nothing to draw.
  for (const text of ["[a][nowhere]", "![img][press]", "no brackets"]) {
    const out = e._textWithReferences(text);
    assert.ok(out.every((n) => n.nodeType === 3), text);
  }
  e.cleanup();
});

test("#13/#16: the hybrid source serialization carries the same source", { skip }, () => {
  const e = dom.editor(REFERENCES + FOOTNOTES, "hybrid");
  const [p1, , p3] = e._visualEl.querySelectorAll("p");
  assert.equal(
    e._serializeBlockInline(p1, null, 0).source,
    "See the [source][press], [press] and [Press][]."
  );
  assert.equal(e._serializeBlockInline(p3, null, 0).source, "A small press stood here.[^source]");
  e.cleanup();
});

// #15 ----------------------------------------------------------------------

function bookmarked(md, start, end) {
  const e = dom.editor("<p>x</p>");
  e._bookmarks = { b: { id: "b", snapshot: md, start, end, selected: md.slice(start, end), stale: false } };
  return e;
}

test("#15: an edit before the passage moves the bookmark", { skip }, () => {
  const e = bookmarked("The cat sat. The cat sat.", 13, 25);
  e._trackBookmarks("The big cat sat. The cat sat.");
  const b = e._bookmarks.b;
  assert.equal(b.stale, false);
  assert.equal("The big cat sat. The cat sat.".slice(b.start, b.end), "The cat sat.");
  e.cleanup();
});

test("#15: an edit after the passage leaves it", { skip }, () => {
  const e = bookmarked("One. Two. Three.", 5, 9);
  e._trackBookmarks("One. Two. Three and more.");
  assert.deepEqual([e._bookmarks.b.start, e._bookmarks.b.end, e._bookmarks.b.stale], [5, 9, false]);
  e.cleanup();
});

test("#15: an edit inside the passage makes it stale", { skip }, () => {
  const e = bookmarked("The cat sat. The cat sat.", 13, 25);
  e._trackBookmarks("The cat sat. The cat stood.");
  assert.equal(e._bookmarks.b.stale, true);
  e.cleanup();
});

test("#15: edits before and after, one at a time, keep it", { skip }, () => {
  const e = bookmarked("a b c", 2, 3);
  e._trackBookmarks("aa b c");
  e._trackBookmarks("aa b cc");
  const b = e._bookmarks.b;
  assert.equal("aa b cc".slice(b.start, b.end), "b");
  assert.equal(b.stale, false);
  e.cleanup();
});

test("#15: text typed at a caret bookmark goes before it", { skip }, () => {
  const e = bookmarked("ab", 1, 1);
  e._trackBookmarks("aXb");
  assert.deepEqual([e._bookmarks.b.start, e._bookmarks.b.end], [2, 2]);
  e.cleanup();
});

test("#15: the selection's markdown range in the visual surface", { skip }, () => {
  const e = dom.editor("<p>The cat sat. The <strong>cat</strong> sat.</p>");
  const strong = e._visualEl.querySelector("strong");
  const r = document.createRange();
  r.setStart(strong.previousSibling, 13);
  r.setEnd(strong.nextSibling, 5);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);

  const range = e._selectionMarkdownRange();
  assert.equal(range.markdown, "The cat sat. The **cat** sat.");
  assert.equal(range.markdown.slice(range.start, range.end), "The **cat** sat.");
  e.cleanup();
});

test("#15: apply reports conflict and unknown without touching the text", { skip }, () => {
  const e = bookmarked("The cat sat.", 4, 7);
  e._visualEl.innerHTML = "<p>The dog sat.</p>";
  const sent = [];
  e.pushEventTo = (_el, event, payload) => sent.push([event, payload]);
  e._applyBookmark("b", "cow", 0);
  e._applyBookmark("missing", "cow", 0);
  assert.deepEqual(sent, [
    ["bookmark_result", { bookmark: "b", status: "conflict" }],
    ["bookmark_result", { bookmark: "missing", status: "unknown" }]
  ]);
  assert.equal(e._visualEl.innerHTML, "<p>The dog sat.</p>");
  e.cleanup();
});

test("#15: apply in visual mode asks for the spliced document, then replaces it", { skip }, () => {
  const e = dom.editor("<p>The cat sat. The cat sat.</p>");
  e._bookmarks = {
    b: { id: "b", snapshot: "The cat sat. The cat sat.", start: 13, end: 25, selected: "The cat sat.", stale: false }
  };
  const sent = [];
  e._normalizeRenderedHtml = () => {};
  e._ensureListItemPlaceholders = () => {};
  e._resolveWikiLinks = () => {};
  e.pushEventTo = (_el, event, payload, reply) => {
    sent.push([event, payload]);
    if (event === "bookmark_render") reply({ html: "<p>The cat sat. The <strong>dog</strong> ran.</p>" });
  };
  e._applyBookmark("b", "The **dog** ran.", 0);
  assert.deepEqual(sent[0], ["bookmark_render", { markdown: "The cat sat. The **dog** ran." }]);
  assert.deepEqual(sent[1], ["bookmark_result", { bookmark: "b", status: "applied" }]);
  assert.equal(e._currentMarkdown(), "The cat sat. The **dog** ran.");
  e.cleanup();
});

test("#15: apply in markdown mode edits the textarea in place", { skip }, () => {
  const e = dom.editor("<p>x</p>", "markdown");
  const ta = document.createElement("textarea");
  ta.value = "The cat sat. The cat sat.";
  document.body.appendChild(ta);
  e._getMarkdownTextarea = () => ta;
  e._debouncedPushMarkdownChange = () => {};
  e._bookmarks = {
    b: { id: "b", snapshot: ta.value, start: 13, end: 25, selected: "The cat sat.", stale: false }
  };
  const sent = [];
  e.pushEventTo = (_el, event, payload) => sent.push(payload.status);
  e._applyBookmark("b", "The dog ran.", 0);
  assert.equal(ta.value, "The cat sat. The dog ran.");
  assert.deepEqual(sent, ["applied"]);
  ta.remove();
  e.cleanup();
});

// The hybrid history fix -----------------------------------------------------

test("a redraw of the same document is not a history step", { skip }, () => {
  const e = dom.editor("<p>The cat sat.</p>", "hybrid");
  delete e._historyCaptureNow;
  e._history = [];
  e._historyIndex = -1;
  e._historyCaptureNow("init");
  // The caret entering the block redraws it in source form.
  e._visualEl.querySelector("p").setAttribute("data-leaf-source", "p");
  e._historyCaptureNow("pre-undo");
  assert.equal(e._history.length, 1);
  e._visualEl.querySelector("p").textContent = "The dog sat.";
  e._historyCaptureNow("edit");
  assert.equal(e._history.length, 2);
  e.cleanup();
});

// #12 ----------------------------------------------------------------------

test("#12: the appearance is applied to the surface and cleared again", { skip }, () => {
  const e = dom.editor("<p>x</p>");
  e._visualEl.setAttribute("data-editor-visual", "");
  const root = document.createElement("div");
  e._visualEl.parentNode.insertBefore(root, e._visualEl);
  root.appendChild(e._visualEl);
  e.el = root;
  e._getMarkdownTextarea = () => null;
  e._getHtmlTextarea = () => null;
  e.el.dataset.appearance = JSON.stringify({
    font_family: "Georgia, serif",
    font_size: "20px",
    line_height: "1.8",
    column_width: "60ch"
  });
  e._applyAppearance();
  const st = e._visualEl.style;
  assert.equal(st.getPropertyValue("font-family"), "Georgia, serif");
  assert.equal(st.getPropertyValue("font-size"), "20px");
  assert.equal(st.getPropertyValue("line-height"), "1.8");

  e.el.dataset.appearance = "{}";
  e._applyAppearance();
  assert.equal(st.getPropertyValue("font-family"), "");
  assert.equal(st.getPropertyValue("font-size"), "");
  assert.equal(st.getPropertyValue("padding-left"), "");
  e.cleanup();
  root.remove();
});
