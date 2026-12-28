// All Lucide icons from https://lucide.dev/icons/ (lucide-static 1.96.0, ISC license).
// Icon names, SVG markup and the category table are loaded lazily from lucide-data.json.gz
// through icon-data.js; this module keeps the SVG builder, category order and shortcode styles.
import { LUCIDE_ICON_CATEGORIES, LUCIDE_ICONS, LUCIDE_SVGS } from "./icon-data";

export { LUCIDE_ICON_CATEGORIES, LUCIDE_ICONS, LUCIDE_SVGS };

const SVG_NS = "http://www.w3.org/2000/svg";
const templates = new Map();

// Build an inline <svg> for a Lucide icon. Returns null for unknown names.
export function createLucideSvg(doc, name) {
  const inner = LUCIDE_SVGS[name];
  if (!inner || !doc?.createElementNS) return null;
  let template = templates.get(name);
  if (!template) {
    try {
      const Parser = doc.defaultView?.DOMParser ?? (typeof window === "undefined" ? undefined : window.DOMParser);
      if (!Parser) return null;
      const markup = `<svg xmlns="${SVG_NS}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
      const parsed = new Parser().parseFromString(markup, "image/svg+xml");
      template = parsed?.documentElement;
      if (!template || template.localName !== "svg" || template.querySelector?.("parsererror")) return null;
      templates.set(name, template);
    } catch { return null; }
  }
  const svg = doc.importNode ? doc.importNode(template, true) : template.cloneNode(true);
  svg.setAttribute("class", `lucide lucide-${name} fscn-lucide-svg`);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("data-icon", name);
  return svg;
}

// Official Lucide icon categories (from https://lucide.dev/icons/ Categories) in site order.
export const LUCIDE_CATEGORIES = [
  "accessibility",
  "account",
  "ai",
  "animals",
  "arrows",
  "buildings",
  "charts",
  "communication",
  "connectivity",
  "cursors",
  "design",
  "development",
  "devices",
  "education",
  "emoji",
  "files",
  "finance",
  "food-beverage",
  "gaming",
  "home",
  "layout",
  "letters-digits",
  "logistics",
  "mail",
  "math",
  "medical",
  "multimedia",
  "nature",
  "navigation",
  "notifications",
  "people",
  "photography",
  "science",
  "security",
  "shapes",
  "shopping",
  "social",
  "sports",
  "sustainability",
  "text",
  "time",
  "tools",
  "transportation",
  "travel",
  "weather",
];

export const LUCIDE_STYLE_DEFAULTS = { color: "", stroke: 2, size: 24 };

// Accept #rgb, #rrggbb (the leading # is optional) or an empty value meaning "inherit text color".
export function normalizeLucideColor(value) {
  const text = String(value ?? "").trim().toLowerCase();
  if (!text || text === "[default]" || text === "[默认]") return "";
  let hex = text.startsWith("#") ? text.slice(1) : text;
  if (/^[0-9a-f]{3}$/.test(hex)) hex = hex.split("").map((part) => part + part).join("");
  return /^[0-9a-f]{6}$/.test(hex) ? `#${hex}` : "";
}

export function normalizeLucideStyle(style = {}) {
  const strokeNumber = Number(style.stroke);
  const sizeNumber = Number(style.size);
  const stroke = Number.isFinite(strokeNumber) ? Math.min(4, Math.max(0.5, Math.round(strokeNumber * 4) / 4)) : LUCIDE_STYLE_DEFAULTS.stroke;
  const size = Number.isFinite(sizeNumber) ? Math.min(48, Math.max(12, Math.round(sizeNumber))) : LUCIDE_STYLE_DEFAULTS.size;
  return { color: normalizeLucideColor(style.color), stroke, size };
}

// Plain :name: for the defaults; :name|color|stroke|size: (for example :call|#e03131|3|30:) otherwise.
export function formatLucideShortcode(name, style) {
  const normalized = normalizeLucideStyle(style);
  if (!normalized.color && normalized.stroke === LUCIDE_STYLE_DEFAULTS.stroke && normalized.size === LUCIDE_STYLE_DEFAULTS.size) return `:${name}:`;
  // Store the color without "#" so Markdown/Obsidian never mistakes it for a tag.
  return `:${name}|${normalized.color.replace(/^#/, "")}|${normalized.stroke}|${normalized.size}:`;
}

export function parseLucideShortcodeParams(params) {
  if (params === undefined || params === null || params === "") return { ...LUCIDE_STYLE_DEFAULTS };
  const parts = String(params).split("|");
  return normalizeLucideStyle({ color: parts[0], stroke: parts[1], size: parts[2] });
}
