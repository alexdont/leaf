"use strict";

// The strings leaf.js draws itself arrive translated as `data-leaf-i18n` on
// the hook element, keyed by their English; without one the English shows.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

// Translations are page-wide (the last editor mounted wins), so a throwaway
// editor is mounted to load them — a stubbed editor cannot finish a real
// mount — and a fresh one is returned for the assertions.
function mountWith(json) {
  const loader = dom.editor("<p>x</p>", "visual");
  if (json != null) loader.el.dataset.leafI18n = json;
  try {
    Object.getPrototypeOf(loader).mounted.call(loader);
  } catch (_) {
    // Translations load first; what fails after that is the stub.
  }
  loader.cleanup();
  return dom.editor("<p>x</p>", "visual");
}

function blockMenuLabels(e, html) {
  e._visualEl.innerHTML = html;
  const block = e._visualEl.firstChild;
  if (!e._visualWrapper) {
    const wrapper = document.createElement("div");
    const handle = document.createElement("div");
    e._visualEl.parentNode.insertBefore(wrapper, e._visualEl);
    wrapper.appendChild(handle);
    wrapper.appendChild(e._visualEl);
    e._visualWrapper = wrapper;
    e._dragHandle = handle;
  }
  Object.getPrototypeOf(e)._openBlockMenu.call(e, block);
  const menu = document.querySelector(".leaf-block-menu");
  const labels = [...menu.querySelectorAll("button")].map((b) => b.textContent.trim());
  menu.remove();
  return labels;
}

test("a malformed attribute leaves the English", { skip: dom.skip }, () => {
  const e = mountWith("{not json");
  const labels = blockMenuLabels(e, "<table><tr><td>a</td></tr></table>");
  assert.ok(labels.includes("Delete table"));
  e.cleanup();
});

test("a translated block menu keeps Duplicate and Delete for a table", { skip: dom.skip }, () => {
  const e = mountWith(JSON.stringify({
    Duplicate: "Duplizieren", Delete: "Löschen", Text: "Text DE",
    "Header row": "Kopfzeile", "Select all cells": "Alle Zellen", "Delete table": "Tabelle löschen"
  }));
  const forTable = blockMenuLabels(e, "<table><tr><td>a</td></tr></table>");
  // With the table controls (on by default) the menu also has the table's
  // own items, and its Delete is "Delete table".
  assert.deepEqual(forTable, ["Kopfzeile", "Alle Zellen", "Duplizieren", "Tabelle löschen"]);

  // Switched off by the host: the plain menu.
  e.el.setAttribute("data-leaf-table-controls", "false");
  assert.deepEqual(blockMenuLabels(e, "<table><tr><td>a</td></tr></table>"), ["Duplizieren", "Löschen"]);
  e.el.removeAttribute("data-leaf-table-controls");

  const forParagraph = blockMenuLabels(e, "<p>a</p>");
  assert.ok(forParagraph.includes("Text DE"), "translated conversion items are shown for a paragraph");
  e.cleanup();
});

// The slash menu is in the host's language; its English names still find
// the items (keywords are English).
test("the slash menu is translated and still searchable in English", { skip: dom.skip }, () => {
  const e = mountWith(JSON.stringify({ "Bullet list": "Aufzählung", Lists: "Listen", Format: "Format DE" }));
  const cmds = e._slashCommands("block");
  const bullet = cmds.find((c) => c.action === "bulletList");
  assert.equal(bullet.label, "Aufzählung");
  assert.equal(bullet.group, "Listen");
  const found = e._slashFilterCommands(cmds, "bullet list");
  assert.equal(found[0] && found[0].action, "bulletList", "English name finds it");
  assert.equal(e._slashFilterCommands(cmds, "aufz")[0].action, "bulletList", "and so does the translation");
  e.cleanup();
});

// `deny: [:links]` takes Link out of the slash menu, as from the toolbar.
test("the slash menu has no Link where links are denied", { skip: dom.skip }, () => {
  const e = dom.editor("<p>x</p>", "visual");
  assert.ok(e._slashCommands("block").some((c) => c.action === "link"));
  e._denyLinks = true;
  assert.ok(!e._slashCommands("block").some((c) => c.action === "link"));
  e.cleanup();
});

// Out of the lab: on unless the host switches them off; a lab page's own
// setting wins either way.
test("slash menu and table controls are on unless switched off", { skip: dom.skip }, () => {
  const e = dom.editor("<p>x</p>", "visual");
  const hadLab = window.LeafHooks && window.LeafHooks.lab;
  window.LeafHooks = window.LeafHooks || {};
  delete window.LeafHooks.lab;
  try {
    assert.equal(e._labFlag("slash_menu"), true);
    assert.equal(e._labFlag("table_bar"), true);
    assert.equal(e._labFlag("something_else"), false, "an unknown flag stays off");
    e.el.setAttribute("data-leaf-slash-menu", "false");
    e.el.setAttribute("data-leaf-table-controls", "false");
    assert.equal(e._labFlag("slash_menu"), false);
    assert.equal(e._labFlag("table_bar"), false);
    window.LeafHooks.lab = { table_bar: true, slash_menu: false };
    assert.equal(e._labFlag("table_bar"), true, "the lab turns it on over the attribute");
    e.el.removeAttribute("data-leaf-slash-menu");
    assert.equal(e._labFlag("slash_menu"), false, "and off over the default");
  } finally {
    if (hadLab) window.LeafHooks.lab = hadLab;
    else delete window.LeafHooks.lab;
    e.cleanup();
  }
});

// Issue #41: the menu typed mid-line ("Hello /bold") and the one in a table
// cell are translated like the one at the start of a paragraph, and keep
// the English name searchable.
test("slash menus are translated in every scope", { skip: dom.skip }, () => {
  const e = mountWith(JSON.stringify({ Bold: "Fett", Format: "Formatieren" }));
  for (const scope of ["block", "inline", "table"]) {
    const bold = e._slashCommands(scope).find((c) => c.action === "bold");
    assert.equal(bold.label, "Fett", scope + " label");
    assert.equal(bold.group, "Formatieren", scope + " group");
    assert.ok(bold.keywords.includes("bold"), scope + " keeps the English searchable");
  }
  e.cleanup();
  mountWith("{}").cleanup();
});

// Issue #41: under `deny: [:links]` no menu offers Link.
test("slash menus leave Link out wherever links are denied", { skip: dom.skip }, () => {
  const e = dom.editor("<p>x</p>", "visual");
  for (const scope of ["block", "inline", "table"]) {
    assert.ok(e._slashCommands(scope).some((c) => c.action === "link"), scope + " offers Link normally");
  }
  e._denyLinks = true;
  for (const scope of ["block", "inline", "table"]) {
    assert.ok(!e._slashCommands(scope).some((c) => c.action === "link"), scope + " hides Link");
  }
  e.cleanup();
});
