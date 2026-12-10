"use strict";

// Lab features: Slash command menu (`/`) and Floating table controls bar.
// Gated behind `window.LeafHooks.lab.slash_menu` and `window.LeafHooks.lab.table_bar`.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");

function withLab(flags, fn) {
  const prev = window.LeafHooks && window.LeafHooks.lab;
  window.LeafHooks = window.LeafHooks || {};
  window.LeafHooks.lab = Object.assign({}, flags);
  try {
    fn();
  } finally {
    window.LeafHooks.lab = prev;
  }
}

function caretAtEnd(el) {
  const r = document.createRange();
  if (el.firstChild && el.firstChild.nodeType === Node.TEXT_NODE) {
    r.setStart(el.firstChild, el.firstChild.textContent.length);
  } else {
    r.selectNodeContents(el);
    r.collapse(false);
  }
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
}

// --------------------------------------------------------------------------
// Slash command menu
// --------------------------------------------------------------------------

test("slash menu stays off when lab flag is disabled", { skip: dom.skip }, () => {
  const e = dom.editor("<p>/</p>", "hybrid");
  withLab({ slash_menu: false }, () => {
    caretAtEnd(e._visualEl.querySelector("p"));
    e._slashScan();
    assert.equal(document.querySelector("[data-leaf-slash-menu]"), null);
  });
  e.cleanup();
});

test("typing / opens the slash menu, filters commands, and executes on Enter", { skip: dom.skip }, () => {
  const e = dom.editor("<p>/tab</p>", "visual");
  withLab({ slash_menu: true }, () => {
    caretAtEnd(e._visualEl.querySelector("p"));
    e._slashScan();

    const menu = document.querySelector("[data-leaf-slash-menu]");
    assert.ok(menu, "slash menu opened");
    const items = menu.querySelectorAll(".leaf-slash-item");
    assert.equal(items.length, 1, "filtered to Table");
    assert.equal(items[0].dataset.slashAction, "table");

    // Enter runs the highlighted command and closes the menu.
    let called = null;
    e._execToolbarAction = (action) => { called = action; };
    const ev = new window.KeyboardEvent("keydown", { key: "Enter", cancelable: true });
    assert.equal(e._slashKeydown(ev), true);
    assert.equal(called, "table");
    assert.equal(document.querySelector("[data-leaf-slash-menu]"), null, "menu closed after exec");
    assert.equal(e._visualEl.querySelector("p").textContent, "", "cleared `/tab` trigger text");
  });
  e.cleanup();
});

test("Escape dismisses slash menu without deleting typed text", { skip: dom.skip }, () => {
  const e = dom.editor("<p>/note</p>", "visual");
  withLab({ slash_menu: true }, () => {
    const p = e._visualEl.querySelector("p");
    caretAtEnd(p);
    e._slashScan();
    assert.ok(document.querySelector("[data-leaf-slash-menu]"));

    const ev = new window.KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    assert.equal(e._slashKeydown(ev), true);
    assert.equal(document.querySelector("[data-leaf-slash-menu]"), null);
    assert.equal(p.textContent, "/note", "kept the typed text intact");

    // Scanning again on the same dismissed block stays closed.
    e._slashScan();
    assert.equal(document.querySelector("[data-leaf-slash-menu]"), null);
  });
  e.cleanup();
});

test("slash menu filters /heading, /list, and multi-word queries with nbsp", { skip: dom.skip }, () => {
  const e = dom.editor("<p>/heading</p>", "visual");
  withLab({ slash_menu: true }, () => {
    const p = e._visualEl.querySelector("p");

    // /heading -> all 6 headings with highlight & count badge
    caretAtEnd(p);
    e._slashScan();
    let menu = document.querySelector("[data-leaf-slash-menu]");
    let actions = Array.from(menu.querySelectorAll(".leaf-slash-item")).map((b) => b.dataset.slashAction);
    assert.deepEqual(actions, ["heading1", "heading2", "heading3", "heading4", "heading5", "heading6"]);
    assert.equal(menu.querySelector("[data-leaf-slash-query]").textContent, "heading");
    assert.equal(menu.querySelector(".leaf-slash-search-count").textContent, "6");
    assert.equal(menu.querySelector(".leaf-slash-hl").textContent, "Heading");

    // /list -> bullet, numbered, task lists
    p.textContent = "/list";
    caretAtEnd(p);
    e._slashScan();
    actions = Array.from(menu.querySelectorAll(".leaf-slash-item")).map((b) => b.dataset.slashAction);
    assert.deepEqual(actions, ["bulletList", "orderedList", "taskList"]);

    // Browser non-breaking space in multi-word query: `/heading\u00A02`
    p.textContent = "/heading\u00A02";
    caretAtEnd(p);
    e._slashScan();
    actions = Array.from(menu.querySelectorAll(".leaf-slash-item")).map((b) => b.dataset.slashAction);
    assert.deepEqual(actions, ["heading2"]);

    // Bare `/` shows category headers (including Format) and hides searchOnly H4-H6
    p.textContent = "/";
    caretAtEnd(p);
    e._slashScan();
    const groups = Array.from(menu.querySelectorAll(".leaf-slash-header")).map((h) => h.textContent);
    assert.deepEqual(groups, ["Headings", "Format", "Lists", "Blocks", "Insert"]);
    actions = Array.from(menu.querySelectorAll(".leaf-slash-item")).map((b) => b.dataset.slashAction);
    assert.ok(actions.includes("heading3") && !actions.includes("heading4"));
    assert.ok(actions.includes("bold") && actions.includes("italic") && actions.includes("strike") && actions.includes("code"));

    // Mid-paragraph `Hello /bold` opens inline Format + Insert menu, preserves prefix, and inserts <strong>
    p.textContent = "Hello /bold";
    caretAtEnd(p);
    e._slashScan();
    actions = Array.from(menu.querySelectorAll(".leaf-slash-item")).map((b) => b.dataset.slashAction);
    assert.deepEqual(actions, ["bold"]);
    e._slashKeydown(new window.KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
    assert.ok(p.querySelector("strong"), "inserted <strong> mid-paragraph");
    assert.equal(p.textContent.replace(/\u200B/g, ""), "Hello ", "preserved prefix before /bold");

    e._slashClose();
  });
  e.cleanup();
});

test("slash menu opens emoji and symbol pickers without throwing, and Esc restores caret in image dialog", { skip: dom.skip }, () => {
  const e = dom.editor("<p>/emoji</p>", "visual");
  withLab({ slash_menu: true }, () => {
    const p = e._visualEl.querySelector("p");
    caretAtEnd(p);
    e._slashScan();

    let ran = [];
    e._execToolbarAction = (action) => ran.push(action);
    const ev = new window.KeyboardEvent("keydown", { key: "Enter", cancelable: true });
    assert.equal(e._slashKeydown(ev), true);
    assert.deepEqual(ran, ["emoji"], "emoji action runs cleanly");

    p.textContent = "/sym";
    caretAtEnd(p);
    e._slashScan();
    assert.equal(e._slashKeydown(new window.KeyboardEvent("keydown", { key: "Enter", cancelable: true })), true);
    assert.deepEqual(ran, ["emoji", "symbols"], "symbols action runs cleanly");
  });

  // Image URL dialog Escape restores caret to the saved editor position
  const p2 = e._visualEl.querySelector("p");
  p2.textContent = "hello";
  caretAtEnd(p2);
  e._openImageUrlDialog();
  const input = document.querySelector(".leaf-image-url-dialog input");
  assert.ok(input, "image dialog opened");
  input.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
  assert.equal(document.querySelector(".leaf-image-url-dialog"), null, "dialog closed on Escape");
  const sel = window.getSelection();
  assert.ok(sel.rangeCount > 0 && e._visualEl.contains(sel.getRangeAt(0).startContainer), "caret restored inside editor");
  e.cleanup();
});

test("empty-line caret survives hybrid blur replacement on Esc and restore", { skip: dom.skip }, () => {
  const e = dom.editor("<p>First line</p><p><br></p><p>Third line</p>", "hybrid");
  const emptyP = e._visualEl.children[1];
  const r = document.createRange();
  r.setStart(emptyP, 0);
  r.collapse(true);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);

  // Open Image URL dialog (holds caret on emptyP at index 1)
  e._openImageUrlDialog();
  // Simulate Hybrid mode replacing emptyP on blur with a fresh <p><br></p>
  const replacementP = document.createElement("p");
  replacementP.innerHTML = "<br>";
  e._visualEl.replaceChild(replacementP, emptyP);

  // Pressing Esc must land back on replacementP (index 1), NOT First/Third line
  const input = document.querySelector(".leaf-image-url-dialog input");
  input.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
  const restored = window.getSelection();
  assert.equal(restored.rangeCount, 1);
  assert.equal(restored.getRangeAt(0).startContainer, replacementP, "caret landed back on the exact empty line");
  e.cleanup();
});

// --------------------------------------------------------------------------
// Floating table controls bar
// --------------------------------------------------------------------------

const TABLE_HTML =
  "<table><thead><tr><th>H1</th><th>H2</th></tr></thead>" +
  "<tbody><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></tbody></table>";

test("table bar appears when caret enters a table cell and supports row/col/align/delete", { skip: dom.skip }, () => {
  const e = dom.editor(TABLE_HTML, "visual");
  e._debouncedPushVisualChange = () => {};
  withLab({ table_bar: true, table_quiet: false }, () => {
    const cell = e._visualEl.querySelectorAll("tr")[1].children[0];
    caretAtEnd(cell);
    e._tableBarSync();

    const bar = document.querySelector("[data-leaf-table-bar]");
    assert.ok(bar, "floating table bar appeared");

    // Insert row above
    bar.querySelector('[data-table-bar-action="rowAbove"]').click();
    assert.equal(e._visualEl.querySelectorAll("tr").length, 4, "inserted a row above");

    // Insert column left
    document.querySelector('[data-table-bar-action="colLeft"]').click();
    assert.equal(e._visualEl.querySelector("tr").children.length, 3, "inserted a column left");

    // Align center, then toggle off
    document.querySelector('[data-table-bar-action="alignCenter"]').click();
    assert.equal(e._visualEl.querySelector("tr").children[0].getAttribute("data-align"), "center");
    document.querySelector('[data-table-bar-action="alignCenter"]').click();
    assert.equal(e._visualEl.querySelector("tr").children[0].getAttribute("data-align"), null);

    // Delete table
    document.querySelector('[data-table-bar-action="delTable"]').click();
    assert.equal(e._visualEl.querySelector("table"), null, "table deleted");
    assert.equal(document.querySelector("[data-leaf-table-bar]"), null, "bar dismissed after delete");
    assert.equal(document.querySelector('[data-leaf-table-edge="bottom"]'), null, "edge bars dismissed too");
  });
  e.cleanup();
});

