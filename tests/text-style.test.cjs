const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");
const source = readFileSync(path.join(__dirname, "../main.js"), "utf8");

class Editor {
  constructor(value, start = 0, end = value.length) { this.value = value; this.from = this.position(start); this.to = this.position(end); this.changes = []; }
  position(offset) { const lines = this.value.slice(0, offset).split("\n"); return { line: lines.length - 1, ch: lines.at(-1).length }; }
  offset(pos) { return this.value.split("\n").slice(0, pos.line).reduce((sum, line) => sum + line.length + 1, 0) + pos.ch; }
  getValue() { return this.value; }
  getLine(line) { return this.value.split("\n")[line]; }
  getCursor(which) { return which === "from" ? this.from : this.to; }
  getSelection() { return this.getRange(this.from, this.to); }
  listSelections() { return [{ anchor: this.from, head: this.to }]; }
  getRange(from, to) { return this.value.slice(this.offset(from), this.offset(to)); }
  replaceRange(text, from, to = from) { this.changes.push(this.value); this.value = this.value.slice(0, this.offset(from)) + text + this.value.slice(this.offset(to)); }
  setCursor(pos) { this.from = pos; this.to = pos; }
  focus() { this.focused = true; }
}

async function setup(language = "zh-CN") {
  const { Window } = await import("happy-dom");
  const window = new Window(), doc = window.document;
  const proto = window.HTMLElement.prototype;
  proto.addClass = function (...names) { this.classList.add(...names); };
  proto.empty = function () { this.replaceChildren(); };
  proto.setCssProps = function (values) { for (const [key, value] of Object.entries(values)) this.style.setProperty(key, value); };
  proto.createEl = function (tag, options = {}) {
    const el = doc.createElement(tag);
    if (options.cls) el.className = options.cls;
    if (options.text) el.textContent = options.text;
    for (const [key, value] of Object.entries(options.attr || {})) el.setAttribute(key, value);
    this.appendChild(el); return el;
  };
  proto.createDiv = function (options) { return this.createEl("div", options); };
  proto.createSpan = function (options) { return this.createEl("span", options); };
  const notices = [], events = new Map(), cleanups = [], commands = [];
  class Modal {
    constructor(app) { this.app = app; this.modalEl = doc.createElement("div"); this.contentEl = this.modalEl.createDiv(); }
    open() { doc.body.appendChild(this.modalEl); this.onOpen(); }
    close() { this.closed = true; this.onClose(); this.modalEl.remove(); }
  }
  const module = { exports: {} };
  const obsidian = { Plugin: class {}, Modal, FuzzySuggestModal: class {}, EditorSuggest: class {}, PluginSettingTab: class {}, MarkdownView: class {}, Notice: class { constructor(message) { notices.push(message); } }, getLanguage: () => "zh-CN", setIcon: (el, name) => el.setAttribute("data-icon", name) };
  const badging = { WidgetType: class {}, Decoration: {}, ViewPlugin: {}, syntaxTree: () => ({ resolveInner: () => null }) };
  vm.runInNewContext(source + "\nmodule.exports.testing = { textStyleContext, styledText, TextStyleModal, SelectionTextStyle, SlashInsertionTarget, configureI18n, COMMON_COLORS, COMMON_COLOR_CATEGORIES };", { module, require: (id) => id === "obsidian" ? obsidian : badging, console });
  const api = module.exports.testing, file = { path: "test.md" };
  const view = { file, containerEl: doc.body.createDiv({ cls: "markdown-source-view" }), getMode: () => "source" };
  const workspace = { containerEl: doc.body, getActiveFile: () => file, getActiveViewOfType: () => view, on: (name, fn) => { events.set(name, fn); return fn; }, onLayoutReady: (fn) => fn(), iterateAllLeaves: (fn) => fn({ view }) };
  const plugin = { app: { workspace }, manifest: { name: "SlashPlus" }, settings: { language, selectionToolbar: true }, modals: new Set(), addCommand: (cmd) => { commands.push(cmd); return cmd; }, registerEvent() {}, register: (fn) => cleanups.push(fn) };
  api.configureI18n(plugin.settings);
  const controller = new api.SelectionTextStyle(plugin, api.SlashInsertionTarget);
  const select = (editor) => {
    view.editor = editor; workspace.activeEditor = { editor, file };
    view.containerEl.textContent = editor.getSelection();
    const range = doc.createRange(); range.selectNodeContents(view.containerEl);
    range.getBoundingClientRect = () => ({ left: 40, top: 100, bottom: 120, width: 100, height: 20 });
    // Happy DOM clones ranges; use a deterministic layout stand-in for this unit test.
    window.getSelection = () => ({ rangeCount: 1, isCollapsed: false, anchorNode: view.containerEl.firstChild, getRangeAt: () => range });
  };
  return { api, doc, window, file, plugin, view, workspace, controller, commands, events, notices, select, close: async () => { cleanups.forEach((fn) => fn()); await window.happyDOM.close(); } };
}

