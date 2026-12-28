import { FuzzySuggestModal, Modal, Setting, Notice, moment, parseYaml, stringifyYaml, requireApiVersion, setIcon } from "obsidian";
import { t, localizeCommand, categoryLabel } from "./i18n";
import { EMOJIS, loadEmojiData, loadLucideData } from "./icon-data";
import { LUCIDE_CATEGORIES, LUCIDE_ICON_CATEGORIES, LUCIDE_ICONS, LUCIDE_STYLE_DEFAULTS, createLucideSvg, formatLucideShortcode, normalizeLucideColor, normalizeLucideStyle } from "./lucide-icons";

// Standard Obsidian callout styles and the Lucide icon each one uses in the callout form picker.
const CALLOUT_STYLE_ICONS = {
  note: "pencil",
  abstract: "clipboard-list",
  info: "info",
  todo: "circle-check-big",
  tip: "flame",
  success: "check",
  question: "circle-help",
  warning: "triangle-alert",
  failure: "circle-x",
  danger: "zap",
  bug: "bug",
  example: "list",
  quote: "quote",
};
const CALLOUT_FOLD_ICONS = {
  "-": "chevrons-down-up",
  "+": "chevrons-up-down",
  "": "minus",
};
let pickerSequence = 0;
const EMOJI_CATEGORY_IDS = ["smileys", "gestures", "people", "animals", "nature", "food", "travel", "objects", "activities", "symbols", "flags"];
// Filled in place from the lazily loaded datasets; see icon-data.js.
const EMOJI_ITEMS = [];
const LUCIDE_ITEMS = [];
function syncPickerItems() {
  if (!EMOJI_ITEMS.length) {
    for (const [emoji, name, shortcode, category] of EMOJIS) EMOJI_ITEMS.push({ kind: "emojis", emoji, name, shortcode, category });
  }
  if (!LUCIDE_ITEMS.length) {
    for (const name of LUCIDE_ICONS) LUCIDE_ITEMS.push({ kind: "lucide", name, shortcode: name, categories: LUCIDE_ICON_CATEGORIES[name] || [] });
  }
}
const DEFAULT_SWATCH_COLOR = "#3f3f46";
const formatStylePx = (value) => `${Number.isInteger(value) ? value : Number(value.toFixed(2))}px`;
function formatLucideStyleSummary(style) {
  const normalized = normalizeLucideStyle(style);
  const parts = [];
  if (normalized.color) parts.push(normalized.color);
  if (normalized.stroke !== LUCIDE_STYLE_DEFAULTS.stroke) parts.push(formatStylePx(normalized.stroke));
  if (normalized.size !== LUCIDE_STYLE_DEFAULTS.size) parts.push(formatStylePx(normalized.size));
  return parts.join(" · ");
}
function updateRangeFill(input) {
  if (!input) return;
  const min = Number(input.min) || 0;
  const max = Number(input.max) || 100;
  const value = Number(input.value);
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  input.style.setProperty("--fscn-range-pct", `${Number(pct.toFixed(2))}%`);
}

function filterPickerItems(entries, { kind = "emojis", query = "", category = "all" } = {}) {
  const q = String(query).trim().toLowerCase().replace(/\s+/g, " ");
  return entries.filter((item) => {
    if (kind === "emojis" && category !== "all" && item.category !== category) return false;
    if (kind === "lucide" && category !== "all" && !(item.categories || []).includes(category)) return false;
    if (!q) return true;
    if (kind === "emojis") return `${item.emoji} ${item.name} ${item.shortcode} ${t(`emoji.category.${item.category}`)}`.toLowerCase().includes(q);
    return item.name.includes(q) || item.name.replace(/-/g, " ").includes(q);
  });
}

const extra = (id, icon, options = {}) => localizeCommand({ id, icon, action: "extra", ...options });
// Group labels below remain stable category IDs; display text comes from i18n.
const group = (id, categoryId, icon, category, children) => localizeCommand({ id, icon, category, action: "group", children: children.map((c) => localizeCommand({ ...c, category: categoryId })) });
const dep = (plugin, name) => ({ dependency: { plugin, name } });
const core = (plugin) => ({ dependency: { core: plugin, get name() { return t(`dependencies.${plugin}`); } } });
const tasks = dep("obsidian-tasks-plugin", "Tasks");
const dv = dep("dataview", "Dataview");
const mb = dep("obsidian-meta-bind-plugin", "Meta Bind");
const tracker = dep("obsidian-tracker", "Tracker");

const EXTRA_COMMANDS = [
  group("format-menu", "文本格式", "type", "基础", [
    ...[4, 5, 6].map((n) => extra(`h${n}`, `heading-${n}`, { prefix: `${"#".repeat(n)} `, block: true })),
    ...[["bold", "bold", "**"], ["italic", "italic", "*"], ["underline", "underline", ["<u>", "</u>"]], ["strike", "strikethrough", "~~"], ["highlight", "highlighter", "=="], ["inline-code", "code", "`"], ["inline-math", "sigma", "$"], ["comment", "message-square-off", "%%"]].map(([id, icon, wrap]) => extra(id, icon, { wrap })),
    extra("color-highlight", "palette", { minVersion: "1.14.0" }),
    extra("tag", "tag"),
  ]),
  group("content-menu", "模板与内容", "file-plus", "常用", [
    extra("template", "files", core("templates")),
    extra("datetime", "calendar-clock"),
    extra("fold-callout", "panel-top-close"),
    extra("footnote", "superscript"),
    extra("query", "search"),
  ]),
  group("reference-menu", "标题与块引用", "text-quote", "常用", [
    ...[["heading-link", false, "heading"], ["heading-embed", true, "heading"], ["block-link", false, "block"], ["block-embed", true, "block"]].map(([id, embed, reference]) => extra(id, "link", { embed, reference })),
  ]),
  extra("base-list", "list", { category: "多维表格", ...core("bases"), kind: "base-list" }),
  group("charts-menu", "更多图表", "chart-no-axes-combined", "绘图", [
    ...["pie", "bar", "line", "timeline", "er"].map((diagram) => extra(`chart-${diagram}`, "chart-no-axes-combined", { diagram })),
  ]),
  group("media-menu", "音视频与 PDF", "files", "高级", [
    extra("pdf", "file-text", { media: "pdf" }),
    extra("audio", "music", { media: "audio" }),
    extra("video", "video", { media: "video" }),
  ]),
  group("emoji-menu", "表情", "smile", "高级", [
    extra("emoji-emojiall", "smile", { picker: "emojis" }),
    extra("emoji-lucide", "shapes", { picker: "lucide" }),
  ]),
  group("shortcuts-menu", "笔记快捷操作", "zap", "快捷操作", [
    extra("daily-note", "calendar-days", { ...core("daily-notes"), commandId: "daily-notes" }),
    extra("record-start", "mic", { ...core("audio-recorder"), commandId: "audio-recorder:start" }),
    extra("record-stop", "square", { ...core("audio-recorder"), commandId: "audio-recorder:stop" }),
    extra("slides-start", "presentation", { ...core("slides"), commandId: "slides:start" }),
    extra("slides-template", "panels-top-left"),
    extra("extract-note", "scissors"),
    extra("outline", "list-tree", { ...core("outline"), commandId: "outline:open" }),
    extra("local-graph", "git-fork", { ...core("graph"), commandId: "graph:open-local" }),
    extra("bookmark", "bookmark-plus", { ...core("bookmarks"), commandId: "bookmarks:bookmark-current-view" }),
  ]),
  group("tasks-menu", "高级任务", "list-checks", "插件扩展", [
    extra("tasks-create", "calendar-check", tasks),
    extra("tasks-edit", "pencil", { ...tasks, commandId: "obsidian-tasks-plugin:edit-task" }),
    extra("tasks-query", "list-filter", tasks),
  ]),
  group("dataview-menu", "动态查询", "database", "插件扩展", [
    ...["list", "table", "task", "calendar", "stats"].map((kind) => extra(`dv-${kind}`, "database", { ...dv, queryKind: kind })),
  ]),
  group("controls-menu", "交互控件", "sliders-horizontal", "插件扩展", [
    ...["text", "number", "toggle", "inlineSelect", "slider", "datePicker"].map((input) => extra(`mb-${input}`, "sliders-horizontal", { ...mb, input })),
    extra("mb-button", "mouse-pointer-click", mb),
  ]),
  group("maps-menu", "地图", "map-pinned", "插件扩展", [
    extra("map-view", "map", { ...dep("maps", "Maps"), minVersion: "1.13.1", needsBases: true }),
    extra("map-coordinate", "map-pin"),
  ]),
  extra("templater", "file-code", { category: "插件扩展", ...dep("templater-obsidian", "Templater"), commandId: "templater-obsidian:insert-templater" }),
  group("tracker-menu", "习惯与数据追踪", "chart-line", "插件扩展", [
    ...["month", "line", "bar"].map((chart) => extra(`tracker-${chart}`, "chart-line", { ...tracker, trackerChart: chart })),
  ]),
];