test("table keyboard navigation: Tab, Shift+Tab, Enter, Shift+Enter, ArrowUp/Down", { skip: dom.skip }, () => {
  const e = dom.editor("<p>Above</p>" + TABLE_HTML + "<p>Below</p>", "visual");
  e._debouncedPushVisualChange = () => {};
  withLab({ table_bar: true, table_quiet: false }, () => {
    const key = (k, opts) => new window.KeyboardEvent("keydown", Object.assign({ key: k, cancelable: true }, opts));
    const table = e._visualEl.querySelector("table");

    // Start in H1 (0,0), Tab -> H2 (0,1), Shift+Tab -> H1 (0,0)
    caretAtEnd(table.querySelectorAll("tr")[0].children[0]);
    assert.equal(e._tableKeydown(key("Tab")), true);
    assert.equal(e._getTableContext().cell.textContent, "H2");
    assert.equal(e._tableKeydown(key("Tab", { shiftKey: true })), true);
    assert.equal(e._getTableContext().cell.textContent, "H1");

    // ArrowUp on row 0 exits to paragraph above
    assert.equal(e._tableKeydown(key("ArrowUp")), true);
    assert.equal(e._getTableContext(), null);
    assert.equal(window.getSelection().anchorNode.textContent, "Above");

    // Last cell (2,1) "d": Tab auto-adds a new body row and lands in col 0
    caretAtEnd(table.querySelectorAll("tr")[2].children[1]);
    assert.equal(e._tableKeydown(key("Tab")), true);
    assert.equal(table.querySelectorAll("tr").length, 4, "Tab on last cell appended a row");
    assert.equal(e._getTableContext().colIndex, 0);

    // Enter on that empty last row removes it and exits below the table
    assert.equal(e._tableKeydown(key("Enter")), true);
    assert.equal(table.querySelectorAll("tr").length, 3, "empty trailing row pruned on Enter exit");
    assert.equal(e._getTableContext(), null);

    // Shift+Enter inserts a <br> inside a cell
    const cellA = table.querySelectorAll("tr")[1].children[0];
    caretAtEnd(cellA);
    assert.equal(e._tableKeydown(key("Enter", { shiftKey: true })), true);
    assert.ok(cellA.querySelector("br"), "Shift+Enter inserted <br> inside cell");
    e._tableBarHide();
  });
  e.cleanup();
});

test("table move/duplicate row & col, active highlights, and edge + strips", { skip: dom.skip }, () => {
  const e = dom.editor(TABLE_HTML, "visual");
  e._debouncedPushVisualChange = () => {};
  withLab({ table_bar: true, table_quiet: false }, () => {
    const table = e._visualEl.querySelector("table");
    caretAtEnd(table.querySelectorAll("tr")[1].children[0]); // "a"
    e._tableBarSync();

    // Active cell highlight applied
    assert.ok(table.querySelectorAll("tr")[1].children[0].classList.contains("leaf-table-active-cell"));

    // Move row down swaps row 1 ("a","b") and row 2 ("c","d")
    document.querySelector('[data-table-bar-action="moveRowDown"]').click();
    assert.equal(table.querySelectorAll("tr")[1].children[0].textContent, "c");
    assert.equal(table.querySelectorAll("tr")[2].children[0].textContent, "a");

    // Move col right swaps col 0 and col 1
    document.querySelector('[data-table-bar-action="moveColRight"]').click();
    assert.equal(table.querySelectorAll("tr")[0].children[0].textContent, "H2");
    assert.equal(table.querySelectorAll("tr")[0].children[1].textContent, "H1");

    // Duplicate row & col
    document.querySelector('[data-table-bar-action="dupRow"]').click();
    assert.equal(table.querySelectorAll("tr").length, 4);
    document.querySelector('[data-table-bar-action="dupCol"]').click();
    assert.equal(table.querySelectorAll("tr")[0].children.length, 3);

    // Edge `+` strips add a row at bottom and a col on right
    document.querySelector('[data-leaf-table-edge="bottom"]').click();
    assert.equal(table.querySelectorAll("tr").length, 5);
    document.querySelector('[data-leaf-table-edge="right"]').click();
    assert.equal(table.querySelectorAll("tr")[0].children.length, 4);

    e._tableBarHide();
    assert.equal(table.querySelector(".leaf-table-active-cell"), null, "highlights cleared on hide");
  });
  e.cleanup();
});

test("visual table size picker inserts chosen C x R table and Esc restores caret", { skip: dom.skip }, () => {
  const e = dom.editor("<p><br></p>", "visual");
  e._debouncedPushVisualChange = () => {};
  withLab({ table_bar: true, table_quiet: false }, () => {
    const p = e._visualEl.querySelector("p");
    const r = document.createRange();
    r.setStart(p, 0);
    r.collapse(true);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(r);

    // Open picker, press Esc -> closes without inserting and keeps caret
    e._openTableSizePicker();
    assert.ok(document.querySelector("[data-leaf-table-picker]"));
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    assert.equal(document.querySelector("[data-leaf-table-picker]"), null);
    assert.equal(e._visualEl.querySelector("table"), null);

    // Open picker again, click 4x5 cell -> inserts 4 cols x 5 rows table
    e._openTableSizePicker();
    const cell4x5 = document.querySelector('.leaf-table-picker-cell[data-cols="4"][data-rows="5"]');
    assert.ok(cell4x5);
    cell4x5.click();
    const table = e._visualEl.querySelector("table");
    assert.ok(table, "table inserted");
    assert.equal(table.querySelectorAll("tr").length, 5, "5 total rows (1 header + 4 body)");
    assert.equal(table.querySelector("tr").children.length, 4, "4 columns");
    e._tableBarHide();
  });
  e.cleanup();
});

test("multi-cell table selection: drag-select, Shift+Click, Select All, align, bold/italic, clear", { skip: dom.skip }, () => {
  const T3 =
    "<table><thead><tr><th>A</th><th>B</th><th>C</th></tr></thead>" +
    "<tbody><tr><td>1</td><td>2</td><td>3</td></tr><tr><td>4</td><td>5</td><td>6</td></tr></tbody></table>";
  const e = dom.editor(T3, "visual");
  e._debouncedPushVisualChange = () => {};
  e._setupTableBar();

  withLab({ table_bar: true, table_quiet: false }, () => {
    const table = e._visualEl.querySelector("table");
    const rows = table.querySelectorAll("tr");

    // 1. Drag-select across headers A -> C (columns 0..2)
    rows[0].children[0].dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true, button: 0 }));
    rows[0].children[2].dispatchEvent(new window.MouseEvent("mousemove", { bubbles: true, buttons: 1 }));
    document.dispatchEvent(new window.MouseEvent("mouseup", { bubbles: true }));

    assert.equal(table.querySelectorAll(".leaf-table-selected-cell").length, 3, "3 header cells selected");
    assert.equal(document.querySelector("[data-leaf-table-sel-badge]").textContent, "3×1");

    // Center-align all 3 selected columns in one click
    document.querySelector('[data-table-bar-action="alignCenter"]').click();
    assert.equal(rows[0].children[0].getAttribute("data-align"), "center");
    assert.equal(rows[0].children[1].getAttribute("data-align"), "center");
    assert.equal(rows[0].children[2].getAttribute("data-align"), "center");
    assert.equal(e._currentMarkdown().split("\n")[1], "| :---: | :---: | :---: |");

    // 2. Shift+Click down to row 1 col 1 -> 2x2 selection, toggle italic on all 4 cells
    rows[1].children[1].dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true, button: 0, shiftKey: true }));
    assert.equal(table.querySelectorAll(".leaf-table-selected-cell").length, 4, "2x2 box selected");
    assert.equal(e._toggleInlineFormat("italic"), true);
    assert.ok(rows[0].children[0].querySelector("em"), "A italicized");
    assert.ok(rows[1].children[1].querySelector("em"), "2 italicized");
    assert.equal(rows[1].children[2].querySelector("em"), null, "unselected cell untouched");
    // Toggle italic off again
    assert.equal(e._toggleInlineFormat("italic"), true);
    assert.equal(rows[0].children[0].querySelector("em"), null, "A un-italicized");

    // 3. Select All button selects entire 3x3 table; Backspace clears selected cells
    document.querySelector('[data-table-bar-action="selectAll"]').click();
    assert.equal(table.querySelectorAll(".leaf-table-selected-cell").length, 9, "all 9 cells selected");
    assert.equal(document.querySelector("[data-leaf-table-sel-badge]").textContent, "All");

    // Escape clears selection
    assert.equal(e._tableKeydown(new window.KeyboardEvent("keydown", { key: "Escape", cancelable: true })), true);
    assert.equal(table.querySelectorAll(".leaf-table-selected-cell").length, 0);

    // Cmd+A inside table selects whole table; Backspace clears all cells
    assert.equal(e._tableKeydown(new window.KeyboardEvent("keydown", { key: "a", metaKey: true, cancelable: true })), true);
    assert.equal(table.querySelectorAll(".leaf-table-selected-cell").length, 9);
    assert.equal(e._tableKeydown(new window.KeyboardEvent("keydown", { key: "Backspace", cancelable: true })), true);
    assert.equal(rows[1].children[1].textContent.trim(), "", "cleared selected cell contents");

    e._teardownTableBar();
  });
  e.cleanup();
});

