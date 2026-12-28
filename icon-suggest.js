import { EditorSuggest } from "obsidian";
import { t } from "./i18n";
import { createLucideSvg, LUCIDE_ICON_CATEGORIES, LUCIDE_ICONS } from "./lucide-icons";
import { isLucideDataLoaded, loadLucideData } from "./icon-data";

// A colon followed by a shortcode-like name at the end of the line before the cursor.
// Digits, underscores, slashes and colons before the colon (times, URLs, paths) do not trigger.
export const ICON_QUERY = /(?:^|[^0-9_:/]):([a-z0-9]+(?:-[a-z0-9]+)*)$/i;
const ICON_SUGGEST_LIMIT = 10;
const ICON_QUERY_MAX = 32;

function lineIsInFrontmatter(editor, line) {
  if (editor.getLine(0).trim() !== "---") return false;
  for (let index = 1; index <= line; index++) {
    if (/^(---|\.\.\.)\s*$/.test(editor.getLine(index))) return false;
  }
  return true;
}

// Suggestions stay out of fenced code blocks, math blocks, inline code and inline math.
function iconTextIsPlain(editor, cursor) {
  let fence = null;
  let inMath = false;
  for (let index = 0; index < cursor.line; index++) {
    const line = editor.getLine(index);
    const marker = line.match(/^\s*(`{3,}|~{3,})/);
    if (marker) {
      if (fence) {
        if (fence.char === marker[1][0] && marker[1].length >= fence.length) fence = null;
      } else {
        fence = { char: marker[1][0], length: marker[1].length };
      }
      continue;
    }
    if (!fence && /^\s*\$\$\s*$/.test(line)) inMath = !inMath;
  }
  if (fence || inMath) return false;
  const before = editor.getLine(cursor.line).slice(0, cursor.ch);
  if ((before.match(/`/g) || []).length % 2 === 1) return false;
  return (before.replace(/\\\$/g, "").match(/\$/g) || []).length % 2 === 0;
}

// Ranking: exact name, whole-word prefix, plain prefix, word start, substring, then subsequence.
export function lucideMatchScore(name, query) {
  if (name === query) return 0;
  if (name.startsWith(`${query}-`)) return 1;
  if (name.startsWith(query)) return 2;
  if (name.split("-").some((word) => word.startsWith(query))) return 3;
  if (name.includes(query)) return 4;
  if (query.length < 2) return Number.POSITIVE_INFINITY;
  let index = 0, gaps = 0, first = -1, previous = -1;
  for (const char of query) {
    const found = name.indexOf(char, index);
    if (found < 0) return Number.POSITIVE_INFINITY;
    if (first < 0) first = found;
    if (previous >= 0) gaps += found - previous - 1;
    previous = found;
    index = found + 1;
  }
  return 5 + gaps * 0.01 + first * 0.0001;
}

export function searchLucideIcons(query) {
  const normalized = String(query || "").toLowerCase();
  if (!normalized) return [];
  const scored = [];
  for (const name of LUCIDE_ICONS) {
    const score = lucideMatchScore(name, normalized);
    if (Number.isFinite(score)) scored.push({ name, score });
  }
  scored.sort((a, b) => a.score - b.score || a.name.length - b.name.length || a.name.localeCompare(b.name));
  return scored.slice(0, ICON_SUGGEST_LIMIT).map((entry) => entry.name);
}

function advancePosition(start, text) {
  const lines = text.split("\n");
  return lines.length === 1
    ? { line: start.line, ch: start.ch + lines[0].length }
    : { line: start.line + lines.length - 1, ch: lines.at(-1).length };
}

export class IconShortcodeSuggest extends EditorSuggest {
  constructor(plugin) {
    super(plugin.app);
    this.plugin = plugin;
    this.refreshInstructions();
  }
  refreshInstructions() {
    this.setInstructions([
      { command: "↑↓", purpose: t("common.select") },
      { command: "↵", purpose: t("common.insertExecute") },
      { command: t("instructions.closeKeys"), purpose: t("common.close") },
    ]);
  }
  onTrigger(cursor, editor) {
    if (!this.plugin.settings.iconShortcodeSuggest) return null;
    const match = editor.getLine(cursor.line).slice(0, cursor.ch).match(ICON_QUERY);
    if (!match) return null;
    const query = match[1];
    if (!query || query.length > ICON_QUERY_MAX || lineIsInFrontmatter(editor, cursor.line) || !iconTextIsPlain(editor, cursor)) return null;
    // Until the Lucide data is loaded, no name can be checked yet: returning the context makes
    // Obsidian call getSuggestions, which loads the data and fills the popup when it resolves.
    if (isLucideDataLoaded() && !searchLucideIcons(query).length) return null;
    this.refreshInstructions();
    return { start: { line: cursor.line, ch: cursor.ch - query.length - 1 }, end: cursor, query };
  }
  async getSuggestions(context) {
    const query = String(context?.query || "").toLowerCase();
    if (!query) return [];
    try { await loadLucideData(); }
    catch { return []; }
    return searchLucideIcons(query).map((name) => ({ name }));
  }
  renderSuggestion(item, el) {
    el.closest(".suggestion-container")?.classList.add("fscn-suggestion-container", "fscn-icon-suggest-container");
    el.addClass("fscn-suggestion-item", "fscn-icon-suggest-item");
    const row = el.createDiv({ cls: "fscn-icon-suggest-row" });
    const symbol = row.createSpan({ cls: "fscn-icon-suggest-symbol" });
    const svg = createLucideSvg(symbol.ownerDocument, item.name);
    if (svg) symbol.appendChild(svg);
    row.createSpan({ cls: "fscn-icon-suggest-code", text: `:${item.name}:` });
    const categories = LUCIDE_ICON_CATEGORIES[item.name];
    if (categories && categories.length) row.createSpan({ cls: "fscn-icon-suggest-meta", text: categories.join(" · ") });
  }
  selectSuggestion(item) {
    if (!this.context) return;
    const editor = this.context.editor;
    const text = `:${item.name}:`;
    editor.replaceRange(text, this.context.start, this.context.end);
    editor.setCursor(advancePosition(this.context.start, text));
    this.close();
  }
}