function flattenCommands(commands) {
  return commands.flatMap((cmd) => [cmd, ...(cmd.children ? flattenCommands(cmd.children) : [])]);
}

class ChoiceModal extends FuzzySuggestModal {
  constructor(app, title, items, onChoose, display = (item) => item.label || item.path) {
    super(app);
    this.items = items;
    this.choose = onChoose;
    this.display = display;
    this.setPlaceholder(title);
  }
  getItems() { return this.items; }
  getItemText(item) { return this.display(item); }
  async onChooseItem(item) {
    try { await this.choose(item); }
    catch (error) { new Notice(error.message || t("common.operationFailed"), 6000); }
  }
}

class EmojiChoiceModal extends Modal {
  constructor(app, kind, onChoose) {
    super(app);
    this.kind = kind;
    this.choose = onChoose;
    syncPickerItems();
    this.entries = kind === "emojis" ? EMOJI_ITEMS : LUCIDE_ITEMS;
    this.activeCategory = "all";
    this.matches = [];
    this.lucideStyle = { ...LUCIDE_STYLE_DEFAULTS };
  }
  onOpen() {
    this.modalEl.addClass("fscn-picker-modal");
    const root = this.contentEl;
    root.empty();
    const emojis = this.kind === "emojis";
    root.createEl("h2", { cls: "fscn-picker-title", text: t(emojis ? "emoji.emojiallTitle" : "emoji.lucideTitle") });
    root.createEl("p", { cls: "fscn-picker-desc", text: t(emojis ? "emoji.emojiallDesc" : "emoji.lucideDesc") });
    const placeholder = t(emojis ? "emoji.searchEmoji" : "emoji.searchLucide");
    const inputId = `fscn-picker-search-${++pickerSequence}`;
    root.createEl("label", { cls: "fscn-picker-search-label fscn-sr-only", text: placeholder, attr: { for: inputId } });
    const search = this.searchEl = root.createDiv({ cls: "fscn-picker-search" });
    const searchIcon = search.createSpan({ cls: "fscn-picker-search-icon", attr: { "aria-hidden": "true" } });
    const searchSvg = createLucideSvg(search.ownerDocument, "search");
    if (searchSvg) searchIcon.appendChild(searchSvg);
    else setIcon(searchIcon, "search");
    this.searchInput = search.createEl("input", { attr: { id: inputId, type: "text", placeholder, "aria-label": placeholder, spellcheck: "false" } });
    this.clearButton = search.createEl("button", { cls: "fscn-picker-clear", attr: { type: "button", "aria-label": t("emoji.clearSearch") } });
    setIcon(this.clearButton, "x");
    this.clearButton.hidden = true;
    if (emojis) this.buildCategoryChips(root);
    else {
      this.buildCategoryChips(root, LUCIDE_CATEGORIES, "lucide");
      this.buildLucideCustomizer(root);
    }
    this.countEl = root.createDiv({ cls: "fscn-picker-count", attr: { "aria-live": "polite" } });
    // The results area has a fixed height so the dialog does not jump while searching.
    this.resultsEl = root.createDiv({ cls: "fscn-picker-results" });
    this.gridEl = this.resultsEl.createDiv({ cls: "fscn-picker-grid" });
    if (!emojis) this.applyLucideStyle();
    this.emptyEl = this.resultsEl.createDiv({ cls: "fscn-picker-empty", text: t("emoji.noResults") });
    this.emptyEl.hidden = true;
    this.truncatedEl = root.createDiv({ cls: "fscn-picker-truncated" });
    this.truncatedEl.hidden = true;
    this.searchInput.addEventListener("input", () => {
      this.clearButton.hidden = !this.searchInput.value;
      this.renderResults();
    });
    this.clearButton.addEventListener("click", () => {
      this.searchInput.value = "";
      this.clearButton.hidden = true;
      this.renderResults();
      this.searchInput.focus();
    });
    this.searchInput.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      if (this.matches.length) this.select(this.matches[0]);
    });
    this.renderResults();
    this.searchInput.focus();
  }
  buildLucideCustomizer(root) {
    const box = this.customizerEl = root.createDiv({ cls: "fscn-picker-customizer is-collapsed" });
    const head = box.createDiv({ cls: "fscn-picker-customizer-head" });
    this.customizerToggle = head.createEl("button", { cls: "fscn-picker-customizer-toggle", attr: { type: "button", "aria-expanded": "false" } });
    const toggleIcon = this.customizerToggle.createSpan({ cls: "fscn-picker-customizer-icon", attr: { "aria-hidden": "true" } });
    const toggleIconSvg = createLucideSvg(box.ownerDocument, "sliders-horizontal");
    if (toggleIconSvg) toggleIcon.appendChild(toggleIconSvg);
    this.customizerToggle.createSpan({ cls: "fscn-picker-customizer-title", text: t("emoji.customizer") });
    this.customizerSummary = this.customizerToggle.createSpan({ cls: "fscn-picker-customizer-summary" });
    const chevron = this.customizerToggle.createSpan({ cls: "fscn-picker-customizer-chevron", attr: { "aria-hidden": "true" } });
    const chevronSvg = createLucideSvg(box.ownerDocument, "chevron-down");
    if (chevronSvg) chevron.appendChild(chevronSvg);
    this.resetStyleButton = head.createEl("button", { cls: "fscn-picker-customizer-reset", attr: { type: "button", "aria-label": t("emoji.customizerReset"), title: t("emoji.customizerReset") } });
    const resetSvg = createLucideSvg(box.ownerDocument, "rotate-cw");
    if (resetSvg) this.resetStyleButton.appendChild(resetSvg);
    else setIcon(this.resetStyleButton, "rotate-cw");

    const body = this.customizerBody = box.createDiv({ cls: "fscn-picker-customizer-body" });
    body.createSpan({ cls: "fscn-picker-field-label", text: t("emoji.color") });
    const colorRow = body.createDiv({ cls: "fscn-picker-color-row" });
    this.colorSwatch = colorRow.createEl("input", { cls: "fscn-picker-color-swatch", attr: { type: "color", "aria-label": t("emoji.colorLabel") } });
    this.colorSwatch.value = DEFAULT_SWATCH_COLOR;
    this.colorInput = colorRow.createEl("input", { cls: "fscn-picker-color-input", attr: { type: "text", placeholder: t("emoji.colorPlaceholder"), "aria-label": t("emoji.colorLabel"), spellcheck: "false", autocomplete: "off" } });

    body.createSpan({ cls: "fscn-picker-field-label", text: t("emoji.strokeWidth") });
    this.strokeInput = body.createEl("input", { cls: "fscn-picker-range", attr: { type: "range", min: "0.5", max: "4", step: "0.25", "aria-label": t("emoji.strokeWidth") } });
    this.strokeInput.value = String(LUCIDE_STYLE_DEFAULTS.stroke);
    updateRangeFill(this.strokeInput);
    this.strokeValue = body.createSpan({ cls: "fscn-picker-field-value", text: formatStylePx(LUCIDE_STYLE_DEFAULTS.stroke) });

    body.createSpan({ cls: "fscn-picker-field-label", text: t("emoji.size") });
    this.sizeInput = body.createEl("input", { cls: "fscn-picker-range", attr: { type: "range", min: "12", max: "48", step: "1", "aria-label": t("emoji.size") } });
    this.sizeInput.value = String(LUCIDE_STYLE_DEFAULTS.size);
    updateRangeFill(this.sizeInput);
    this.sizeValue = body.createSpan({ cls: "fscn-picker-field-value", text: formatStylePx(LUCIDE_STYLE_DEFAULTS.size) });

    this.customizerToggle.addEventListener("click", () => {
      const collapsed = box.classList.toggle("is-collapsed");
      this.customizerToggle.setAttribute("aria-expanded", String(!collapsed));
    });
    this.colorSwatch.addEventListener("input", () => {
      const color = normalizeLucideColor(this.colorSwatch.value) || DEFAULT_SWATCH_COLOR;
      this.lucideStyle.color = color;
      this.colorInput.value = color;
      this.colorInput.removeAttribute("aria-invalid");
      this.applyLucideStyle();
    });
    this.colorInput.addEventListener("input", () => {
      const raw = this.colorInput.value.trim();
      if (!raw) {
        this.lucideStyle.color = "";
        this.colorInput.removeAttribute("aria-invalid");
        this.colorSwatch.value = DEFAULT_SWATCH_COLOR;
        this.applyLucideStyle();
        return;
      }
      const color = normalizeLucideColor(raw);
      if (!color) {
        this.colorInput.setAttribute("aria-invalid", "true");
        return;
      }
      this.lucideStyle.color = color;
      this.colorInput.removeAttribute("aria-invalid");
      this.colorSwatch.value = color;
      this.applyLucideStyle();
    });
    this.colorInput.addEventListener("change", () => {
      if (this.lucideStyle.color) this.colorInput.value = this.lucideStyle.color;
    });
    this.strokeInput.addEventListener("input", () => {
      this.lucideStyle.stroke = normalizeLucideStyle({ ...this.lucideStyle, stroke: Number(this.strokeInput.value) }).stroke;
      this.strokeValue.textContent = formatStylePx(this.lucideStyle.stroke);
      updateRangeFill(this.strokeInput);
      this.applyLucideStyle();
    });
    this.sizeInput.addEventListener("input", () => {
      this.lucideStyle.size = normalizeLucideStyle({ ...this.lucideStyle, size: Number(this.sizeInput.value) }).size;
      this.sizeValue.textContent = formatStylePx(this.lucideStyle.size);
      updateRangeFill(this.sizeInput);
      this.applyLucideStyle();
    });
    this.resetStyleButton.addEventListener("click", () => this.resetLucideStyle());
  }
  resetLucideStyle() {
    this.lucideStyle = { ...LUCIDE_STYLE_DEFAULTS };
    if (this.colorSwatch) this.colorSwatch.value = DEFAULT_SWATCH_COLOR;
    if (this.colorInput) {
      this.colorInput.value = "";
      this.colorInput.removeAttribute("aria-invalid");
    }
    if (this.strokeInput) {
      this.strokeInput.value = String(LUCIDE_STYLE_DEFAULTS.stroke);
      this.strokeValue.textContent = formatStylePx(LUCIDE_STYLE_DEFAULTS.stroke);
      updateRangeFill(this.strokeInput);
    }
    if (this.sizeInput) {
      this.sizeInput.value = String(LUCIDE_STYLE_DEFAULTS.size);
      this.sizeValue.textContent = formatStylePx(LUCIDE_STYLE_DEFAULTS.size);
      updateRangeFill(this.sizeInput);
    }
    this.applyLucideStyle();
  }
  applyLucideStyle() {
    if (!this.gridEl || !this.lucideStyle) return;
    const style = normalizeLucideStyle(this.lucideStyle);
    if (style.color) this.gridEl.style.setProperty("--fscn-picker-icon-color", style.color);
    else this.gridEl.style.removeProperty("--fscn-picker-icon-color");
    this.gridEl.style.setProperty("--fscn-picker-icon-size", `${style.size}px`);
    this.gridEl.style.setProperty("--fscn-picker-icon-stroke", String(style.stroke));
    if (this.customizerSummary) this.customizerSummary.textContent = formatLucideStyleSummary(style) || t("emoji.customizerDefault");
  }
  buildCategoryChips(root, categories = EMOJI_CATEGORY_IDS, namespace = "emoji") {
    const scroll = categories.length > 12;
    this.chipBar = root.createDiv({ cls: `fscn-picker-chips${scroll ? " is-scroll" : ""}`, attr: { role: "group", "aria-label": t("emoji.categoriesLabel") } });
    if (scroll) {
      this.chipBar.addEventListener("wheel", (event) => {
        if (!event.deltaY || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
        if (this.chipBar.scrollWidth <= this.chipBar.clientWidth) return;
        event.preventDefault();
        this.chipBar.scrollLeft += event.deltaY;
      }, { passive: false });
      // Long lists get two tight rows inside one scroll container so chips keep their natural widths without column gaps.
      this.chipTrack = this.chipBar.createDiv({ cls: "fscn-picker-chips-track" });
      this.chipRows = [this.chipTrack.createDiv({ cls: "fscn-picker-chip-row" }), this.chipTrack.createDiv({ cls: "fscn-picker-chip-row" })];
      this.chipSplit = 0;
    }
    this.chips = new Map();
    const host = scroll ? this.chipRows[0] : this.chipBar;
    const add = (id, label) => {
      const button = host.createEl("button", { cls: "fscn-picker-chip", attr: { type: "button", "aria-pressed": String(id === this.activeCategory) } });
      button.createSpan({ text: label });
      if (id === this.activeCategory) button.classList.add("is-active");
      button.addEventListener("click", () => this.setCategory(id));
      this.chips.set(id, button);
    };
    add("all", t("emoji.allCategories"));
    for (const id of categories) add(id, t(`${namespace}.category.${id}`));
    if (scroll) {
      this.layoutCategoryChips();
      // Widths may not be available until the dialog is laid out; refine the split on the next frame.
      if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(() => { if (this.chipBar?.isConnected) this.layoutCategoryChips(); });
      this.chipResizeHandler = () => this.layoutCategoryChips();
      if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("resize", this.chipResizeHandler);
      const fonts = this.chipBar.ownerDocument?.fonts;
      if (fonts?.ready?.then) fonts.ready.then(() => { if (this.chipBar?.isConnected) this.layoutCategoryChips(); });
    }
  }
  layoutCategoryChips() {
    if (!this.chipRows || !this.chips) return;
    const chips = [...this.chips.values()];
    if (!chips.length) return;
    const gap = 6;
    const widths = chips.map((chip) => {
      const rect = chip.getBoundingClientRect ? chip.getBoundingClientRect() : null;
      return Math.max(rect?.width || 0, chip.offsetWidth || 0);
    });
    let split = Math.ceil(chips.length / 2);
    if (widths.some((width) => width > 0)) {
      // Balance the two rows by rendered width so both scroll to about the same length.
      const total = widths.reduce((sum, width) => sum + width, 0) + gap * (chips.length - 1);
      let best = split;
      let bestDiff = Infinity;
      let prefix = 0;
      for (let i = 0; i < chips.length - 1; i++) {
        prefix += widths[i] + gap;
        const diff = Math.abs(prefix * 2 - total);
        if (diff < bestDiff) { bestDiff = diff; best = i + 1; }
      }
      split = Math.max(1, Math.min(chips.length - 1, best));
    }
    if (split === this.chipSplit) return;
    this.chipSplit = split;
    for (let i = 0; i < chips.length; i++) this.chipRows[i < split ? 0 : 1].appendChild(chips[i]);
  }
  setCategory(id) {
    this.activeCategory = id;
    for (const [key, button] of this.chips || []) {
      button.classList.toggle("is-active", key === id);
      button.setAttribute("aria-pressed", String(key === id));
    }
    this.renderResults();
  }
  renderResults() {
    const all = this.matches = filterPickerItems(this.entries, { kind: this.kind, query: this.searchInput.value, category: this.activeCategory });
    const limit = this.kind === "emojis" ? 300 : 160;
    const shown = all.slice(0, limit);
    this.gridEl.empty();
    for (const item of shown) {
      const label = `:${this.kind === "emojis" ? item.shortcode : item.name}:`;
      const card = this.gridEl.createEl("button", { cls: "fscn-picker-card", attr: { type: "button", role: "option", "data-shortcode": item.shortcode, "aria-label": `${item.emoji || item.name} ${label}`, title: this.kind === "emojis" ? `${item.name} · ${label}` : label } });
      const symbol = card.createSpan({ cls: "fscn-picker-symbol" });
      if (this.kind === "emojis") symbol.setText(item.emoji);
      else {
        // Use the bundled Lucide SVG first: the host icon set may be older and miss newer icons.
        const svg = createLucideSvg(symbol.ownerDocument, item.name);
        if (svg) symbol.appendChild(svg);
        else {
          try { setIcon(symbol, item.name); }
          catch { /* The shortcode still shows even if the icon is unavailable. */ }
        }
      }
      card.createSpan({ cls: "fscn-picker-name", text: label });
      card.addEventListener("click", () => this.select(item));
    }
    this.countEl.setText(t(this.kind === "emojis" ? "emoji.countEmoji" : "emoji.countIcon", { count: all.length }));
    this.emptyEl.hidden = all.length > 0;
    this.truncatedEl.hidden = all.length <= shown.length;
    this.truncatedEl.setText(t("emoji.truncated", { shown: shown.length }));
  }
  select(item) {
    this.close();
    try {
      const result = this.choose(item, this);
      if (result?.catch) result.catch((error) => new Notice(error.message || t("common.operationFailed"), 6000));
    } catch (error) {
      new Notice(error.message || t("common.operationFailed"), 6000);
    }
  }
  onClose() {
    if (this.chipResizeHandler && typeof window !== "undefined" && window.removeEventListener) window.removeEventListener("resize", this.chipResizeHandler);
    this.chipResizeHandler = null;
    this.contentEl.empty();
  }
}

