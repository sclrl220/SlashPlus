import { MarkdownView, Modal, Notice, setIcon } from "obsidian";
import { COMMON_COLOR_CATEGORIES, COMMON_COLORS } from "./common-colors";
import { getCurrentLocale, t } from "./i18n";

// Twelve hues around the colour wheel: red, red-orange, orange, yellow-orange,
// yellow, yellow-green, green, blue-green, blue, blue-violet, violet, red-violet.
export const TEXT_COLORS = [
  "#e03131", // 红 Red
  "#e8590c", // 橙红 Red-orange
  "#d97706", // 橙 Orange
  "#c78700", // 橙黄 Yellow-orange
  "#c9a600", // 黄 Yellow
  "#73a117", // 黄绿 Yellow-green
  "#2e9e41", // 绿 Green
  "#108893", // 蓝绿 Blue-green
  "#196ec2", // 蓝 Blue
  "#4954ca", // 蓝紫 Blue-violet
  "#7f47e1", // 紫 Violet
  "#bd1fa2", // 紫红 Red-violet
];
export const TEXT_SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 46, 52, 58, 64, 70];
const OPEN = '<span data-slash-plus="text" style="';
const CLOSE = "</span>";
let paletteCounter = 0;
const escapeText = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const unescapeText = (text) => text.replace(/&(amp|lt|gt);/g, (_, name) => ({ amp: "&", lt: "<", gt: ">" })[name]);