test("clicking a column header highlights & formats the whole column, while a single body cell formats only itself", { skip: dom.skip }, () => {
  const T =
    "<table><thead><tr><th>Col A</th><th>Col B</th></tr></thead>" +
    "<tbody><tr><td>a1</td><td>b1</td></tr><tr><td>a2</td><td>b2</td></tr></tbody></table>";
  const e = dom.editor(T, "visual");
  e._debouncedPushVisualChange = () => {};
  e._setupTableBar();

  withLab({ table_bar: true, table_quiet: false }, () => {
    const table = e._visualEl.querySelector("table");
    const rows = table.querySelectorAll("tr");

    // 1. Click header Col A -> rest of column A gets light-blue .leaf-table-col-scope
    caretAtEnd(rows[0].children[0]);
    e._tableBarSync();
    assert.ok(rows[0].children[0].classList.contains("leaf-table-active-cell"));
    assert.ok(rows[1].children[0].classList.contains("leaf-table-col-scope"), "a1 highlighted light blue");
    assert.ok(rows[2].children[0].classList.contains("leaf-table-col-scope"), "a2 highlighted light blue");
    assert.equal(rows[1].children[1].classList.contains("leaf-table-col-scope"), false, "Col B untouched");

    // Italicizing while in Col A header formats the entire column A (header + a1 + a2), not Col B
    assert.equal(e._toggleInlineFormat("italic"), true);
    assert.ok(rows[0].children[0].querySelector("em"), "Col A header italicized");
    assert.ok(rows[1].children[0].querySelector("em"), "a1 italicized");
    assert.ok(rows[2].children[0].querySelector("em"), "a2 italicized");
    assert.equal(rows[1].children[1].querySelector("em"), null, "b1 untouched");

    // 2. Click a single body cell b1 -> no column-scope wash; formatting formats ONLY b1
    caretAtEnd(rows[1].children[1]);
    e._tableBarSync();
    assert.equal(table.querySelectorAll(".leaf-table-col-scope").length, 0, "no column wash for single body cell");
    assert.equal(e._toggleInlineFormat("bold"), true);
    assert.ok(rows[1].children[1].querySelector("strong"), "b1 bolded");
    assert.equal(rows[0].children[1].querySelector("strong"), null, "Col B header untouched");
    assert.equal(rows[2].children[1].querySelector("strong"), null, "b2 untouched");

    // 3. Edge `+` bars stay strictly inside the editor's bounding box
    e._visualEl.getBoundingClientRect = () => ({ left: 100, right: 600, top: 50, bottom: 400, width: 500, height: 350 });
    table.getBoundingClientRect = () => ({ left: 116, right: 596, top: 120, bottom: 396, width: 480, height: 276 });
    e._tableBarPosition();
    const rightEdge = document.querySelector('[data-leaf-table-edge="right"]');
    const bottomEdge = document.querySelector('[data-leaf-table-edge="bottom"]');
    assert.ok(parseInt(rightEdge.style.left, 10) + parseInt(rightEdge.style.width, 10) <= 598, "right + bar stays inside editor");
    assert.ok(parseInt(bottomEdge.style.top, 10) + parseInt(bottomEdge.style.height, 10) <= 398, "bottom + bar stays inside editor");

    // 4. Hovering an alignment button tints the column; its text does not move
    const alignCenterBtn = document.querySelector('[data-table-bar-action="alignCenter"]');
    alignCenterBtn.dispatchEvent(new window.MouseEvent("mouseenter", { bubbles: false }));
    assert.ok(rows[0].children[1].classList.contains("leaf-table-col-scope"), "header cell tinted");
    assert.ok(rows[2].children[1].classList.contains("leaf-table-col-scope"), "rest of column tinted");
    assert.equal(rows[0].children[1].classList.contains("leaf-table-preview-center"), false, "the text is not re-aligned on hover");
    alignCenterBtn.dispatchEvent(new window.MouseEvent("mouseleave", { bubbles: false }));
    assert.equal(rows[2].children[1].classList.contains("leaf-table-col-scope"), false, "tint cleared on leave");

    e._teardownTableBar();
  });
  e.cleanup();
});

test("hovering table edges reveals + strips whenever editor textbox is active, even when table is not focused", { skip: dom.skip }, () => {
  const e = dom.editor("<p>Above</p>" + TABLE_HTML + "<p>Below</p>", "visual");
  e._debouncedPushVisualChange = () => {};
  e._setupTableBar();

  withLab({ table_bar: true, table_quiet: false }, () => {
    const pAbove = e._visualEl.querySelector("p");
    const table = e._visualEl.querySelector("table");

    e._visualEl.getBoundingClientRect = () => ({ left: 100, right: 600, top: 50, bottom: 450, width: 500, height: 400 });
    table.getBoundingClientRect = () => ({ left: 120, right: 520, top: 140, bottom: 300, width: 400, height: 160 });

    // Place caret in paragraph ABOVE table (editor active, table NOT active)
    e._hasEditorFocus = true;
    caretAtEnd(pAbove);
    e._tableBarSync();
    assert.equal(document.querySelector("[data-leaf-table-bar]"), null, "table bar hidden while caret in paragraph");

    // Hover near bottom edge of unfocused table -> bottom + strip reveals
    document.dispatchEvent(new window.MouseEvent("mousemove", { bubbles: true, clientX: 300, clientY: 305 }));
    const bottomEdge = document.querySelector('[data-leaf-table-edge="bottom"]');
    assert.ok(bottomEdge, "bottom + strip created on hover");
    assert.ok(bottomEdge.classList.contains("is-near"), "bottom + strip revealed");

    // Click bottom + -> appends row, focuses leftmost cell of new row, opens table bar
    bottomEdge.click();
    assert.equal(table.querySelectorAll("tr").length, 4, "row appended to unfocused table");
    const ctxAfterRow = e._getTableContext();
    assert.ok(ctxAfterRow, "table becomes active after clicking +");
    assert.equal(ctxAfterRow.row, table.querySelectorAll("tr")[3], "caret in newly added row");
    assert.equal(ctxAfterRow.colIndex, 0, "caret in leftmost cell of new row");
    assert.ok(document.querySelector("[data-leaf-table-bar]"), "floating table bar activated");

    // Immediately click right + while caret is in that bottom row -> caret MUST jump to the new column header (not bottom-right)
    document.querySelector('[data-leaf-table-edge="right"]').click();
    assert.equal(table.querySelectorAll("tr")[0].children.length, 3, "column appended right after adding row");
    const ctxAfterColFromBottom = e._getTableContext();
    assert.equal(ctxAfterColFromBottom.row, table.querySelectorAll("tr")[0], "caret jumps to header row, not bottom row");
    assert.equal(ctxAfterColFromBottom.cell.tagName.toLowerCase(), "th", "caret lands in new column header");
    assert.equal(ctxAfterColFromBottom.colIndex, 2, "caret lands in newly added column");

    // Move caret back outside table, hover near right edge -> right + reveals
    caretAtEnd(pAbove);
    e._tableBarSync();
    assert.equal(document.querySelector("[data-leaf-table-bar]"), null, "table bar hidden again");
    document.dispatchEvent(new window.MouseEvent("mousemove", { bubbles: true, clientX: 522, clientY: 200 }));
    const rightEdge = document.querySelector('[data-leaf-table-edge="right"]');
    assert.ok(rightEdge && rightEdge.classList.contains("is-near"), "right + strip revealed on hover");

    // Click right + -> appends another column, focuses new header cell [0, lastCol], opens table bar
    rightEdge.click();
    assert.equal(table.querySelectorAll("tr")[0].children.length, 4, "column appended to unfocused table");
    const ctxAfterCol = e._getTableContext();
    assert.ok(ctxAfterCol, "table becomes active after clicking right +");
    assert.equal(ctxAfterCol.cell.tagName.toLowerCase(), "th", "caret lands in new column header");
    assert.equal(ctxAfterCol.colIndex, 3, "caret lands in newly added column");
    assert.ok(table.querySelectorAll("tr")[1].children[3].classList.contains("leaf-table-col-scope"), "new column highlighted");

    // When editor textbox is NOT active, hovering does not show edge strips
    e._hasEditorFocus = false;
    e._visualEl.blur();
    document.dispatchEvent(new window.MouseEvent("mousemove", { bubbles: true, clientX: 300, clientY: 305 }));
    assert.equal(document.querySelector('[data-leaf-table-edge="bottom"]'), null, "edge strips hidden when editor inactive");

    e._teardownTableBar();
  });
  e.cleanup();
});

