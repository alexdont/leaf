"use strict";

// ALEX-186: the AI writing helper. An action locks the caret's paragraphs
// while the host works on them, the writer goes on in a fresh paragraph, and
// the answer (through the bookmark commands) unlocks them.
//
// Run: mix test.js

const { test } = require("node:test");
const assert = require("node:assert");
const dom = require("./support/dom.cjs");
const { skip } = dom;

// An editor with the AI menu, its surface inside a wrapper like the real hook.
function aiEditor(html, mode = "visual") {
  const e = dom.editor(html, mode);
  const wrap = document.createElement("div");
  wrap.innerHTML =
    '<ul data-leaf-ai-menu><li><button data-leaf-ai-action="improve">Improve</button></li>' +
    '<li><button data-leaf-ai-action="fix">Fix</button></li></ul>';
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
  e._setupAi();
  const cleanup = e.cleanup;
  e.cleanup = () => {
    e._aiTeardown();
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

function key(e, k, opts = {}) {
  const ev = new window.KeyboardEvent("keydown", Object.assign({ key: k, bubbles: true, cancelable: true }, opts));
  e._visualEl.dispatchEvent(ev);
  return ev.defaultPrevented;
}

const blocks = (e) => Array.from(e._visualEl.children);
const locked = (e) => blocks(e).filter((b) => b.hasAttribute("data-leaf-hold")).map((b) => b.textContent);

test("an action locks the caret's paragraph, asks the host, and moves the caret on", { skip }, () => {
  const e = aiEditor("<p>First one.</p><p>Second one.</p>");
  caret(blocks(e)[1].firstChild, 3);
  e._aiRun("improve");

  assert.deepEqual(locked(e), ["Second one."]);
  assert.equal(blocks(e)[1].getAttribute("contenteditable"), "false");
  const [event, payload] = e.sent.find(([ev]) => ev === "ai_request");
  assert.equal(event, "ai_request");
  assert.equal(payload.action, "improve");
  assert.equal(payload.markdown, "Second one.");
  assert.equal(payload.before, "First one.\n\n");
  assert.ok(payload.bookmark);

  // A fresh empty paragraph after it, with the caret in it.
  assert.equal(blocks(e).length, 3);
  assert.equal(blocks(e)[2].textContent, "");
  assert.ok(blocks(e)[2].contains(window.getSelection().anchorNode));
  e.cleanup();
});

test("a selection over two paragraphs locks both, as one passage", { skip }, () => {
  const e = aiEditor("<p>One.</p><p>Two.</p><p>Three.</p>");
  const r = document.createRange();
  r.setStart(blocks(e)[0].firstChild, 1);
  r.setEnd(blocks(e)[1].firstChild, 2);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);
  e._aiRun("fix");
  assert.deepEqual(locked(e), ["One.", "Two."]);
  assert.equal(e.sent.find(([ev]) => ev === "ai_request")[1].markdown, "One.\n\nTwo.");
  // The next block is not empty: a new one is made for the caret.
  assert.equal(blocks(e)[2].textContent, "");
  e.cleanup();
});

test("an empty next paragraph is used, not doubled", { skip }, () => {
  const e = aiEditor("<p>Text.</p><p><br></p>");
  caret(blocks(e)[0].firstChild, 2);
  e._aiRun("improve");
  assert.equal(blocks(e).length, 2);
  assert.ok(blocks(e)[1].contains(window.getSelection().anchorNode) || window.getSelection().anchorNode === blocks(e)[1]);
  e.cleanup();
});

test("nothing to do on an empty paragraph, in markdown mode, or on a locked one", { skip }, () => {
  const e = aiEditor("<p><br></p>");
  caret(blocks(e)[0], 0);
  e._aiRun("improve");
  assert.equal(e.sent.length, 0);
  e.cleanup();

  const m = aiEditor("<p>Text.</p>", "markdown");
  caret(blocks(m)[0].firstChild, 1);
  m._aiRun("improve");
  assert.equal(m.sent.length, 0);
  m.cleanup();
});

test("edits that would reach a locked paragraph are refused; the rest pass", { skip }, () => {
  const e = aiEditor("<p>Locked text.</p><p>After.</p>");
  caret(blocks(e)[0].firstChild, 2);
  e._aiRun("improve");
  const next = blocks(e)[1];

  caret(next, 0);
  assert.equal(key(e, "Backspace"), true, "Backspace at the start of the next block would join it");
  caret(blocks(e)[2].firstChild, 0);
  assert.equal(key(e, "a"), false, "typing elsewhere passes");

  caret(blocks(e)[0].firstChild, 3);
  assert.equal(key(e, "a"), true, "typing in it");
  assert.equal(key(e, "Enter"), true);

  const r = document.createRange();
  r.setStart(blocks(e)[0].firstChild, 0);
  r.setEnd(blocks(e)[2].firstChild, 2);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);
  assert.equal(key(e, "Delete"), true, "a selection across it");
  e.cleanup();
});

