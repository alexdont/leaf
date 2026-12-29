"use strict";

// The plugin interface: held passages on the public handle
// (`LeafHooks.editor(id)`: hold / replace / release / mark / badge / note)
// and plugins (`LeafHooks.plugin`): settings from `data-leaf-plugins`,
// toolbar buttons, the channel to the host and back.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");
const { skip } = dom;

// An editor with holds and plugins set up, its surface inside a wrapper like
// the real hook. `plugins` is the root's data-leaf-plugins value.
function pluginEditor(html, plugins) {
  const e = dom.editor(html, "visual");
  const wrap = document.createElement("div");
  if (plugins) wrap.setAttribute("data-leaf-plugins", JSON.stringify(plugins));
  document.body.appendChild(wrap);
  wrap.appendChild(e._visualEl);
  e.el = wrap;
  e.sent = [];
  e.renders = [];
  e._normalizeRenderedHtml = () => {};
  e._ensureListItemPlaceholders = () => {};
  e._resolveWikiLinks = () => {};
  e._exitAllSourceMode = () => {};
  e.pushEventTo = (_el, event, payload, reply) => {
    e.sent.push([event, payload]);
    if (event === "bookmark_render") e.renders.push(reply);
  };
  e._setupHolds();
  e._setupPlugins();
  const cleanup = e.cleanup;
  e.cleanup = () => {
    e._teardownPlugins();
    e._holdTeardown();
    cleanup();
    wrap.remove();
  };
  return e;
}

function caret(node, offset) {
  const r = document.createRange();
  r.setStart(node, offset);
  r.collapse(true);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
}

const blocks = (e) => Array.from(e._visualEl.children);
const held = (e) => blocks(e).filter((b) => b.hasAttribute("data-leaf-hold")).map((b) => b.textContent);
let seq = 0;
const uniqueName = () => "test_plugin_" + ++seq;

test("hold locks the writer's paragraph, moves the caret on, and gives its text and context", { skip }, () => {
  const e = pluginEditor("<p>First.</p><p>Second <strong>one</strong>.</p><p>Third.</p>");
  const api = e._publicApi();
  caret(blocks(e)[1].firstChild, 2);
  const h = api.hold();
  assert.ok(h && h.id);
  assert.equal(h.markdown, "Second **one**.");
  assert.equal(h.before, "First.\n\n");
  assert.equal(h.after, "\n\nThird.");
  assert.deepEqual(held(e), ["Second one."]);
  assert.equal(blocks(e)[1].getAttribute("contenteditable"), "false");
  assert.deepEqual(api.held(), [h.id]);
  // The caret on a fresh line below.
  assert.equal(blocks(e)[2].textContent, "");
  assert.ok(blocks(e)[2].contains(window.getSelection().anchorNode));
  // The host is sent no lock marks.
  assert.ok(!e._outgoingHtml().includes("data-leaf-hold"));
  // Held already: nothing.
  caret(blocks(e)[1].firstChild, 1);
  assert.equal(api.hold(), null);
  e.cleanup();
});

test("hold with moveOn: false leaves the caret; nothing on an empty paragraph or read-only", { skip }, () => {
  const e = pluginEditor("<p>Text.</p><p><br></p>");
  const api = e._publicApi();
  caret(blocks(e)[1], 0);
  assert.equal(api.hold(), null, "empty");
  caret(blocks(e)[0].firstChild, 1);
  const h = api.hold({ moveOn: false });
  assert.ok(h);
  assert.equal(blocks(e).length, 2);
  api.release(h.id);
  e._readonly = true;
  assert.equal(api.hold(), null, "read-only");
  e.cleanup();
});