test("slash menu inside table cells offers inline formats, inserts, and table actions without breaking dates", { skip: dom.skip }, () => {
  const e = dom.editor(TABLE_HTML, "visual");
  e._debouncedPushVisualChange = () => {};
  e._setupTableBar();

  withLab({ slash_menu: true, table_bar: true, table_quiet: false }, () => {
    const table = e._visualEl.querySelector("table");
    const cellA = table.querySelectorAll("tr")[1].children[0];
    const cellB = table.querySelectorAll("tr")[1].children[1];

    // 1. Typing a date like 12/08 must NOT open the slash menu
    cellA.textContent = "12/08";
    caretAtEnd(cellA);
    e._slashScan();
    assert.equal(document.querySelector("[data-leaf-slash-menu]"), null, "date does not trigger slash menu");

    // 2. Bare `/` in an empty cell opens table-cell slash menu (Format, Insert, Table — no block Heading 1)
    cellA.textContent = "/";
    caretAtEnd(cellA);
    e._slashScan();
    const menu = document.querySelector("[data-leaf-slash-menu]");
    assert.ok(menu, "slash menu opens inside table cell");
    const actions = Array.from(menu.querySelectorAll(".leaf-slash-item")).map((b) => b.dataset.slashAction);
    assert.ok(actions.includes("bold"), "includes inline bold");
    assert.ok(actions.includes("emoji"), "includes emoji");
    assert.ok(actions.includes("table:rowBelow"), "includes add row below");
    assert.equal(actions.includes("heading1"), false, "excludes block headings inside table cells");

    // 3. `/bold` + Enter strips trigger and places caret inside <strong>
    cellA.textContent = "/bold";
    caretAtEnd(cellA);
    e._slashScan();
    e._slashKeydown(new window.KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
    const strong = cellA.querySelector("strong");
    assert.ok(strong, "inserted <strong> wrapper in cell");
    assert.equal(cellA.textContent.replace(/\u200B/g, ""), "", "/bold trigger cleared");
    assert.ok(strong.contains(window.getSelection().anchorNode), "caret placed inside <strong>");

    // 4. `Total /code` preserves prefix text and inserts <code> at caret
    cellB.textContent = "Total /code";
    caretAtEnd(cellB);
    e._slashScan();
    e._slashKeydown(new window.KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
    const code = cellB.querySelector("code");
    assert.ok(code, "inserted <code> wrapper after prefix");
    assert.equal(cellB.textContent.replace(/\u200B/g, ""), "Total ", "preserved text before /code");
    assert.ok(code.contains(window.getSelection().anchorNode), "caret placed inside <code>");

    // 5. `/center` inside cell aligns the column center
    cellA.textContent = "Hello /center";
    caretAtEnd(cellA);
    e._slashScan();
    e._slashKeydown(new window.KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
    assert.equal(cellA.textContent, "Hello ", "/center trigger removed");
    assert.equal(table.querySelectorAll("tr")[0].children[0].getAttribute("data-align"), "center", "column aligned center");

    // 6. `/row below` inserts a new row below with caret in leftmost cell
    const rowsBefore = table.querySelectorAll("tr").length;
    cellB.textContent = "/row below";
    caretAtEnd(cellB);
    e._slashScan();
    e._slashKeydown(new window.KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
    assert.equal(table.querySelectorAll("tr").length, rowsBefore + 1, "added row below via slash command");
    assert.equal(e._getTableContext().colIndex, 0, "caret landed in leftmost cell of new row");

    e._slashClose();
    e._teardownTableBar();
  });
  e.cleanup();
});

test("hybrid mode inside table cells reveals **bold** markers on focus, renders cleanly on leave, and round-trips markdown", { skip: dom.skip }, () => {
  const T =
    '<table><thead><tr><th data-align="center">H1</th><th>H2</th></tr></thead>' +
    '<tbody><tr><td data-align="center"><strong>bold</strong></td><td>plain</td></tr></tbody></table>';
  const e = dom.editor(T, "hybrid");
  delete e._updateSourceBlock;
  delete e._refreshSourceBlock;
  e._debouncedPushVisualChange = () => {};
  e._setupTableBar();

  withLab({ slash_menu: true, table_bar: true, table_quiet: false }, () => {
    const table = e._visualEl.querySelector("table");
    const tdBold = table.querySelectorAll("tr")[1].children[0];
    const tdPlain = table.querySelectorAll("tr")[1].children[1];

    // 1. Place caret inside <strong>bold</strong> -> enters Hybrid source mode in-place
    const boldText = tdBold.querySelector("strong").firstChild;
    const r1 = document.createRange();
    r1.setStart(boldText, 2);
    r1.collapse(true);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(r1);
    e._updateSourceBlock();

    assert.equal(tdBold.getAttribute("data-leaf-source"), "td", "cell entered source mode in place");
    assert.equal(tdBold.getAttribute("data-align"), "center", "cell alignment preserved");
    assert.equal(tdBold.textContent, "**bold**", "source markers present in cell");
    const activeStrong = tdBold.querySelector("strong.leaf-source-active");
    assert.ok(activeStrong, "strong wrapper marked active");
    assert.equal(activeStrong.querySelectorAll(".leaf-source-marker").length, 2, "opening and closing ** markers rendered");
    // Markdown serialization must NOT double-wrap `**`
    assert.ok(e._currentMarkdown().includes("| **bold** | plain |"), "markdown round-trips without doubling **");

    // 2. Move caret to sibling cell -> tdBold exits source mode cleanly back to rendered <strong>bold</strong>
    caretAtEnd(tdPlain);
    e._updateSourceBlock();
    assert.equal(tdBold.hasAttribute("data-leaf-source"), false, "left cell exited source mode");
    assert.equal(tdBold.querySelector(".leaf-source-marker"), null, "markers stripped on exit");
    assert.equal(tdBold.querySelector("strong").textContent, "bold", "bold text rendered cleanly");
    assert.equal(tdBold.getAttribute("data-align"), "center", "alignment still preserved after exit");

    // 3. Toggle Bold on tdPlain in Hybrid mode -> immediately shows **plain** with caret at END (**plain**|)
    assert.equal(e._toggleInlineFormat("bold"), true);
    assert.equal(tdPlain.getAttribute("data-leaf-source"), "td", "formatted cell stays in Hybrid source mode");
    assert.equal(tdPlain.textContent, "**plain**", "bold markers immediately revealed");
    assert.ok(tdPlain.querySelector("strong.leaf-source-active .leaf-source-marker"), "marker spans rendered");
    const boldSel = window.getSelection().getRangeAt(0);
    const boldCaretPos = e._serializeBlockInline(tdPlain, boldSel.startContainer, boldSel.startOffset).cursorOffset;
    assert.equal(boldCaretPos, "**plain**".length, "caret lands at end (**plain**|), not start");

    // 4. Remove trailing `*` to make `**plain*`, arrow to another cell, and return -> NO `\*\*plain\*` backslashes,
    // and putting `*` back restores live bold immediately!
    tdPlain.textContent = "**plain*";
    caretAtEnd(tdPlain);
    e._refreshSourceBlock();
    caretAtEnd(tdBold);
    e._updateSourceBlock(); // exits tdPlain with `**plain*`
    assert.equal(tdPlain.textContent, "**plain*", "broken bold stays literal on leave");
    caretAtEnd(tdPlain);
    e._updateSourceBlock(); // re-enters tdPlain
    assert.equal(tdPlain.textContent, "**plain*", "re-entering broken bold must not inject backslashes");
    tdPlain.textContent = "**plain**";
    caretAtEnd(tdPlain);
    e._refreshSourceBlock();
    assert.ok(tdPlain.querySelector("strong.leaf-source-active"), "re-adding * immediately restores bold");

    // 5. `/bold` slash command in Hybrid mode inserts `****` with caret right in the middle
    tdPlain.textContent = "/bold";
    caretAtEnd(tdPlain);
    e._slashScan();
    e._slashKeydown(new window.KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
    assert.equal(tdPlain.textContent, "****", "/bold inserted ** pair in Hybrid mode");
    assert.equal(window.getSelection().getRangeAt(0).startOffset, 2, "caret seated between ** and **");

    e._exitAllSourceMode();
    e._slashClose();
    e._teardownTableBar();
  });
  e.cleanup();
});

test("live collaboration: remote edits rebind table bar & slash menu, clear server align, and keep Hybrid table offsets identical", { skip: dom.skip }, () => {
  const INITIAL =
    "<table><thead><tr><th>H1</th><th>H2</th></tr></thead>" +
    "<tbody><tr><td><strong>bold</strong></td><td>b</td></tr></tbody></table>";
  const peerA = dom.editor(INITIAL, "hybrid");
  delete peerA._updateSourceBlock;
  delete peerA._refreshSourceBlock;
  delete peerA._debouncedPushVisualChange;
  peerA._setupTableBar();

  const peerB = dom.editor(INITIAL, "visual");

  withLab({ slash_menu: true, table_bar: true, table_quiet: false }, () => {
    // 1. Peer A enters Hybrid source mode in `<strong>bold</strong>` cell (`**bold**`),
    // while Peer B views it rendered (`bold`): both MUST agree on visible text & offsets!
    const tdA = peerA._visualEl.querySelectorAll("tr")[1].children[0];
    const strongTextA = tdA.querySelector("strong").firstChild;
    const ra = document.createRange();
    ra.setStart(strongTextA, 2); // bo|ld
    ra.collapse(true);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(ra);
    peerA._updateSourceBlock();
    peerA._tableBarSync();

    assert.equal(tdA.getAttribute("data-leaf-source"), "td");
    assert.equal(peerA._visibleText(peerA._visualEl), peerB._visibleText(peerB._visualEl), "visible text matches across Hybrid and Visual peers");

    const selA = window.getSelection().getRangeAt(0);
    const offA = peerA._visibleOffset(selA.startContainer, selA.startOffset);
    const tdB = peerB._visualEl.querySelectorAll("tr")[1].children[0];
    const offB = peerB._visibleOffset(tdB.querySelector("strong").firstChild, 2);
    assert.equal(offA, offB, "Hybrid cell caret offset matches rendered peer offset");

    // 2. Peer B structurally edits the table (adds col + center-aligns col 0 via server `align="center"`),
    // arriving on Peer A while Peer A's table bar & multi-cell selection are open.
    peerA._tableSelectRect(peerA._visualEl.querySelector("table"), 0, 0, 1, 1);
    const oldTable = peerA._visualEl.querySelector("table");

    const remoteHtml =
      '<table><thead><tr><th align="center">H1</th><th>H2</th><th>H3</th></tr></thead>' +
      '<tbody><tr><td align="center"><strong>bold</strong></td><td>b</td><td>c</td></tr></tbody></table>';
    peerA._applyRemoteOperation({
      content: "| H1 | H2 | H3 |\n| :---: | --- | --- |\n| **bold** | b | c |",
      html: remoteHtml,
      revision: 2,
    });

    const newTable = peerA._visualEl.querySelector("table");
    assert.notEqual(newTable, oldTable, "remote edit replaced table DOM");
    assert.equal(peerA._tableSel, null, "stale multi-cell selection cleared");
    assert.equal(peerA._tableBarTable, newTable, "floating table bar re-bound to live table");

    // Clicking Align Center on Peer A's re-bound toolbar MUST clear server-rendered `align="center"`!
    let scheduled = 0;
    peerA._scheduleOperation = () => { scheduled++; };
    document.querySelector('[data-table-bar-action="alignCenter"]').click();
    assert.equal(newTable.querySelector("th").getAttribute("align"), null, "server align attribute cleared");
    assert.equal(newTable.querySelector("th").getAttribute("data-align"), null, "data-align cleared");
    assert.equal(peerA._currentMarkdown().split("\n")[1], "| --- | --- | --- |", "unaligned markdown serialized");
    assert.ok(scheduled > 0, "table toolbar edit scheduled a collab operation");

    // 3. Peer B deletes the table while Peer A's table bar is open -> bar & edge strips dismiss cleanly
    peerA._applyRemoteOperation({
      content: "Gone",
      html: "<p>Gone</p>",
      revision: 3,
    });
    assert.equal(document.querySelector("[data-leaf-table-bar]"), null, "table bar dismissed when peer deleted table");
    assert.equal(document.querySelector('[data-leaf-table-edge="bottom"]'), null, "edge strips dismissed when peer deleted table");

    // 4. Remote edit arrives while Peer A has `/` slash menu open -> menu rebinds to live block & still executes
    peerA._visualEl.innerHTML = "<p>/bold</p>";
    caretAtEnd(peerA._visualEl.querySelector("p"));
    peerA._slashScan();
    assert.ok(document.querySelector("[data-leaf-slash-menu]"), "slash menu open before remote edit");

    peerA._applyRemoteOperation({
      content: "Peer line\n\n/bold",
      html: "<p>Peer line</p><p>/bold</p>",
      revision: 4,
    });
    const liveSlashP = peerA._visualEl.querySelectorAll("p")[1];
    assert.equal(peerA._slashBlock, liveSlashP, "slash menu re-bound to live paragraph after remote edit");
    peerA._slashKeydown(new window.KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
    assert.equal(liveSlashP.textContent, "****", "slash command executed on live rebound paragraph");

    if (peerA._debounceTimer) clearTimeout(peerA._debounceTimer);
    peerA._exitAllSourceMode();
    peerA._slashClose();
    peerA._teardownTableBar();
  });
  peerA.cleanup();
  peerB.cleanup();
});

test("paragraph focus mode highlights only active paragraph/list-item/selection, works in Hybrid & Collab, and stays out of markdown", { skip: dom.skip }, () => {
  const HTML = "<p>First paragraph</p><p><br></p><p>Second paragraph</p><ul><li>Item 1</li><li>Item 2</li></ul>";
  const e = dom.editor(HTML, "hybrid");
  delete e._updateSourceBlock;
  delete e._refreshSourceBlock;

  const btn = document.createElement("button");
  btn.setAttribute("data-toolbar-action", "focusMode");
  btn.setAttribute("data-leaf-focus-btn", "");
  btn.setAttribute("aria-pressed", "false");
  btn.className = "btn btn-xs btn-ghost";
  const wrapper = document.createElement("div");
  wrapper.appendChild(btn);
  wrapper.appendChild(e._visualEl);
  document.body.appendChild(wrapper);
  e.el = wrapper;

  e._setupFocusMode();

  const p1 = e._visualEl.querySelectorAll("p")[0];
  const pEmpty = e._visualEl.querySelectorAll("p")[1];
  const p2 = e._visualEl.querySelectorAll("p")[2];
  const ul = e._visualEl.querySelector("ul");
  const li1 = ul.children[0];
  const li2 = ul.children[1];

  // 0. Toggle focus mode ON with no selection -> armed, but NOTHING grayed out
  window.getSelection().removeAllRanges();
  e._execToolbarAction("focusMode");
  assert.equal(e._visualEl.getAttribute("data-leaf-focus-armed"), "true");
  assert.equal(wrapper.getAttribute("data-leaf-focus-armed"), "true");
  assert.equal(e._visualEl.hasAttribute("data-leaf-focus-mode"), false, "no dimming when nothing selected");
  assert.equal(wrapper.hasAttribute("data-leaf-focus-mode"), false, "header not dimmed when nothing selected");
  assert.equal(btn.getAttribute("aria-pressed"), "true");
  assert.ok(btn.classList.contains("btn-active"));

  // 0b. Click an empty line -> STILL nothing grayed out
  const rEmpty = document.createRange();
  rEmpty.setStart(pEmpty, 0);
  rEmpty.collapse(true);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(rEmpty);
  e._syncFocusHighlight();
  assert.equal(e._visualEl.hasAttribute("data-leaf-focus-mode"), false, "no dimming on an empty line");
  assert.equal(wrapper.hasAttribute("data-leaf-focus-mode"), false, "header not dimmed on empty line");

  // 1. Place caret in p2 -> NOW focus mode dims everything except p2 AND dims the header
  caretAtEnd(p2);
  e._syncFocusHighlight();
  assert.equal(e._visualEl.getAttribute("data-leaf-focus-mode"), "true");
  assert.equal(wrapper.getAttribute("data-leaf-focus-mode"), "true", "header dims when paragraph is focused");
  assert.equal(p1.classList.contains("leaf-focus-active"), false, "first paragraph dimmed");
  assert.equal(p2.classList.contains("leaf-focus-active"), true, "second paragraph active");

  // 2. Hybrid source-mode swap keeps active paragraph focused
  e._updateSourceBlock();
  const activeSrcP = e._visualEl.querySelectorAll("p")[2];
  assert.equal(activeSrcP.getAttribute("data-leaf-source"), "p");
  assert.equal(activeSrcP.classList.contains("leaf-focus-active"), true, "source block stays active");

  // 3. Move caret into li2 -> ul and li2 active, li1 dimmed
  caretAtEnd(li2);
  e._syncFocusHighlight();
  assert.equal(ul.classList.contains("leaf-focus-active"), true, "parent list active");
  assert.equal(li1.classList.contains("leaf-focus-active"), false, "sibling li dimmed");
  assert.equal(li2.classList.contains("leaf-focus-active"), true, "active li crisp");

  // 4. Multi-paragraph selection highlights all spanned blocks
  const multi = document.createRange();
  multi.setStart(e._visualEl.querySelectorAll("p")[0].firstChild, 0);
  multi.setEnd(e._visualEl.querySelectorAll("p")[2].firstChild, 3);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(multi);
  e._syncFocusHighlight();
  assert.equal(e._visualEl.querySelectorAll("p")[0].classList.contains("leaf-focus-active"), true);
  assert.equal(e._visualEl.querySelectorAll("p")[2].classList.contains("leaf-focus-active"), true);
  assert.equal(ul.classList.contains("leaf-focus-active"), false);

  // 5. Remote collab edit preserves focus mode and re-applies active highlight
  caretAtEnd(e._visualEl.querySelectorAll("p")[0]);
  e._syncFocusHighlight();
  e._applyRemoteOperation({
    content: "First paragraph\n\nRemote paragraph",
    html: "<p>First paragraph</p><p>Remote paragraph</p>",
    revision: 2,
  });
  assert.equal(e._visualEl.getAttribute("data-leaf-focus-mode"), "true");
  assert.equal(e._visualEl.querySelectorAll("p")[0].classList.contains("leaf-focus-active"), true);
  assert.equal(e._visualEl.querySelectorAll("p")[1].classList.contains("leaf-focus-active"), false);
  // Markdown output stays completely clean
  assert.equal(e._currentMarkdown(), "First paragraph\n\nRemote paragraph");

  // 5b. LiveView morphdom patch stripping attributes on el & _visualEl restores focus mode in updated()
  wrapper.removeAttribute("data-leaf-focus-mode");
  wrapper.removeAttribute("data-leaf-focus-armed");
  e._visualEl.removeAttribute("data-leaf-focus-mode");
  e._visualEl.removeAttribute("data-leaf-focus-armed");
  e.updated();
  assert.equal(wrapper.getAttribute("data-leaf-focus-armed"), "true", "root armed restored after LiveView patch");
  assert.equal(wrapper.getAttribute("data-leaf-focus-mode"), "true", "root focus restored after LiveView patch");
  assert.equal(e._visualEl.getAttribute("data-leaf-focus-armed"), "true", "surface armed restored after LiveView patch");
  assert.equal(e._visualEl.getAttribute("data-leaf-focus-mode"), "true", "surface focus restored after LiveView patch");

  // 6. Toggle OFF cleans up attribute, classes, and button state (works in readonly too)
  e._readonly = true;
  e._execToolbarAction("focusMode");
  assert.equal(e._visualEl.hasAttribute("data-leaf-focus-mode"), false);
  assert.equal(wrapper.hasAttribute("data-leaf-focus-mode"), false);
  assert.equal(wrapper.hasAttribute("data-leaf-focus-armed"), false);
  assert.equal(e._visualEl.querySelector(".leaf-focus-active"), null);
  assert.equal(btn.getAttribute("aria-pressed"), "false");

  e._teardownFocusMode();
  e.cleanup();
  wrapper.remove();
});

test("video URL dialog inserts playable video, serializes to markdown, and slash menu exposes video options", { skip: dom.skip }, () => {
  const e = dom.editor("<p>Intro</p>", "visual");
  e._hasUpload = true;
  e._debouncedPushVisualChange = () => {};
  caretAtEnd(e._visualEl.querySelector("p"));

  // Open video URL dialog and insert a video URL
  e._execToolbarAction("insert-video-url");
  const dialog = document.querySelector(".leaf-image-url-dialog");
  assert.ok(dialog, "video URL dialog opened");
  const inputs = dialog.querySelectorAll("input");
  inputs[0].value = "https://example.com/demo.mp4";
  inputs[1].value = "https://example.com/poster.jpg";
  dialog.querySelector(".leaf-image-url-insert").click();

  const video = e._visualEl.querySelector("video");
  assert.ok(video, "video element inserted");
  assert.equal(video.getAttribute("src"), "https://example.com/demo.mp4");
  assert.equal(video.getAttribute("poster"), "https://example.com/poster.jpg");
  assert.ok(video.hasAttribute("controls"));
  assert.ok(
    e._currentMarkdown().includes('<video src="https://example.com/demo.mp4" controls poster="https://example.com/poster.jpg"></video>'),
    "video serializes cleanly to markdown"
  );

  // Slash commands include both Video and Video from URL
  const cmds = e._slashCommands("block");
  assert.ok(cmds.some((c) => c.action === "insert-video"), "slash has insert-video");
  assert.ok(cmds.some((c) => c.action === "insert-video-url"), "slash has insert-video-url");

  e.cleanup();
});

test("dragging a paragraph with the block handle carries the caret along to the new position", { skip: dom.skip }, () => {
  const prevMO = globalThis.MutationObserver;
  globalThis.MutationObserver = window.MutationObserver;
  const e = dom.editor("<p>First line</p><p>Second line</p><p>Third line</p>", "visual");
  e._debouncedPushVisualChange = () => {};
  const handle = document.createElement("div");
  handle.setAttribute("data-drag-handle", "");
  e.el.appendChild(handle);
  e._visualWrapper = e.el;
  e._dragHandle = handle;
  e._setupImageDragAndDrop();

  const p1 = e._visualEl.children[0];
  const p3 = e._visualEl.children[2];

  // Place caret inside p1 at character offset 3 ("Fir|st line")
  const r = document.createRange();
  r.setStart(p1.firstChild, 3);
  r.collapse(true);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);

  // Stub drop target to drop p1 after p3
  e._dragHandleBlock = p1;
  e._findDropTarget = () => ({ element: p3, position: "after" });
  e._positionDropIndicator = () => {};

  handle.dispatchEvent(new window.MouseEvent("mousedown", { clientX: 10, clientY: 10, bubbles: true, cancelable: true }));
  document.dispatchEvent(new window.MouseEvent("mousemove", { clientX: 10, clientY: 90, bubbles: true, cancelable: true }));
  document.dispatchEvent(new window.MouseEvent("mouseup", { clientX: 10, clientY: 90, bubbles: true, cancelable: true }));

  // p1 moved to the end, and the caret moved WITH it at offset 3!
  assert.equal(e._visualEl.children[2], p1, "paragraph moved to bottom");
  assert.equal(sel.rangeCount, 1, "selection preserved");
  assert.equal(sel.getRangeAt(0).startContainer, p1.firstChild, "caret still inside moved paragraph");
  assert.equal(sel.getRangeAt(0).startOffset, 3, "caret kept exact character offset 3");

  e.cleanup();
  globalThis.MutationObserver = prevMO;
});

test("reading mode switches editor to clean read-only view, exits Hybrid markers, survives LiveView patches, and exits cleanly", { skip: dom.skip }, () => {
  const e = dom.editor("<p>Hello <strong>world</strong></p>", "hybrid");
  delete e._updateSourceBlock;
  delete e._refreshSourceBlock;

  const wrapper = document.createElement("div");
  wrapper.setAttribute("data-readonly", "false");
  const optMenu = document.createElement("details");
  optMenu.setAttribute("data-leaf-options-menu", "");
  const readBtn = document.createElement("button");
  readBtn.setAttribute("data-toolbar-action", "readingMode");
  readBtn.setAttribute("aria-pressed", "false");
  optMenu.appendChild(readBtn);
  wrapper.appendChild(optMenu);
  wrapper.appendChild(e._visualEl);
  document.body.appendChild(wrapper);
  e.el = wrapper;
  e._hostReadonly = false;
  e._readonly = false;
  e._setupFocusMode();

  // Enter hybrid source mode first
  caretAtEnd(e._visualEl.querySelector("p"));
  e._updateSourceBlock();
  assert.equal(e._visualEl.querySelector("p").getAttribute("data-leaf-source"), "p");

  // Toggle Reading Mode ON -> exits source mode, locks contenteditable, sets attributes & menu dot
  e._execToolbarAction("readingMode");
  assert.equal(e._readingMode, true);
  assert.equal(e._readonly, true);
  assert.equal(e._visualEl.getAttribute("contenteditable"), "false");
  assert.equal(e._visualEl.getAttribute("data-leaf-reading-mode"), "true");
  assert.equal(wrapper.getAttribute("data-leaf-reading-mode"), "true");
  assert.equal(e._visualEl.querySelector("[data-leaf-source]"), null, "Hybrid source markers exited in reading mode");
  assert.equal(readBtn.getAttribute("aria-pressed"), "true");
  assert.equal(optMenu.getAttribute("data-leaf-view-active"), "true");

  // LiveView morphdom patch stripping attributes -> updated() keeps Reading Mode locked
  wrapper.removeAttribute("data-leaf-reading-mode");
  e._visualEl.removeAttribute("data-leaf-reading-mode");
  e._visualEl.setAttribute("contenteditable", "true");
  e.updated();
  assert.equal(wrapper.getAttribute("data-leaf-reading-mode"), "true");
  assert.equal(e._visualEl.getAttribute("data-leaf-reading-mode"), "true");
  assert.equal(e._readonly, true);

  // Toggle Reading Mode OFF (works even while _readonly is true!)
  e._execToolbarAction("readingMode");
  assert.equal(e._readingMode, false);
  assert.equal(e._readonly, false);
  assert.equal(e._visualEl.getAttribute("contenteditable"), "true");
  assert.equal(wrapper.hasAttribute("data-leaf-reading-mode"), false);
  assert.equal(optMenu.hasAttribute("data-leaf-view-active"), false);

  e._teardownFocusMode();
  e.cleanup();
  wrapper.remove();
});

test("typewriter mode centers the active line vertically inside the editor scroll container and survives LiveView patches", { skip: dom.skip }, () => {
  const e = dom.editor("<p>Top line</p><p>Middle line</p><p>Bottom line</p>", "visual");
  const wrapper = document.createElement("div");
  const optMenu = document.createElement("details");
  optMenu.setAttribute("data-leaf-options-menu", "");
  const twBtn = document.createElement("button");
  twBtn.setAttribute("data-toolbar-action", "typewriterMode");
  twBtn.setAttribute("aria-pressed", "false");
  optMenu.appendChild(twBtn);
  wrapper.appendChild(optMenu);
  wrapper.appendChild(e._visualEl);
  document.body.appendChild(wrapper);
  e.el = wrapper;
  e._setupFocusMode();

  // Stub geometry: editor viewport is 400px tall (top=100, targetY = 100 + 180 = 280),
  // bottom paragraph currently sits at y=460 (height=20, mid=470 -> delta = +190).
  let scrolledTo = null;
  e._visualEl.scrollTop = 50;
  e._visualEl.scrollTo = (opts) => {
    scrolledTo = opts;
    e._visualEl.scrollTop = opts.top;
  };
  e._visualEl.getBoundingClientRect = () => ({ top: 100, bottom: 500, height: 400, width: 600, left: 0, right: 600 });
  const pBottom = e._visualEl.children[2];
  pBottom.getBoundingClientRect = () => ({ top: 460, bottom: 480, height: 20, width: 500, left: 0, right: 500 });
  caretAtEnd(pBottom);

  e._execToolbarAction("typewriterMode");
  assert.equal(e._typewriterMode, true);
  assert.equal(e._visualEl.getAttribute("data-leaf-typewriter-mode"), "true");
  assert.equal(twBtn.getAttribute("aria-pressed"), "true");
  assert.equal(optMenu.getAttribute("data-leaf-view-active"), "true");
  assert.ok(scrolledTo, "scrollTo invoked to center caret");
  assert.equal(Math.round(scrolledTo.top), 240, "scrolled to center active line at 45% height");

  // LiveView patch preserves typewriter mode
  wrapper.removeAttribute("data-leaf-typewriter-mode");
  e._visualEl.removeAttribute("data-leaf-typewriter-mode");
  e.updated();
  assert.equal(e._visualEl.getAttribute("data-leaf-typewriter-mode"), "true");

  // Toggle OFF cleans up
  e._execToolbarAction("typewriterMode");
  assert.equal(e._typewriterMode, false);
  assert.equal(e._visualEl.hasAttribute("data-leaf-typewriter-mode"), false);
  assert.equal(optMenu.hasAttribute("data-leaf-view-active"), false);

  e._teardownFocusMode();
  e.cleanup();
  wrapper.remove();
});

// The previews are quiet (a boss's review: they "jumped around"): a tint on
// what an action takes, a thin line where something will go. Nothing is
// inserted, moved or re-styled while the pointer is on a button.
test("table toolbar buttons preview with a tint or an edge line, never changing the table", { skip: dom.skip }, () => {
  const e = dom.editor(TABLE_HTML, "visual");
  e._debouncedPushVisualChange = () => {};
  e._setupTableBar();

  withLab({ table_bar: true, table_quiet: false }, () => {
    const table = e._visualEl.querySelector("table");
    const rows = table.querySelectorAll("tr");
    caretAtEnd(rows[1].children[0]); // body row 1, col 0 ("a")
    e._tableBarSync();

    const baseMd = e._currentMarkdown();
    const baseHtml = () => table.innerHTML.replace(/ class="[^"]*"/g, "").replace(/ style="[^"]*"/g, "");
    const shape = baseHtml();

    const hover = (action) => {
      const btn = document.querySelector(`[data-table-bar-action="${action}"]`);
      btn.dispatchEvent(new window.MouseEvent("mouseenter", { bubbles: false }));
      assert.equal(baseHtml(), shape, action + ": no row, column or cell added, moved or styled inline");
      assert.equal(e._currentMarkdown(), baseMd, action + ": markdown unchanged");
      return btn;
    };
    const leave = (btn) => {
      btn.dispatchEvent(new window.MouseEvent("mouseleave", { bubbles: false }));
      assert.equal(table.querySelector('[class*="leaf-table-preview"], .leaf-table-col-scope'), null, "preview cleared on leave");
    };
    const has = (cell, cls) => cell.classList.contains(cls);

    let btn = hover("rowAbove");
    assert.ok(has(rows[1].children[0], "leaf-table-preview-add-top") && has(rows[1].children[1], "leaf-table-preview-add-top"), "line above the row");
    leave(btn);

    btn = hover("rowBelow");
    assert.ok(has(rows[1].children[1], "leaf-table-preview-add-bottom"), "line below the row");
    leave(btn);

    btn = hover("colRight");
    assert.ok(has(rows[0].children[0], "leaf-table-preview-add-right") && has(rows[2].children[0], "leaf-table-preview-add-right"), "line right of the column");
    leave(btn);

    btn = hover("colLeft");
    assert.ok(has(rows[1].children[0], "leaf-table-preview-add-left"), "line left of the column");
    leave(btn);

    btn = hover("dupRow");
    assert.ok(has(rows[1].children[0], "leaf-table-preview-dup") && has(rows[1].children[0], "leaf-table-preview-add-bottom"), "row tinted, copy's line below");
    leave(btn);

    btn = hover("dupCol");
    assert.ok(has(rows[0].children[0], "leaf-table-preview-dup") && has(rows[0].children[0], "leaf-table-preview-add-right"));
    leave(btn);

    const arrow = () => document.querySelector("[data-leaf-table-move-arrow]");
    btn = hover("moveRowDown");
    assert.ok(has(rows[1].children[0], "leaf-table-preview-move-src"), "the moving row tinted");
    assert.equal(table.querySelector('[class*="leaf-table-preview-add"]'), null, "no line on the neighbour");
    assert.equal(rows[2].children[0].className, "", "the neighbour row untouched");
    assert.equal(rows[1].children[0].style.transform, "", "nothing slides");
    assert.ok(arrow().classList.contains("is-shown"), "one arrow");
    assert.equal(arrow().dataset.dir, "moveRowDown");
    leave(btn);
    assert.equal(arrow().classList.contains("is-shown"), false, "arrow gone on leave");

    btn = hover("moveColRight");
    assert.ok(has(rows[0].children[0], "leaf-table-preview-move-src") && !has(rows[0].children[1], "leaf-table-preview-add-right"));
    assert.equal(arrow().dataset.dir, "moveColRight");
    leave(btn);

    btn = hover("delRow");
    assert.ok(has(rows[1].children[0], "leaf-table-preview-del"));
    assert.equal(has(rows[2].children[0], "leaf-table-preview-del"), false);
    leave(btn);

    btn = hover("delCol");
    assert.ok(has(rows[0].children[0], "leaf-table-preview-del") && has(rows[2].children[0], "leaf-table-preview-del"));
    assert.equal(has(rows[1].children[1], "leaf-table-preview-del"), false);
    leave(btn);

    btn = hover("delTable");
    assert.equal(table.querySelectorAll(".leaf-table-preview-del").length, 6);
    leave(btn);

    btn = hover("toggleHeader");
    assert.ok(has(rows[0].children[0], "leaf-table-preview-header-off"));
    leave(btn);

    btn = hover("selectAll");
    assert.equal(table.querySelectorAll(".leaf-table-col-scope").length, 6);
    leave(btn);

    // Edge `+` buttons rely on their own hairline and add nothing on hover
    const bottomEdge = document.querySelector('[data-leaf-table-edge="bottom"]');
    bottomEdge.dispatchEvent(new window.MouseEvent("mouseenter", { bubbles: false }));
    assert.equal(table.querySelectorAll("tr").length, 3);
    const rightEdge = document.querySelector('[data-leaf-table-edge="right"]');
    rightEdge.dispatchEvent(new window.MouseEvent("mouseenter", { bubbles: false }));
    assert.equal(rows[0].children.length, 2);

    e._teardownTableBar();
  });
  e.cleanup();
});

test("the preview styles change no size or position: only colour and inset lines", { skip: dom.skip }, () => {
  dom.hook();
  const src = require("node:fs").readFileSync(require.resolve("../../priv/static/assets/leaf.js"), "utf8");
  const rules = src.split("\n").filter((l) => /leaf-table-(preview|col-scope)/.test(l) && /^\s*"/.test(l));
  const body = src.slice(src.indexOf("// Hover previews of the table bar"), src.indexOf('".leaf-table-bar-badge {"'));
  assert.ok(rules.length > 5);
  for (const bad of ["text-align", "font-weight", "opacity", "line-through", "transform", "border:", "padding", "dashed"]) {
    assert.equal(body.includes(bad), false, "no " + bad + " in the previews");
  }
});

test("text width presets update data-leaf-measure, work in reading mode, and survive LiveView patches", { skip: dom.skip }, () => {
  const e = dom.editor("<p>First paragraph</p><p>Second paragraph</p>", "hybrid");
  const wrapper = document.createElement("div");
  wrapper.innerHTML = `
    <details data-leaf-options-menu>
      <summary>Options</summary>
      <button data-toolbar-action="readingMode" aria-pressed="false"></button>
      <button data-toolbar-action="measureNarrow" data-leaf-measure-btn="narrow" aria-pressed="false"></button>
      <button data-toolbar-action="measureMedium" data-leaf-measure-btn="medium" aria-pressed="false"></button>
      <button data-toolbar-action="measureWide" data-leaf-measure-btn="wide" aria-pressed="false"></button>
      <button data-toolbar-action="measureFull" data-leaf-measure-btn="full" aria-pressed="true"></button>
    </details>
  `;
  wrapper.appendChild(e._visualEl);
  document.body.appendChild(wrapper);
  e.el = wrapper;
  e._hostReadonly = false;
  e._setupFocusMode();

  const menu = wrapper.querySelector("[data-leaf-options-menu]");

  // Default measure is full (no data-leaf-measure attr, no active dot)
  assert.equal(wrapper.getAttribute("data-leaf-measure"), null);
  assert.equal(e._visualEl.getAttribute("data-leaf-measure"), null);
  assert.equal(menu.getAttribute("data-leaf-view-active"), null);

  // Narrow sets data-leaf-measure, updates aria-pressed, and lights the menu dot
  e._execToolbarAction("measureNarrow");
  assert.equal(wrapper.getAttribute("data-leaf-measure"), "narrow");
  assert.equal(e._visualEl.getAttribute("data-leaf-measure"), "narrow");
  assert.equal(menu.getAttribute("data-leaf-view-active"), "true");
  assert.equal(wrapper.querySelector('[data-toolbar-action="measureNarrow"]').getAttribute("aria-pressed"), "true");
  assert.equal(wrapper.querySelector('[data-toolbar-action="measureFull"]').getAttribute("aria-pressed"), "false");

  // Simulate LiveView morphdom stripping client-side attributes on patch
  wrapper.removeAttribute("data-leaf-measure");
  e._visualEl.removeAttribute("data-leaf-measure");
  e.updated();
  assert.equal(wrapper.getAttribute("data-leaf-measure"), "narrow", "measure restored after updated()");
  assert.equal(e._visualEl.getAttribute("data-leaf-measure"), "narrow", "visual measure restored after updated()");

  // Works in Reading Mode too
  e._execToolbarAction("readingMode");
  assert.equal(e._readingMode, true);
  e._execToolbarAction("measureMedium");
  assert.equal(wrapper.getAttribute("data-leaf-measure"), "medium", "measure adjustable in reading mode");
  e._execToolbarAction("measureWide");
  assert.equal(wrapper.getAttribute("data-leaf-measure"), "wide");

  // Resetting measure to full and exiting reading mode clears active dot
  e._execToolbarAction("measureFull");
  assert.equal(wrapper.getAttribute("data-leaf-measure"), null);
  assert.equal(e._visualEl.getAttribute("data-leaf-measure"), null);
  e._execToolbarAction("readingMode");
  assert.equal(menu.getAttribute("data-leaf-view-active"), null);

  e._teardownFocusMode();
  e.cleanup();
  wrapper.remove();
});

// --------------------------------------------------------------------------
// Quiet table controls: the default; `table_quiet: false` gives the icon bar.

function quietTable() {
  const e = dom.editor(TABLE_HTML, "visual");
  e._debouncedPushVisualChange = () => {};
  e._setupTableBar();
  const table = e._visualEl.querySelector("table");
  return { e, table, rows: () => table.querySelectorAll("tr") };
}

// The quiet controls are the default: `table_bar` alone gives them.
const QUIET = { table_bar: true };

test("quiet controls: no toolbar over the table, a quiet marker on the page", { skip: dom.skip }, () => {
  const { e, rows } = quietTable();
  withLab(QUIET, () => {
    caretAtEnd(rows()[1].children[0]);
    e._tableBarSync();
    assert.equal(document.querySelector("[data-leaf-table-bar]"), null, "no bar");
    assert.equal(document.documentElement.getAttribute("data-leaf-table-ui"), "quiet");
    assert.ok(rows()[1].children[0].classList.contains("leaf-table-active-cell"), "caret cell still marked");
  });
  withLab({ table_bar: true, table_quiet: false }, () => {
    e._tableBarSync();
    assert.ok(document.querySelector("[data-leaf-table-bar]"), "flag off: the bar is back");
    assert.equal(document.documentElement.hasAttribute("data-leaf-table-ui"), false);
  });
  e._teardownTableBar();
  e.cleanup();
});

test("quiet controls: a header cell does not wash its column", { skip: dom.skip }, () => {
  const { e, rows } = quietTable();
  withLab(QUIET, () => {
    caretAtEnd(rows()[0].children[1]);
    e._tableBarSync();
    assert.equal(rows()[2].children[1].classList.contains("leaf-table-col-scope"), false);
  });
  e._teardownTableBar();
  e.cleanup();
});

test("quiet controls: one button in the hovered cell, its menu has the row's and the column's actions", { skip: dom.skip }, () => {
  const { e, table, rows } = quietTable();
  withLab(QUIET, () => {
    caretAtEnd(rows()[2].children[1]); // "d"
    e._tableBarSync();
    e._tqHover = { table, r: 1, c: 0, gap: null };
    e._tableQuietPosition();
    assert.equal(document.querySelectorAll("[data-leaf-table-grip]").length, 1, "a single button");
    assert.ok(document.querySelector('[data-leaf-table-grip="cell"]').classList.contains("is-shown"));

    e._tableGripClick();
    const menu = document.querySelector('[data-leaf-table-menu="cell"]');
    assert.ok(menu, "menu open");
    const ids = Array.from(menu.querySelectorAll("[data-table-menu-action]")).map((b) => b.dataset.tableMenuAction);
    assert.deepEqual(ids, [
      "rowAbove", "rowBelow", "colLeft", "colRight",
      "moveRowUp", "moveRowDown", "moveColLeft", "moveColRight", "dupRow", "dupCol",
      "alignLeft", "alignCenter", "alignRight", "delRow", "delCol", "delTable"
    ]);
    const sections = Array.from(menu.children).map((el) =>
      el.classList.contains("leaf-table-menu-sep") ? "|" : el.dataset.tableMenuAction || "align"
    );
    assert.equal(sections.slice(0, 5).join(" "), "rowAbove rowBelow colLeft colRight |", "inserts are their own section");
    for (const id of ["rowAbove", "rowBelow", "colLeft", "colRight"]) {
      assert.ok(menu.querySelector(`[data-table-menu-action="${id}"] svg`).innerHTML.includes("M8 3v10M3 8h10"), id + " has a + icon");
    }
    assert.equal(menu.querySelector('[data-table-menu-action="moveRowUp"]').disabled, true, "first body row cannot go up");
    assert.equal(menu.querySelector('[data-table-menu-action="moveColLeft"]').disabled, true, "first column cannot go left");
    assert.equal(table.querySelector(".leaf-table-selected-cell"), null, "nothing selected");

    const box = (l, t, w, h) => () => ({ left: l, top: t, right: l + w, bottom: t + h, width: w, height: h });
    table.getBoundingClientRect = box(100, 100, 200, 90);
    rows().forEach((r, i) => {
      r.getBoundingClientRect = box(100, 100 + i * 30, 200, 30);
      Array.from(r.children).forEach((c, j) => (c.getBoundingClientRect = box(100 + j * 100, 100 + i * 30, 100, 30)));
    });
    e._tableVisibleTop = () => 0;
    const gap = document.querySelector("[data-leaf-table-gap]");
    const below = menu.querySelector('[data-table-menu-action="rowBelow"]');
    below.dispatchEvent(new window.MouseEvent("mouseenter"));
    assert.ok(gap.classList.contains("is-shown") && gap.classList.contains("is-preview"), "the line with its + shows");
    assert.deepEqual([gap.dataset.kind, gap.style.top, gap.style.left], ["row", "151px", "91px"], "on the row's bottom edge");
    // The menu (left at 0 in jsdom) covers nothing of it: the + is mid-line, at x=200
    assert.equal(gap.querySelector(".leaf-table-gap-dot").style.marginLeft, "100px", "+ in the middle of the line");
    assert.equal(table.querySelector('[class*="leaf-table-preview-add"]'), null, "not the plain line as well");
    below.dispatchEvent(new window.MouseEvent("mouseleave"));
    assert.equal(gap.classList.contains("is-shown"), false, "gone on leave");
    const right = menu.querySelector('[data-table-menu-action="colRight"]');
    right.dispatchEvent(new window.MouseEvent("mouseenter"));
    assert.deepEqual([gap.dataset.kind, gap.style.left], ["col", "191px"], "on the column's right edge");
    assert.equal(gap.querySelector(".leaf-table-gap-dot").style.marginTop, "45px", "+ in the middle of the column line");
    right.dispatchEvent(new window.MouseEvent("mouseleave"));
    // A move: the row tinted, one arrow on its top edge mid-line, nothing else
    const up = menu.querySelector('[data-table-menu-action="moveRowDown"]');
    up.dispatchEvent(new window.MouseEvent("mouseenter"));
    const arrow = document.querySelector("[data-leaf-table-move-arrow]");
    assert.deepEqual([arrow.dataset.dir, arrow.style.left, arrow.style.top], ["moveRowDown", "190px", "150px"], "on the row's bottom edge, mid-line");
    assert.ok(rows()[1].children[1].classList.contains("leaf-table-preview-move-src"));
    assert.equal(gap.classList.contains("is-shown"), false, "no insert line");
    up.dispatchEvent(new window.MouseEvent("mouseleave"));
    assert.equal(arrow.classList.contains("is-shown"), false);
    below.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert.equal(document.querySelector("[data-leaf-table-menu]"), null, "menu closed");
    assert.deepEqual(Array.from(rows()).map((r) => r.children[0].textContent), ["H1", "a", "", "c"], "row inserted below the hovered cell's row");
  });
  e._teardownTableBar();
  e.cleanup();
});

test("quiet controls: a header cell's menu offers only what a header row can do", { skip: dom.skip }, () => {
  const { e, table } = quietTable();
  withLab(QUIET, () => {
    e._tqHover = { table, r: 0, c: 1, gap: null };
    e._tableGripClick();
    const dis = (id) => document.querySelector(`[data-table-menu-action="${id}"]`).disabled;
    assert.deepEqual(
      ["rowAbove", "rowBelow", "moveRowUp", "moveRowDown", "dupRow", "delRow", "colLeft", "moveColRight", "delCol"].map(dis),
      [true, false, true, true, true, true, false, true, false]
    );
  });
  e._teardownTableBar();
  e.cleanup();
});

test("quiet controls: Escape or the button again closes the menu and puts the caret back", { skip: dom.skip }, () => {
  const { e, table, rows } = quietTable();
  withLab(QUIET, () => {
    const caretCell = () => {
      const at = window.getSelection().anchorNode;
      return (at.nodeType === 3 ? at.parentElement : at).closest("td, th");
    };
    caretAtEnd(rows()[2].children[1]); // "d"
    e._tableBarSync();
    e._tqHover = { table, r: 1, c: 0, gap: null };
    e._tableGripClick();
    assert.equal(caretCell(), rows()[1].children[0], "menu's cell has the caret while open");
    document.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    assert.equal(document.querySelector("[data-leaf-table-menu]"), null);
    assert.equal(caretCell(), rows()[2].children[1], "caret back in d");

    e._tqHover = { table, r: 1, c: 0, gap: null };
    e._tableGripClick();
    e._tableGripClick();
    assert.equal(document.querySelector("[data-leaf-table-menu]"), null, "second press closes it");
  });
  e._teardownTableBar();
  e.cleanup();
});

test("quiet controls: the menu aligns and deletes the hovered cell's column", { skip: dom.skip }, () => {
  const { e, table, rows } = quietTable();
  withLab(QUIET, () => {
    const click = (id) =>
      document
        .querySelector(`[data-table-menu-action="${id}"]`)
        .dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    e._tqHover = { table, r: 1, c: 1, gap: null };
    e._tableGripClick();
    click("alignCenter");
    assert.ok(/\| :-+: \|$/m.test(e._currentMarkdown().split("\n")[1]), "second column centred: " + e._currentMarkdown());
    e._tqHover = { table, r: 1, c: 1, gap: null };
    e._tableGripClick();
    assert.ok(document.querySelector('[data-table-menu-action="alignCenter"]').classList.contains("is-active"));
    click("delCol");
    assert.deepEqual(Array.from(rows()).map((r) => r.children.length), [1, 1, 1]);
  });
  e._teardownTableBar();
  e.cleanup();
});

test("quiet controls: the + on a line between rows or columns inserts right there", { skip: dom.skip }, () => {
  const { e, table, rows } = quietTable();
  withLab(QUIET, () => {
    e._tqHover = { table, r: 1, c: 0, gap: { kind: "row", index: 1, at: 0 } };
    e._tableGapInsert();
    assert.deepEqual(Array.from(rows()).map((r) => r.children[0].textContent), ["H1", "a", "", "c"]);
    e._tqHover = { table, r: 0, c: 0, gap: { kind: "col", index: 0, at: 0 } };
    e._tableGapInsert();
    assert.deepEqual(Array.from(rows()[1].children).map((c) => c.textContent), ["a", "", "b"]);
  });
  e._teardownTableBar();
  e.cleanup();
});

test("quiet controls: the pointer finds the row, the column and a gap in the margin", { skip: dom.skip }, () => {
  const { e, table, rows } = quietTable();
  withLab(QUIET, () => {
    const box = (l, t, w, h) => () => ({ left: l, top: t, right: l + w, bottom: t + h, width: w, height: h });
    table.getBoundingClientRect = box(100, 100, 200, 90);
    rows().forEach((r, i) => {
      r.getBoundingClientRect = box(100, 100 + i * 30, 200, 30);
      Array.from(r.children).forEach((c, j) => (c.getBoundingClientRect = box(100 + j * 100, 100 + i * 30, 100, 30)));
    });
    let hit = e._tableQuietHit(250, 165);
    assert.equal(hit.table, table);
    assert.deepEqual([hit.r, hit.c, hit.gap], [2, 1, null], "inside a cell: its row and column, no gap");
    hit = e._tableQuietHit(95, 161);
    assert.deepEqual(hit.gap, { kind: "row", index: 1, at: 160 }, "left margin on the line under row 1");
    hit = e._tableQuietHit(198, 96);
    assert.deepEqual(hit.gap, { kind: "col", index: 0, at: 200 }, "top margin on the line after column 0");
    assert.equal(e._tableQuietHit(250, 175).gap, null, "the line inside the table is not a gap");
    assert.equal(e._tableQuietHit(60, 150), null, "far left: not the table");
  });
  e._teardownTableBar();
  e.cleanup();
});

test("quiet controls: right-click in a cell opens the row's and the column's actions there", { skip: dom.skip }, () => {
  const { e, table, rows } = quietTable();
  withLab(QUIET, () => {
    const cell = rows()[2].children[1]; // "d"
    const ev = new window.MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 40, clientY: 50 });
    cell.dispatchEvent(ev);
    assert.equal(ev.defaultPrevented, true, "the browser's menu is not shown");
    const menu = document.querySelector('[data-leaf-table-menu="cell"]');
    assert.ok(menu, "cell menu open");
    const ids = Array.from(menu.querySelectorAll("[data-table-menu-action]")).map((b) => b.dataset.tableMenuAction);
    for (const id of ["rowAbove", "rowBelow", "dupRow", "delRow", "colLeft", "colRight", "dupCol", "alignCenter", "delCol", "delTable"]) {
      assert.ok(ids.includes(id), id + " offered");
    }
    assert.ok(menu.textContent.includes("Insert row above") && menu.textContent.includes("Insert column left"), "items say row or column");
    assert.equal(table.querySelector(".leaf-table-selected-cell"), null, "no whole row or column selected");
    menu.querySelector('[data-table-menu-action="dupCol"]').dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert.deepEqual(Array.from(rows()[2].children).map((c) => c.textContent), ["c", "d", "d"], "column of the clicked cell duplicated");

    const shift = new window.MouseEvent("contextmenu", { bubbles: true, cancelable: true, shiftKey: true });
    rows()[1].children[0].dispatchEvent(shift);
    assert.equal(shift.defaultPrevented, false, "Shift+right-click: the browser's menu");
    assert.equal(document.querySelector("[data-leaf-table-menu]"), null);
  });
  withLab({ table_bar: true, table_quiet: false }, () => {
    const plain = new window.MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    rows()[1].children[0].dispatchEvent(plain);
    assert.equal(plain.defaultPrevented, false, "without the quiet controls nothing changes");
  });
  e._teardownTableBar();
  e.cleanup();
});

test("quiet controls: a marker sits mid-line, or just past the menu's nearer side when the menu covers the middle", { skip: dom.skip }, () => {
  const { e, table } = quietTable();
  withLab(QUIET, () => {
    const box = (l, t, w, h) => () => ({ left: l, top: t, right: l + w, bottom: t + h, width: w, height: h });
    table.getBoundingClientRect = box(100, 100, 600, 300); // middle of a row line: x=400; of a column line: y=250
    e._tableVisibleTop = () => 0;
    const menuAt = (l, t, w, h) => (e._tqMenu = { el: { getBoundingClientRect: box(l, t, w, h) } });

    e._tqMenu = null;
    assert.equal(e._tableLineMiddle(table, "row", 200), 400, "no menu: the middle");
    menuAt(380, 300, 150, 300);
    assert.equal(e._tableLineMiddle(table, "row", 200), 400, "menu below the line: the middle");
    menuAt(380, 150, 150, 300);
    assert.equal(e._tableLineMiddle(table, "row", 200), 364, "menu over the middle, its left side nearer: just left of it");
    menuAt(250, 150, 170, 300);
    assert.equal(e._tableLineMiddle(table, "row", 200), 436, "right side nearer: just right of it");
    menuAt(105, 150, 580, 300);
    assert.equal(e._tableLineMiddle(table, "row", 200), 400, "no room either side: the middle");
    menuAt(300, 240, 200, 400);
    assert.equal(e._tableLineMiddle(table, "col", 400), 224, "column line: just above the menu");
  });
  e._teardownTableBar();
  e.cleanup();
});

test("quiet controls: right-click → Delete table removes the table", { skip: dom.skip }, () => {
  const { e, rows } = quietTable();
  withLab(QUIET, () => {
    rows()[2].children[0].dispatchEvent(new window.MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    const del = document.querySelector('[data-table-menu-action="delTable"]');
    del.dispatchEvent(new window.MouseEvent("mouseenter"));
    assert.equal(e._visualEl.querySelectorAll(".leaf-table-preview-del").length, 6, "whole table tinted red first");
    del.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
    assert.equal(e._visualEl.querySelector("table"), null);
    assert.equal(document.querySelector("[data-leaf-table-menu]"), null);
  });
  e._teardownTableBar();
  e.cleanup();
});

test("quiet controls: on a table whose top is scrolled away, the column + stays in sight", { skip: dom.skip }, () => {
  const { e, table, rows } = quietTable();
  withLab(QUIET, () => {
    const box = (l, t, w, h) => () => ({ left: l, top: t, right: l + w, bottom: t + h, width: w, height: h });
    // The table runs from y=-500 to y=400; what can be seen starts at y=60 (a stuck toolbar)
    table.getBoundingClientRect = box(100, -500, 200, 900);
    rows().forEach((r, i) => {
      r.getBoundingClientRect = box(100, -500 + i * 300, 200, 300);
      Array.from(r.children).forEach((c, j) => (c.getBoundingClientRect = box(100 + j * 100, -500 + i * 300, 100, 300)));
    });
    e._tableVisibleTop = () => 60;
    assert.equal(e._tableColumnEdge(table, table.getBoundingClientRect()), 70);
    const hit = e._tableQuietHit(198, 72);
    assert.deepEqual(hit.gap, { kind: "col", index: 0, at: 200 }, "column + found at the visible top");
    // A table in full view keeps its grip on its own top edge
    table.getBoundingClientRect = box(100, 200, 200, 90);
    assert.equal(e._tableColumnEdge(table, table.getBoundingClientRect()), 200);
  });
  e._teardownTableBar();
  e.cleanup();
});