test("color and size apply once to the exact selection and remain compatible without plugin rendering", async () => {
  const h = await setup();
  try {
    const editor = new Editor("前文 选中的文字 后文", 3, 8);
    const modal = h.controller.open(editor, h.file);
    modal.color = "#1971C2"; modal.size = "24";
    assert.equal(editor.changes.length, 0, "Opening and previewing do not edit the note");
    assert.equal(modal.apply(), true);
    assert.equal(editor.value, '前文 <span data-slash-plus="text" style="color: #1971c2; font-size: 24px">选中的文字</span> 后文');
    assert.equal(editor.changes.length, 1, "One replacement permits a single editor undo");
    assert.ok(editor.focused); assert.equal(h.plugin.modals.size, 0);
    const span = h.doc.createElement("span"); span.setAttribute("style", "color: #1971c2; font-size: 24px");
    assert.equal(span.style.fontSize, "24px"); assert.equal(span.style.color, "#1971c2");
  } finally { await h.close(); }
});

test("reapplying updates owned spans, preserves the other setting, and reset restores literal text", async () => {
  const h = await setup();
  try {
    const original = "中文 & %%CURSOR%%";
    const html = h.api.styledText(original, "#1971c2", "24");
    for (const contentsOnly of [false, true]) {
      const start = contentsOnly ? html.indexOf(">") + 1 : 0;
      const end = contentsOnly ? html.lastIndexOf("</span>") : html.length;
      const editor = new Editor(html, start, end);
      const modal = h.controller.open(editor, h.file);
      assert.equal(modal.color, "#1971c2"); assert.equal(modal.size, "24");
      modal.color = "#e03131"; modal.apply();
      assert.equal((editor.value.match(/<span/g) || []).length, 1);
      assert.match(editor.value, /color: #e03131; font-size: 24px/);
      editor.from = { line: 0, ch: 0 }; editor.to = { line: 0, ch: editor.value.length };
      const reset = h.controller.open(editor, h.file); reset.color = ""; reset.size = ""; reset.apply();
      assert.equal(editor.value, original);
    }
  } finally { await h.close(); }
});

test("validation, cancellation and stale editors cannot modify notes", async () => {
  const h = await setup();
  try {
    for (const [color, size] of [["red", "16"], ["#fff;display:none", ""], ["", "7"], ["", "73"], ["", "16.5"], ["", "1e1"]]) assert.throws(() => h.api.styledText("text", color, size));
    const editor = new Editor("原文"), cancelled = h.controller.open(editor, h.file);
    cancelled.color = "#1971c2"; cancelled.close(); assert.equal(editor.value, "原文");
    const stale = h.controller.open(editor, h.file); stale.size = "24"; editor.value = "用户的新内容";
    assert.equal(stale.apply(), false); assert.equal(editor.value, "用户的新内容");
    editor.value = "原文";
    const otherFile = h.controller.open(editor, h.file); otherFile.size = "24";
    h.workspace.getActiveFile = () => ({ path: "other.md" });
    assert.equal(otherFile.apply(), false); assert.equal(editor.value, "原文");
  } finally { await h.close(); }
});

test("unsafe Markdown contexts, partial owned spans and multiple selections are left intact", async () => {
  const h = await setup();
  try {
    for (const [value, start, end] of [["**bold**"], ["a\nb"], ["```js\nword\n```", 6, 10], ["---\ntitle: word\n---", 11, 15], ["`word`", 1, 5], ["[word](url)", 1, 5], ["[link](url)", 7, 10], ['<span style="color:red">word</span>', 6, 11]]) {
      const editor = new Editor(value, start, end);
      assert.throws(() => h.api.textStyleContext(editor, h.file), value);
      assert.equal(editor.value, value);
    }
    const owned = h.api.styledText("hello world", "#1971c2", "");
    assert.throws(() => h.api.textStyleContext(new Editor(owned, owned.indexOf(">") + 1, owned.indexOf(">") + 6), h.file));
    const multiple = new Editor("hello"); multiple.listSelections = () => [{}, {}];
    assert.throws(() => h.api.textStyleContext(multiple, h.file));
    for (const value of ["``word``", "$word$", "$$\nword\n$$", "> ```\n> word\n> ```", "- ```\n  word\n  ```"]) {
      const at = value.indexOf("word");
      assert.throws(() => h.api.textStyleContext(new Editor(value, at, at + 4), h.file), value);
    }
    assert.equal(h.api.styledText('<script>&', "#1971c2", ""), '<span data-slash-plus="text" style="color: #1971c2">&lt;script&gt;&amp;</span>');
  } finally { await h.close(); }
});

test("the floating toolbar preserves selection, supports keyboard entry and opens the chosen field", async () => {
  const h = await setup();
  try {
    h.controller.load();
    const editor = new Editor("文字"); h.select(editor);
    h.controller.show(h.doc, { target: h.view.containerEl });
    const toolbar = h.doc.querySelector('[role="toolbar"]'); assert.ok(toolbar);
    assert.equal(toolbar.textContent, "文字颜色字号");
    let editorReceivedTab = false;
    h.view.containerEl.addEventListener("keydown", (event) => { if (event.key === "Tab") editorReceivedTab = true; });
    h.view.containerEl.dispatchEvent(new h.window.KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    assert.equal(editorReceivedTab, false, "Intercept Tab before CodeMirror can indent the note");
    assert.equal(h.doc.activeElement, toolbar.querySelector("button"));
    h.doc.activeElement.dispatchEvent(new h.window.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    const size = toolbar.querySelectorAll("button")[1]; assert.equal(h.doc.activeElement, size);
    const down = new h.window.PointerEvent("pointerdown", { bubbles: true, cancelable: true }); size.dispatchEvent(down);
    assert.ok(down.defaultPrevented); size.click();
    assert.equal(editor.getSelection(), "文字");
    const modal = [...h.plugin.modals][0]; assert.equal(h.doc.activeElement, modal.sizeButtons[0].button);
    modal.swatches[0].button.focus(); // Obsidian's Modal.open default focus.
    await new Promise((resolve) => h.window.requestAnimationFrame(resolve));
    assert.equal(h.doc.activeElement, modal.sizeButtons[0].button);
    assert.equal(h.doc.querySelector('[role="toolbar"]'), null);
    assert.equal(editor.changes.length, 0);
    modal.close();
  } finally { await h.close(); }
});

test("toolbars dismiss and clean up on escape, scroll, editor changes, disabled settings and window close", async () => {
  const h = await setup();
  try {
    h.controller.load(); h.select(new Editor("文字"));
    const show = () => h.controller.show(h.doc, { target: h.view.containerEl });
    const gone = () => assert.equal(h.doc.querySelector('[role="toolbar"]'), null);
    for (const dismiss of [() => h.doc.dispatchEvent(new h.window.KeyboardEvent("keydown", { key: "Escape" })), () => h.doc.dispatchEvent(new h.window.Event("scroll")), () => h.events.get("editor-change")(), () => h.window.dispatchEvent(new h.window.Event("resize"))]) { show(); dismiss(); gone(); }
    h.plugin.settings.selectionToolbar = false; show(); gone();
    assert.equal(h.commands[0].editorCheckCallback(true, h.view.editor, h.view), true, "Command still available with toolbar disabled");
    h.plugin.settings.selectionToolbar = true; show(); h.events.get("window-close")(null, h.window); gone();
    assert.equal(h.controller.documents.size, 0);
  } finally { await h.close(); }
});

test("selection events show the toolbar asynchronously and escape cancels pending display", async () => {
  const h = await setup();
  try {
    h.controller.load(); h.select(new Editor("文字"));
    h.view.containerEl.dispatchEvent(new h.window.PointerEvent("pointerup", { button: 0, bubbles: true }));
    await new Promise((resolve) => h.window.requestAnimationFrame(resolve));
    assert.ok(h.doc.querySelector('[role="toolbar"]'));
    h.view.containerEl.dispatchEvent(new h.window.PointerEvent("pointerup", { button: 0, bubbles: true }));
    h.doc.dispatchEvent(new h.window.KeyboardEvent("keydown", { key: "Escape" }));
    await new Promise((resolve) => h.window.requestAnimationFrame(resolve));
    assert.equal(h.doc.querySelector('[role="toolbar"]'), null);
  } finally { await h.close(); }
});

test("both locales render labels, color state, preview and inline validation without changing content", async () => {
  for (const language of ["zh-CN", "en"]) {
    const h = await setup(language);
    try {
      const editor = new Editor("文字"), modal = h.controller.open(editor, h.file);
      assert.equal(modal.contentEl.querySelector("h2").textContent, language === "en" ? "Text color and size" : "文字颜色与字号");
      assert.equal(modal.swatches.length, 13, "Default color plus the twelve color-wheel hues");
      assert.deepEqual(Array.from(modal.swatches, (entry) => entry.color), ["", "#e03131", "#e8590c", "#d97706", "#c78700", "#c9a600", "#73a117", "#2e9e41", "#108893", "#196ec2", "#4954ca", "#7f47e1", "#bd1fa2"]);
      assert.deepEqual(Array.from(modal.sizeButtons, (entry) => [entry.size, entry.button.textContent]), [["", language === "en" ? "Default" : "默认"], ...["12", "14", "16", "18", "20", "24", "28", "32", "36", "40", "46", "52", "58", "64", "70"].map((size) => [size, size])]);
      assert.equal(modal.contentEl.querySelector('input[type="number"]'), null, "Custom size input is gone");
      modal.swatches[2].button.click(); assert.equal(modal.swatches[2].button.getAttribute("aria-pressed"), "true");
      assert.equal(modal.preview.textContent, "文字");
      const size20 = modal.sizeButtons.find((entry) => entry.size === "20"); size20.button.click();
      assert.equal(size20.button.getAttribute("aria-pressed"), "true");
      assert.equal(modal.sizeButtons[0].button.getAttribute("aria-pressed"), "false");
      assert.equal(modal.applyButton.disabled, false);
      assert.equal(modal.preview.style.getPropertyValue("--fscn-text-size"), "20px");
      modal.sizeButtons[0].button.click();
      assert.equal(modal.preview.style.getPropertyValue("--fscn-text-size"), "var(--font-text-size)");
      assert.equal(editor.value, "文字");
    } finally { await h.close(); }
  }
});

test("the custom color dropdown indexes all 210 common colors and picks by click, search or keyboard", async () => {
  const h = await setup("zh-CN");
  try {
    assert.equal(h.api.COMMON_COLORS.length, 210);
    assert.equal(new Set(h.api.COMMON_COLORS.map((color) => color.hex)).size, 210, "Every color has a unique HEX value");
    for (const color of h.api.COMMON_COLORS) {
      assert.match(color.hex, /^#[0-9A-F]{6}$/);
      assert.ok(color.name && color.enName && h.api.COMMON_COLOR_CATEGORIES.includes(color.category), JSON.stringify(color));
    }
    assert.deepEqual(Array.from(new Set(h.api.COMMON_COLORS.map((color) => color.category))), Array.from(h.api.COMMON_COLOR_CATEGORIES));
    const anchor = h.api.COMMON_COLORS.find((color) => color.name === "护眼绿");
    assert.equal(anchor.enName, "Eye Protection Green"); assert.equal(anchor.hex, "#C7EDCC");

    const editor = new Editor("文字"), modal = h.controller.open(editor, h.file);
    assert.equal(modal.panel.hidden, true);
    assert.equal(modal.toggleButton.getAttribute("aria-expanded"), "false");
    assert.equal(modal.toggleButton.getAttribute("aria-controls"), modal.listId);
    assert.equal(modal.paletteList.getAttribute("role"), "listbox");
    assert.equal(modal.colorOptions.length, 210, "All 210 colors are rendered in the dropdown");
    assert.equal(new Set(modal.colorOptions.map((entry) => entry.group)).size, 13);
    assert.deepEqual(Array.from(modal.paletteList.querySelectorAll(".fscn-color-group-title"), (el) => el.textContent), ["基础色", "红色系", "橙色系", "黄色系", "绿色系", "蓝色系", "紫色系", "粉色系", "灰阶", "白色系", "护眼色", "特殊色", "网页安全色"]);
    const green = modal.colorOptions.find((entry) => entry.color.hex === "#C7EDCC");
    assert.equal(green.option.querySelector(".fscn-color-option-name").textContent, "护眼绿");
    assert.equal(green.option.querySelector(".fscn-color-option-hex").textContent, "#C7EDCC");
    assert.equal(green.option.getAttribute("title"), "护眼绿 · Eye Protection Green · #C7EDCC");
    assert.equal(editor.value, "文字");

    modal.toggleButton.click();
    assert.equal(modal.panel.hidden, false);
    assert.equal(modal.toggleButton.getAttribute("aria-expanded"), "true");
    assert.equal(h.doc.activeElement, modal.searchInput);
    const visible = () => modal.colorOptions.filter((entry) => !entry.option.hidden);
    const search = (value) => { modal.searchInput.value = value; modal.searchInput.dispatchEvent(new h.window.Event("input")); };
    search("护眼");
    assert.equal(visible().length, 8);
    assert.equal(new Set(visible().map((entry) => entry.group)).size, 1);
    assert.equal(modal.paletteList.querySelectorAll(".fscn-color-group:not([hidden])").length, 1);
    search("#CC3366");
    assert.deepEqual(Array.from(visible(), (entry) => entry.color.name), ["网页安全莓红"], "HEX search is case-insensitive");
    search("apricot");
    assert.equal(visible().length, 2, "English names are searchable too");
    search("zzzz");
    assert.equal(visible().length, 0);
    assert.equal(modal.emptyEl.hidden, false);
    search("护眼绿");
    const down = new h.window.KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true });
    modal.searchInput.dispatchEvent(down);
    assert.ok(down.defaultPrevented);
    assert.equal(modal.activeEntry.color.hex, "#C7EDCC");
    assert.equal(modal.activeEntry.option.classList.contains("is-active"), true);
    assert.equal(modal.searchInput.getAttribute("aria-activedescendant"), modal.activeEntry.option.id);
    modal.searchInput.dispatchEvent(new h.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    assert.equal(modal.color, "#c7edcc");
    assert.equal(modal.colorInput.value, "#c7edcc");
    assert.equal(modal.panel.hidden, true);
    assert.equal(modal.activeEntry, null);
    assert.equal(modal.preview.style.getPropertyValue("--fscn-text-color"), "#c7edcc");
    assert.equal(modal.applyButton.disabled, false);
    assert.equal(green.option.getAttribute("aria-selected"), "true");
    assert.equal(h.doc.activeElement, modal.colorInput);

    modal.toggleButton.click();
    const berry = modal.colorOptions.find((entry) => entry.color.hex === "#CC3366");
    berry.option.click();
    assert.equal(modal.colorInput.value, "#cc3366");
    assert.equal(berry.option.getAttribute("aria-selected"), "true");
    assert.equal(green.option.getAttribute("aria-selected"), "false");
    assert.equal(modal.panel.hidden, true);
    assert.equal(editor.value, "文字");

    modal.toggleButton.click();
    const escape = new h.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    modal.searchInput.dispatchEvent(escape);
    assert.equal(escape.defaultPrevented, true);
    assert.equal(modal.panel.hidden, true);
    assert.equal(modal.closed, undefined, "Escape closes only the dropdown, not the modal");
    assert.equal(h.doc.activeElement, modal.colorInput);

    modal.toggleButton.click();
    modal.contentEl.querySelector("h2").dispatchEvent(new h.window.PointerEvent("pointerdown", { bubbles: true }));
    assert.equal(modal.panel.hidden, true);

    modal.close();
  } finally { await h.close(); }
});

test("the common color dropdown follows the interface language", async () => {
  for (const [language, buttonLabel, groupLabel, colorName] of [["en", "Show common colors (210)", "Eye protection", "Eye Protection Green"], ["zh-CN", "展开常用颜色（210 种）", "护眼色", "护眼绿"]]) {
    const h = await setup(language);
    try {
      const modal = h.controller.open(new Editor("文字"), h.file);
      assert.equal(modal.toggleButton.getAttribute("aria-label"), buttonLabel);
      const green = modal.colorOptions.find((entry) => entry.color.hex === "#C7EDCC");
      const title = green.group.querySelector(".fscn-color-group-title");
      assert.equal(title.textContent, groupLabel);
      assert.equal(green.group.getAttribute("aria-labelledby"), title.id, "Groups are labelled without aria-label tooltips");
      assert.equal(green.group.getAttribute("aria-label"), null);
      assert.equal(modal.paletteList.getAttribute("aria-labelledby"), `${modal.listId}-label`);
      assert.equal(green.option.querySelector(".fscn-color-option-name").textContent, colorName);
      modal.toggleButton.click();
      modal.searchInput.value = "护眼绿"; modal.searchInput.dispatchEvent(new h.window.Event("input"));
      assert.equal(modal.colorOptions.filter((entry) => !entry.option.hidden).length, 1, "Chinese names stay searchable in English mode");
      modal.searchInput.value = "xyzxyz"; modal.searchInput.dispatchEvent(new h.window.Event("input"));
      assert.equal(modal.emptyEl.textContent, language === "en" ? "No matching colors" : "没有匹配的颜色");
      modal.close();
    } finally { await h.close(); }
  }
});