test("replace puts the text in as one step, reports to done and onSettle, never to the host", { skip }, () => {
  const e = pluginEditor("<p>Teh cat.</p><p>Other.</p>");
  const api = e._publicApi();
  caret(blocks(e)[0].firstChild, 1);
  const settled = [];
  const h = api.hold({ onSettle: (info) => settled.push(info.status) });
  let done = null;
  assert.equal(api.replace(h.id, "The cat.", (info) => { done = info; }), true);
  e.renders[0]({ html: "<p>The cat.</p><p><br></p><p>Other.</p>" });
  assert.equal(blocks(e)[0].textContent, "The cat.");
  assert.deepEqual(held(e), []);
  assert.equal(done.status, "applied");
  assert.equal(done.start, 0);
  assert.deepEqual(settled, ["applied"]);
  assert.equal(e.sent.filter(([ev]) => ev === "bookmark_result").length, 0, "a plugin's own business");
  assert.equal(api.replace("nope", "x"), false);
  e.cleanup();
});

test("mark and badge: buttons under the passage; a replace of the mark is one more step", { skip }, () => {
  const e = pluginEditor("<p>Teh cat.</p>");
  const api = e._publicApi();
  caret(blocks(e)[0].firstChild, 1);
  const h = api.hold();
  let start = null;
  api.replace(h.id, "The cat.", (info) => { start = info.start; });
  e.renders[0]({ html: "<p>The cat.</p><p><br></p>" });

  const dropped = [];
  const m = api.mark(start, "The cat.", { onDrop: () => dropped.push(true) });
  assert.ok(m);
  assert.equal(blocks(e)[0].getAttribute("data-leaf-marked"), m);
  const clicks = [];
  assert.equal(api.badge(m, "mine", [{ text: "Done" }, { label: "Undo it", onClick: () => clicks.push("undo") }]), true);
  const badge = document.querySelector('.leaf-hold-badge[data-kind="mine"]');
  assert.equal(badge.querySelector("span").textContent, "Done");
  badge.querySelector("button").click();
  assert.deepEqual(clicks, ["undo"]);

  assert.equal(api.replace(m, "Teh cat."), true);
  e.renders[1]({ html: "<p>Teh cat.</p><p><br></p>" });
  assert.equal(blocks(e)[0].textContent, "Teh cat.");
  assert.equal(blocks(e)[0].hasAttribute("data-leaf-marked"), false);
  assert.equal(document.querySelector(".leaf-hold-badge"), null);
  assert.deepEqual(dropped, [], "taken away on purpose, not dropped");
  assert.ok(!e._outgoingHtml().includes("data-leaf-marked"));
  e.cleanup();
});

test("a mark edited away is dropped, with onDrop", { skip }, async () => {
  const e = pluginEditor("<p>One.</p><p>Two.</p>");
  const api = e._publicApi();
  const dropped = [];
  const m = api.mark(0, "One.", { onDrop: () => dropped.push(m) });
  api.badge(m, "done", [{ text: "x" }]);
  blocks(e)[0].textContent = "Changed.";
  e._holdRefresh();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(dropped, [m]);
  assert.equal(blocks(e)[0].hasAttribute("data-leaf-marked"), false);
  e.cleanup();
});

test("release lets it go unchanged, with a message under it", { skip }, () => {
  const e = pluginEditor("<p>Text.</p>");
  const api = e._publicApi();
  caret(blocks(e)[0].firstChild, 1);
  const settled = [];
  const h = api.hold({ onSettle: (info) => settled.push([info.status, info.error]) });
  assert.equal(api.release(h.id, "Busy."), true);
  assert.deepEqual(held(e), []);
  assert.equal(blocks(e)[0].hasAttribute("contenteditable"), false);
  assert.deepEqual(settled, [["discarded", "Busy."]]);
  assert.equal(blocks(e)[0].hasAttribute("data-leaf-noted"), true, "under its block");
  assert.equal(document.querySelector('.leaf-hold-badge[data-kind="note"]').textContent, "Busy.");
  assert.equal(api.release(h.id), false);
  e.cleanup();
});

test("with the focus on the page, hold takes the paragraph the writer was last in", { skip }, async () => {
  const e = pluginEditor("<p>Alpha.</p><p>Beta.</p>");
  const api = e._publicApi();
  caret(blocks(e)[1].firstChild, 2);
  document.dispatchEvent(new window.Event("selectionchange"));
  const input = document.createElement("input");
  document.body.appendChild(input);
  input.focus();
  window.getSelection().removeAllRanges();
  document.dispatchEvent(new window.Event("selectionchange"));
  const h = api.hold();
  assert.ok(h);
  assert.equal(h.markdown, "Beta.");
  input.remove();
  e.cleanup();
});