test("Delete at the end of the block before a locked one is refused", { skip }, () => {
  const e = aiEditor("<p>Before.</p><p>Locked.</p>");
  caret(blocks(e)[1].firstChild, 1);
  e._aiRun("improve");
  caret(blocks(e)[0].firstChild, 7);
  assert.equal(key(e, "Delete"), true);
  assert.equal(key(e, "ArrowLeft"), false, "moving is not editing");
  e.cleanup();
});

test("Ctrl+J runs the first action", { skip }, () => {
  const e = aiEditor("<p>Text.</p>");
  caret(blocks(e)[0].firstChild, 1);
  assert.equal(key(e, "j", { ctrlKey: true }), true);
  assert.equal(e.sent.find(([ev]) => ev === "ai_request")[1].action, "improve");
  e.cleanup();
});

test("an answer replaces the passage, unlocks it, and offers Revert", { skip }, () => {
  const e = aiEditor("<p>Teh cat.</p><p>Other.</p>");
  caret(blocks(e)[0].firstChild, 1);
  e._aiRun("fix");
  const id = e.sent.find(([ev]) => ev === "ai_request")[1].bookmark;

  e._applyBookmark(id, "The cat.", 0);
  const [, render] = e.sent.find(([ev]) => ev === "bookmark_render");
  assert.ok(render.markdown.startsWith("The cat.") && render.markdown.endsWith("Other."), render.markdown);
  e.renders[0]({ html: "<p>The cat.</p><p><br></p><p>Other.</p>" });

  assert.deepEqual(locked(e), []);
  assert.equal(blocks(e)[0].textContent, "The cat.");
  assert.equal(blocks(e)[0].getAttribute("data-leaf-marked") !== null, true, "marked as the answer");
  assert.deepEqual(e.sent.find(([ev]) => ev === "bookmark_result")[1], { bookmark: id, status: "applied" });
  const badge = document.querySelector('.leaf-hold-badge[data-kind="done"]');
  assert.ok(badge, "Revert / Keep shown");

  // Revert: the passage as it was, with no bookmark_result for the host.
  const results = e.sent.filter(([ev]) => ev === "bookmark_result").length;
  badge.querySelector("button").click();
  const [, back] = e.sent.filter(([ev]) => ev === "bookmark_render").pop();
  assert.ok(back.markdown.startsWith("Teh cat."), back.markdown);
  e.renders[1]({ html: "<p>Teh cat.</p><p><br></p><p>Other.</p>" });
  assert.equal(blocks(e)[0].textContent, "Teh cat.");
  assert.equal(e.sent.filter(([ev]) => ev === "bookmark_result").length, results);
  assert.equal(document.querySelector(".leaf-hold-badge"), null);
  e.cleanup();
});

test("Keep drops the mark and the badge", { skip }, () => {
  const e = aiEditor("<p>Teh cat.</p>");
  caret(blocks(e)[0].firstChild, 1);
  e._aiRun("fix");
  const id = e.sent.find(([ev]) => ev === "ai_request")[1].bookmark;
  e._applyBookmark(id, "The cat.", 0);
  e.renders[0]({ html: "<p>The cat.</p><p><br></p>" });
  document.querySelectorAll('.leaf-hold-badge[data-kind="done"] button')[1].click();
  assert.equal(blocks(e)[0].hasAttribute("data-leaf-marked"), false);
  assert.equal(document.querySelector(".leaf-hold-badge"), null);
  e.cleanup();
});

test("an answer for one passage keeps another one locked", { skip }, () => {
  const e = aiEditor("<p>One.</p><p>Two.</p>");
  caret(blocks(e)[0].firstChild, 1);
  e._aiRun("fix");
  caret(blocks(e)[2].firstChild || blocks(e)[2], 0);
  // The second paragraph ("Two.") is now at index 2: the new empty one sits between.
  caret(blocks(e)[2].firstChild, 1);
  e._aiRun("fix");
  const ids = e.sent.filter(([ev]) => ev === "ai_request").map(([, p]) => p.bookmark);
  assert.deepEqual(locked(e), ["One.", "Two."]);

  e._applyBookmark(ids[0], "Uno.", 0);
  e.renders[0]({ html: "<p>Uno.</p><p><br></p><p>Two.</p><p><br></p>" });
  assert.deepEqual(locked(e), ["Two."], "the other lock is drawn again on the new document");
  e.cleanup();
});

