"use strict";

// Paragraph focus mode dims the toolbar while the mouse is off it. An open
// menu belongs to the toolbar, so moving the mouse from the "⋮" menu or a
// "⌄" dropdown into the text faded the menu with it: half-transparent and
// seemingly dead until the mouse went back over the toolbar. The toolbar
// stays at full strength while one of its menus or pickers is open.
// (CSS `:has()` is not evaluated by the DOM shim, so this checks the rule;
// the behaviour was verified in Chromium.)
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const js = fs.readFileSync(path.join(__dirname, "../../priv/static/assets/leaf.js"), "utf8");

test("an open menu keeps the dimmed toolbar fully visible in focus mode", () => {
  const rule = js.split("\n").find((l) => l.includes("[data-leaf-focus-mode='true'] :is([data-visual-toolbar], [data-mobile-toolbar]):has("));
  assert.ok(rule, "rule present");
  for (const open of ["details[open]", "[data-leaf-menu]:not(.hidden)", ".leaf-emoji-picker", ".leaf-symbol-picker", ".leaf-text-prompt"]) {
    assert.ok(rule.includes(open), open);
  }
});