test("a plugin named by the editor starts with its settings and talks to the host", { skip }, () => {
  const name = uniqueName();
  const seen = [];
  window.LeafHooks.plugin(name, (ctx) => {
    seen.push(["setup", ctx.name, ctx.config(), typeof ctx.editor.hold]);
    ctx.push("hello", { n: 1 });
    return {
      server: (event, payload) => seen.push(["server", event, payload]),
      destroy: () => seen.push(["destroy"])
    };
  });
  const e = pluginEditor("<p>x</p>", { [name]: { tone: "dry" } });
  assert.deepEqual(seen[0], ["setup", name, { tone: "dry" }, "function"]);
  assert.deepEqual(e.sent.find(([ev]) => ev === "plugin_event")[1], { plugin: name, event: "hello", payload: { n: 1 } });
  e._handleCommand({ action: "plugin", plugin: name, event: "answer", payload: { ok: true } });
  assert.deepEqual(seen[1], ["server", "answer", { ok: true }]);
  e.cleanup();
  assert.deepEqual(seen[2], ["destroy"]);
});

test("a plugin the editor does not name stays out", { skip }, () => {
  const name = uniqueName();
  let started = false;
  window.LeafHooks.plugin(name, () => { started = true; return {}; });
  const e = pluginEditor("<p>x</p>", { other: {} });
  assert.equal(started, false);
  e._mountPlugin(name); // a script that runs after the editor mounted
  assert.equal(started, false);
  e.cleanup();
});

test("a plugin whose script runs after the editor: messages wait for it", { skip }, () => {
  const name = uniqueName();
  const e = pluginEditor("<p>x</p>", { [name]: {} });
  e._handleCommand({ action: "plugin", plugin: name, event: "early", payload: { a: 1 } });
  const seen = [];
  window.LeafHooks.plugin(name, () => ({ server: (ev, p) => seen.push([ev, p]) }));
  e._mountPlugin(name); // what LeafHooks.plugin does for every mounted editor
  assert.deepEqual(seen, [["early", { a: 1 }]]);
  e.cleanup();
});

test("plugin toolbar buttons, even ones drawn later, go to the plugin with their data", { skip }, () => {
  const name = uniqueName();
  const calls = [];
  window.LeafHooks.plugin(name, () => ({ action: (id, data, btn) => calls.push([id, data, btn.tagName]) }));
  const e = pluginEditor("<p>x</p>", { [name]: {} });
  const bar = document.createElement("div");
  bar.innerHTML =
    `<button data-leaf-plugin-action="go" data-leaf-plugin="${name}" data-leaf-plugin-data='{"n":2}'>Go</button>` +
    `<button data-leaf-plugin-action="bare" data-leaf-plugin="${name}">Bare</button>`;
  e.el.insertBefore(bar, e.el.firstChild);
  const down = new window.MouseEvent("mousedown", { bubbles: true, cancelable: true });
  bar.firstChild.dispatchEvent(down);
  assert.equal(down.defaultPrevented, true, "the editor keeps its selection");
  bar.firstChild.click();
  bar.lastChild.click();
  assert.deepEqual(calls, [["go", { n: 2 }, "BUTTON"], ["bare", null, "BUTTON"]]);
  assert.equal(e.sent.filter(([ev]) => ev === "toolbar_action").length, 0);
  e.cleanup();
});

test("a plugin that throws while starting does not take the editor down", { skip }, () => {
  const name = uniqueName();
  window.LeafHooks.plugin(name, () => { throw new Error("boom"); });
  const errors = console.error;
  console.error = () => {};
  try {
    const e = pluginEditor("<p>Text.</p>", { [name]: {} });
    caret(blocks(e)[0].firstChild, 1);
    assert.ok(e._publicApi().hold());
    e.cleanup();
  } finally {
    console.error = errors;
  }
});