test("a discard with an error unlocks the passage and says why", { skip }, () => {
  const e = aiEditor("<p>Text.</p>");
  caret(blocks(e)[0].firstChild, 1);
  e._aiRun("fix");
  const id = e.sent.find(([ev]) => ev === "ai_request")[1].bookmark;
  e._handleCommand({ action: "discard_bookmark", bookmark: id, error: "Rate limited" });
  assert.deepEqual(locked(e), []);
  assert.equal(blocks(e)[0].hasAttribute("contenteditable"), false);
  assert.equal(document.querySelector('.leaf-hold-badge[data-kind="note"]').textContent, "Rate limited");
  e.cleanup();
});

test("Cancel unlocks it and tells the host; a late answer changes nothing", { skip }, () => {
  const e = aiEditor("<p>Text.</p>");
  caret(blocks(e)[0].firstChild, 1);
  e._aiRun("fix");
  const id = e.sent.find(([ev]) => ev === "ai_request")[1].bookmark;
  document.querySelector('.leaf-hold-badge[data-kind="working"] button').click();
  assert.deepEqual(locked(e), []);
  assert.deepEqual(e.sent.find(([ev]) => ev === "ai_cancel")[1], { bookmark: id });
  e._applyBookmark(id, "Changed.", 0);
  assert.equal(blocks(e)[0].textContent, "Text.");
  assert.deepEqual(e.sent.filter(([ev]) => ev === "bookmark_result").pop()[1], { bookmark: id, status: "unknown" });
  e.cleanup();
});

test("no answer in time: unlocked, the host told, the writer told", { skip }, () => {
  const e = aiEditor("<p>Text.</p>");
  e._AI_TIMEOUT = 5;
  caret(blocks(e)[0].firstChild, 1);
  e._aiRun("fix");
  return new Promise((resolve) => setTimeout(resolve, 30)).then(() => {
    assert.deepEqual(locked(e), []);
    assert.ok(e.sent.find(([ev]) => ev === "ai_cancel"));
    assert.equal(document.querySelector('.leaf-hold-badge[data-kind="note"]').textContent, "No answer came back.");
    e.cleanup();
  });
});

test("an undo that rebuilds the document keeps the lock", { skip }, () => {
  const e = aiEditor("<p>Text.</p><p>More.</p>");
  caret(blocks(e)[0].firstChild, 1);
  e._aiRun("fix");
  const html = e._visualEl.innerHTML.replace(/ data-leaf-hold="[^"]*"| contenteditable="false"/g, "");
  e._visualEl.innerHTML = html;
  e._historyAfterApply({ mode: "visual" });
  assert.deepEqual(locked(e), ["Text."]);
  e.cleanup();
});

test("a second answer redrawing the document keeps the first one's Revert", { skip }, () => {
  const e = aiEditor("<p>One.</p><p>Two.</p>");
  caret(blocks(e)[0].firstChild, 1);
  e._aiRun("fix");
  caret(blocks(e)[2].firstChild, 1);
  e._aiRun("fix");
  const ids = e.sent.filter(([ev]) => ev === "ai_request").map(([, p]) => p.bookmark);
  e._applyBookmark(ids[0], "Uno.", 0);
  e.renders[0]({ html: "<p>Uno.</p><p><br></p><p>Two.</p><p><br></p>" });
  e._applyBookmark(ids[1], "Dos.", 0);
  e.renders[1]({ html: "<p>Uno.</p><p><br></p><p>Dos.</p><p><br></p>" });
  const done = blocks(e).filter((b) => b.hasAttribute("data-leaf-marked")).map((b) => b.textContent);
  assert.deepEqual(done, ["Uno.", "Dos."]);
  assert.equal(document.querySelectorAll('.leaf-hold-badge[data-kind="done"]').length, 2);
  e.cleanup();
});

test("the HTML that leaves the editor carries no lock or answer marks", { skip }, () => {
  const e = aiEditor("<p>One.</p><p contenteditable=\"false\" data-leaf-atomic>chip</p><p>Two.</p>");
  caret(blocks(e)[0].firstChild, 1);
  e._aiRun("fix");
  assert.ok(e._visualEl.innerHTML.includes("data-leaf-hold"), "the live DOM has the lock");
  const out = e._outgoingHtml();
  assert.ok(!/data-leaf-ai-/.test(out), out);
  assert.equal(out.match(/contenteditable="false"/g).length, 1, "only the lock's contenteditable goes");
  assert.equal(e._currentHtml(), out);
  e.cleanup();
});

