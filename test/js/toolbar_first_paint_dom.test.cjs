"use strict";

// The toolbar on a page the server sent, before LiveView connects.
//
// It showed every tool, wrapped over two rows, until the hook mounted and
// folded it into the compact toolbar: the page jumped when the editor
// connected (reported by the maintainer). Now the toolbar is one row until
// measured, it is measured as soon as leaf.js runs, and the compact toolbar
// takes only as many tiers into the "⋮" menu as it needs to fit on one row
// (it used to keep the "⋮" alone on a second row after a page load, and to
// shed one tier per 30px lost when shrinking, needed or not).
//
// jsdom has no layout, so the toolbar here lays out by a small model: a row
// holds `perRow` visible buttons; a tier's buttons are hidden at that
// overflow level or above; the inline modes show until compact, the "⋮"
// while compact.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert/strict");
const dom = require("./support/dom.cjs");

const skip = dom.skip;

function toolbar({ width = 900, perRow = 12, tiers = [1, 2, 3, 4], plain = 6 } = {}) {
  const t = document.createElement("div");
  t.setAttribute("data-visual-toolbar", "");
  t.setAttribute("leaf-toolbar-pending", "");
  const add = (el) => { t.appendChild(el); return el; };
  for (let i = 0; i < plain; i++) add(document.createElement("button")).className = "plain";
  for (const tier of tiers) {
    const b = add(document.createElement("button"));
    b.dataset.tier = String(tier);
  }
  const inline = add(document.createElement("div"));
  inline.setAttribute("data-mode-switcher", "inline");
  for (let i = 0; i < 4; i++) inline.appendChild(document.createElement("button"));
  const compact = add(document.createElement("details"));
  compact.setAttribute("data-mode-switcher-compact", "");
  compact.appendChild(document.createElement("summary"));
  const menu = compact.appendChild(document.createElement("ul"));
  menu.appendChild(document.createElement("button"));
  document.body.appendChild(t);

  const shown = (el) => {
    if (el.closest("ul")) return false;
    const compactOn = t.dataset.compactModes === "true";
    if (inline.contains(el)) return !compactOn;
    if (compact.contains(el)) return compactOn;
    const tier = Number(el.dataset.tier || 0);
    const level = Number(t.dataset.toolbarOverflowLevel || 0);
    return !(tier && tier <= level);
  };
  const order = () => [...t.querySelectorAll("button, summary")].filter(shown);
  t.perRow = perRow;
  t.width = width;
  const topOf = (el) => {
    const i = order().indexOf(el);
    return i < 0 ? 0 : 10 + Math.floor(i / t.perRow) * 30;
  };
  for (const el of t.querySelectorAll("button, summary, div, details")) {
    Object.defineProperty(el, "offsetParent", { configurable: true, get: () => (shown(el) ? t : null) });
    el.getBoundingClientRect = () => ({ top: el === inline ? (shown(inline.firstChild) ? topOf(inline.firstChild) : 0) : topOf(el), width: 20, height: 20 });
  }
  t.getBoundingClientRect = () => ({ top: 10, width: t.width, height: 40 });
  t.rows = () => new Set(order().map(topOf)).size;
  t.cleanup = () => t.remove();
  return t;
}

test("a toolbar that fits stays full, and is no longer held to one row", { skip }, () => {
  dom.hook();
  const t = toolbar({ perRow: 30 });
  window.LeafHooks.Leaf._precompactToolbars();
  assert.equal(t.hasAttribute("leaf-toolbar-pending"), false);
  assert.equal(t.dataset.compactModes, undefined);
  assert.equal(t.rows(), 1);
  t.cleanup();
});

test("one that wraps is compacted before the editor connects, with no more tiers than it needs", { skip }, () => {
  dom.hook();
  // 6 plain + 4 tiers + "⋮" = 11 at level 0; 10 per row means one tier goes.
  const t = toolbar({ perRow: 10 });
  window.LeafHooks.Leaf._precompactToolbars();
  assert.equal(t.dataset.compactModes, "true");
  assert.equal(t.dataset.toolbarOverflowLevel, "1");
  assert.equal(t.rows(), 1, "the ⋮ is on the same row");
  t.cleanup();
});

test("a narrow editor is compacted whatever it holds", { skip }, () => {
  dom.hook();
  const t = toolbar({ width: 600, perRow: 30 });
  window.LeafHooks.Leaf._precompactToolbars();
  assert.equal(t.dataset.compactModes, "true");
  assert.equal(t.dataset.toolbarOverflowLevel, undefined);
  t.cleanup();
});

test("a toolbar the hook already measures is left to the hook", { skip }, () => {
  dom.hook();
  const t = toolbar({ perRow: 10 });
  t.__leafLive = true;
  window.LeafHooks.Leaf._precompactToolbars();
  assert.equal(t.dataset.compactModes, undefined);
  assert.equal(t.hasAttribute("leaf-toolbar-pending"), true);
  t.cleanup();
});

test("fitting stops at level 10 when nothing fits", { skip }, () => {
  dom.hook();
  const t = toolbar({ perRow: 2 });
  assert.equal(window.LeafHooks.Leaf._fitCompactToolbar(t, 0), 10);
  assert.equal(t.dataset.toolbarOverflowLevel, "10");
  t.cleanup();
});

test("the compact \"⋮\" counts as a button that can wrap", { skip }, () => {
  dom.hook();
  const t = toolbar({ perRow: 10 });
  t.dataset.compactModes = "true";
  assert.equal(window.LeafHooks.Leaf._toolbarWraps(t), true, "11 shown, the 11th the ⋮");
  t.dataset.toolbarOverflowLevel = "1";
  assert.equal(window.LeafHooks.Leaf._toolbarWraps(t), false);
  t.cleanup();
});

test("the hook's own measure takes the fewest tiers, shrinking or growing", { skip }, async () => {
  const e = dom.editor("<p>x</p>");
  // The bundle calls them as globals, as a browser has them.
  global.requestAnimationFrame = window.requestAnimationFrame.bind(window);
  global.cancelAnimationFrame = window.cancelAnimationFrame.bind(window);
  const t = toolbar({ perRow: 10 });
  e.el.appendChild(t);
  const frame = () => new Promise((r) => window.requestAnimationFrame(() => setTimeout(r, 0)));
  const state = () => [t.dataset.compactModes || "-", t.dataset.toolbarOverflowLevel || "0", t.rows()];

  e._setupResponsiveToolbar();
  assert.equal(t.hasAttribute("leaf-toolbar-pending"), false, "released at once");
  await frame();
  assert.deepEqual(state(), ["true", "1", 1]);

  // Shrinks by 120px: room for 8 — three tiers go (it used to be one per
  // 30px lost: four).
  t.width = 780;
  t.perRow = 8;
  e._syncResponsiveToolbar();
  await frame();
  assert.deepEqual(state(), ["true", "3", 1]);

  // Grows back past the point where everything fits inline.
  t.width = 1400;
  t.perRow = 30;
  e._syncResponsiveToolbar();
  await frame();
  assert.deepEqual(state(), ["-", "0", 1]);

  if (e._toolbarResizeObserver) e._toolbarResizeObserver.disconnect();
  t.cleanup();
  e.cleanup();
});