test("LeafHooks.plugin refuses a nameless or setup-less plugin", { skip }, () => {
  assert.equal(window.LeafHooks.plugin("", () => ({})), false);
  assert.equal(window.LeafHooks.plugin("x_no_setup", null), false);
});

test("note goes under a held passage, a block of the surface, or the editor", { skip }, () => {
  const e = pluginEditor("<p>One.</p><p>Two.</p>");
  const api = e._publicApi();
  api.note(blocks(e)[1], "Here.");
  assert.equal(blocks(e)[1].hasAttribute("data-leaf-noted"), true);
  const outside = document.createElement("p");
  api.note(outside, "Not mine.");
  assert.equal(outside.hasAttribute("data-leaf-noted"), false);
  const notes = document.querySelectorAll('.leaf-hold-badge[data-kind="note"]');
  assert.equal(notes[notes.length - 1].textContent, "Not mine.");
  e.cleanup();
});

// A plugin named on the editor whose script never ran.
async function warnings(run) {
  const seen = [];
  const consoles = [...new Set([console, window.console])];
  const saved = consoles.map((c) => c.warn);
  consoles.forEach((c) => { c.warn = (msg) => seen.push(String(msg)); });
  try { return await run(seen); } finally { consoles.forEach((c, i) => { c.warn = saved[i]; }); }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// jsdom's document never finishes loading here: the page's load event, by hand.
const pageLoaded = () => window.dispatchEvent(new window.Event("load"));

test("a plugin whose script never registered is named in the console, once", { skip }, async () => {
  const name = uniqueName();
  await warnings(async (seen) => {
    const a = dom.editor("<p>x</p>", "visual");
    a._pluginGraceMs = 5;
    const wrapA = document.createElement("div");
    wrapA.id = "ed-a";
    wrapA.setAttribute("data-leaf-plugins", JSON.stringify({ [name]: {} }));
    document.body.appendChild(wrapA);
    a.el = wrapA;
    a._setupPlugins();
    const b = dom.editor("<p>y</p>", "visual");
    b._pluginGraceMs = 5;
    const wrapB = wrapA.cloneNode(false);
    wrapB.id = "ed-b";
    document.body.appendChild(wrapB);
    b.el = wrapB;
    b._setupPlugins();
    pageLoaded();
    await wait(30);
    const mine = seen.filter((m) => m.includes(name));
    assert.equal(mine.length, 1, "warned once for the name, not per editor");
    assert.match(mine[0], /#ed-a runs the plugin/);
    a._teardownPlugins(); b._teardownPlugins(); a.cleanup(); b.cleanup();
    wrapA.remove(); wrapB.remove();
  });
});

test("a plugin registered after the editor mounted is not warned about", { skip }, async () => {
  const name = uniqueName();
  await warnings(async (seen) => {
    const e = dom.editor("<p>x</p>", "visual");
    e._pluginGraceMs = 20;
    const wrap = document.createElement("div");
    wrap.id = "ed-late";
    wrap.setAttribute("data-leaf-plugins", JSON.stringify({ [name]: {} }));
    document.body.appendChild(wrap);
    e.el = wrap;
    e._setupPlugins();
    pageLoaded();
    window.LeafHooks.plugin(name, () => ({}));
    await wait(50);
    assert.equal(seen.filter((m) => m.includes(name)).length, 0);
    e._teardownPlugins(); e.cleanup(); wrap.remove();
  });
});

test("an editor removed before the check says nothing", { skip }, async () => {
  const name = uniqueName();
  await warnings(async (seen) => {
    const e = dom.editor("<p>x</p>", "visual");
    e._pluginGraceMs = 10;
    const wrap = document.createElement("div");
    wrap.setAttribute("data-leaf-plugins", JSON.stringify({ [name]: {} }));
    document.body.appendChild(wrap);
    e.el = wrap;
    e._setupPlugins();
    pageLoaded();
    e._teardownPlugins();
    wrap.remove();
    await wait(40);
    assert.equal(seen.filter((m) => m.includes(name)).length, 0);
    e.cleanup();
  });
});