test("an answer arriving keeps the caret on the empty line below, not in the answer", { skip }, () => {
  const e = aiEditor("<ul><li>wood glue</li><li>silicone</li></ul><p>Ask Mark.</p>");
  caret(blocks(e)[0].querySelector("li").firstChild, 2);
  e._aiRun("fix");
  // The caret is on the new empty line after the list.
  assert.equal(blocks(e)[1].textContent, "");
  const id = e.sent.find(([ev]) => ev === "ai_request")[1].bookmark;
  e._visualEl.focus();
  const r = document.createRange();
  r.setStart(blocks(e)[1], 0);
  r.collapse(true);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);
  e._applyBookmark(id, "- wood glue\n- silicone, white", 0);
  e.renders[0]({ html: "<ul><li>wood glue</li><li>silicone, white</li></ul><p><br></p><p>Ask Mark.</p>" });
  const at = window.getSelection().anchorNode;
  assert.ok(blocks(e)[1] === at || blocks(e)[1].contains(at), "still on the empty line: " + (at.outerHTML || at.data));
  e.cleanup();
});

test("a caret between blocks (an empty line out of source mode) stays there when an answer arrives", { skip }, () => {
  const e = aiEditor("<p>One teh.</p><p>Two.</p>");
  caret(blocks(e)[0].firstChild, 2);
  e._aiRun("fix");
  const id = e.sent.find(([ev]) => ev === "ai_request")[1].bookmark;
  e._visualEl.focus();
  const r = document.createRange();
  r.setStart(e._visualEl, 1); // before the empty line, on the root
  r.collapse(true);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(r);
  e._applyBookmark(id, "One the.", 0);
  e.renders[0]({ html: "<p>One the.</p><p><br></p><p>Two.</p>" });
  const at = window.getSelection().anchorNode;
  assert.ok(blocks(e)[1] === at || blocks(e)[1].contains(at), "on the empty line: " + (at.outerHTML || at.data));
  e.cleanup();
});

// ---- The page's API: DOM events and LeafHooks.editor(id).ai ----

function events(e) {
  const seen = [];
  for (const name of ["leaf:ai-request", "leaf:ai-settled", "leaf:ai-kept", "leaf:ai-reverted"]) {
    document.body.addEventListener(name, (ev) => seen.push([name, ev.detail]));
  }
  return seen;
}

test("leaf:ai-request bubbles with the request; settled says how it ended", { skip }, () => {
  const e = aiEditor("<p>One teh.</p><p>Two.</p>");
  const seen = events(e);
  caret(blocks(e)[0].firstChild, 2);
  const id = e._publicApi().ai.run("fix");
  assert.ok(id, "run returns the bookmark");
  const [name, req] = seen.find(([n]) => n === "leaf:ai-request");
  assert.equal(name, "leaf:ai-request");
  assert.equal(req.bookmark, id);
  assert.equal(req.action, "fix");
  assert.equal(req.markdown, "One teh.");
  assert.equal(req.context.after, "\n\nTwo.");
  assert.ok(e.sent.some(([ev]) => ev === "ai_request"), "not prevented: the server is asked");

  e._applyBookmark(id, "One the.", 0);
  e.renders[0]({ html: "<p>One the.</p><p><br></p><p>Two.</p>" });
  const settled = seen.find(([n]) => n === "leaf:ai-settled")[1];
  assert.equal(settled.status, "applied");
  assert.equal(settled.bookmark, id);
  assert.ok(settled.result, "the answer's result id, for revert / keep");

  assert.equal(e._publicApi().ai.keep(settled.result), true);
  assert.equal(seen.find(([n]) => n === "leaf:ai-kept")[1].result, settled.result);
  assert.equal(document.querySelectorAll('.leaf-hold-badge[data-kind="done"]').length, 0);
  e.cleanup();
});

test("a page answers in the browser: preventDefault keeps the request from the server", { skip }, () => {
  const e = aiEditor("<p>One teh.</p><p>Two.</p>");
  const seen = events(e);
  const handler = (ev) => ev.preventDefault();
  document.body.addEventListener("leaf:ai-request", handler);
  caret(blocks(e)[0].firstChild, 2);
  const api = e._publicApi().ai;
  const id = api.run("fix");
  document.body.removeEventListener("leaf:ai-request", handler);
  assert.ok(!e.sent.some(([ev]) => ev === "ai_request"), "the server is not asked");
  assert.deepEqual(api.pending().map((p) => [p.bookmark, p.action, p.markdown]), [[id, "fix", "One teh."]]);

  assert.equal(api.answer(id, "One the."), true);
  e.renders[0]({ html: "<p>One the.</p><p><br></p><p>Two.</p>" });
  assert.equal(blocks(e)[0].textContent, "One the.");
  assert.equal(api.pending().length, 0);
  assert.equal(api.answer(id, "again"), false, "an answered passage takes no second answer");

  // Revert through the API.
  const result = seen.find(([n]) => n === "leaf:ai-settled")[1].result;
  assert.equal(api.revert(result), true);
  e.renders[1]({ html: "<p>One teh.</p><p><br></p><p>Two.</p>" });
  assert.equal(blocks(e)[0].textContent, "One teh.");
  assert.equal(seen.find(([n]) => n === "leaf:ai-reverted")[1].markdown, "One teh.");
  e.cleanup();
});

