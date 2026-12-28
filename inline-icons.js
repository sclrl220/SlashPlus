import { Decoration, ViewPlugin, WidgetType } from "@codemirror/view";
import { syntaxTree } from "@codemirror/language";
import { createLucideSvg, normalizeLucideStyle, parseLucideShortcodeParams } from "./lucide-icons";
import { hasLucideIcon, isLucideDataLoaded, loadLucideData, onLucideDataLoaded } from "./icon-data";

const SHORTCODE = /:([a-z0-9]+(?:-[a-z0-9]+)*)(?:\|([^:\n]*))?:/g;
const SHORTCODE_TEST = /:([a-z0-9]+(?:-[a-z0-9]+)*)(?:\|([^:\n]*))?:/;
// Never turn shortcodes inside code, links, callout icons or metadata into icons.
const SKIP_SELECTOR = "code, pre, a, script, style, textarea, .fscn-inline-icon, .callout-icon, .frontmatter, .metadata-container, .math";
// Rendered blocks and editor plugins that wait for the lazily loaded Lucide data.
const pendingRoots = new Set();
const activeViews = new Set();

function requestLucideData() {
  loadLucideData().catch(() => { pendingRoots.clear(); });
}

// Once the data arrives, finish the blocks that were waiting and redraw live previews.
onLucideDataLoaded(() => {
  for (const root of pendingRoots) {
    if (root?.isConnected === false) continue;
    processInlineIcons(root);
  }
  pendingRoots.clear();
  for (const plugin of activeViews) {
    try { plugin.view.dispatch({}); }
    catch { /* Views that were torn down need no refresh. */ }
  }
});

function collectTextNodes(root) {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, 4);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  return nodes;
}

function hasPotentialShortcode(root) {
  for (const node of collectTextNodes(root)) {
    const value = node.nodeValue || "";
    if (!value.includes(":")) continue;
    if (node.parentElement?.closest?.(SKIP_SELECTOR)) continue;
    if (SHORTCODE_TEST.test(value)) return true;
  }
  return false;
}

function createIconElement(doc, name, style) {
  const svg = createLucideSvg(doc, name);
  if (!svg) return null;
  const normalized = normalizeLucideStyle(style);
  const span = doc.createElement("span");
  span.className = "fscn-inline-icon";
  span.setAttribute("data-icon", name);
  span.setAttribute("role", "img");
  span.setAttribute("aria-label", `:${name}:`);
  if (normalized.color) span.style.color = normalized.color;
  if (normalized.stroke !== 2) span.style.setProperty("--fscn-icon-stroke", String(normalized.stroke));
  if (normalized.size !== 24) {
    const scale = normalized.size / 24;
    span.style.setProperty("--fscn-icon-size", `${Number(scale.toFixed(4))}em`);
    span.style.setProperty("--fscn-icon-box", `${Number((scale * 1.1).toFixed(4))}em`);
  }
  svg.classList.add("fscn-inline-icon-svg");
  span.appendChild(svg);
  return span;
}

// Reading view: replace known :icon-name: text runs with inline Lucide icons.
export function processInlineIcons(root) {
  if (!root?.ownerDocument) return;
  if (!isLucideDataLoaded()) {
    // The data files load on demand; blocks with shortcode-like text are finished afterwards.
    if (hasPotentialShortcode(root)) {
      pendingRoots.add(root);
      requestLucideData();
    }
    return;
  }
  const doc = root.ownerDocument;
  const textNodes = collectTextNodes(root);
  for (const node of textNodes) {
    const value = node.nodeValue || "";
    if (!value.includes(":")) continue;
    if (node.parentElement?.closest?.(SKIP_SELECTOR)) continue;
    SHORTCODE.lastIndex = 0;
    let match, last = 0, fragment = null;
    while ((match = SHORTCODE.exec(value))) {
      const name = match[1];
      if (!hasLucideIcon(name)) continue;
      const span = createIconElement(doc, name, parseLucideShortcodeParams(match[2]));
      if (!span) continue;
      fragment ||= doc.createDocumentFragment();
      if (match.index > last) fragment.appendChild(doc.createTextNode(value.slice(last, match.index)));
      fragment.appendChild(span);
      last = match.index + match[0].length;
    }
    if (!fragment) continue;
    if (last < value.length) fragment.appendChild(doc.createTextNode(value.slice(last)));
    node.replaceWith(fragment);
  }
}

function insideCode(state, pos) {
  try {
    for (let node = syntaxTree(state).resolveInner(pos, 1); node; node = node.parent) {
      if (/code|math/i.test(node.name || "")) return true;
    }
  } catch { /* Some test hosts have no syntax tree; only the regex rules apply there. */ }
  return false;
}

class InlineIconWidget extends WidgetType {
  constructor(name, style) { super(); this.name = name; this.style = normalizeLucideStyle(style); }
  eq(other) { return other.name === this.name && JSON.stringify(other.style) === JSON.stringify(this.style); }
  toDOM(view) {
    const doc = view?.dom?.ownerDocument || document;
    return createIconElement(doc, this.name, this.style) || doc.createTextNode(`:${this.name}:`);
  }
  ignoreEvent() { return false; }
}

// Live preview: hide :icon-name: while the cursor is elsewhere and show the icon widget.
export function buildInlineIconDecorations(view) {
  const { state } = view;
  const ranges = [];
  for (const { from, to } of view.visibleRanges || []) {
    const text = state.doc.sliceString(from, to);
    if (!isLucideDataLoaded()) {
      // Shortcode-looking text requests the data; the refresh above redraws once it arrives.
      if (SHORTCODE_TEST.test(text)) requestLucideData();
      continue;
    }
    SHORTCODE.lastIndex = 0;
    let match;
    while ((match = SHORTCODE.exec(text))) {
      const name = match[1];
      if (!hasLucideIcon(name)) continue;
      const start = from + match.index, end = start + match[0].length;
      if ((state.selection?.ranges || []).some((range) => range.from < end && range.to > start)) continue;
      if (insideCode(state, start)) continue;
      ranges.push(Decoration.replace({ widget: new InlineIconWidget(name, parseLucideShortcodeParams(match[2])) }).range(start, end));
    }
  }
  return Decoration.set(ranges, true);
}

class InlineIconsViewPlugin {
  constructor(view) {
    this.view = view;
    this.decorations = buildInlineIconDecorations(view);
    activeViews.add(this);
  }
  update(update) {
    if (update.docChanged || update.viewportChanged || update.selectionSet || update.transactions.length > 0) {
      this.decorations = buildInlineIconDecorations(update.view);
    }
  }
  destroy() {
    activeViews.delete(this);
  }
}

export function inlineIconExtension() {
  return ViewPlugin.fromClass(InlineIconsViewPlugin, { decorations: (value) => value.decorations });
}
