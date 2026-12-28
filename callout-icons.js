import { getIcon } from "obsidian";

const SVG_NS = "http://www.w3.org/2000/svg";
const ELEMENTS = new Set(["svg", "g", "path", "circle", "ellipse", "rect", "line", "polyline", "polygon", "defs", "linearGradient", "radialGradient", "stop", "clipPath", "mask", "title", "desc"]);
const ATTRIBUTES = new Set(["viewBox", "width", "height", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "d", "points", "fill", "fill-rule", "fill-opacity", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "stroke-dasharray", "stroke-dashoffset", "stroke-opacity", "opacity", "transform", "id", "clip-path", "clip-rule", "mask", "offset", "stop-color", "stop-opacity", "gradientUnits", "gradientTransform", "spreadMethod", "fx", "fy", "fr", "maskUnits", "maskContentUnits", "clipPathUnits", "preserveAspectRatio", "vector-effect"]);

// Build a new static SVG tree. Nothing from the pasted tree is attached to the app.
export function sanitizeSvg(value) {
  const input = String(value || "").trim();
  if (!input || input.length > 100000 || /<!DOCTYPE|<!ENTITY/i.test(input)) return "";
  const parsed = new DOMParser().parseFromString(input, "image/svg+xml");
  if (parsed.querySelector("parsererror") || parsed.documentElement?.localName !== "svg") return "";
  const source = parsed.documentElement;
  if (source.namespaceURI && source.namespaceURI !== SVG_NS) return "";
  const output = parsed.implementation.createDocument(SVG_NS, "svg", null);
  let count = 0;
  const copy = (node) => {
    if (++count > 2000 || !ELEMENTS.has(node.localName) || (node.namespaceURI && node.namespaceURI !== SVG_NS)) return null;
    const clean = output.createElementNS(SVG_NS, node.localName);
    for (const attr of node.attributes) {
      if (!ATTRIBUTES.has(attr.name) || attr.namespaceURI) continue;
      const val = attr.value.trim();
      if (/[<>\\]|[\r\n]/.test(val) || /(?:javascript|data|https?|file):|expression|@import|var\(/i.test(val)) continue;
      if (attr.name === "id" && !/^[a-zA-Z][\w-]*$/.test(val)) continue;
      if (/url\s*\(/i.test(val) && !/^url\(#[a-zA-Z][\w-]*\)$/.test(val)) continue;
      clean.setAttribute(attr.name, val);
    }
    if (["title", "desc"].includes(node.localName)) clean.textContent = node.textContent;
    else for (const child of node.children) {
      const next = copy(child);
      if (next) clean.appendChild(next);
    }
    return clean;
  };
  const clean = copy(source);
  if (!clean || count > 2000) return "";
  const ids = new Set([...clean.querySelectorAll("[id]")].map((el) => el.id));
  if (clean.id) ids.add(clean.id);
  for (const el of [clean, ...clean.querySelectorAll("*")]) for (const attr of [...el.attributes]) {
    const ref = attr.value.match(/^url\(#([^)]*)\)$/);
    if (ref && !ids.has(ref[1])) el.removeAttribute(attr.name);
  }
  clean.setAttribute("xmlns", SVG_NS);
  if (!clean.hasAttribute("viewBox")) clean.setAttribute("viewBox", "0 0 24 24");
  return new XMLSerializer().serializeToString(clean);
}

let iconSequence = 0;
export class CalloutIcons {
  constructor(plugin) {
    this.plugin = plugin;
    this.icons = new Map();
    this.observers = new Map();
    this.rendered = new Map();
    this.stopped = false;
  }

  load() {
    this.refresh();
    this.plugin.registerMarkdownPostProcessor((el) => this.apply(el));
    this.plugin.app.workspace.onLayoutReady(() => {
      if (this.stopped) return;
      this.watch(this.plugin.app.workspace.containerEl);
      this.plugin.app.workspace.iterateAllLeaves((leaf) => this.watch(leaf.view.containerEl.ownerDocument.body));
    });
    this.plugin.registerEvent(this.plugin.app.workspace.on("window-open", (_workspaceWindow, win) => this.watch(win.document.body)));
    this.plugin.registerEvent(this.plugin.app.workspace.on("window-close", (_workspaceWindow, win) => {
      for (const [root, observer] of this.observers) if (root.ownerDocument === win.document) { observer.disconnect(); this.observers.delete(root); }
      this.prune();
    }));
    this.plugin.register(() => this.unload());
  }

  refresh() {
    this.icons.clear();
    for (const [type, config] of Object.entries(this.plugin.settings.customCalloutIcons || {})) {
      if (!/^fscn-[a-z0-9-]+$/.test(type) || !config) continue;
      if (config.kind === "lucide") {
        const id = String(config.value || "").replace(/^lucide-/, "");
        if (/^[a-z0-9-]+$/.test(id)) {
          const svg = getIcon(id);
          if (svg) this.icons.set(type, svg);
        }
      } else if (config.kind === "svg") {
        const safe = sanitizeSvg(config.value);
        if (safe) this.icons.set(type, new DOMParser().parseFromString(safe, "image/svg+xml").documentElement);
      }
    }
    for (const root of this.observers.keys()) this.apply(root);
  }

  watch(root) {
    if (!root || this.stopped) return;
    // One observer per document, including popout windows.
    const doc = root.ownerDocument;
    root = doc.body;
    if (this.observers.has(root)) return;
    const observer = new doc.defaultView.MutationObserver((records) => {
      const roots = new Set();
      for (const record of records) {
        const callout = record.target.closest?.(".callout[data-callout]");
        if (callout) roots.add(callout);
        for (const node of record.addedNodes) if (node.nodeType === 1) roots.add(node);
      }
      for (const el of roots) this.apply(el);
      this.prune();
    });
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-callout"] });
    this.observers.set(root, observer);
    this.apply(root);
  }

  apply(root) {
    if (this.stopped || !root.querySelectorAll) return;
    const callouts = [...root.querySelectorAll(".callout[data-callout]")];
    if (root.matches?.(".callout[data-callout]")) callouts.unshift(root);
    for (const callout of callouts) {
      const type = callout.getAttribute("data-callout");
      const template = this.icons.get(type);
      const previous = this.rendered.get(callout);
      const icon = callout.querySelector(":scope > .callout-title > .callout-icon");
      if (!icon) continue;
      if (!template) { if (previous) this.restore(callout, previous); continue; }
      if (previous?.template === template && icon.contains(previous.svg)) continue;
      const original = previous && icon.contains(previous.svg) ? previous.original : [...icon.childNodes];
      const svg = icon.ownerDocument.importNode(template, true);
      const prefix = `slash-plus-icon-${++iconSequence}-`;
      for (const el of [svg, ...svg.querySelectorAll("*")]) {
        if (el.id) el.id = prefix + el.id;
        for (const attr of [...el.attributes]) if (/^url\(#/.test(attr.value)) el.setAttribute(attr.name, attr.value.replace("url(#", `url(#${prefix}`));
      }
      svg.classList.add("fscn-callout-svg");
      svg.setAttribute("aria-hidden", "true");
      icon.replaceChildren(svg);
      this.rendered.set(callout, { icon, svg, original, template });
    }
  }

  restore(callout, entry) {
    if (entry.icon.contains(entry.svg)) entry.icon.replaceChildren(...entry.original);
    this.rendered.delete(callout);
  }
  prune() { for (const callout of this.rendered.keys()) if (!callout.isConnected) this.rendered.delete(callout); }
  unload() {
    this.stopped = true;
    for (const observer of this.observers.values()) observer.disconnect();
    for (const [callout, entry] of this.rendered) this.restore(callout, entry);
    this.observers.clear();
    this.icons.clear();
  }
}