class FieldsModal extends Modal {
  constructor(app, title, fields, onSubmit, description = "") {
    super(app);
    Object.assign(this, { title, fields, onSubmit, description });
    this.values = Object.fromEntries(fields.map((f) => [f.key, f.value ?? ""]));
  }
  onOpen() {
    this.modalEl.addClass("fscn-feature-modal");
    this.contentEl.empty();
    this.contentEl.createEl("h2", { text: this.title });
    if (this.description) this.contentEl.createEl("p", { text: this.description, cls: "fscn-form-hint" });
    for (const field of this.fields) {
      const setting = new Setting(this.contentEl).setName(field.label);
      if (field.hint) setting.setDesc(field.hint);
      if (field.options && field.icons) this.addIconGrid(setting, field);
      else if (field.options) setting.addDropdown((input) => input.addOptions(field.options).setValue(this.values[field.key]).onChange((v) => { this.values[field.key] = v; }));
      else setting[field.multiline ? "addTextArea" : "addText"]((input) => {
        input.setValue(String(this.values[field.key])).onChange((v) => { this.values[field.key] = v; });
        if (field.placeholder) input.setPlaceholder(field.placeholder);
        if (field.type) input.inputEl.type = field.type;
        if (field.multiline) input.inputEl.rows = 4;
      });
    }
    new Setting(this.contentEl).addButton((button) => button.setButtonText(t("common.cancel")).onClick(() => this.close())).addButton((button) => button.setButtonText(t("common.insertExecute")).setCta().onClick(async () => {
      button.setDisabled(true);
      try { if (await this.onSubmit(this.values) !== false) this.close(); }
      catch (error) { new Notice(error.message || t("common.operationFailed"), 6000); }
      finally { button.setDisabled(false); }
    }));
  }
  addIconGrid(setting, field) {
    // Flat single-choice grid of icon + label tiles, used instead of a dropdown.
    setting.settingEl.addClass("fscn-tile-setting");
    const grid = setting.controlEl.createDiv({ cls: "fscn-option-grid", attr: { role: "radiogroup", "aria-label": field.label } });
    const tiles = [];
    const select = (value) => {
      this.values[field.key] = value;
      for (const tile of tiles) {
        const active = tile.value === value;
        tile.button.toggleClass("is-selected", active);
        tile.button.setAttribute("aria-checked", active ? "true" : "false");
      }
    };
    for (const [value, label] of Object.entries(field.options)) {
      const button = grid.createEl("button", { cls: field.wideTiles ? "fscn-option-tile fscn-option-tile-wide" : "fscn-option-tile", attr: { type: "button", role: "radio", "aria-checked": "false", "data-value": value } });
      const iconEl = button.createSpan({ cls: "fscn-option-tile-icon" });
      if (field.icons[value]) setIcon(iconEl, field.icons[value]);
      button.createSpan({ cls: "fscn-option-tile-label", text: label });
      button.addEventListener("click", () => select(value));
      tiles.push({ value, button });
    }
    select(this.values[field.key] ?? Object.keys(field.options)[0]);
  }