export function validateTextStyle(color, size) {
  color = String(color || "").trim().toLowerCase();
  size = String(size ?? "").trim();
  if (color && !/^#[0-9a-f]{6}$/.test(color)) throw new Error(t("textStyle.invalidColor"));
  if (size && (!/^\d+$/.test(size) || Number(size) < 8 || Number(size) > 72)) throw new Error(t("textStyle.invalidSize"));
  return { color, size: size ? String(Number(size)) : "" };
}

function readStyledText(text) {
  if (!text.startsWith(OPEN) || !text.endsWith(CLOSE)) return null;
  const end = text.indexOf('">', OPEN.length);
  if (end < 0) return null;
  const body = text.slice(end + 2, -CLOSE.length);
  if (/[<>\r\n]/.test(body)) return null;
  const declarations = text.slice(OPEN.length, end).split("; ");
  let color = "", size = "";
  for (const declaration of declarations) {
    if (/^color: #[0-9a-f]{6}$/.test(declaration) && !color) color = declaration.slice(7);
    else if (/^font-size: \d+px$/.test(declaration) && !size) size = declaration.slice(11, -2);
    else return null;
  }
  try { return { text: unescapeText(body), ...validateTextStyle(color, size) }; }
  catch { return null; }
}

export function styledText(text, color, size) {
  const values = validateTextStyle(color, size);
  const styles = [values.color && `color: ${values.color}`, values.size && `font-size: ${values.size}px`].filter(Boolean);
  return styles.length ? `${OPEN}${styles.join("; ")}">${escapeText(text)}${CLOSE}` : text;
}

// Only style one plain-text range. Never rewrite links, code, YAML or Markdown blocks.
export function textStyleContext(editor, file) {
  if (!file || (editor.listSelections && editor.listSelections().length !== 1)) throw new Error(t("textStyle.selectText"));
  let start = { ...editor.getCursor("from") }, end = { ...editor.getCursor("to") };
  const original = editor.getValue();
  let selection = editor.getRange(start, end);
  if (!selection.trim()) throw new Error(t("textStyle.selectText"));
  if (start.line !== end.line) throw new Error(t("textStyle.plainTextOnly"));
  const lines = original.split("\n"), line = lines[start.line];
  // Selecting the rendered contents of one of our spans edits that span in place.
  const before = line.slice(0, start.ch), after = line.slice(end.ch);
  const open = before.lastIndexOf(OPEN);
  if (open >= 0 && before.slice(open).endsWith('">') && after.startsWith(CLOSE)) {
    const candidate = line.slice(open, end.ch + CLOSE.length);
    if (readStyledText(candidate)) { start.ch = open; end.ch += CLOSE.length; selection = candidate; }
  }
  const parsed = readStyledText(selection);
  let fence = null, mathBlock = false;
  for (let i = 0; i <= start.line; i++) {
    const blockLine = lines[i].replace(/^(?: {0,3}>\s?)+/, "").replace(/^\s{0,3}(?:[-+*]|\d+[.)])\s+/, "");
    if (!fence && /^\s*\$\$\s*$/.test(blockLine)) mathBlock = !mathBlock;
    const match = blockLine.match(/^\s{0,3}(`{3,}|~{3,})(.*)$/);
    if (match) {
      if (!fence) fence = match[1];
      else if (match[1][0] === fence[0] && match[1].length >= fence.length && !match[2].trim()) fence = null;
      if (i === start.line) throw new Error(t("textStyle.plainTextOnly"));
    }
  }
  const prefix = line.slice(0, start.ch);
  let inlineCode = 0;
  for (const run of prefix.match(/`+/g) || []) { if (!inlineCode) inlineCode = run.length; else if (inlineCode === run.length) inlineCode = 0; }
  const frontmatterEnd = lines[0] === "---" ? lines.findIndex((value, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(value)) : -1;
  if (fence || mathBlock || (lines[0] === "---" && (frontmatterEnd < 0 || start.line <= frontmatterEnd)) || /^(?: {4}|\t)/.test(line)
    || prefix.lastIndexOf("<") > prefix.lastIndexOf(">") || prefix.lastIndexOf("[") > prefix.lastIndexOf("]") || /\]\([^)]*$/.test(prefix)
    || inlineCode || (prefix.match(/(?<!\\)\$/g) || []).length % 2 || prefix.lastIndexOf(OPEN) > prefix.lastIndexOf(CLOSE)) {
    throw new Error(t("textStyle.plainTextOnly"));
  }
  if (!parsed && (/[\r\n<>`*_[\]\\$]|==|~~|%%/.test(selection) || /^\s*(?:#{1,6}\s|[-+>]\s|\d+[.)]\s)/.test(selection))) throw new Error(t("textStyle.plainTextOnly"));
  return { editor, file, start, end, original, selection, fromSelection: true, text: parsed?.text ?? selection, color: parsed?.color ?? "", size: parsed?.size ?? "" };
}

export class TextStyleModal extends Modal {
  constructor(plugin, Target, context, focus = "color") {
    super(plugin.app);
    this.plugin = plugin;
    this.target = new Target(plugin.app, context);
    this.context = context;
    this.focusField = focus;
    this.color = context.color;
    this.size = context.size;
    this.listId = `fscn-color-list-${++paletteCounter}`;
    this.activeEntry = null;
    this.outsideHandler = null;
  }
  onOpen() {
    this.modalEl.addClass("fscn-text-style-modal");
    const root = this.contentEl;
    root.empty();
    root.createEl("h2", { text: t("textStyle.title") });
    root.createEl("p", { text: t("textStyle.hint"), cls: "fscn-form-hint" });
    const colorGroup = root.createEl("fieldset", { cls: "fscn-style-field" });
    colorGroup.createEl("legend", { text: t("textStyle.color") });
    const palette = colorGroup.createDiv({ cls: "fscn-text-palette" });
    this.swatches = [];
    for (const color of ["", ...TEXT_COLORS]) {
      const button = palette.createEl("button", { cls: "fscn-text-swatch", attr: { type: "button", "aria-label": color || t("textStyle.defaultColor"), title: color || t("textStyle.defaultColor") } });
      button.setCssProps({ "--fscn-swatch": color || "var(--text-normal)" });
      button.textContent = "A";
      button.addEventListener("click", () => { this.color = color; this.colorInput.value = color; this.updatePreview(); });
      this.swatches.push({ button, color });
    }
    const custom = this.customEl = colorGroup.createDiv({ cls: "fscn-style-custom" });
    const customRow = custom.createDiv({ cls: "fscn-style-custom-row" });
    customRow.createSpan({ text: t("textStyle.customColor") });
    const picker = customRow.createDiv({ cls: "fscn-color-picker" });
    this.colorInput = picker.createEl("input", { attr: { type: "text", placeholder: "#1971C2", spellcheck: "false", "aria-label": t("textStyle.customColor"), autocomplete: "off" } });
    this.colorInput.value = this.color;
    this.colorInput.addEventListener("input", () => { this.color = this.colorInput.value; this.updatePreview(); });
    this.colorInput.addEventListener("keydown", (event) => { if (event.key === "ArrowDown") { event.preventDefault(); this.openPalette(); } });
    this.toggleButton = picker.createEl("button", { cls: "fscn-color-toggle", attr: { type: "button", "aria-label": t("textStyle.paletteButton"), title: t("textStyle.paletteButton"), "aria-expanded": "false", "aria-controls": this.listId } });
    setIcon(this.toggleButton.createSpan({ attr: { "aria-hidden": "true" } }), "chevron-down");
    this.toggleButton.addEventListener("click", () => (this.panel.hidden ? this.openPalette() : this.closePalette()));
    this.renderColorPanel(custom);
    const sizeGroup = root.createEl("fieldset", { cls: "fscn-style-field" });
    sizeGroup.createEl("legend", { text: t("textStyle.size") });
    const sizes = sizeGroup.createDiv({ cls: "fscn-text-sizes" });
    this.sizeButtons = [];
    for (const size of ["", ...TEXT_SIZES]) {
      const button = sizes.createEl("button", { text: size ? `${size}` : t("textStyle.defaultSize"), attr: { type: "button" } });
      button.addEventListener("click", () => { this.size = String(size); this.updatePreview(); });
      this.sizeButtons.push({ button, size: String(size) });
    }
    const preview = root.createDiv({ cls: "fscn-text-preview" });
    preview.createDiv({ text: t("textStyle.preview"), cls: "fscn-form-hint" });
    this.preview = preview.createDiv({ cls: "fscn-text-preview-content", text: this.context.text });
    this.errorEl = root.createDiv({ cls: "fscn-text-error", attr: { role: "alert" } });
    const actions = root.createDiv({ cls: "fscn-text-actions" });
    const reset = actions.createEl("button", { text: t("textStyle.reset"), attr: { type: "button" } });
    reset.addEventListener("click", () => { this.color = ""; this.size = ""; this.colorInput.value = ""; this.closePalette(); this.updatePreview(); });
    actions.createEl("button", { text: t("common.cancel"), attr: { type: "button" } }).addEventListener("click", () => this.close());
    this.applyButton = actions.createEl("button", { text: t("textStyle.apply"), cls: "mod-cta", attr: { type: "button" } });
    this.applyButton.addEventListener("click", () => this.apply());
    this.updatePreview();
    const input = this.focusField === "size"
      ? (this.sizeButtons.find((entry) => entry.size === this.size.trim()) || this.sizeButtons[0]).button
      : this.colorInput;
    input.focus();
    // Obsidian focuses its first modal control after onOpen returns.
    this.focusFrame = root.ownerDocument.defaultView.requestAnimationFrame(() => {
      this.focusFrame = 0;
      if (root.isConnected) input.focus();
    });
  }
  renderColorPanel(parent) {
    const panel = this.panel = parent.createDiv({ cls: "fscn-color-panel" });
    panel.hidden = true;
    this.searchInput = panel.createEl("input", { cls: "fscn-color-search", attr: { type: "search", placeholder: t("textStyle.paletteSearch"), "aria-label": t("textStyle.paletteSearch"), autocomplete: "off", spellcheck: "false" } });
    this.searchInput.addEventListener("input", () => this.filterPalette());
    this.searchInput.addEventListener("keydown", (event) => this.onPaletteKeydown(event));
    panel.createSpan({ cls: "fscn-sr-only", text: t("textStyle.paletteLabel"), attr: { id: `${this.listId}-label` } });
    const list = this.paletteList = panel.createDiv({ cls: "fscn-color-list", attr: { role: "listbox", id: this.listId, "aria-labelledby": `${this.listId}-label` } });
    const locale = getCurrentLocale();
    this.colorOptions = [];
    let index = 0;
    for (const category of COMMON_COLOR_CATEGORIES) {
      const colors = COMMON_COLORS.filter((color) => color.category === category);
      if (!colors.length) continue;
      const label = t(`colorCategory.${category}`);
      const titleId = `${this.listId}-group-${category}`;
      const group = list.createDiv({ cls: "fscn-color-group", attr: { role: "group", "aria-labelledby": titleId } });
      group.createDiv({ cls: "fscn-color-group-title", text: label, attr: { id: titleId } });
      const options = group.createDiv({ cls: "fscn-color-options" });
      for (const color of colors) {
        const option = options.createEl("button", { cls: "fscn-color-option", attr: { type: "button", role: "option", id: `${this.listId}-option-${index++}`, "aria-selected": "false", "data-color": color.hex, tabindex: "-1", title: `${color.name} · ${color.enName} · ${color.hex}` } });
        const swatch = option.createSpan({ cls: "fscn-color-option-swatch", attr: { "aria-hidden": "true" } });
        swatch.setCssProps({ "--fscn-swatch": color.hex });
        option.createSpan({ cls: "fscn-color-option-name", text: locale === "zh-CN" ? color.name : color.enName });
        option.createSpan({ cls: "fscn-color-option-hex", text: color.hex });
        option.addEventListener("click", () => this.chooseColor(color.hex));
        this.colorOptions.push({ option, group, color, search: `${color.name} ${color.enName} ${color.hex}`.toLowerCase() });
      }
    }
    this.emptyEl = panel.createDiv({ cls: "fscn-color-empty", text: t("textStyle.paletteEmpty") });
    this.emptyEl.hidden = true;
  }
  openPalette() {
    if (!this.panel.hidden) return;
    this.panel.hidden = false;
    this.toggleButton.setAttribute("aria-expanded", "true");
    this.searchInput.value = "";
    this.filterPalette();
    this.outsideHandler = (event) => { if (!this.customEl.contains(event.target)) this.closePalette(); };
    this.contentEl.ownerDocument.addEventListener("pointerdown", this.outsideHandler, true);
    this.searchInput.focus();
  }
  closePalette(restoreFocus = false) {
    if (this.panel.hidden) return;
    this.panel.hidden = true;
    this.toggleButton.setAttribute("aria-expanded", "false");
    if (this.outsideHandler) {
      this.contentEl.ownerDocument.removeEventListener("pointerdown", this.outsideHandler, true);
      this.outsideHandler = null;
    }
    this.setActiveOption(null);
    if (restoreFocus) this.colorInput.focus();
  }
  filterPalette() {
    const query = this.searchInput.value.trim().toLowerCase();
    const groups = new Map();
    let visible = 0;
    for (const entry of this.colorOptions) {
      const matches = !query || entry.search.includes(query);
      entry.option.hidden = !matches;
      if (matches) visible++;
      groups.set(entry.group, (groups.get(entry.group) || false) || matches);
    }
    for (const [group, hasVisible] of groups) group.hidden = !hasVisible;
    this.emptyEl.hidden = visible > 0;
    this.setActiveOption(null);
  }
  setActiveOption(entry) {
    if (this.activeEntry) this.activeEntry.option.classList.remove("is-active");
    this.activeEntry = entry || null;
    if (!entry) { this.searchInput.removeAttribute("aria-activedescendant"); return; }
    entry.option.classList.add("is-active");
    this.searchInput.setAttribute("aria-activedescendant", entry.option.id);
    if (typeof entry.option.scrollIntoView === "function") entry.option.scrollIntoView({ block: "nearest" });
  }
  onPaletteKeydown(event) {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); this.closePalette(true); return; }
    if (event.key === "Tab") { this.closePalette(); return; }
    const visible = this.colorOptions.filter((entry) => !entry.option.hidden);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!visible.length) return;
      const current = visible.indexOf(this.activeEntry);
      const next = event.key === "ArrowDown" ? (current + 1) % visible.length : (current <= 0 ? visible.length - 1 : current - 1);
      this.setActiveOption(visible[next]);
    } else if (event.key === "Enter" && this.activeEntry) {
      event.preventDefault();
      this.chooseColor(this.activeEntry.color.hex);
    }
  }
  chooseColor(hex) {
    this.color = hex.toLowerCase();
    this.colorInput.value = this.color;
    this.closePalette();
    this.updatePreview();
    this.colorInput.focus();
  }
  updatePreview() {
    try {
      const values = validateTextStyle(this.color, this.size);
      this.preview.setCssProps({ "--fscn-text-color": values.color || "var(--text-normal)", "--fscn-text-size": values.size ? `${values.size}px` : "var(--font-text-size)" });
      this.errorEl.textContent = "";
      this.applyButton.disabled = false;
    } catch (error) { this.errorEl.textContent = error.message; this.applyButton.disabled = true; }
    for (const { button, color } of this.swatches) button.setAttribute("aria-pressed", String(color === this.color.trim().toLowerCase()));
    for (const { button, size } of this.sizeButtons) button.setAttribute("aria-pressed", String(size === this.size.trim()));
    const chosen = this.color.trim().toLowerCase();
    for (const entry of this.colorOptions) {
      const selected = entry.color.hex.toLowerCase() === chosen;
      entry.option.setAttribute("aria-selected", String(selected));
      entry.option.classList.toggle("is-selected", selected);
    }
  }
  apply() {
    try {
      const output = styledText(this.context.text, this.color, this.size);
      // A stale note must be rejected even if the chosen values are unchanged.
      if (!this.target.check()) return false;
      if (output !== this.context.selection && !this.target.insert(output, false, true)) return false;
      this.close();
      this.context.editor.focus();
      return true;
    } catch (error) { new Notice(error.message, 4000); return false; }
  }
  onClose() {
    if (this.focusFrame) this.contentEl.ownerDocument.defaultView.cancelAnimationFrame(this.focusFrame);
    if (this.outsideHandler) {
      this.contentEl.ownerDocument.removeEventListener("pointerdown", this.outsideHandler, true);
      this.outsideHandler = null;
    }
    this.contentEl.empty(); this.plugin.modals?.delete(this);
  }
}

export class SelectionTextStyle {
  constructor(plugin, Target) { this.plugin = plugin; this.Target = Target; this.documents = new Map(); }
  load() {
    const { plugin } = this, workspace = plugin.app.workspace;
    this.command = plugin.addCommand({
      id: "style-selected-text", name: t("textStyle.title"), icon: "palette",
      editorCheckCallback: (checking, editor, info) => {
        if (!editor.getSelection()) return false;
        if (!checking) this.open(editor, info.file);
        return true;
      },
    });
    plugin.registerEvent(workspace.on("editor-menu", (menu, editor, info) => {
      if (editor.getSelection()) menu.addItem((item) => item.setTitle(t("textStyle.title")).setIcon("palette").onClick(() => this.open(editor, info.file)));
    }));
    workspace.onLayoutReady(() => {
      if (this.disposed) return;
      this.watch(workspace.containerEl.ownerDocument);
      workspace.iterateAllLeaves((leaf) => this.watch(leaf.view.containerEl.ownerDocument));
    });
    plugin.registerEvent(workspace.on("window-open", (_workspaceWindow, win) => this.watch(win.document)));
    plugin.registerEvent(workspace.on("window-close", (_workspaceWindow, win) => this.unwatch(win.document)));
    for (const event of ["active-leaf-change", "editor-change"]) plugin.registerEvent(workspace.on(event, () => this.hide()));
    plugin.register(() => { this.disposed = true; for (const doc of this.documents.keys()) this.unwatch(doc); });
  }
  refresh() {
    this.command.name = `${this.plugin.manifest.name}: ${t("textStyle.title")}`;
    this.hide();
  }
  open(editor, file, focus = "color", context) {
    this.hide();
    try {
      context = context || textStyleContext(editor, file);
      const modal = new TextStyleModal(this.plugin, this.Target, context, focus);
      this.plugin.modals?.add(modal);
      modal.open();
      return modal;
    } catch (error) { new Notice(error.message, 4500); }
  }
  hide() {
    for (const [doc, state] of this.documents) {
      state.toolbar?.remove(); state.toolbar = null;
      if (state.frame) doc.defaultView.cancelAnimationFrame(state.frame);
      state.frame = 0;
    }
  }
  unwatch(doc) {
    const state = this.documents.get(doc);
    if (!state) return;
    state.toolbar?.remove();
    if (state.frame) doc.defaultView.cancelAnimationFrame(state.frame);
    for (const [target, name, callback, options] of state.listeners) target.removeEventListener(name, callback, options);
    this.documents.delete(doc);
  }
  watch(doc) {
    if (this.disposed || this.documents.has(doc)) return;
    const state = { listeners: [], frame: 0, toolbar: null };
    this.documents.set(doc, state);
    const listen = (name, callback, options, target = doc) => { target.addEventListener(name, callback, options); state.listeners.push([target, name, callback, options]); };
    const schedule = (event) => {
      if (state.toolbar?.contains(event.target) || (event.type === "pointerup" && event.button !== 0)) return;
      if (state.frame) doc.defaultView.cancelAnimationFrame(state.frame);
      state.frame = doc.defaultView.requestAnimationFrame(() => { state.frame = 0; this.show(doc, event); });
    };
    listen("pointerup", schedule);
    listen("keyup", (event) => { if (["Shift", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "a"].includes(event.key)) schedule(event); });
    listen("pointerdown", (event) => { if (!state.toolbar?.contains(event.target)) this.hide(); });
    listen("keydown", (event) => {
      if (event.key === "Escape") {
        const focused = state.toolbar?.contains(doc.activeElement);
        if (state.toolbar) { event.preventDefault(); event.stopPropagation(); }
        this.hide(); if (focused) this.plugin.app.workspace.activeEditor?.editor?.focus();
      }
      else if (event.key === "Tab" && !event.shiftKey && state.toolbar && !state.toolbar.contains(event.target)) { event.preventDefault(); event.stopPropagation(); state.toolbar.querySelector("button").focus(); }
      else if (!state.toolbar?.contains(event.target)) this.hide();
    }, true);
    listen("scroll", () => this.hide(), true);
    listen("resize", () => this.hide(), false, doc.defaultView);
    listen("focusin", (event) => { if (!state.toolbar?.contains(event.target) && !event.target.closest?.(".markdown-source-view")) this.hide(); });
  }
  show(doc, event) {
    this.hide();
    if (!this.plugin.settings.selectionToolbar) return;
    const view = this.plugin.app.workspace.getActiveViewOfType(MarkdownView);
    if (!view || view.getMode() !== "source" || view.containerEl.ownerDocument !== doc || !view.containerEl.contains(event.target) || !event.target.closest?.(".markdown-source-view")) return;
    let context;
    try { context = textStyleContext(view.editor, view.file); } catch { return; }
    const selection = doc.defaultView.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed || !view.containerEl.contains(selection.anchorNode)) return;
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    if (!rect.width && !rect.height) return;
    const toolbar = doc.body.createDiv({ cls: "fscn-selection-toolbar", attr: { role: "toolbar", "aria-label": t("textStyle.title") } });
    this.documents.get(doc).toolbar = toolbar;
    for (const [field, icon] of [["color", "palette"], ["size", "type"]]) {
      const button = toolbar.createEl("button", { attr: { type: "button", "aria-label": t(`textStyle.${field}`), title: t(`textStyle.${field}`) } });
      setIcon(button.createSpan({ attr: { "aria-hidden": "true" } }), icon);
      button.createSpan({ text: t(`textStyle.${field}`) });
      button.addEventListener("pointerdown", (evt) => evt.preventDefault());
      button.addEventListener("click", () => this.open(view.editor, view.file, field, context));
    }
    const buttons = [...toolbar.querySelectorAll("button")];
    toolbar.addEventListener("keydown", (evt) => {
      if (!["ArrowLeft", "ArrowRight"].includes(evt.key)) return;
      evt.preventDefault();
      buttons[(buttons.indexOf(doc.activeElement) + (evt.key === "ArrowRight" ? 1 : buttons.length - 1)) % buttons.length].focus();
    });
    const bounds = toolbar.getBoundingClientRect(), win = doc.defaultView;
    toolbar.setCssProps({ "--fscn-toolbar-left": `${Math.max(8, Math.min(rect.left, win.innerWidth - bounds.width - 8))}px`, "--fscn-toolbar-top": `${Math.max(8, Math.min(rect.top > bounds.height + 12 ? rect.top - bounds.height - 8 : rect.bottom + 8, win.innerHeight - bounds.height - 8))}px` });
  }
}