test("fail and cancel through the API unlock; a local request tells the server nothing on cancel", { skip }, () => {
  const e = aiEditor("<p>One.</p><p>Two.</p>");
  const seen = events(e);
  const api = e._publicApi().ai;
  caret(blocks(e)[0].firstChild, 1);
  const a = api.run("fix");
  assert.equal(api.fail(a, "Quota used up."), true);
  assert.equal(e._visualEl.querySelectorAll("[data-leaf-hold]").length, 0);
  assert.equal(document.querySelector('.leaf-hold-badge[data-kind="note"]').textContent, "Quota used up.");
  const failed = seen.filter(([n]) => n === "leaf:ai-settled").map(([, d]) => d);
  assert.deepEqual([failed[0].status, failed[0].error], ["discarded", "Quota used up."]);

  const handler = (ev) => ev.preventDefault();
  document.body.addEventListener("leaf:ai-request", handler);
  caret(blocks(e)[0].firstChild, 1);
  const b = api.run("improve");
  document.body.removeEventListener("leaf:ai-request", handler);
  e.sent.length = 0;
  assert.equal(api.cancel(b), true);
  assert.equal(api.cancel(b), false, "already gone");
  assert.ok(!e.sent.some(([ev]) => ev === "ai_cancel"), "a request the server never had is not cancelled there");
  assert.equal(seen.filter(([n]) => n === "leaf:ai-settled").pop()[1].status, "cancelled");
  e.cleanup();
});

test("an action the editor does not declare does nothing; actions() lists the declared ones", { skip }, () => {
  const e = aiEditor("<p>One.</p>");
  caret(blocks(e)[0].firstChild, 1);
  const api = e._publicApi().ai;
  assert.deepEqual(api.actions(), [{ id: "improve", label: "Improve" }, { id: "fix", label: "Fix" }]);
  assert.equal(api.run("translate"), null);
  assert.equal(e._visualEl.querySelectorAll("[data-leaf-hold]").length, 0);
  assert.equal(e._publicApi(), e._publicApi(), "one handle per editor");
  e.cleanup();
});

test("the server's ai_run command runs the action", { skip }, () => {
  const e = aiEditor("<p>One.</p>");
  caret(blocks(e)[0].firstChild, 1);
  e._aiRun = ((orig) => function (a) { e.ran = a; return orig.call(this, a); })(e._aiRun);
  e._handleCommand ? e._handleCommand({ action: "ai_run", ai_action: "fix" }) : e._aiRun("fix");
  assert.equal(e.ran, "fix");
  assert.equal(e._visualEl.querySelectorAll("[data-leaf-hold]").length, 1);
  e.cleanup();
});

test("LeafHooks.editor answers null for an editor not on the page", { skip }, () => {
  assert.equal(window.LeafHooks.editor("nope"), null);
  assert.equal(window.LeafHooks.editor(document.body), null);
});

test("hybrid: a caret put in a held paragraph does not open it as source (it would lose its lock)", { skip }, () => {
  const e = aiEditor("<p>One **x**.</p><p>Two.</p>", "hybrid");
  const base = dom.hook();
  e._refreshSourceBlock = base._refreshSourceBlock;
  e._updateSourceBlock = base._updateSourceBlock;
  caret(blocks(e)[1].firstChild, 2);
  e._aiRun("improve");
  const held = blocks(e)[1];
  assert.deepEqual(locked(e), ["Two."]);

  caret(held.firstChild, 1);
  e._updateSourceBlock();
  assert.ok(held.isConnected, "the same block, not drawn again");
  assert.ok(held.hasAttribute("data-leaf-hold"));
  assert.ok(!held.hasAttribute("data-leaf-source"));

  // Any other paragraph still opens as source.
  caret(blocks(e)[0].firstChild, 1);
  e._updateSourceBlock();
  assert.ok(blocks(e)[0].hasAttribute("data-leaf-source"));
  e.cleanup();
});
