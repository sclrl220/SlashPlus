const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");
const { transformSync } = require("esbuild");

async function setup() {
  const { Window } = await import("happy-dom");
  const window = new Window();
  const module = { exports: {} };
  vm.runInNewContext(transformSync(fs.readFileSync(path.join(__dirname, "../callout-icons.js"), "utf8"), { format: "cjs" }).code, {
    module, DOMParser: window.DOMParser, XMLSerializer: window.XMLSerializer,
    require: (id) => {
      assert.equal(id, "obsidian");
      return { getIcon: (name) => {
        const svg = window.document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("data-icon", name);
        return svg;
      } };
    },
  });
  return { window, document: window.document, ...module.exports };
}

test("SVG sanitization retains static shapes, gradients and local clipping only", async () => {
  const h = await setup();
  const safe = h.sanitizeSvg('<svg viewBox="0 0 32 32"><defs><linearGradient id="paint"><stop offset="0" stop-color="#f00"/></linearGradient><clipPath id="clip"><circle r="10"/></clipPath></defs><path d="M0 0L20 20" fill="url(#paint)" clip-path="url(#clip)" stroke="currentColor"/></svg>');
  const doc = new h.window.DOMParser().parseFromString(safe, "image/svg+xml");
  assert.equal(doc.querySelector("parsererror"), null);
  assert.equal(doc.documentElement.getAttribute("viewBox"), "0 0 32 32");
  assert.equal(doc.querySelector("path").getAttribute("fill"), "url(#paint)");
  assert.equal(doc.querySelector("path").getAttribute("clip-path"), "url(#clip)");
  assert.equal(doc.querySelector("stop").getAttribute("stop-color"), "#f00");
  await h.window.happyDOM.close();
});

test("pasted SVG cannot attach scripts, HTML, events, styles, animations or remote resources", async () => {
  const h = await setup();
  const safe = h.sanitizeSvg('<svg xmlns="http://www.w3.org/2000/svg" onload="evil()"><script>evil()</script><foreignObject><div xmlns="http://www.w3.org/1999/xhtml">bad</div></foreignObject><style>path{fill:url(https://bad)}</style><image href="https://bad"/><use href="#external"/><a href="javascript:evil()"><path/></a><animate attributeName="fill"/><path onclick="evil()" style="fill:red" fill="url(https://bad)" stroke="url(#outside)" d="M0 0L4 4"/><rect fill="url(#good)"/><defs><linearGradient id="good"/></defs></svg>');
  assert.doesNotMatch(safe, /evil|foreignObject|<script|<style|<image|<use|<a\s|<animate|onload|onclick|https:\/\/bad|url\(#outside\)/);
  assert.match(safe, /url\(#good\)/);
  assert.match(safe, /M0 0L4 4/);
  assert.equal(h.sanitizeSvg('<!DOCTYPE svg [<!ENTITY attack "bad">]><svg/>'), "");
  assert.equal(h.sanitizeSvg('<svg xmlns="https://bad"/>'), "");
  assert.equal(h.sanitizeSvg("<html>not svg</html>"), "");
  assert.equal(h.sanitizeSvg("x".repeat(100001)), "");
  await h.window.happyDOM.close();
});

test("renderer updates live callouts, isolates gradient IDs and restores original icons on unload", async () => {
  const h = await setup();
  const callbacks = [], events = new Map();
  const plugin = {
    settings: { customCalloutIcons: {
      "fscn-lightbulb": { kind: "lucide", value: "lightbulb" },
      "fscn-svg-test": { kind: "svg", value: '<svg><defs><linearGradient id="paint"/></defs><path fill="url(#paint)" d="M0 0L1 1"/></svg>' },
    } },
    app: { workspace: { containerEl: h.document.body, onLayoutReady: (fn) => fn(), iterateAllLeaves: () => {}, on: (name, fn) => { events.set(name, fn); } } },
    register: (fn) => callbacks.push(fn), registerEvent: () => {}, registerMarkdownPostProcessor: (fn) => { plugin.postprocess = fn; },
  };
  function callout(type) {
    const el = h.document.createElement("div"); el.className = "callout"; el.setAttribute("data-callout", type);
    const title = el.appendChild(h.document.createElement("div")); title.className = "callout-title";
    const icon = title.appendChild(h.document.createElement("div")); icon.className = "callout-icon";
    icon.appendChild(h.document.createElementNS("http://www.w3.org/2000/svg", "svg")).setAttribute("data-original", "yes");
    h.document.body.appendChild(el); return el;
  }
  const preset = callout("fscn-lightbulb"), first = callout("fscn-svg-test"), second = callout("fscn-svg-test");
  const renderer = new h.CalloutIcons(plugin); renderer.load();
  assert.equal(preset.querySelector("svg").getAttribute("data-icon"), "lightbulb");
  const gradient1 = first.querySelector("[id]").id, gradient2 = second.querySelector("[id]").id;
  assert.notEqual(gradient1, gradient2);
  assert.equal(first.querySelector("path").getAttribute("fill"), `url(#${gradient1})`);
  const live = callout("fscn-lightbulb");
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.ok(live.querySelector(".fscn-callout-svg"));
  plugin.settings.customCalloutIcons["fscn-lightbulb"] = { kind: "lucide", value: "star" };
  renderer.refresh();
  assert.equal(preset.querySelector("svg").getAttribute("data-icon"), "star");
  assert.equal(h.document.querySelectorAll("style").length, 0);
  callbacks.forEach((fn) => fn());
  for (const el of [preset, first, second, live]) assert.ok(el.querySelector("[data-original]"));
  const late = callout("fscn-lightbulb"); await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(late.querySelector(".fscn-callout-svg"), null);
  assert.equal(renderer.observers.size, 0);
  await h.window.happyDOM.close();
});