  onClose() { this.contentEl.empty(); }
}

function positionAt(text, offset) {
  const lines = text.slice(0, offset).split("\n");
  return { line: lines.length - 1, ch: lines.at(-1).length };
}
function offsetAt(text, position) {
  return text.split("\n").slice(0, position.line).reduce((n, line) => n + line.length + 1, 0) + position.ch;
}
function splitFrontmatter(text) {
  if (!/^---\r?\n/.test(text)) return { data: {}, body: text, prefix: "", closing: 0 };
  const match = text.match(/^---\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m);
  if (!match) throw new Error(t("validation.frontmatterUnclosed"));
  const data = parseYaml(match[1]) ?? {};
  if (typeof data !== "object" || Array.isArray(data)) throw new Error(t("validation.frontmatterMapping"));
  return { data, body: text.slice(match[0].length), prefix: match[0], closing: match[0].length - match[0].match(/---[ \t]*(?:\r?\n|$)$/)[0].length };
}
function mergeNewProperties(text, properties, rejectExisting = false) {
  const fm = splitFrontmatter(text);
  const existing = new Set(Object.keys(fm.data).map((key) => key.toLowerCase()));
  const added = Object.create(null), skipped = [];
  for (const [key, value] of Object.entries(properties)) {
    validatePropertyKey(key);
    if (existing.has(key.toLowerCase())) { skipped.push(key); continue; }
    added[key] = value;
  }
  if (rejectExisting && skipped.length) throw new Error(t("validation.propertyExists", { names: skipped.join(t("common.listSeparator")) }));
  if (!Object.keys(added).length) return { text, delta: 0, skipped };
  const yaml = stringifyYaml(added).trimEnd() + "\n";
  const result = fm.prefix ? text.slice(0, fm.closing) + yaml + text.slice(fm.closing) : `---\n${yaml}---\n\n${text}`;
  return { text: result, delta: result.length - text.length, skipped };
}
function validatePropertyKey(key) {
  if (!key || key !== key.trim() || [...key].some((char) => char.codePointAt(0) < 32) || ["__proto__", "constructor", "prototype"].includes(key.toLowerCase())) throw new Error(t("validation.propertyName"));
}
function validDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && moment(value, "YYYY-MM-DD", true).isValid();
}
function typedValue(type, value) {
  if (type === "text") return value;
  if (type === "list" || type === "tags") {
    const values = value.split(/[,，\n]/u).map((v) => v.trim()).filter(Boolean);
    if (type === "tags") return values.map(validateTag);
    return values;
  }
  if (type === "number") {
    if (!value.trim() || !Number.isFinite(Number(value))) throw new Error(t("validation.number"));
    return Number(value);
  }
  if (type === "checkbox") {
    if (!["true", "false"].includes(value.trim())) throw new Error(t("validation.checkbox"));
    return value.trim() === "true";
  }
  if (type === "date" && validDate(value)) return value;
  if (type === "datetime" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value) && moment(value, ["YYYY-MM-DDTHH:mm", "YYYY-MM-DDTHH:mm:ss"], true).isValid()) return value;
  throw new Error(t("validation.dateTime"));
}
function validateTag(value) {
  const tag = value.trim().replace(/^#/, "");
  if (!/^[\p{L}\p{N}_/-]+$/u.test(tag) || !/[\p{L}_-]/u.test(tag) || tag.split("/").some((part) => !part)) throw new Error(t("validation.tag"));
  return tag;
}
function fenced(language, content) {
  const runs = content.match(/`{3,}/g) || [];
  const fence = "`".repeat(Math.max(3, ...runs.map((r) => r.length + 1)));
  return `${fence}${language}\n${content.trimEnd()}\n${fence}`;
}

class ExtraFeatures {
  constructor(plugin, helpers) { this.plugin = plugin; this.app = plugin.app; this.helpers = helpers; }
  state(cmd) {
    if (cmd.action === "group") return { available: true, badge: t("badges.submenu"), description: cmd.description };
    if (cmd.minVersion && !requireApiVersion(cmd.minVersion)) return { available: false, badge: t("badges.minVersion", { version: cmd.minVersion }), description: t("features.minVersion", { label: cmd.label, version: cmd.minVersion }) };
    const dependency = cmd.dependency;
    if (dependency && !(dependency.core ? this.plugin.hasCorePlugin(dependency.core) : this.plugin.hasCommunityPlugin(dependency.plugin))) return { available: false, badge: t("badges.enableDependency", { name: dependency.name }), description: t(dependency.core ? "features.enableCore" : "features.enableCommunity", { name: dependency.name }) };
    if (cmd.needsBases && !this.plugin.hasCorePlugin("bases")) return { available: false, badge: t("badges.enableBases"), description: t("features.maps.requireBases") };
    if (cmd.commandId && !this.plugin.hasCommand(cmd.commandId)) return { available: false, badge: t("badges.commandUnavailable"), description: t("features.commandMissing", { id: cmd.commandId }) };
    return { available: true, badge: dependency?.name || (cmd.diagram ? "Mermaid" : ""), description: cmd.description || "" };
  }
  choose(title, items, callback, display) {
    if (!items.length) { new Notice(t("common.noChoices"), 4000); return; }
    const modal = new ChoiceModal(this.app, title, items, callback, display); modal.open(); return modal;
  }
  form(title, fields, callback, description) {
    const modal = new FieldsModal(this.app, title, fields, callback, description); modal.open(); return modal;
  }
  async emojiPicker(kind, callback) {
    // The icon and emoji tables load on first use; only this kind is needed for the picker.
    try {
      if (kind === "emojis") await loadEmojiData();
      else await loadLucideData();
    } catch {
      new Notice(t("emoji.loadFailed"), 6000);
      return;
    }
    syncPickerItems();
    const modal = new EmojiChoiceModal(this.app, kind, callback);
    modal.open();
    return modal;
  }
  emojis(target) {
    return this.emojiPicker("emojis", (item) => target.insert(item.emoji, false, true));
  }
  lucide(target) {
    return this.emojiPicker("lucide", (item, modal) => target.insert(formatLucideShortcode(item.name, modal?.lucideStyle), false, true));
  }
  menu(commands, context, title = t("menu.placeholder")) {
    context = { ...context, original: context.original ?? context.editor.getValue(), file: context.file || this.app.workspace.getActiveFile() };
    return this.choose(title, commands, (cmd) => this.plugin.dispatchCommand(cmd, context), (cmd) => {
      const state = this.plugin.getFeatureState(cmd);
      return `${cmd.label}${state.badge ? ` · ${state.badge}` : ""} — ${state.description || categoryLabel(cmd.category) || ""}`;
    });
  }
  async run(cmd, context) {
    const state = this.state(cmd);
    if (!state.available) { new Notice(state.description, 6500); return; }
    const target = new this.helpers.Target(this.app, context);
    if (!target.check()) return;
    try {
      if (cmd.action === "group") {
        // 子菜单按自定义顺序只列出当前开启的子项；全部关闭时保留空列表提示。
        const children = this.plugin.orderedChildren(cmd).filter((child) => this.plugin.isCommandEnabled(child.id));
        return this.menu(children, context, cmd.label);
      }
      if (cmd.commandId) return target.executeCommand(cmd.commandId);
      if (cmd.wrap || cmd.prefix) {
        let selected = target.selection;
        if (cmd.prefix) return target.insert(selected ? selected.split("\n").map((line) => cmd.prefix + line.replace(/^#{1,6}\s+/, "")).join("\n") : cmd.prefix + "%%CURSOR%%", true, !!selected);
        let wrap = cmd.wrap;
        if (cmd.id === "inline-code" && selected) {
          wrap = "`".repeat(Math.max(1, ...(selected.match(/`+/g) || []).map((r) => r.length + 1)));
          if (selected.startsWith("`") || selected.endsWith("`")) selected = ` ${selected} `;
        }
        if (Array.isArray(wrap)) return target.insert(`${wrap[0]}${selected || "%%CURSOR%%"}${wrap[1]}`, false, !!selected);
        return target.insert(`${wrap}${selected || "%%CURSOR%%"}${wrap}`, false, !!selected);
      }
      if (cmd.diagram) return target.insert(buildChart(cmd.diagram), true);
      if (cmd.reference) return this.reference(cmd, target);
      if (cmd.media) return this.media(cmd.media, target);
      if (cmd.picker === "emojis") return this.emojis(target);
      if (cmd.picker === "lucide") return this.lucide(target);
      if (cmd.input) return this.control(cmd.input, target);
      if (cmd.queryKind) return this.dataview(cmd.queryKind, target);
      if (cmd.trackerChart) return this.tracker(cmd.trackerChart, target);
      switch (cmd.id) {
        case "base-list": return target.insert(this.helpers.buildBase("list", target.file), true);
        case "template": return this.template(target);
        case "datetime": return this.datetime(target);
        case "fold-callout": return this.callout(target);
        case "footnote": return this.footnote(target);
        case "property": return this.property(target);
        case "extract-note": return this.extract(target);
        case "color-highlight": return this.choose(t("color.title"), [["🔴", t("color.red")], ["🟠", t("color.orange")], ["🟢", t("color.green")], ["🔵", t("color.blue")], ["🟣", t("color.purple")]], ([color]) => target.insert(`==${color}${target.selection || "%%CURSOR%%"}==`, false, !!target.selection), (item) => item[1]);
        case "tag": return this.form(t("tag.title"), [{ key: "tag", label: t("tag.label"), placeholder: t("tag.placeholder") }], ({ tag }) => target.insert(`#${validateTag(tag)}`, false, true));
        case "query": return this.form(t("query.title"), [{ key: "query", label: t("query.conditions"), value: "task-todo:", multiline: true, hint: t("query.hint") }], ({ query }) => { if (!query.trim()) throw new Error(t("query.required")); return target.insert(fenced("query", query), true, true); });
        case "slides-template": return target.insert("# 演示标题\n\n%%CURSOR%%副标题\n\n---\n\n## 内容页\n\n- 要点一\n- 要点二\n\n---\n\n## 谢谢", true);
        case "tasks-create": return this.createTask(target);
        case "tasks-query": return this.choose(t("tasks.queryTitle"), [{ label: t("tasks.incomplete"), query: "not done\nsort by due" }, { label: t("tasks.dueToday"), query: "not done\ndue today\nsort by priority" }, { label: t("tasks.overdue"), query: "not done\ndue before today\nsort by due" }, { label: t("tasks.recurring"), query: "not done\nis recurring\nsort by due" }], ({ query }) => target.insert(fenced("tasks", query), true, true));
        case "mb-button": return this.button(target);
        case "map-view": return target.insert(fenced("base", stringifyYaml({ filters: { and: ['file.ext == "md"', 'coordinates != null'] }, views: [{ type: "map", name: "地图", coordinates: "note.coordinates", order: ["file.name", "note.coordinates"] }] })), true, true);
        case "map-coordinate": return this.form(t("maps.coordinateTitle"), [{ key: "lat", label: t("maps.latitude") }, { key: "lng", label: t("maps.longitude") }], (values) => {
          const lat = Number(values.lat), lng = Number(values.lng);
          if (!values.lat.trim() || !values.lng.trim() || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new Error(t("maps.invalidCoordinates"));
          return this.addProperties(target, { coordinates: `${lat}, ${lng}` });
        });
      }
    } catch (error) { new Notice(error.message || t("notices.featureFailed", { label: cmd.label }), 6500); }
  }
  // 对编辑器一次提交，保留现有 YAML 的格式、注释和值，也支持撤销。
  addProperties(target, properties, body = null, rejectExisting = true) {
    if (!target.check()) return false;
    body = body ?? target.selection;
    const start = offsetAt(target.original, target.start), end = offsetAt(target.original, target.end);
    if (start < splitFrontmatter(target.original).prefix.length) throw new Error(t("validation.belowFrontmatter"));
    const replaced = target.original.slice(0, start) + body + target.original.slice(end);
    const merged = mergeNewProperties(replaced, properties, rejectExisting);
    const result = target.replaceDocument(merged.text, positionAt(merged.text, start + body.length + merged.delta));
    if (result && merged.skipped.length) new Notice(t("template.propertiesPreserved", { names: merged.skipped.join(t("common.listSeparator")) }), 6000);
    return result;
  }
  template(target) {
    const options = this.app.internalPlugins.getPluginById("templates")?.instance?.options || {};
    const folder = (options.folder || "").replace(/^\/+|\/+$/g, "");
    const files = this.app.vault.getFiles().filter((f) => f.extension === "md" && (!folder || f.path.startsWith(`${folder}/`)) && f !== target.file);
    return this.choose(folder ? t("template.folderTitle", { folder }) : t("template.allNotes"), files, async (file) => {
      this.checkFile(file);
      const raw = await this.app.vault.cachedRead(file);
      if (!this.plugin.hasCorePlugin("templates")) throw new Error(t("template.disabled"));
      const now = moment();
      const rendered = raw.replace(/\{\{(title|date|time)(?::([^}]+))?\}\}/g, (_, variable, format) => variable === "title" ? target.file.basename : now.format(format || (variable === "date" ? options.dateFormat || "YYYY-MM-DD" : options.timeFormat || "HH:mm")));
      const fm = splitFrontmatter(rendered);
      return this.addProperties(target, fm.data, fm.body, false);
    });
  }
  datetime(target) {
    const formats = ["YYYY-MM-DD", "YYYY年MM月DD日", "HH:mm", "HH:mm:ss", "YYYY-MM-DD HH:mm", "YYYY-MM-DDTHH:mm:ss", "dddd"];
    return this.choose(t("datetime.title"), [...formats.map((format) => ({ label: `${moment().format(format)} · ${format}`, format })), { label: t("datetime.custom") }], (item) => item.format ? target.insert(moment().format(item.format), false, true) : this.form(t("datetime.customTitle"), [{ key: "format", label: t("datetime.format"), value: "YYYY-MM-DD HH:mm" }], ({ format }) => { if (!format.trim()) throw new Error(t("datetime.required")); return target.insert(moment().format(format), false, true); }));
  }
  callout(target) {
    return this.form(t("callout.foldTitle"), [
      { key: "style", label: t("callout.style"), value: "note", options: { note: t("callout.styles.note"), abstract: t("callout.styles.abstract"), info: t("callout.styles.info"), todo: t("callout.styles.todo"), tip: t("callout.styles.tip"), success: t("callout.styles.success"), question: t("callout.styles.question"), warning: t("callout.styles.warning"), failure: t("callout.styles.failure"), danger: t("callout.styles.danger"), bug: t("callout.styles.bug"), example: t("callout.styles.example"), quote: t("callout.styles.quote") }, icons: CALLOUT_STYLE_ICONS },
      { key: "fold", label: t("callout.fold"), value: "-", options: { "-": t("callout.collapsed"), "+": t("callout.expanded"), "": t("callout.noFold") }, icons: CALLOUT_FOLD_ICONS, wideTiles: true },
      { key: "title", label: t("common.title"), value: "提示" },
    ], ({ style, fold, title }) => target.insert(`> [!${style}]${fold} ${title.replace(/[\r\n]/g, " ")}\n${(target.selection || "%%CURSOR%%").split("\n").map((line) => `> ${line}`).join("\n")}`, true, !!target.selection));
  }
  footnote(target) {
    return this.form(t("footnote.title"), [{ key: "text", label: t("footnote.content"), multiline: true }], ({ text }) => {
      if (!text.trim()) throw new Error(t("footnote.required"));
      if (!target.check()) return false;
      let id = 1; while (target.original.includes(`[^${id}]`)) id++;
      const start = offsetAt(target.original, target.start), end = offsetAt(target.original, target.end);
      const marker = `${target.selection || ""}[^${id}]`;
      const body = target.original.slice(0, start) + marker + target.original.slice(end);
      const result = body + (body.endsWith("\n\n") ? "" : body.endsWith("\n") ? "\n" : "\n\n") + `[^${id}]: ${text.trim().replace(/\n/g, "\n    ")}\n`;
      return target.replaceDocument(result, positionAt(result, start + marker.length));
    });
  }
  checkFile(file) {
    if (this.app.vault.getAbstractFileByPath(file.path) !== file) throw new Error(t("validation.fileRemoved"));
  }
  reference(cmd, target) {
    return this.choose(t("reference.note"), this.app.vault.getFiles().filter((f) => f.extension === "md"), async (file) => {
      this.checkFile(file);
      const cache = this.app.metadataCache.getFileCache(file);
      const choices = cmd.reference === "heading" ? (cache?.headings || []).map((h) => ({ label: `${"#".repeat(h.level)} ${h.heading}`, subpath: `#${h.heading}` })) : Object.values(cache?.blocks || {}).map((b) => ({ label: t("reference.blockLine", { id: b.id, line: b.position.start.line + 1 }), subpath: `#^${b.id}` }));
      if (!choices.length) { new Notice(cmd.reference === "heading" ? t("reference.noHeadings") : t("reference.noBlocks"), 6500); return; }
      return this.choose(t("reference.position"), choices, (item) => {
        this.checkFile(file);
        const current = this.app.metadataCache.getFileCache(file);
        const exists = cmd.reference === "heading" ? current?.headings?.some((h) => `#${h.heading}` === item.subpath) : current?.blocks?.[item.subpath.slice(2)];
        if (!exists) throw new Error(t("reference.changed"));
        return target.insert(this.fileLink(file, target.file, cmd.embed, item.subpath), cmd.embed, true);
      });
    });
  }
  fileLink(file, source, embed, subpath = "") {
    const link = this.app.fileManager.generateMarkdownLink(file, source.path, subpath);
    return embed && !link.startsWith("!") ? `!${link}` : link;
  }
  media(kind, target) {
    const extensions = { pdf: ["pdf"], audio: ["mp3", "wav", "m4a", "ogg", "3gp", "flac", "webm"], video: ["mp4", "webm", "ogv", "mov", "mkv"] }[kind];
    const files = this.app.vault.getFiles().filter((f) => extensions.includes(f.extension.toLowerCase()));
    if (!files.length) { new Notice(t("media.noFiles"), 6000); return; }
    return this.choose(t("media.choose"), files, (file) => {
      const insert = (subpath = "") => { this.checkFile(file); return target.insert(this.fileLink(file, target.file, true, subpath), true, true); };
      if (kind !== "pdf") return insert();
      return this.form(t("media.pdfTitle"), [{ key: "page", label: t("media.page"), hint: t("media.pageHint") }], ({ page }) => {
        if (page.trim() && (!/^[1-9]\d*$/.test(page.trim()) || !Number.isSafeInteger(Number(page)))) throw new Error(t("media.invalidPage"));
        return insert(page.trim() ? `#page=${Number(page)}` : "");
      });
    });
  }
  property(target) {
    return this.form(t("property.title"), [
      { key: "key", label: t("property.name") },
      { key: "type", label: t("property.type"), value: "text", options: { text: t("property.types.text"), list: t("property.types.list"), number: t("property.types.number"), checkbox: t("property.types.checkbox"), date: t("property.types.date"), datetime: t("property.types.datetime"), tags: t("tag.label") } },
      { key: "value", label: t("property.typedValue"), multiline: true, hint: t("property.typedHint") },
    ], async ({ key, type, value }) => {
      key = key.trim(); validatePropertyKey(key);
      if (type === "tags" && key.toLowerCase() !== "tags") throw new Error(t("property.tagsName"));
      if (["tags", "aliases", "cssclasses"].includes(key.toLowerCase()) && !["list", "tags"].includes(type)) throw new Error(t("property.reservedList"));
      const parsed = typedValue(key.toLowerCase() === "tags" ? "tags" : type, value);
      const widget = { tags: "tags", aliases: "aliases", cssclasses: "multitext" }[key.toLowerCase()] || { list: "multitext", tags: "tags" }[type] || type;
      const manager = this.app.metadataTypeManager;
      const info = manager?.getAllProperties?.()?.[key.toLowerCase()];
      const assigned = manager?.getAssignedWidget?.(key) || (info?.occurrences > 0 ? info.widget : null);
      if (assigned && assigned !== widget) throw new Error(t("property.typeConflict", { type: assigned }));
      const properties = { [key]: parsed };
      mergeNewProperties(target.original, properties, true);
      if (!target.check()) return false;
      if (!this.addProperties(target, properties)) return false;
      // 类型是仓库级设置；只为未指定类型的新属性注册，绝不改写既有类型。
      if (manager?.setType && !assigned) {
        try { await manager.setType(key, widget); }
        catch { new Notice(t("property.typeSaveFailed"), 6000); }
      }
      return true;
    }, t("property.description"));
  }
  extract(target) {
    if (target.selection) return this.finishExtract(target, target.start, target.end, target.selection);
    const start = offsetAt(target.original, target.start), end = offsetAt(target.original, target.end);
    const fmLength = splitFrontmatter(target.original).prefix.length;
    const choices = [];
    const regex = /[^\n]+(?:\n(?!\s*\n)[^\n]+)*/g;
    regex.lastIndex = fmLength;
    let match;
    while ((match = regex.exec(target.original))) {
      if (match.index < end && match.index + match[0].length > start) continue;
      choices.push({ label: t("extract.line", { line: positionAt(target.original, match.index).line + 1, text: match[0].slice(0, 100).replace(/\n/g, " ") }), text: match[0], start: positionAt(target.original, match.index), end: positionAt(target.original, match.index + match[0].length) });
    }
    return this.choose(t("extract.choose"), choices, (item) => this.finishExtract(target, item.start, item.end, item.text));
  }
  finishExtract(target, start, end, selected) {
    return this.form(t("extract.title"), [{ key: "title", label: t("extract.noteTitle"), value: "摘录" }], async ({ title }) => {
      if (!title.trim() || /[\\/:*?"<>|\r\n]/.test(title)) throw new Error(t("extract.invalidTitle"));
      if (!target.check()) return false;
      const file = await this.plugin.createCompanionFile(target.file, title.trim(), "md", selected + "\n");
      if (!target.check()) { new Notice(t("extract.createdPreserved", { path: file.path }), 6000); return true; }
      const edits = [{ start: offsetAt(target.original, start), end: offsetAt(target.original, end), text: this.fileLink(file, target.file, false) }];
      if (!target.selection) edits.push({ start: offsetAt(target.original, target.start), end: offsetAt(target.original, target.end), text: "" });
      edits.sort((a, b) => b.start - a.start);
      let result = target.original;
      for (const edit of edits) result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
      const first = edits.at(-1);
      return target.replaceDocument(result, positionAt(result, first.start + first.text.length));
    }, t("extract.description"));
  }
  createTask(target) {
    return this.form(t("tasks.createTitle"), [
      { key: "text", label: t("tasks.text"), value: target.selection || "" },
      { key: "due", label: t("tasks.due"), value: moment().format("YYYY-MM-DD"), type: "date" },
      { key: "repeat", label: t("tasks.repeat"), value: "", options: { "": t("tasks.repeat.none"), "every day": t("tasks.repeat.day"), "every week": t("tasks.repeat.week"), "every month": t("tasks.repeat.month"), "every year": t("tasks.repeat.year"), "every weekday": t("tasks.repeat.weekday") } },
      { key: "priority", label: t("tasks.priority"), value: "", options: { "": t("tasks.priority.normal"), "⏫": t("tasks.priority.high"), "🔼": t("tasks.priority.medium"), "🔽": t("tasks.priority.low") } },
    ], async ({ text, due, repeat, priority }) => {
      if (!text.trim()) throw new Error(t("tasks.textRequired"));
      if (due && !validDate(due)) throw new Error(t("tasks.invalidDue"));
      const plugin = this.app.plugins.getPlugin("obsidian-tasks-plugin");
      if (!plugin) throw new Error(t("tasks.disabled"));
      const settings = await plugin.loadData?.() || {};
      if (settings.taskFormat && settings.taskFormat !== "tasksPluginEmoji") throw new Error(t("tasks.otherFormat"));
      const filter = settings.globalFilter || "";
      const title = text.trim().replace(/[\r\n]/g, " ");
      return target.insert(`- [ ] ${filter && !title.includes(filter) ? `${filter} ` : ""}${title}${priority ? ` ${priority}` : ""}${repeat ? ` 🔁 ${repeat}` : ""}${due ? ` 📅 ${due}` : ""}`, true, true);
    });
  }
  dataview(kind, target) {
    return this.form(t("dataview.title"), [{ key: "folder", label: t("dataview.folder"), value: target.file.parent?.path === "/" ? "" : target.file.parent?.path || "" }], ({ folder }) => target.insert(fenced("dataview", buildDataview(kind, folder)), true, true));
  }
  control(input, target) {
    return this.form(t("controls.title"), [
      { key: "key", label: t("controls.property"), value: { text: "备注", number: "数量", toggle: "完成", inlineSelect: "状态", slider: "进度", datePicker: "日期" }[input] },
      ...(input === "inlineSelect" ? [{ key: "options", label: t("controls.options"), value: "待办,进行中,完成" }] : []),
      ...(input === "slider" ? [{ key: "min", label: t("controls.min"), value: "0" }, { key: "max", label: t("controls.max"), value: "100" }] : []),
    ], (values) => target.insert(buildControl(input, values), false, true), t("controls.description"));
  }
  button(target) {
    const commands = this.app.commands.listCommands?.() || Object.values(this.app.commands.commands || {});
    return this.choose(t("button.chooseCommand"), commands, (command) => this.form(t("button.title"), [{ key: "label", label: t("button.label"), value: command.name }], ({ label }) => {
      if (!label.trim()) throw new Error(t("button.required"));
      return target.insert(fenced("meta-bind-button", stringifyYaml({ label, style: "primary", actions: [{ type: "command", command: command.id }] })), true, true);
    }), (command) => `${command.name} · ${command.id}`);
  }
  tracker(chart, target) {
    const daily = this.app.internalPlugins.getPluginById("daily-notes")?.instance?.options || {};
    return this.form(t("tracker.title"), [
      { key: "folder", label: t("tracker.folder"), value: daily.folder || "" },
      { key: "format", label: t("tracker.format"), value: daily.format || "YYYY-MM-DD", hint: t("tracker.formatHint") },
      { key: "searchType", label: t("tracker.source"), value: chart === "month" ? "tag" : "frontmatter", options: { tag: t("tag.label"), frontmatter: t("tracker.propertySource") } },
      { key: "key", label: t("tracker.target"), value: chart === "month" ? "运动" : "步数" },
    ], ({ folder, format, searchType, key }) => {
      if (!key.trim() || !format.trim()) throw new Error(t("tracker.required"));
      if (key.includes(",")) throw new Error(t("tracker.singleTarget"));
      const name = searchType === "tag" ? validateTag(key) : key.trim();
      return target.insert(fenced("tracker", stringifyYaml({ searchType, searchTarget: name, datasetName: name, folder: folder.trim(), dateFormat: format, [chart]: chart === "month" ? { startWeekOn: "Mon", showSelectedValue: true } : { title: name, yAxisLabel: name } })), true, true);
    }, t("tracker.description"));
  }
}

function buildChart(kind) {
  const charts = {
    pie: 'pie title 数据占比\n    "类别一" : 40\n    "类别二" : 35\n    "类别三" : 25',
    bar: 'xychart-beta\n    title "月度数据"\n    x-axis ["一月", "二月", "三月", "四月"]\n    y-axis "数量" 0 --> 100\n    bar [30, 55, 45, 80]',
    line: 'xychart-beta\n    title "趋势变化"\n    x-axis ["一月", "二月", "三月", "四月"]\n    y-axis "数值" 0 --> 100\n    line [25, 40, 65, 80]',
    timeline: 'timeline\n    title 项目时间线\n    规划阶段 : 需求整理 : 方案评审\n    实施阶段 : 开发 : 测试\n    发布阶段 : 上线 : 复盘',
    er: 'erDiagram\n    PROJECT ||--o{ TASK : contains\n    PROJECT {\n        int id PK\n        string name\n    }\n    TASK {\n        int id PK\n        int project_id FK\n        string title\n        boolean done\n    }',
  };
  if (!charts[kind]) throw new Error(t("validation.chartKind"));
  return fenced("mermaid", charts[kind]);
}
function buildDataview(kind, folder) {
  const from = folder.trim() ? `FROM ${JSON.stringify(folder.trim().replace(/^\/+|\/+$/g, ""))}\n` : "";
  const queries = {
    list: `LIST\n${from}SORT file.mtime DESC`,
    table: `TABLE 状态, 截止日期\n${from}SORT file.mtime DESC`,
    task: `TASK\n${from}WHERE !completed\nSORT file.name ASC`,
    calendar: `CALENDAR file.cday\n${from}`,
    stats: `TABLE length(rows) AS "笔记数量"\n${from}GROUP BY file.folder AS "目录"`,
  };
  if (!queries[kind]) throw new Error(t("validation.queryKind"));
  return queries[kind];
}
function buildControl(input, values) {
  const key = values.key.trim();
  if (!/^[\p{L}_][\p{L}\p{N}_-]*$/u.test(key) || ["__proto__", "constructor", "prototype"].includes(key.toLowerCase())) throw new Error(t("controls.invalidProperty"));
  let args = "";
  if (input === "inlineSelect") {
    const options = values.options.split(/[,，]/).map((v) => v.trim()).filter(Boolean);
    if (!options.length || options.some((v) => /[()[\]`\r\n]/.test(v))) throw new Error(t("controls.invalidOptions"));
    args = `(${options.map((v) => `option(${v})`).join(", ")})`;
  }
  if (input === "slider") {
    const min = Number(values.min), max = Number(values.max);
    if (!values.min.trim() || !values.max.trim() || !Number.isFinite(min) || !Number.isFinite(max) || min >= max) throw new Error(t("controls.invalidRange"));
    args = `(minValue(${min}), maxValue(${max}))`;
  }
  return `\`INPUT[${input}${args}:${key}]\``;
}

export { EXTRA_COMMANDS, ExtraFeatures, flattenCommands, ChoiceModal, EmojiChoiceModal, EMOJI_CATEGORY_IDS, EMOJI_ITEMS, LUCIDE_CATEGORIES, LUCIDE_ICON_CATEGORIES, LUCIDE_ITEMS, filterPickerItems, EMOJIS, LUCIDE_ICONS, FieldsModal, buildChart, buildDataview, buildControl, typedValue, mergeNewProperties, splitFrontmatter, positionAt, offsetAt, fenced };
