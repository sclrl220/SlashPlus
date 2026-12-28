const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");
const yaml = require("yaml");
const moment = require("moment");

const source = readFileSync(path.join(__dirname, "../main.js"), "utf8");

class Editor {
  constructor(value) { this.value = value; this.cursor = { line: 0, ch: 0 }; }
  getValue() { return this.value; }
  getLine(line) { return this.value.split("\n")[line] || ""; }
  offset(pos) { return this.value.split("\n").slice(0, pos.line).reduce((n, line) => n + line.length + 1, 0) + pos.ch; }
  getRange(start, end) { return this.value.slice(this.offset(start), this.offset(end)); }
  replaceRange(text, start, end = start) {
    this.value = this.value.slice(0, this.offset(start)) + text + this.value.slice(this.offset(end));
  }
  setCursor(pos) { this.cursor = pos; }
  setSelection(from, to) { this.selected = { from, to }; }
  focus() { this.focused = true; }
}

function fileAt(filePath) {
  const name = filePath.split("/").pop();
  const dot = name.lastIndexOf(".");
  return { path: filePath, name, basename: name.slice(0, dot), extension: name.slice(dot + 1), parent: { path: filePath.includes("/") ? filePath.slice(0, filePath.lastIndexOf("/")) : "/" } };
}

function setup(options = {}) {
  const state = { notices: [], modals: [], created: [], opened: [], commands: [], events: [], serialized: [], types: [] };
  const sourceFile = fileAt(options.filePath || "Notes/计划.md");
  const files = new Map([sourceFile, ...(options.files || []).map(fileAt)].map((file) => [file.path, file]));
  const core = { bases: true, canvas: true, ...options.core };
  const commandHandlers = options.commands || {};
  const app = {
    activeFile: sourceFile,
    internalPlugins: { getPluginById: (id) => ({ enabled: core[id] || false, instance: { options: options.coreOptions?.[id] || {} } }) },
    plugins: { getPlugin: (id) => (options.plugins || []).includes(id) ? { loadData: async () => options.pluginData?.[id] || {} } : null },
    metadataCache: { getFileCache: (file) => options.metadata?.[file.path] || {} },
    metadataTypeManager: {
      getAllProperties: () => options.properties || {},
      getAssignedWidget: (key) => options.types?.[key.toLowerCase()] || null,
      setType: async (key, widget) => { state.types.push({ key, widget }); },
    },
    commands: {
      findCommand: (id) => commandHandlers[id] ? { id, name: options.commandNames?.[id] || id } : null,
      executeCommandById: (id, event) => { state.commands.push(id); state.events.push(event); return commandHandlers[id]?.(); },
      listCommands: () => Object.keys(commandHandlers).map((id) => ({ id, name: options.commandNames?.[id] || id })),
    },
    workspace: {
      getActiveFile: () => app.activeFile,
      getLeaf: (mode) => ({ openFile: async (file) => { state.opened.push({ file, mode }); if (options.openFailure) throw new Error("Cannot open"); } }),
    },
    vault: {
      getFiles: () => [...files.values()],
      cachedRead: async (file) => { options.onRead?.(file); return options.contents?.[file.path] || ""; },
      getAbstractFileByPath: (p) => files.get(p) || null,
      create: async (p, content) => {
        if (options.createFailure) throw new Error("Disk full");
        if (files.has(p)) throw new Error("File exists");
        const file = fileAt(p);
        files.set(p, file);
        state.created.push({ file, content });
        options.onCreate?.(file);
        return file;
      },
    },
    fileManager: { generateMarkdownLink: (file, sourcePath, subpath = "") => {
      state.linkSource = sourcePath;
      return options.markdownLinks ? `[${file.name}](${encodeURI(file.path)}${encodeURI(subpath)})` : `[[${file.path}${subpath}]]`;
    } },
  };
  class FakePlugin {
    constructor(app) { this.app = app; this.manifest = { id: "slash-plus", name: "SlashPlus" }; }
    register() {}
    registerEvent() {}
    registerMarkdownPostProcessor(processor) { (state.postProcessors ||= []).push(processor); }
    registerEditorSuggest(suggest) { (state.editorSuggests ||= []).push(suggest); state.registeredSuggest ||= suggest; }
    registerEditorExtension(extension) { (state.editorExtensions ||= []).push(extension); }
    addCommand(command) { command.id = `slash-plus:${command.id}`; command.name = `SlashPlus: ${command.name}`; (state.registeredCommands ||= []).push(command); return command; }
    addSettingTab(tab) { state.settingTab = tab; }
    async loadData() { return options.saved; }
    async saveData(settings) { state.saved = JSON.parse(JSON.stringify(settings)); }
  }
  class FakeSuggest { constructor(app) { this.app = app; } close() { this.context = null; } setInstructions(instructions) { this.instructions = instructions; } }
  class FakeModal {
    constructor(app) { this.app = app; this.modalEl = { addClass() {} }; }
    setPlaceholder(text) { this.placeholder = text; }
    setInstructions() {}
    open() { state.modals.push(this); }
    close() { this.closed = true; }
  }
  const module = { exports: {} };
  const obsidian = {
    Plugin: FakePlugin, EditorSuggest: FakeSuggest, FuzzySuggestModal: FakeModal, Modal: FakeModal,
    PluginSettingTab: class {
      constructor(app, plugin) { this.app = app; this.plugin = plugin; }
      async setControlValue(key, value) { this.plugin.settings[key] = value; await this.plugin.saveData(this.plugin.settings); }
      display() {}
      hide() {}
      update() { this.definitions = this.getSettingDefinitions(); }
    }, Setting: class {}, setIcon: options.setIcon || (() => {}), getIcon: options.getIcon || (() => null),
    Menu: class {
      constructor() { (state.menus ||= []).push(this); this.items = []; }
      addItem(callback) { const item = { setTitle(title) { this.title = title; return this; }, setIcon(icon) { this.icon = icon; return this; }, setChecked() { return this; }, onClick(fn) { this.click = fn; return this; } }; callback(item); this.items.push(item); return this; }
      onHide(fn) { this.hide = fn; return this; }
      showAtPosition(position) { this.position = position; return this; }
    },
    getLanguage: () => options.obsidianLanguage ?? "zh-CN",
    Notice: class { constructor(text) { state.notices.push(text); } },
    normalizePath: (p) => p.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "").replace(/\/+/g, "/"),
    requireApiVersion: (required) => {
      const actual = (options.version || "1.13.7").split(".").map(Number);
      const min = required.split(".").map(Number);
      for (let i = 0; i < 3; i++) if (actual[i] !== min[i]) return actual[i] > min[i];
      return true;
    },
    moment,
    prepareFuzzySearch: (query) => (text) => {
      let at = 0;
      for (const ch of text.toLowerCase()) if (ch === query[at]) at++;
      return at === query.length ? { score: -text.length, matches: [] } : null;
    },
    parseYaml: (value) => yaml.parse(value),
    stringifyYaml: (value) => { state.serialized.push(value); return yaml.stringify(value); },
  };
  const codemirrorView = {
    Decoration: { replace: (spec) => ({ range: (from, to) => ({ from, to, spec }) }), set: (ranges) => ranges },
    ViewPlugin: { fromClass: (cls, spec) => ({ cls, spec }) },
    WidgetType: class {},
  };
  const codemirrorLanguage = { syntaxTree: () => ({ resolveInner: () => null }) };
  const requireForTests = (id) => {
    if (id === "obsidian") return obsidian;
    if (id === "@codemirror/view") return codemirrorView;
    if (id === "@codemirror/state") return {};
    if (id === "@codemirror/language") return codemirrorLanguage;
    if (id === "@lezer/common" || id === "@lezer/highlight") return {};
    throw new Error(`Unexpected require: ${id}`);
  };
  vm.runInNewContext(`${source}\nmodule.exports.test = { COMMANDS, processInlineIcons, buildInlineIconDecorations, inlineIconExtension, configureIconDataSource, loadLucideData, loadEmojiData, isLucideDataLoaded, IconShortcodeSuggest, searchLucideIcons, ICON_QUERY, SlashPlusSuggest, SlashPlusSettingTab, DEFAULT_SETTINGS, SlashInsertionTarget, buildDiagramSnippet, buildBaseSnippet, ALL_COMMANDS, rankedCommands, availableCommands, coreCommandHistory, handlePinActivation, matchScore, preferSlashPlus, configureI18n, getCurrentLocale, t, categoryLabel, en, zhCN, CALLOUT_ICON_PRESETS, CalloutIconPickerModal, PropertyModal, CommandMenu, renderCommand, features: { EXTRA_COMMANDS, ExtraFeatures, flattenCommands, ChoiceModal, EmojiChoiceModal, EMOJIS, LUCIDE_CATEGORIES, LUCIDE_ICON_CATEGORIES, LUCIDE_ICONS, FieldsModal, buildChart, buildDataview, buildControl, typedValue, mergeNewProperties, splitFrontmatter, positionAt, offsetAt, fenced } };`, {
    module, require: requireForTests, console: { error() {} }, Response, DecompressionStream, ...options.globals,
  });
  const api = module.exports.test;
  api.configureIconDataSource(async (fileName) => new Uint8Array(readFileSync(path.join(__dirname, "..", fileName))));
  const plugin = new module.exports(app);
  plugin.settings = { ...api.DEFAULT_SETTINGS, ...options.settings };
  api.configureI18n(plugin.settings);
  const suggest = new api.SlashPlusSuggest(plugin);
  const command = (id) => api.features.flattenCommands(api.COMMANDS).find((cmd) => cmd.id === id);
  const context = (editor, start = { line: 0, ch: 0 }, end = { line: 0, ch: editor.getLine(0).length }) => ({ editor, file: sourceFile, start, end });
  const run = (id, editor, ctx = context(editor)) => plugin.dispatchCommand(command(id), ctx);
  return { state, app, plugin, suggest, command, context, run, files, api, features: api.features, obsidian };
}

test("all requested entries are discoverable and ordinary tables remain separate", () => {
  const h = setup();
  const expected = ["base-table", "kanban", "gantt", "base-gallery", "base-link", "canvas", "mindmap", "flowchart", "uml"];
  const all = h.suggest.getSuggestions({ query: "" }).map((item) => item.cmd.id);
  expected.forEach((id) => assert.ok(all.includes(id), id));
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.length <= h.suggest.limit);
  assert.ok(h.suggest.getSuggestions({ query: "多维表格" }).some(({ cmd }) => cmd.id === "base-table"));
  assert.ok(h.suggest.getSuggestions({ query: "UML" }).some(({ cmd }) => cmd.id === "uml"));
  assert.notEqual(h.command("table").category, h.command("base-table").category);
});

test("all four trigger characters still find the correct replacement range", () => {
  const h = setup();
  for (const trigger of ["/", "／", "、", "\\"]) {
    const editor = new Editor(`  ${trigger}流程图`);
    const context = h.suggest.onTrigger({ line: 0, ch: editor.value.length }, editor);
    assert.equal(context.query, "流程图");
    assert.equal(context.start.ch, 2);
  }
  assert.equal(h.suggest.onTrigger({ line: 0, ch: 4 }, new Editor("正文/x")), null);
});

test("ordinary Markdown table insertion remains functional", () => {
  const h = setup();
  const editor = new Editor("/表格");
  h.suggest.context = h.context(editor);
  h.suggest.selectSuggestion({ cmd: h.command("table") });
  assert.match(editor.value, /^\| 列 1 \| 列 2 \|/);
  assert.doesNotMatch(editor.value, /%%CURSOR%%|\/表格/);
});

test("missing dependencies preserve slash queries and existing text", async () => {
  const h = setup({ core: { bases: false, canvas: false }, version: "1.5.0" });
  for (const id of ["base-table", "base-gallery", "base-link", "canvas", "drawing", "kanban"]) {
    const editor = new Editor(`/关键词\n已有内容`);
    await h.run(id, editor);
    assert.equal(editor.value, "/关键词\n已有内容", id);
  }
  assert.equal(h.state.created.length, 0);
  assert.equal(h.state.notices.length, 6);
});

test("the slash selection dispatches new commands before consuming text", async () => {
  const h = setup({ core: { bases: false } });
  const editor = new Editor("/数据库");
  h.suggest.context = h.context(editor);
  h.suggest.selectSuggestion({ cmd: h.command("base-table") });
  assert.equal(editor.value, "/数据库");
  assert.equal(h.suggest.context, null);
});

test("Bases are scoped to the source folder and render card covers", async () => {
  const h = setup({ filePath: '资料/含"引号/计划.md' });
  const editor = new Editor("/画册");
  await h.run("base-gallery", editor);
  const config = h.state.serialized[0];
  assert.ok(config.filters.and.includes(`file.inFolder(${JSON.stringify('资料/含"引号')})`));
  assert.equal(config.views[0].type, "cards");
  assert.equal(config.views[0].image, "note.封面");
  assert.match(editor.value, /^```base\n/);
});

test("root-level Bases include Markdown only without an invalid root filter", async () => {
  const h = setup({ filePath: "计划.md" });
  await h.run("base-table", new Editor("/表格"));
  assert.equal(h.state.serialized[0].filters.and.length, 1);
  assert.equal(h.state.serialized[0].filters.and[0], 'file.ext == "md"');
});

test("native kanban is gated at 1.14 and groups by an editable note property", async () => {
  const old = setup();
  assert.equal(old.plugin.getFeatureState(old.command("kanban")).available, false);
  const h = setup({ version: "1.14.0" });
  await h.run("kanban", new Editor("/看板"));
  const view = h.state.serialized[0].views[0];
  assert.equal(view.type, "kanban");
  assert.equal(view.groupBy.property, "note.状态");
  assert.equal(h.state.created.length, 0);
});

test("older Obsidian creates a separate Kanban board without changing note frontmatter", async () => {
  const h = setup({ plugins: ["obsidian-kanban"] });
  const editor = new Editor("---\ntitle: 原笔记\n---\n\n/看板");
  await h.run("kanban", editor, h.context(editor, { line: 4, ch: 0 }, { line: 4, ch: 3 }));
  assert.match(h.state.created[0].content, /^---\nkanban-plugin: board\n---/);
  assert.match(editor.value, /^---\ntitle: 原笔记\n---/);
  assert.doesNotMatch(editor.value, /kanban-plugin/);
  assert.match(editor.value, /\[\[Notes\/计划 - 看板.md\]\]/);
});

test("canvas creation uses valid JSON, unique filenames, source-aware embeds and a new tab", async () => {
  const h = setup({ files: ["Notes/计划 - 画板.canvas"], markdownLinks: true });
  const editor = new Editor("/画板");
  await h.run("canvas", editor);
  const created = h.state.created[0];
  assert.equal(created.file.path, "Notes/计划 - 画板 2.canvas");
  const canvas = JSON.parse(created.content);
  assert.equal(canvas.nodes[0].type, "text");
  assert.ok(canvas.nodes[0].width > 0 && canvas.nodes[0].height > 0);
  assert.deepEqual(canvas.edges, []);
  assert.match(editor.value, /^!\[/);
  assert.equal(h.state.linkSource, "Notes/计划.md");
  assert.equal(h.state.opened[0].mode, "tab");
});

test("root canvas filenames have no leading slash", async () => {
  const h = setup({ filePath: "计划.md" });
  await h.run("canvas", new Editor("/画板"));
  assert.equal(h.state.created[0].file.path, "计划 - 画板.canvas");
});

test("a concurrent filename collision retries without overwriting the other file", async () => {
  const h = setup();
  const create = h.app.vault.create;
  let collide = true;
  const otherFile = fileAt("Notes/计划 - 画板.canvas");
  h.app.vault.create = async (p, content) => {
    if (collide) {
      collide = false;
      h.files.set(p, otherFile);
      throw new Error("Another window created this file");
    }
    return create(p, content);
  };
  await h.run("canvas", new Editor("/画板"));
  assert.equal(h.files.get(otherFile.path), otherFile);
  assert.equal(h.state.created[0].file.path, "Notes/计划 - 画板 2.canvas");
});

test("file creation failures do not consume the slash command", async () => {
  const h = setup({ createFailure: true });
  const editor = new Editor("/画板\n原文");
  await h.run("canvas", editor);
  assert.equal(editor.value, "/画板\n原文");
  assert.equal(h.state.opened.length, 0);
  assert.match(h.state.notices[0], /失败/);
});

test("opening failures retain the created file and its usable link", async () => {
  const h = setup({ openFailure: true });
  const editor = new Editor("/画板");
  await h.run("canvas", editor);
  assert.equal(h.state.created.length, 1);
  assert.match(editor.value, /画板.canvas/);
  assert.match(h.state.notices[0], /点击链接/);
});

test("concurrent user edits survive asynchronous file creation", async () => {
  const editor = new Editor("/画板");
  const h = setup({ onCreate: () => { editor.value = "用户正在输入新的正文"; } });
  await h.run("canvas", editor);
  assert.equal(editor.value, "用户正在输入新的正文");
  assert.equal(h.state.created.length, 1);
  assert.equal(h.state.opened.length, 0);
  assert.ok(h.state.notices.some((text) => text.includes("未插入链接")));
});

test("an empty base picker preserves input and explains how to create a base", async () => {
  const h = setup();
  const editor = new Editor("/关联");
  await h.run("base-link", editor);
  assert.equal(editor.value, "/关联");
  assert.equal(h.state.modals.length, 0);
  assert.match(h.state.notices[0], /没有 .base/);
});

test("base selection filters files and resolves duplicate names by full path", async () => {
  const h = setup({ files: ["A/项目.base", "B/项目.base", "图片.png"] });
  const editor = new Editor("/关联");
  await h.run("base-link", editor);
  const modal = h.state.modals[0];
  assert.equal(modal.getItems().length, 2);
  assert.equal(modal.getItemText(modal.getItems()[1]), "B/项目.base");
  modal.onChooseItem(modal.getItems()[1]);
  assert.equal(editor.value.trim(), "![[B/项目.base]]");
});

test("cancelling base and UML pickers does not delete the query", async () => {
  const h = setup({ files: ["项目.base"] });
  for (const id of ["base-link", "uml"]) {
    const editor = new Editor("/选择");
    await h.run(id, editor);
    h.state.modals.at(-1).close();
    assert.equal(editor.value, "/选择");
  }
});

test("removed files and changed editor buffers cannot be inserted by stale pickers", async () => {
  const h = setup({ files: ["项目.base"] });
  const editor = new Editor("/关联");
  await h.run("base-link", editor);
  const modal = h.state.modals[0];
  const selected = modal.getItems()[0];
  h.files.delete(selected.path);
  modal.onChooseItem(selected);
  assert.equal(editor.value, "/关联");
  h.files.set(selected.path, selected);
  editor.value = "新内容";
  modal.onChooseItem(selected);
  assert.equal(editor.value, "新内容");
});

test("switching to another note while a picker is open prevents accidental insertion", async () => {
  const h = setup();
  const editor = new Editor("/uml");
  await h.run("uml", editor);
  h.app.activeFile = fileAt("其他.md");
  h.state.modals[0].onChooseItem(h.state.modals[0].getItems()[0]);
  assert.equal(editor.value, "/uml");
});

test("all six Mermaid templates have editable cursor positions and valid fences", async () => {
  const h = setup();
  for (const id of ["gantt", "mindmap", "flowchart"]) {
    const editor = new Editor(`/ ${id}`);
    await h.run(id, editor);
    assert.match(editor.value, /^```mermaid\n/);
    assert.match(editor.value, /\n```\n$/);
    assert.doesNotMatch(editor.value, /%%CURSOR%%/);
    assert.ok(editor.cursor.line > 0);
  }
  for (const kind of ["class", "sequence", "state"]) {
    const editor = new Editor("/uml");
    await h.run("uml", editor);
    const modal = h.state.modals.at(-1);
    modal.onChooseItem(modal.getItems().find((item) => item.id === kind));
    assert.match(editor.value, /^```mermaid\n/);
    assert.doesNotMatch(editor.value, /%%CURSOR%%/);
  }
  const gantt = h.api.buildDiagramSnippet("gantt", new Date(2030, 0, 2));
  assert.match(gantt, /2030-01-02/);
  assert.throws(() => h.api.buildDiagramSnippet("missing"));
});

test("inline and indented block insertion preserves surrounding text and renderable fences", async () => {
  const h = setup();
  const editor = new Editor("之前 /流程图 之后\n下一段");
  await h.run("flowchart", editor, h.context(editor, { line: 0, ch: 3 }, { line: 0, ch: 7 }));
  assert.match(editor.value, /^之前 \n\n```mermaid\n/);
  assert.match(editor.value, /\n```\n\n 之后\n下一段$/);
  const indented = new Editor("上文\n    /脑图\n下文");
  await h.run("mindmap", indented, h.context(indented, { line: 1, ch: 4 }, { line: 1, ch: 7 }));
  assert.match(indented.value, /^上文\n\n```mermaid\n/);
  assert.match(indented.value, /\n```\n\n下文$/);
});

test("unavailable or throwing external commands restore only their removed slash token", async () => {
  const commandId = "obsidian-excalidraw-plugin:excalidraw-autocreate-and-embed";
  for (const handler of [() => false, () => { throw new Error("Plugin failed"); }]) {
    const h = setup({ commands: { [commandId]: handler } });
    const editor = new Editor("/手绘\n原文");
    await h.run("drawing", editor);
    assert.equal(editor.value, "/手绘\n原文");
  }
  const editor = new Editor("/手绘");
  const h = setup({ commands: { [commandId]: () => { editor.value = "插件写入的内容"; return false; } } });
  await h.run("drawing", editor);
  assert.equal(editor.value, "插件写入的内容");
});

test("Excalidraw uses the create-and-embed command", async () => {
  const id = "obsidian-excalidraw-plugin:excalidraw-autocreate-and-embed";
  const h = setup({ commands: { [id]: () => true } });
  await h.run("drawing", new Editor("/手绘"));
  assert.deepEqual(h.state.commands, [id]);
});

const lastModal = (h) => h.state.modals.at(-1);
const selectedContext = (h, editor, from, to) => ({ ...h.context(editor, from, to), selection: editor.getRange(from, to), fromSelection: true });

test("all requested extensions are searchable, with unique IDs and a compact root menu", () => {
  const h = setup();
  const all = h.features.flattenCommands(h.api.COMMANDS);
  assert.equal(new Set(all.map((c) => c.id)).size, all.length);
  assert.ok(h.api.COMMANDS.length <= 50);
  for (const id of ["h4", "h5", "h6", "bold", "italic", "underline", "strike", "highlight", "inline-code", "inline-math", "comment", "color-highlight", "tag", "template", "datetime", "fold-callout", "footnote", "query", "base-list", "heading-link", "heading-embed", "block-link", "block-embed", "pdf", "audio", "video", "emoji-emojiall", "emoji-lucide", "property", "chart-pie", "chart-bar", "chart-line", "chart-timeline", "chart-er", "daily-note", "record-start", "record-stop", "slides-start", "slides-template", "extract-note", "outline", "local-graph", "bookmark", "tasks-create", "tasks-edit", "tasks-query", "dv-list", "dv-table", "dv-task", "dv-calendar", "dv-stats", "mb-button", "mb-text", "mb-number", "mb-toggle", "mb-inlineSelect", "mb-slider", "mb-datePicker", "map-view", "map-coordinate", "templater", "tracker-month", "tracker-line", "tracker-bar"]) {
    const cmd = h.command(id);
    assert.ok(cmd, id);
    assert.ok(h.suggest.getSuggestions({ query: cmd.label }).some((item) => item.cmd.id === id), `search ${id}`);
  }
});

test("Advanced emoji submenu inserts Emojiall emoji and Lucide :shortcodes: with separate switches", async () => {
  const h = setup();
  assert.equal(h.command("emoji-menu").category, "高级");
  assert.deepEqual(plain(h.command("emoji-menu").children.map((child) => child.id)), ["emoji-emojiall", "emoji-lucide"]);
  await h.api.loadEmojiData();
  await h.api.loadLucideData();
  assert.equal(h.features.EMOJIS.length, 1858);
  assert.equal(h.features.LUCIDE_ICONS.length, 2537);
  assert.equal(new Set(h.features.EMOJIS.map(([emoji]) => emoji)).size, 1858);
  assert.equal(new Set(h.features.EMOJIS.map(([, , shortcode]) => shortcode)).size, 1858);
  assert.equal(new Set(h.features.LUCIDE_ICONS).size, 2537);
  assert.deepEqual(plain(h.features.EMOJIS.find(([emoji]) => emoji === "😀")), ["😀", "嘿嘿", "grinning", "smileys"]);
  for (const icon of ["smile", "smile-plus", "shapes", "arrow-right"]) assert.ok(h.features.LUCIDE_ICONS.includes(icon), icon);

  const editor = new Editor("/表情");
  await h.run("emoji-menu", editor);
  const submenu = lastModal(h);
  assert.equal(submenu.placeholder, "表情");
  assert.deepEqual(plain(submenu.getItems().map((child) => child.id)), ["emoji-emojiall", "emoji-lucide"]);
  await submenu.onChooseItem(submenu.getItems()[0]);
  const picker = lastModal(h);
  assert.equal(picker.kind, "emojis");
  assert.equal(picker.entries.length, 1858);
  picker.select(picker.entries.find((item) => item.emoji === "😀"));
  assert.equal(editor.value, "😀");

  const iconEditor = new Editor("前/smile后");
  await h.run("emoji-lucide", iconEditor, h.context(iconEditor, { line: 0, ch: 1 }, { line: 0, ch: 7 }));
  const iconPicker = lastModal(h);
  assert.equal(iconPicker.kind, "lucide");
  assert.equal(iconPicker.entries.length, 2537);
  iconPicker.select(iconPicker.entries.find((item) => item.name === "smile"));
  assert.equal(iconEditor.value, "前:smile:后");

  // Both submenu entries are separate switches under 高级 → 表情.
  const tab = new h.api.SlashPlusSettingTab(h.app, h.plugin);
  assert.equal(tab.getControlValue("feature:emoji-menu"), true);
  assert.equal(tab.getControlValue("feature:emoji-emojiall"), true);
  assert.equal(tab.getControlValue("feature:emoji-lucide"), true);
  await tab.setControlValue("feature:emoji-emojiall", false);
  assert.equal(tab.getControlValue("feature:emoji-emojiall"), false);
  assert.equal(tab.getControlValue("feature:emoji-lucide"), true);
  const filtered = new Editor("/表情");
  await h.run("emoji-menu", filtered);
  assert.deepEqual(plain(lastModal(h).getItems().map((child) => child.id)), ["emoji-lucide"]);
  assert.ok(!h.suggest.getSuggestions({ query: "emojiall" }).some(({ cmd }) => cmd.id === "emoji-emojiall"));
  await tab.setControlValue("feature:emoji-menu", false);
  assert.ok(!h.suggest.getSuggestions({ query: "表情" }).some(({ cmd }) => cmd.id === "emoji-menu"));
});

test("emoji and Lucide finders provide search, category chips, counts and a card grid", async () => {
  const { Window } = await import("happy-dom");
  const window = new Window(), document = window.document;
  const proto = window.HTMLElement.prototype;
  proto.addClass = function (...names) { this.classList.add(...names); };
  proto.empty = function () { this.replaceChildren(); };
  proto.setText = function (value) { this.textContent = value; };
  proto.createEl = function (tag, options = {}) {
    const el = document.createElement(tag);
    if (options.cls) el.className = options.cls;
    if (options.text) el.textContent = options.text;
    for (const [key, value] of Object.entries(options.attr || {})) el.setAttribute(key, value);
    this.appendChild(el); return el;
  };
  proto.createDiv = function (options) { return this.createEl("div", options); };
  proto.createSpan = function (options) { return this.createEl("span", options); };
  const drawn = [];
  const setIcon = (el, id) => {
    drawn.push(id);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("data-icon", id);
    el.appendChild(svg);
  };
  const h = setup({ setIcon, getIcon: () => null });
  await h.api.loadEmojiData();
  await h.api.loadLucideData();
  const open = (kind, onChoose = () => {}) => {
    const modal = new h.features.EmojiChoiceModal(h.app, kind, onChoose);
    modal.modalEl = document.createElement("div");
    modal.contentEl = modal.modalEl.createDiv();
    document.body.appendChild(modal.modalEl);
    modal.onOpen();
    return modal;
  };
  const type = (modal, value) => { modal.searchInput.value = value; modal.searchInput.dispatchEvent(new window.Event("input")); };
  const cards = (modal) => [...modal.gridEl.querySelectorAll(".fscn-picker-card")];

  const selected = [];
  const emoji = open("emojis", (item) => selected.push(item));
  // The results grid and empty state share a fixed-height wrapper; the footer keeps its height when hidden.
  assert.equal(emoji.gridEl.parentElement, emoji.resultsEl);
  assert.equal(emoji.emptyEl.parentElement, emoji.resultsEl);
  assert.equal(emoji.resultsEl.className, "fscn-picker-results");
  assert.equal(emoji.emptyEl.hidden, true);
  assert.equal(emoji.contentEl.querySelector(".fscn-picker-title").textContent, "Emoji 搜索器");
  assert.equal(emoji.contentEl.querySelector(".fscn-picker-desc").textContent, "搜索、筛选并插入你喜欢的表情");
  assert.equal(emoji.searchInput.getAttribute("placeholder"), "搜索 Emoji（名称或短代码）…");
  assert.equal(emoji.contentEl.querySelector(".fscn-picker-search-label").textContent, "搜索 Emoji（名称或短代码）…");
  assert.equal(emoji.contentEl.querySelector(".fscn-picker-search-label").classList.contains("fscn-sr-only"), true, "The visible label is replaced by the search icon and placeholder");
  assert.equal(emoji.contentEl.querySelector(".fscn-picker-search-icon svg").getAttribute("data-icon"), "search");
  assert.equal(emoji.searchInput.getAttribute("aria-label"), "搜索 Emoji（名称或短代码）…");
  const chips = [...emoji.chipBar.querySelectorAll(".fscn-picker-chip")];
  assert.deepEqual(chips.map((chip) => chip.textContent), ["所有分类", "表情", "手势", "人物", "动物", "自然", "食物", "交通", "物品", "活动", "符号", "旗帜"]);
  assert.equal(chips[0].getAttribute("aria-pressed"), "true");
  assert.equal(chips[0].classList.contains("is-active"), true);
  assert.equal(emoji.countEl.textContent, "找到 1858 个 emoji");
  assert.equal(cards(emoji).length, 300);
  assert.equal(emoji.truncatedEl.hidden, false);
  assert.equal(emoji.truncatedEl.textContent, "仅显示前 300 个，继续输入可缩小范围");
  assert.equal(emoji.emptyEl.hidden, true);
  const first = cards(emoji)[0];
  assert.equal(first.querySelector(".fscn-picker-symbol").textContent, "😀");
  assert.equal(first.querySelector(".fscn-picker-name").textContent, ":grinning:");
  assert.equal(first.getAttribute("data-shortcode"), "grinning");
  assert.equal(first.getAttribute("title"), "嘿嘿 · :grinning:");

  type(emoji, "notebook");
  assert.equal(emoji.clearButton.hidden, false);
  assert.equal(emoji.countEl.textContent, "找到 2 个 emoji");
  assert.deepEqual(cards(emoji).map((card) => card.getAttribute("data-shortcode")), ["notebook_with_decorative_cover", "notebook"]);
  assert.equal(emoji.truncatedEl.hidden, true);
  emoji.clearButton.click();
  assert.equal(emoji.searchInput.value, "");
  assert.equal(emoji.clearButton.hidden, true);
  assert.equal(emoji.countEl.textContent, "找到 1858 个 emoji");
  assert.equal(cards(emoji).length, 300);

  chips[11].click();
  assert.equal(chips[11].getAttribute("aria-pressed"), "true");
  assert.equal(chips[0].getAttribute("aria-pressed"), "false");
  assert.equal(emoji.chipBar.querySelectorAll(".fscn-picker-chip.is-active").length, 1);
  assert.equal(emoji.countEl.textContent, "找到 269 个 emoji");
  type(emoji, "notebook");
  assert.equal(emoji.countEl.textContent, "找到 0 个 emoji");
  assert.equal(emoji.emptyEl.hidden, false);
  assert.equal(cards(emoji).length, 0);
  chips[0].click();
  assert.equal(emoji.countEl.textContent, "找到 2 个 emoji");
  cards(emoji)[1].click();
  assert.equal(emoji.closed, true);
  assert.equal(selected.at(-1).shortcode, "notebook");
  assert.equal(selected.at(-1).emoji, "📓");

  const enterSelected = [];
  const enterModal = open("emojis", (item) => enterSelected.push(item));
  type(enterModal, "notebook");
  enterModal.searchInput.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
  assert.equal(enterModal.closed, true);
  assert.equal(enterSelected[0].shortcode, "notebook_with_decorative_cover");

  drawn.length = 0;
  const iconSelected = [];
  const lucide = open("lucide", (item) => iconSelected.push(item));
  assert.equal(lucide.contentEl.querySelector(".fscn-picker-title").textContent, "Lucide 图标搜索器");
  assert.equal(lucide.searchInput.getAttribute("placeholder"), "搜索 Lucide 图标名称…");
  assert.equal(lucide.countEl.textContent, "找到 2537 个图标");
  assert.equal(cards(lucide).length, 160);
  assert.equal(lucide.truncatedEl.hidden, false);

  // Every icon is mapped to the official Lucide categories; legacy aliases inherit their canonical icon's categories.
  assert.equal(h.features.LUCIDE_CATEGORIES.length, 45);
  assert.equal(Object.keys(h.features.LUCIDE_ICON_CATEGORIES).length, 2537);
  assert.ok(Object.values(h.features.LUCIDE_ICON_CATEGORIES).every((list) => list.length > 0));
  assert.deepEqual(plain(h.features.LUCIDE_ICON_CATEGORIES["phone-call"]), ["connectivity", "devices", "communication"]);
  assert.deepEqual(plain(h.features.LUCIDE_ICON_CATEGORIES["smile"]), ["emoji"], "Alias smile inherits face-slightly-smiling categories");
  assert.deepEqual(plain(h.features.LUCIDE_ICON_CATEGORIES["app-window-mac"]), ["layout", "development"]);
  const lucideChips = [...lucide.chipBar.querySelectorAll(".fscn-picker-chip")];
  assert.equal(lucideChips.length, 46, "All categories plus 45 official Lucide categories");
  assert.equal(lucide.chipBar.classList.contains("is-scroll"), true);
  const chipRows = [...lucide.chipBar.querySelectorAll(".fscn-picker-chip-row")];
  assert.equal(chipRows.length, 2, "Long chip lists are packed into two compact rows");
  assert.equal(chipRows[0].querySelectorAll(".fscn-picker-chip").length + chipRows[1].querySelectorAll(".fscn-picker-chip").length, 46);
  assert.ok(chipRows[0].children.length > 0 && chipRows[1].children.length > 0, "Both rows hold chips");
  assert.equal(lucide.chipBar.getAttribute("aria-label"), "按分类筛选");
  assert.equal(lucideChips[0].textContent, "所有分类");
  assert.equal(lucideChips[0].getAttribute("aria-pressed"), "true");
  assert.deepEqual(lucideChips.slice(1, 8).map((chip) => chip.textContent), ["无障碍", "账户与访问", "AI", "动物", "箭头", "建筑", "图表"]);
  assert.equal(lucideChips[1 + h.features.LUCIDE_CATEGORIES.indexOf("emoji")].textContent, "表情");
  assert.equal(lucideChips[1 + h.features.LUCIDE_CATEGORIES.indexOf("text")].textContent, "文字排版");
  assert.equal(lucideChips[1 + h.features.LUCIDE_CATEGORIES.indexOf("weather")].textContent, "天气");

  // Lucide finder includes the customizer panel (color, stroke width, size and reset).
  assert.equal(emoji.customizerEl, undefined, "Emoji finder has no customizer");
  assert.equal(lucide.contentEl.querySelector(".fscn-picker-customizer-title").textContent, "自定义器");
  assert.equal(lucide.customizerEl.classList.contains("is-collapsed"), true, "Customizer starts collapsed");
  assert.equal(lucide.customizerToggle.getAttribute("aria-expanded"), "false");
  assert.equal(lucide.customizerToggle.querySelector(".fscn-picker-customizer-icon svg").getAttribute("data-icon"), "sliders-horizontal");
  assert.equal(lucide.customizerSummary.textContent, "默认");
  assert.equal(lucide.customizerToggle.querySelector(".fscn-picker-customizer-chevron svg").getAttribute("data-icon"), "chevron-down");
  lucide.customizerToggle.click();
  assert.equal(lucide.customizerEl.classList.contains("is-collapsed"), false);
  assert.equal(lucide.customizerToggle.getAttribute("aria-expanded"), "true");
  lucide.customizerToggle.click();
  assert.equal(lucide.customizerEl.classList.contains("is-collapsed"), true);
  assert.equal(lucide.customizerToggle.getAttribute("aria-expanded"), "false");
  assert.equal(lucide.resetStyleButton.getAttribute("aria-label"), "恢复默认样式");
  assert.equal(lucide.resetStyleButton.querySelector("svg").getAttribute("data-icon"), "rotate-cw");
  assert.equal(lucide.colorSwatch.value, "#3f3f46");
  assert.equal(lucide.colorInput.getAttribute("placeholder"), "[默认]");
  assert.equal(lucide.colorInput.value, "");
  assert.equal(lucide.strokeInput.getAttribute("min"), "0.5");
  assert.equal(lucide.strokeInput.getAttribute("max"), "4");
  assert.equal(lucide.strokeInput.getAttribute("step"), "0.25");
  assert.equal(lucide.strokeInput.value, "2");
  assert.equal(lucide.strokeValue.textContent, "2px");
  assert.equal(lucide.sizeInput.getAttribute("min"), "12");
  assert.equal(lucide.sizeInput.getAttribute("max"), "48");
  assert.equal(lucide.sizeInput.value, "24");
  assert.equal(lucide.sizeValue.textContent, "24px");
  assert.equal(lucide.strokeInput.style.getPropertyValue("--fscn-range-pct"), "42.86%");
  assert.equal(lucide.sizeInput.style.getPropertyValue("--fscn-range-pct"), "33.33%");
  assert.equal(lucide.gridEl.style.getPropertyValue("--fscn-picker-icon-color"), "");
  assert.equal(lucide.gridEl.style.getPropertyValue("--fscn-picker-icon-size"), "24px");
  assert.equal(lucide.gridEl.style.getPropertyValue("--fscn-picker-icon-stroke"), "2");
  const inputValue = (input, value) => { input.value = value; input.dispatchEvent(new window.Event("input")); };
  lucide.colorSwatch.value = "#e03131";
  lucide.colorSwatch.dispatchEvent(new window.Event("input"));
  assert.equal(lucide.colorInput.value, "#e03131");
  assert.equal(lucide.gridEl.style.getPropertyValue("--fscn-picker-icon-color"), "#e03131");
  assert.equal(lucide.customizerSummary.textContent, "#e03131");
  inputValue(lucide.colorInput, "#123");
  assert.equal(lucide.colorSwatch.value, "#112233");
  assert.equal(lucide.gridEl.style.getPropertyValue("--fscn-picker-icon-color"), "#112233");
  assert.equal(lucide.colorInput.getAttribute("aria-invalid"), null);
  inputValue(lucide.colorInput, "not-a-color");
  assert.equal(lucide.colorInput.getAttribute("aria-invalid"), "true");
  assert.equal(lucide.gridEl.style.getPropertyValue("--fscn-picker-icon-color"), "#112233", "Invalid input keeps the last valid color");
  inputValue(lucide.colorInput, "");
  assert.equal(lucide.colorInput.getAttribute("aria-invalid"), null);
  assert.equal(lucide.colorSwatch.value, "#3f3f46");
  assert.equal(lucide.gridEl.style.getPropertyValue("--fscn-picker-icon-color"), "");
  lucide.colorSwatch.value = "#e03131";
  lucide.colorSwatch.dispatchEvent(new window.Event("input"));
  inputValue(lucide.strokeInput, "2.5");
  assert.equal(lucide.strokeValue.textContent, "2.5px");
  assert.equal(lucide.strokeInput.style.getPropertyValue("--fscn-range-pct"), "57.14%");
  assert.equal(lucide.gridEl.style.getPropertyValue("--fscn-picker-icon-stroke"), "2.5");
  inputValue(lucide.sizeInput, "36");
  assert.equal(lucide.sizeValue.textContent, "36px");
  assert.equal(lucide.sizeInput.style.getPropertyValue("--fscn-range-pct"), "66.67%");
  assert.equal(lucide.gridEl.style.getPropertyValue("--fscn-picker-icon-size"), "36px");
  assert.equal(lucide.customizerSummary.textContent, "#e03131 · 2.5px · 36px");
  lucide.resetStyleButton.click();
  assert.equal(lucide.colorInput.value, "");
  assert.equal(lucide.colorSwatch.value, "#3f3f46");
  assert.equal(lucide.strokeInput.value, "2");
  assert.equal(lucide.strokeValue.textContent, "2px");
  assert.equal(lucide.strokeInput.style.getPropertyValue("--fscn-range-pct"), "42.86%");
  assert.equal(lucide.sizeInput.value, "24");
  assert.equal(lucide.sizeValue.textContent, "24px");
  assert.equal(lucide.sizeInput.style.getPropertyValue("--fscn-range-pct"), "33.33%");
  assert.equal(lucide.gridEl.style.getPropertyValue("--fscn-picker-icon-color"), "");
  assert.equal(lucide.gridEl.style.getPropertyValue("--fscn-picker-icon-stroke"), "2");
  assert.equal(lucide.gridEl.style.getPropertyValue("--fscn-picker-icon-size"), "24px");
  assert.equal(lucide.customizerSummary.textContent, "默认");

  // Category chips filter the icons; search runs inside the selected category.
  const emojiChip = lucideChips[1 + h.features.LUCIDE_CATEGORIES.indexOf("emoji")];
  emojiChip.click();
  assert.equal(emojiChip.getAttribute("aria-pressed"), "true");
  assert.equal(emojiChip.classList.contains("is-active"), true);
  assert.equal(lucideChips[0].getAttribute("aria-pressed"), "false");
  assert.equal(lucide.chipBar.querySelectorAll(".fscn-picker-chip.is-active").length, 1);
  assert.equal(lucide.countEl.textContent, "找到 47 个图标");
  assert.equal(cards(lucide).length, 47);
  assert.equal(lucide.truncatedEl.hidden, true);
  type(lucide, "smile");
  assert.equal(lucide.countEl.textContent, "找到 2 个图标");
  assert.deepEqual(cards(lucide).map((card) => card.getAttribute("data-shortcode")).sort(), ["smile", "smile-plus"]);
  type(lucide, "arrow-right");
  assert.equal(lucide.countEl.textContent, "找到 0 个图标");
  assert.equal(lucide.emptyEl.hidden, false);
  assert.equal(cards(lucide).length, 0);
  lucideChips[0].click();
  assert.equal(lucide.countEl.textContent, "找到 17 个图标", "Switching to all keeps the current query");
  type(lucide, "");
  assert.equal(lucide.countEl.textContent, "找到 2537 个图标");
  assert.equal(cards(lucide).length, 160);
  assert.equal(lucide.truncatedEl.hidden, false);
  assert.equal(lucide.emptyEl.hidden, true);
  const textChip = lucideChips[1 + h.features.LUCIDE_CATEGORIES.indexOf("text")];
  textChip.click();
  assert.equal(lucide.countEl.textContent, "找到 356 个图标");
  assert.equal(cards(lucide).length, 160, "Large categories still cap the rendered cards");
  assert.equal(lucide.truncatedEl.hidden, false);
  lucideChips[0].click();
  assert.equal(lucide.countEl.textContent, "找到 2537 个图标");
  type(lucide, "Arrow Right");
  const arrow = cards(lucide).find((card) => card.getAttribute("data-shortcode") === "arrow-right");
  assert.ok(arrow);
  assert.equal(arrow.querySelector(".fscn-picker-name").textContent, ":arrow-right:");
  assert.equal(arrow.querySelector("svg").getAttribute("data-icon"), "arrow-right");
  assert.ok(arrow.querySelector("svg").children.length > 0, "Bundled Lucide SVG renders even when the host has no icon");
  assert.ok(!drawn.includes("arrow-right"), "The picker uses the bundled SVGs instead of the host icon set");
  // Icons missing from older Obsidian builds (for example app-window-mac) still render.
  type(lucide, "app-window-mac");
  const mac = cards(lucide).find((card) => card.getAttribute("data-shortcode") === "app-window-mac");
  assert.ok(mac);
  const macSvg = mac.querySelector("svg");
  assert.equal(macSvg.getAttribute("data-icon"), "app-window-mac");
  assert.equal(macSvg.getAttribute("viewBox"), "0 0 24 24");
  assert.equal(macSvg.getAttribute("fill"), "none");
  assert.equal(macSvg.getAttribute("stroke"), "currentColor");
  assert.equal(macSvg.children.length, 4, "rect plus three paths");
  assert.ok(macSvg.querySelector("rect"));
  type(lucide, "pencil");
  const pencil = cards(lucide).find((card) => card.getAttribute("data-shortcode") === "pencil");
  assert.ok(pencil);
  pencil.click();
  assert.equal(lucide.closed, true);
  assert.equal(iconSelected[0].name, "pencil");
});

test("customized Lucide icons encode their style into the shortcode and render with it", async () => {
  const { Window } = await import("happy-dom");
  const window = new Window(), document = window.document;
  const h = setup();
  const editor = new Editor("前/phone-call后");
  await h.run("emoji-lucide", editor, h.context(editor, { line: 0, ch: 1 }, { line: 0, ch: 12 }));
  const modal = lastModal(h);
  modal.lucideStyle = { color: "#e03131", stroke: 3, size: 30 };
  modal.select(modal.entries.find((item) => item.name === "phone-call"));
  assert.equal(editor.value, "前:phone-call|e03131|3|30:后");

  const root = document.createElement("div");
  root.innerHTML = `<p>前 ${editor.value} 后</p>`;
  h.api.processInlineIcons(root);
  const icon = root.querySelector(".fscn-inline-icon");
  assert.equal(icon.getAttribute("data-icon"), "phone-call");
  assert.ok(["#e03131", "rgb(224, 49, 49)"].includes(icon.style.color), icon.style.color);
  assert.equal(icon.style.getPropertyValue("--fscn-icon-stroke"), "3");
  assert.equal(icon.style.getPropertyValue("--fscn-icon-size"), "1.25em");
  assert.equal(icon.style.getPropertyValue("--fscn-icon-box"), "1.375em");
  assert.equal(icon.querySelector("svg").getAttribute("data-icon"), "phone-call");

  // Default settings keep inserting the plain :icon-name: shortcode.
  const plainEditor = new Editor("/smile");
  await h.run("emoji-lucide", plainEditor);
  const plainModal = lastModal(h);
  plainModal.select(plainModal.entries.find((item) => item.name === "smile"));
  assert.equal(plainEditor.value, ":smile:");

  // Live preview widgets keep the style and re-render when it changes.
  const text = "a :phone-call|e03131|3|30: b";
  const view = { visibleRanges: [{ from: 0, to: text.length }], state: { doc: { sliceString: (from, to) => text.slice(from, to) }, selection: { ranges: [{ from: 0, to: 0 }] } } };
  const decorations = h.api.buildInlineIconDecorations(view);
  assert.equal(decorations.length, 1);
  const widget = decorations[0].spec.widget;
  assert.equal(widget.name, "phone-call");
  assert.deepEqual(plain(widget.style), { color: "#e03131", stroke: 3, size: 30 });
  const dom = widget.toDOM({ dom: { ownerDocument: document } });
  assert.equal(dom.getAttribute("data-icon"), "phone-call");
  assert.equal(dom.style.getPropertyValue("--fscn-icon-stroke"), "3");
  assert.equal(dom.style.getPropertyValue("--fscn-icon-size"), "1.25em");
});

test("Lucide shortcodes render as inline icons in reading view and live preview", async () => {
  const { Window } = await import("happy-dom");
  const window = new Window(), document = window.document;
  const icon = (id) => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("data-icon", id);
    return svg;
  };
  const h = setup({ getIcon: (id) => icon(id) });
  await h.api.loadLucideData();
  const root = document.createElement("div");
  root.innerHTML = '<p>前 :pencil: 后 :smile: 和 :not-a-real-icon:</p><p><code>:pencil:</code> <a href="#">:pencil:</a></p><p>:arrow-down-left-from-circle:</p>';
  document.body.appendChild(root);
  h.api.processInlineIcons(root);
  const rendered = [...root.querySelectorAll(".fscn-inline-icon")];
  assert.deepEqual(rendered.map((el) => el.getAttribute("data-icon")), ["pencil", "smile", "arrow-down-left-from-circle"]);
  for (const el of rendered) {
    assert.equal(el.getAttribute("role"), "img");
    assert.equal(el.getAttribute("aria-label"), `:${el.getAttribute("data-icon")}:`);
    assert.equal(el.querySelector("svg").getAttribute("data-icon"), el.getAttribute("data-icon"));
    assert.equal(el.querySelector("svg").getAttribute("aria-hidden"), "true");
  }
  assert.equal(root.querySelector("p").textContent, "前  后  和 :not-a-real-icon:");
  assert.equal(root.querySelector("code").textContent, ":pencil:");
  assert.equal(root.querySelector("a").textContent, ":pencil:");
  assert.equal(root.querySelector("a").querySelectorAll(".fscn-inline-icon").length, 0);
  h.api.processInlineIcons(root);
  assert.equal(root.querySelectorAll(".fscn-inline-icon").length, 3, "Processing the same content again does not duplicate icons");

  // Known Lucide names render from the bundled SVGs even when the host has no icon for them.
  const partial = setup({ getIcon: () => null });
  await partial.api.loadLucideData();
  const fallback = document.createElement("div");
  fallback.innerHTML = "<p>:pencil: :smile: :app-window-mac:</p>";
  partial.api.processInlineIcons(fallback);
  const fallbackIcons = [...fallback.querySelectorAll(".fscn-inline-icon")];
  assert.deepEqual(fallbackIcons.map((el) => el.getAttribute("data-icon")), ["pencil", "smile", "app-window-mac"]);
  for (const el of fallbackIcons) assert.ok(el.querySelector("svg").children.length > 0, el.getAttribute("data-icon"));

  // Live preview replaces the same shortcodes unless the cursor is inside one.
  const text = ":pencil: x :smile: :nope: :pencil:";
  const view = { visibleRanges: [{ from: 0, to: text.length }], state: { doc: { sliceString: (from, to) => text.slice(from, to) }, selection: { ranges: [{ from: 0, to: 0 }] } } };
  const decorations = h.api.buildInlineIconDecorations(view);
  assert.deepEqual(plain(decorations.map((entry) => [entry.from, entry.to, entry.spec.widget.name])), [[0, 8, "pencil"], [11, 18, "smile"], [26, 34, "pencil"]]);
  view.state.selection.ranges = [{ from: 2, to: 2 }];
  assert.deepEqual(plain(h.api.buildInlineIconDecorations(view).map((entry) => [entry.from, entry.to])), [[11, 18], [26, 34]]);
});

test("plugin registers inline icon rendering for reading view and the editor", async () => {
  const h = setup({ getIcon: () => null });
  Object.assign(h.app.workspace, { onLayoutReady() {}, on() {} });
  await h.plugin.onload();
  assert.equal(h.state.editorExtensions.length, 1);
  assert.equal(typeof h.state.editorExtensions[0].cls, "function");
  assert.equal(typeof h.state.editorExtensions[0].spec.decorations, "function");
  assert.equal(h.state.postProcessors.length, 2, "Callout icons and inline Lucide icons each register a post processor");
});

test("icon data loads lazily and pending inline shortcodes render when it arrives", async () => {
  const { Window } = await import("happy-dom");
  const { document } = new Window();
  const h = setup({ getIcon: () => null });
  assert.equal(h.api.isLucideDataLoaded(), false);
  assert.equal(h.features.LUCIDE_ICONS.length, 0);
  assert.equal(h.features.EMOJIS.length, 0);
  const root = document.createElement("div");
  root.innerHTML = "<p>:pencil: :not-a-real-icon:</p>";
  document.body.appendChild(root);
  h.api.processInlineIcons(root);
  assert.equal(root.querySelectorAll(".fscn-inline-icon").length, 0, "No icons before the data files are read");
  await h.api.loadLucideData();
  assert.equal(h.api.isLucideDataLoaded(), true);
  assert.equal(h.features.LUCIDE_ICONS.length, 2537);
  assert.equal(h.features.EMOJIS.length, 0, "Lucide rendering does not load emoji rows");
  const icons = root.querySelectorAll(".fscn-inline-icon");
  assert.equal(icons.length, 1, "The pending block is finished as soon as the data arrives");
  assert.equal(icons[0].getAttribute("data-icon"), "pencil");
  assert.equal(root.textContent, " :not-a-real-icon:");
  await h.api.loadEmojiData();
  assert.equal(h.features.EMOJIS.length, 1858);
});

test("colon icon suggestions load Lucide data on first use and insert the chosen shortcode", async () => {
  const h = setup();
  const iconSuggest = new h.api.IconShortcodeSuggest(h.plugin);
  assert.equal(h.api.isLucideDataLoaded(), false);
  for (const value of ["12:345", "正文/:car", "`:car", "https://x/:car"]) {
    assert.equal(iconSuggest.onTrigger({ line: 0, ch: value.length }, new Editor(value)), null, value);
  }
  const fenced = new Editor("```\n:car");
  assert.equal(iconSuggest.onTrigger({ line: 1, ch: 4 }, fenced), null, "No suggestions inside a fenced code block");
  const frontmatter = new Editor("---\ntitle: :car");
  assert.equal(iconSuggest.onTrigger({ line: 1, ch: 11 }, frontmatter), null, "No suggestions inside frontmatter");
  const editor = new Editor("正文 :car");
  const context = iconSuggest.onTrigger({ line: 0, ch: editor.value.length }, editor);
  assert.deepEqual(plain(context), { start: { line: 0, ch: 3 }, end: { line: 0, ch: 7 }, query: "car" });
  const suggestions = await iconSuggest.getSuggestions(context);
  assert.equal(h.api.isLucideDataLoaded(), true);
  assert.ok(suggestions.length > 0 && suggestions.length <= 10);
  assert.equal(suggestions[0].name, "car");
  iconSuggest.context = { ...context, editor };
  iconSuggest.selectSuggestion(suggestions[0]);
  assert.equal(editor.value, "正文 :car:");
  assert.deepEqual(plain(editor.cursor), { line: 0, ch: 8 });
  assert.equal(iconSuggest.onTrigger({ line: 0, ch: 5 }, new Editor(":zzzz")), null, "Unknown names stop suggesting once data is loaded");
  h.plugin.settings.iconShortcodeSuggest = false;
  assert.equal(iconSuggest.onTrigger({ line: 0, ch: 6 }, new Editor(":smile")), null, "The setting turns suggestions off");
});

test("plugin reads lazy icon data from its folder on desktop and mobile paths", async () => {
  const h = setup();
  const reads = [];
  h.app.vault.adapter = {
    readBinary: async (file) => { reads.push(file); return new Uint8Array([1, 2, 3]).buffer; },
    getBasePath: () => "C:\\Vault\\Notes",
  };
  h.plugin.manifest.dir = "C:\\Vault\\Notes\\.obsidian\\plugins\\slash-plus";
  const bytes = await h.plugin.readPluginFile("lucide-data.json.gz");
  assert.deepEqual(plain([...bytes]), [1, 2, 3]);
  assert.equal(reads.at(-1), ".obsidian/plugins/slash-plus/lucide-data.json.gz");
  // Mobile adapters have no getBasePath and keep the vault-relative folder in manifest.dir.
  h.app.vault.adapter = { readBinary: async (file) => { reads.push(file); return new Uint8Array([4, 5]).buffer; } };
  h.plugin.manifest.dir = ".obsidian/plugins/slash-plus";
  const mobile = await h.plugin.readPluginFile("emoji-data.json.gz");
  assert.deepEqual(plain([...mobile]), [4, 5]);
  assert.equal(reads.at(-1), ".obsidian/plugins/slash-plus/emoji-data.json.gz");
});

test("icon pickers report a notice when the data files are missing", async () => {
  const h = setup();
  h.api.configureIconDataSource(async () => { throw new Error("missing"); });
  await h.run("emoji-emojiall", new Editor("/表情"));
  assert.equal(h.state.modals.length, 0);
  assert.ok(h.state.notices.includes("无法加载图标数据，请重新安装插件文件。"));
  await h.run("emoji-lucide", new Editor("/图标"));
  assert.equal(h.state.modals.length, 0);
  assert.equal(h.state.notices.filter((text) => text === "无法加载图标数据，请重新安装插件文件。").length, 2);
});

test("submenus retain the original snapshot and cancellation preserves the slash token", async () => {
  const h = setup();
  const editor = new Editor("/格式");
  await h.run("format-menu", editor);
  const modal = lastModal(h);
  assert.ok(modal.getItems().some((c) => c.id === "bold"));
  modal.close();
  assert.equal(editor.value, "/格式");
  editor.value += "用户新写内容";
  await modal.onChooseItem(h.command("bold"));
  assert.equal(editor.value, "/格式用户新写内容");
  assert.match(h.state.notices.at(-1), /已变化/);
});

test("native and community dependencies gate extension actions without consuming input", async () => {
  const h = setup();
  for (const id of ["template", "tasks-create", "tasks-edit", "tasks-query", "dv-list", "mb-slider", "map-view", "templater", "tracker-line", "daily-note", "record-start", "slides-start", "outline", "local-graph", "bookmark", "color-highlight"]) {
    const editor = new Editor("/功能\n正文");
    assert.equal(h.plugin.getFeatureState(h.command(id)).available, false, id);
    await h.run(id, editor);
    assert.equal(editor.value, "/功能\n正文", id);
  }
  const enabled = setup({ version: "1.14.0", plugins: ["maps"], core: { bases: true } });
  assert.equal(enabled.plugin.getFeatureState(enabled.command("map-view")).available, true);
  assert.equal(enabled.plugin.getFeatureState(enabled.command("color-highlight")).available, true);
});

test("formatting wraps selected text, including literal cursor markers and code backticks", async () => {
  const h = setup();
  for (const [id, expected] of [["bold", "**原文**"], ["italic", "*原文*"], ["underline", "<u>原文</u>"], ["strike", "~~原文~~"], ["highlight", "==原文=="], ["inline-math", "$原文$"], ["comment", "%%原文%%"]]) {
    const editor = new Editor("前原文后");
    await h.run(id, editor, selectedContext(h, editor, { line: 0, ch: 1 }, { line: 0, ch: 3 }));
    assert.equal(editor.value, `前${expected}后`);
  }
  const marker = new Editor("%%CURSOR%%");
  await h.run("bold", marker, selectedContext(h, marker, { line: 0, ch: 0 }, { line: 0, ch: marker.value.length }));
  assert.equal(marker.value, "**%%CURSOR%%**");
  const code = new Editor("`代码`");
  await h.run("inline-code", code, selectedContext(h, code, { line: 0, ch: 0 }, { line: 0, ch: 4 }));
  assert.equal(code.value, "`` `代码` ``");
  const underline = new Editor("/下划线");
  await h.run("underline", underline);
  assert.equal(underline.value, "<u></u>", "An empty underline tag is inserted when nothing is selected");
  assert.equal(underline.cursor.ch, 3, "The cursor lands between the opening and closing tags");
  assert.equal(h.command("underline").category, "文本格式");
  assert.equal(h.command("underline").icon, "underline");
  for (const query of ["下划线", "underline", "<u>"]) assert.ok(h.suggest.getSuggestions({ query }).some(({ cmd }) => cmd.id === "underline"), query);
});

test("H4-H6 convert selected headings and leave the cursor inside empty formatting", async () => {
  const h = setup();
  for (const level of [4, 5, 6]) {
    const editor = new Editor("## 原标题\n正文");
    await h.run(`h${level}`, editor, selectedContext(h, editor, { line: 0, ch: 0 }, { line: 0, ch: 6 }));
    assert.equal(editor.value, `${"#".repeat(level)} 原标题\n\n正文`);
  }
  const editor = new Editor("/加粗"); await h.run("bold", editor);
  assert.equal(editor.value, "****"); assert.equal(editor.cursor.ch, 2);
});

test("footnotes avoid existing IDs, preserve selection and append multiline definitions", async () => {
  const h = setup();
  const editor = new Editor("原文[^1]\n\n/脚注\n\n[^1]: 已有内容");
  await h.run("footnote", editor, h.context(editor, { line: 2, ch: 0 }, { line: 2, ch: 3 }));
  assert.equal(editor.value.includes("/脚注"), true);
  await lastModal(h).onSubmit({ text: "第一行\n第二行" });
  assert.match(editor.value, /原文\[\^1\]/);
  assert.match(editor.value, /\[\^2\]\n/);
  assert.match(editor.value, /\[\^1\]: 已有内容\n\n\[\^2\]: 第一行\n    第二行\n$/);
  assert.equal(editor.cursor.line, 2);
  const selection = new Editor("说明");
  await h.run("footnote", selection, selectedContext(h, selection, { line: 0, ch: 0 }, { line: 0, ch: 2 }));
  await lastModal(h).onSubmit({ text: "解释" });
  assert.match(selection.value, /^说明\[\^1\]/);
});

test("footnote dialogs reject empty values and stale editor content", async () => {
  const h = setup(); const editor = new Editor("/脚注");
  await h.run("footnote", editor);
  assert.throws(() => lastModal(h).onSubmit({ text: " " }), /脚注内容/);
  editor.value += "更改";
  assert.equal(await lastModal(h).onSubmit({ text: "内容" }), false);
  assert.equal(editor.value, "/脚注更改");
});

test("typed property values are strict and textual numbers remain text", () => {
  const { typedValue } = setup().features;
  assert.equal(typedValue("text", "001"), "001");
  assert.equal(typedValue("number", "2.5"), 2.5);
  assert.equal(typedValue("checkbox", "false"), false);
  assert.equal(JSON.stringify(typedValue("list", "a，b, c")), '["a","b","c"]');
  assert.equal(JSON.stringify(typedValue("tags", "#项目/工作, #学习")), '["项目/工作","学习"]');
  assert.equal(typedValue("date", "2024-02-29"), "2024-02-29");
  assert.equal(typedValue("datetime", "2026-09-10T21:05"), "2026-09-10T21:05");
  for (const [type, value] of [["number", ""], ["number", "Infinity"], ["checkbox", "yes"], ["date", "2026-02-30"], ["datetime", "2026-09-10T25:00"], ["tags", "#123"]]) assert.throws(() => typedValue(type, value), undefined, `${type}:${value}`);
});

test("property insertion preserves YAML comments, values and selected body text", async () => {
  const h = setup();
  const editor = new Editor('---\n# 保留注释\ntitle: "旧标题"\ncount: 9\n---\n\n/属性\n正文');
  await h.run("property", editor, h.context(editor, { line: 6, ch: 0 }, { line: 6, ch: 3 }));
  await lastModal(h).onSubmit({ key: "截止日期", type: "date", value: "2026-10-01" });
  assert.match(editor.value, /# 保留注释\ntitle: "旧标题"\ncount: 9\n/);
  const fm = h.features.splitFrontmatter(editor.value);
  assert.equal(fm.data.截止日期, "2026-10-01");
  assert.equal(fm.data.count, 9); assert.equal(fm.body, "\n\n正文");
  assert.deepEqual(h.state.types, [{ key: "截止日期", widget: "date" }]);
  const selected = new Editor("要保留的正文");
  await h.run("property", selected, selectedContext(h, selected, { line: 0, ch: 0 }, { line: 0, ch: selected.value.length }));
  await lastModal(h).onSubmit({ key: "状态", type: "text", value: "待办" });
  assert.match(selected.value, /要保留的正文$/);
});

test("properties never overwrite existing values or change another note's field type", async () => {
  const h = setup({ types: { count: "number" } });
  const editor = new Editor("/属性"); await h.run("property", editor);
  await assert.rejects(() => lastModal(h).onSubmit({ key: "count", type: "text", value: "覆盖" }), /同名属性/);
  await assert.rejects(() => lastModal(h).onSubmit({ key: "tags", type: "text", value: "a" }), /列表类型/);
  await assert.rejects(() => lastModal(h).onSubmit({ key: "__proto__", type: "text", value: "a" }), /有效属性/);
  assert.equal(editor.value, "/属性"); assert.equal(h.state.types.length, 0);
  const existing = new Editor("---\n状态: 已完成\n---\n/属性");
  await h.run("property", existing, h.context(existing, { line: 3, ch: 0 }, { line: 3, ch: 3 }));
  await assert.rejects(() => lastModal(h).onSubmit({ key: "状态", type: "text", value: "待办" }), /已存在/);
  assert.match(existing.value, /状态: 已完成/); assert.match(existing.value, /\/属性$/);
});

test("reserved list properties use Obsidian's tags and aliases widget types", async () => {
  const h = setup({ types: { tags: "tags", aliases: "aliases", cssclasses: "multitext" } });
  for (const [key, value] of [["tags", "#项目/工作"], ["aliases", "简称,别名"], ["cssclasses", "wide"]]) {
    const editor = new Editor("/属性"); await h.run("property", editor);
    await lastModal(h).onSubmit({ key, type: "list", value });
    const fm = h.features.splitFrontmatter(editor.value);
    assert.ok(Array.isArray(fm.data[key]));
    if (key === "tags") assert.equal(fm.data.tags[0], "项目/工作");
  }
  assert.equal(h.state.types.length, 0);
});

test("root categories stay contiguous and English plugin names search every integration", () => {
  const h = setup();
  const categories = h.api.COMMANDS.filter((cmd, i, all) => i === 0 || all[i - 1].category !== cmd.category).map((c) => c.category);
  assert.equal(new Set(categories).size, categories.length);
  for (const plugin of ["Tasks", "Dataview", "Tracker", "Meta Bind"]) {
    const expected = h.features.flattenCommands(h.api.COMMANDS).filter((cmd) => cmd.dependency?.name === plugin);
    const found = h.suggest.getSuggestions({ query: plugin }).map((item) => item.cmd.id);
    for (const cmd of expected) assert.ok(found.includes(cmd.id));
  }
});

test("reference pickers reject a heading deleted while the picker was open", async () => {
  const metadata = { "笔记.md": { headings: [{ heading: "旧标题", level: 1 }] } };
  const h = setup({ files: ["笔记.md"], metadata }); const editor = new Editor("/引用");
  await h.run("heading-link", editor); await lastModal(h).onChooseItem(h.files.get("笔记.md"));
  const modal = lastModal(h); metadata["笔记.md"].headings = [];
  await modal.onChooseItem(modal.getItems()[0]);
  assert.equal(editor.value, "/引用"); assert.match(h.state.notices.at(-1), /标题或块已变化/);
});

test("templates use the configured folder, expand variables, merge new properties and preserve old fields", async () => {
  const h = setup({ core: { templates: true }, coreOptions: { templates: { folder: "模板", dateFormat: "YYYY年MM月DD日" } }, files: ["模板/日报.md", "其他/不应出现.md"], contents: { "模板/日报.md": '---\n状态: 模板值\n新增: true\n---\n# {{title}}\n{{date:YYYY-MM-DD}} {{time:HH:mm}}\n模板正文' } });
  const editor = new Editor("---\n状态: 已完成\n---\n\n/模板");
  await h.run("template", editor, h.context(editor, { line: 4, ch: 0 }, { line: 4, ch: 3 }));
  const modal = lastModal(h); assert.equal(modal.getItems().length, 1);
  await modal.onChooseItem(modal.getItems()[0]);
  const fm = h.features.splitFrontmatter(editor.value);
  assert.equal(fm.data.状态, "已完成"); assert.equal(fm.data.新增, true);
  assert.match(fm.body, /# 计划\n\d{4}-\d{2}-\d{2} \d{2}:\d{2}\n模板正文/);
  assert.match(h.state.notices.at(-1), /保留已有属性/);
});

test("invalid template YAML and asynchronous edits leave source notes intact", async () => {
  for (const content of ["---\n[invalid\n---\n模板", "---\n- list\n---\n模板"]) {
    const h = setup({ core: { templates: true }, files: ["模板.md"], contents: { "模板.md": content } });
    const editor = new Editor("/模板"); await h.run("template", editor);
    await lastModal(h).onChooseItem(h.files.get("模板.md")); assert.equal(editor.value, "/模板");
  }
  const editor = new Editor("/模板");
  const h = setup({ core: { templates: true }, files: ["模板.md"], contents: { "模板.md": "模板正文" }, onRead: () => { editor.value = "用户正在写作"; } });
  await h.run("template", editor); await lastModal(h).onChooseItem(h.files.get("模板.md"));
  assert.equal(editor.value, "用户正在写作");
});

test("heading and block references preserve link preferences and select full file paths", async () => {
  for (const markdownLinks of [false, true]) {
    const h = setup({ markdownLinks, files: ["资料/笔记.md"], metadata: { "资料/笔记.md": { headings: [{ heading: "章节一", level: 2 }], blocks: { abc: { id: "abc", position: { start: { line: 4 } } } } } } });
    for (const id of ["heading-link", "heading-embed", "block-link", "block-embed"]) {
      const editor = new Editor("/引用"); await h.run(id, editor);
      await lastModal(h).onChooseItem(h.files.get("资料/笔记.md"));
      await lastModal(h).onChooseItem(lastModal(h).getItems()[0]);
      const subpath = id.startsWith("heading") ? "#章节一" : "#^abc";
      assert.ok(editor.value.includes(markdownLinks ? encodeURI(subpath) : subpath));
      assert.equal(editor.value.startsWith("!"), id.endsWith("embed"));
    }
  }
});

test("removed reference files and notes without blocks do not consume input", async () => {
  const h = setup({ files: ["笔记.md"] }); const editor = new Editor("/块引用");
  await h.run("block-link", editor); await lastModal(h).onChooseItem(h.files.get("笔记.md"));
  assert.equal(editor.value, "/块引用"); assert.match(h.state.notices.at(-1), /块 ID/);
  await h.run("heading-link", editor); const file = h.files.get("笔记.md"); h.files.delete(file.path);
  await lastModal(h).onChooseItem(file); assert.equal(editor.value, "/块引用");
});

test("PDF selection filters files, validates pages and generates a source-aware embed", async () => {
  const h = setup({ files: ["附件/a.pdf", "附件/b.mp3", "附件/c.mp4"] }); const editor = new Editor("/PDF");
  await h.run("pdf", editor); assert.equal(lastModal(h).getItems().length, 1);
  await lastModal(h).onChooseItem(h.files.get("附件/a.pdf"));
  for (const page of ["0", "-1", "1.5", "Infinity", "9007199254740992"]) assert.throws(() => lastModal(h).onSubmit({ page }), /正整数/);
  assert.equal(editor.value, "/PDF");
  await lastModal(h).onSubmit({ page: "3" });
  assert.equal(editor.value, "![[附件/a.pdf#page=3]]\n");
  assert.equal(h.state.linkSource, "Notes/计划.md");
  for (const [kind, file] of [["audio", "附件/b.mp3"], ["video", "附件/c.mp4"]]) {
    const media = new Editor("/媒体"); await h.run(kind, media);
    assert.equal(lastModal(h).getItems().length, 1); await lastModal(h).onChooseItem(h.files.get(file));
    assert.equal(media.value, `![[${file}]]\n`);
  }
});

test("extracting selected content creates a unique file and replaces only the selection", async () => {
  const h = setup({ files: ["Notes/计划 - 摘录.md"] }); const editor = new Editor("前文\n摘录正文\n后文");
  await h.run("extract-note", editor, selectedContext(h, editor, { line: 1, ch: 0 }, { line: 1, ch: 4 }));
  await lastModal(h).onSubmit({ title: "摘录" });
  assert.equal(h.state.created[0].content, "摘录正文\n");
  assert.equal(editor.value, "前文\n[[Notes/计划 - 摘录 2.md]]\n后文");
});

test("slash extraction chooses existing paragraphs and removes only the query and chosen paragraph", async () => {
  const h = setup(); const editor = new Editor("---\ntitle: 原标题\n---\n\n第一段\n\n第二段\n\n/提取");
  await h.run("extract-note", editor, h.context(editor, { line: 8, ch: 0 }, { line: 8, ch: 3 }));
  const modal = lastModal(h); assert.equal(modal.getItems().length, 2);
  await modal.onChooseItem(modal.getItems()[1]); await lastModal(h).onSubmit({ title: "片段" });
  assert.match(editor.value, /title: 原标题/); assert.match(editor.value, /第一段/);
  assert.doesNotMatch(editor.value, /第二段|\/提取/);
  assert.match(editor.value, /\[\[Notes\/计划 - 片段.md\]\]/);
});

test("failed or racing note extraction never destroys selected content", async () => {
  const failure = setup({ createFailure: true }); const editor = new Editor("原文");
  await failure.run("extract-note", editor, selectedContext(failure, editor, { line: 0, ch: 0 }, { line: 0, ch: 2 }));
  await assert.rejects(() => lastModal(failure).onSubmit({ title: "摘录" })); assert.equal(editor.value, "原文");
  const changed = new Editor("原文"); const h = setup({ onCreate: () => { changed.value = "新的原文"; } });
  await h.run("extract-note", changed, selectedContext(h, changed, { line: 0, ch: 0 }, { line: 0, ch: 2 }));
  await lastModal(h).onSubmit({ title: "摘录" }); assert.equal(changed.value, "新的原文");
  assert.equal(h.state.created[0].content, "原文\n"); assert.match(h.state.notices.at(-1), /已创建/);
});

test("shortcuts invoke verified native IDs and palette commands preserve selections", async () => {
  const entries = { "daily-note": ["daily-notes", "daily-notes"], "record-start": ["audio-recorder", "audio-recorder:start"], "record-stop": ["audio-recorder", "audio-recorder:stop"], "slides-start": ["slides", "slides:start"], outline: ["outline", "outline:open"], "local-graph": ["graph", "graph:open-local"], bookmark: ["bookmarks", "bookmarks:bookmark-current-view"] };
  for (const [id, [core, commandId]] of Object.entries(entries)) {
    const h = setup({ core: { [core]: true }, commands: { [commandId]: () => true } }); const editor = new Editor("/操作");
    await h.run(id, editor); assert.deepEqual(h.state.commands, [commandId]); assert.equal(editor.value, "");
    const selection = new Editor("保留原文");
    await h.run(id, selection, selectedContext(h, selection, { line: 0, ch: 0 }, { line: 0, ch: 4 }));
    assert.equal(selection.value, "保留原文"); assert.ok(selection.selected);
  }
});

test("Tasks honor the global filter and reject incompatible serializer formats", async () => {
  const h = setup({ plugins: ["obsidian-tasks-plugin"], pluginData: { "obsidian-tasks-plugin": { globalFilter: "#task" } } }); const editor = new Editor("/高级任务");
  await h.run("tasks-create", editor);
  await lastModal(h).onSubmit({ text: "复盘", due: "2026-09-11", repeat: "every week", priority: "⏫" });
  assert.equal(editor.value, "- [ ] #task 复盘 ⏫ 🔁 every week 📅 2026-09-11\n");
  const other = setup({ plugins: ["obsidian-tasks-plugin"], pluginData: { "obsidian-tasks-plugin": { taskFormat: "dataview" } } });
  const untouched = new Editor("/任务"); await other.run("tasks-create", untouched);
  await assert.rejects(() => lastModal(other).onSubmit({ text: "复盘", due: "", repeat: "", priority: "" }), /创建或编辑任务/);
  assert.equal(untouched.value, "/任务");
});

test("Dataview queries quote folder names and generate all five supported query types", async () => {
  const h = setup({ plugins: ["dataview"] });
  for (const kind of ["list", "table", "task", "calendar", "stats"]) {
    const editor = new Editor("/查询"); await h.run(`dv-${kind}`, editor);
    await lastModal(h).onSubmit({ folder: '资料/含"引号' });
    assert.match(editor.value, /^```dataview\n/);
    assert.ok(editor.value.includes(`FROM ${JSON.stringify('资料/含"引号')}`));
  }
  assert.doesNotMatch(h.features.buildDataview("list", ""), /FROM/);
});

test("Meta Bind controls validate bindings, dropdown options and numeric ranges", () => {
  const { buildControl } = setup().features;
  assert.equal(buildControl("slider", { key: "进度", min: "0", max: "100" }), "`INPUT[slider(minValue(0), maxValue(100)):进度]`");
  assert.equal(buildControl("inlineSelect", { key: "状态", options: "待办,完成" }), "`INPUT[inlineSelect(option(待办), option(完成)):状态]`");
  for (const input of ["text", "number", "datePicker", "toggle"]) assert.equal(buildControl(input, { key: "属性" }), `\`INPUT[${input}:属性]\``);
  assert.throws(() => buildControl("slider", { key: "进度", min: "100", max: "1" }), /最小值/);
  assert.throws(() => buildControl("text", { key: "x]:evil" }), /属性名/);
  assert.throws(() => buildControl("inlineSelect", { key: "状态", options: "a), option(b)" }), /选项/);
});

test("Meta Bind command buttons use an actual chosen command without executing it", async () => {
  const h = setup({ plugins: ["obsidian-meta-bind-plugin"], commands: { "daily-notes": () => true } }); const editor = new Editor("/按钮");
  await h.run("mb-button", editor); await lastModal(h).onChooseItem(lastModal(h).getItems()[0]);
  await lastModal(h).onSubmit({ label: "今日日记" });
  const config = yaml.parse(editor.value.split("\n").slice(1, -2).join("\n"));
  assert.equal(config.actions[0].command, "daily-notes"); assert.equal(config.label, "今日日记");
  assert.equal(h.state.commands.length, 0);
});

test("map coordinates validate ranges and reject existing properties", async () => {
  const h = setup(); const editor = new Editor("/坐标"); await h.run("map-coordinate", editor);
  for (const values of [{ lat: "", lng: "0" }, { lat: "91", lng: "0" }, { lat: "0", lng: "181" }]) assert.throws(() => lastModal(h).onSubmit(values), /有效经纬度/);
  await lastModal(h).onSubmit({ lat: "31.23", lng: "121.47" });
  assert.equal(h.features.splitFrontmatter(editor.value).data.coordinates, "31.23, 121.47");
  const map = setup({ plugins: ["maps"] }); const view = new Editor("/地图"); await map.run("map-view", view);
  assert.equal(map.state.serialized[0].views[0].coordinates, "note.coordinates");
  assert.equal(map.state.serialized[0].views[0].type, "map");
});

test("Tracker presets use daily-note settings and valid YAML for all chart modes", async () => {
  const h = setup({ plugins: ["obsidian-tracker"], coreOptions: { "daily-notes": { folder: "日记", format: "YYYYMMDD" } } });
  for (const chart of ["month", "line", "bar"]) {
    const editor = new Editor("/追踪"); await h.run(`tracker-${chart}`, editor); const modal = lastModal(h);
    assert.equal(modal.values.folder, "日记"); assert.equal(modal.values.format, "YYYYMMDD");
    await modal.onSubmit(modal.values);
    const parsed = yaml.parse(editor.value.split("\n").slice(1, -2).join("\n"));
    assert.ok(parsed[chart]); assert.equal(parsed.folder, "日记"); assert.equal(parsed.dateFormat, "YYYYMMDD");
  }
});

test("dynamic search fences cannot be prematurely closed by user input", async () => {
  const h = setup(); const editor = new Editor("/搜索"); await h.run("query", editor);
  await lastModal(h).onSubmit({ query: 'path:"资料"\n```\n其他内容' });
  assert.match(editor.value, /^````query\n/); assert.match(editor.value, /\n````\n$/);
});

test("callouts support semantic styles and default collapsed or expanded content", async () => {
  const h = setup();
  for (const fold of ["-", "+", ""]) {
    const editor = new Editor("说明\n第二行");
    await h.run("fold-callout", editor, selectedContext(h, editor, { line: 0, ch: 0 }, { line: 1, ch: 3 }));
    const styleField = lastModal(h).fields.find((field) => field.key === "style");
    for (const style of Object.keys(styleField.options)) assert.equal(typeof styleField.icons[style], "string", style);
    assert.equal(styleField.icons.warning, "triangle-alert");
    const foldField = lastModal(h).fields.find((field) => field.key === "fold");
    assert.deepEqual(JSON.parse(JSON.stringify(foldField.icons)), { "-": "chevrons-down-up", "+": "chevrons-up-down", "": "minus" });
    assert.equal(foldField.wideTiles, true);
    await lastModal(h).onSubmit({ style: "warning", fold, title: "注意" });
    assert.equal(editor.value, `> [!warning]${fold} 注意\n> 说明\n> 第二行\n`);
  }
});

test("fold-callout style and fold choices render as a flat single-select icon grid", () => {
  const h = setup({ setIcon: (el, id) => { el.icon = id; } });
  const fakeEl = (tag = "div") => ({ tag, children: [], attrs: {}, listeners: {}, text: "", icon: "", classes: new Set(),
    createEl(tagName, options = {}) { const el = fakeEl(tagName); el.cls = options.cls; el.attrs = { ...(options.attr || {}) }; if (options.text) el.text = options.text; this.children.push(el); return el; },
    createDiv(options = {}) { return this.createEl("div", options); },
    createSpan(options = {}) { return this.createEl("span", options); },
    empty() { this.children = []; },
    addClass(name) { this.classes.add(name); },
    toggleClass(name, on) { if (on) this.classes.add(name); else this.classes.delete(name); },
    setAttribute(key, value) { this.attrs[key] = value; },
    addEventListener(type, fn) { this.listeners[type] = fn; },
  });
  const setting = { controlEl: fakeEl(), settingEl: fakeEl() };
  const field = { key: "style", label: "样式", value: "note", options: { note: "笔记", warning: "警告" }, icons: { note: "pencil", warning: "triangle-alert" } };
  const modal = { values: { style: "note" } };
  h.features.FieldsModal.prototype.addIconGrid.call(modal, setting, field);
  assert.equal(setting.settingEl.classes.has("fscn-tile-setting"), true);
  const grid = setting.controlEl.children[0];
  assert.equal(grid.cls, "fscn-option-grid");
  assert.equal(grid.attrs.role, "radiogroup");
  const tiles = grid.children;
  assert.equal(tiles.length, 2);
  assert.deepEqual(tiles.map((tile) => tile.attrs.role), ["radio", "radio"]);
  assert.deepEqual(tiles.map((tile) => tile.children[0].icon), ["pencil", "triangle-alert"]);
  assert.deepEqual(tiles.map((tile) => tile.children[1].text), ["笔记", "警告"]);
  assert.deepEqual(tiles.map((tile) => tile.attrs["aria-checked"]), ["true", "false"]);
  assert.equal(tiles[0].classes.has("is-selected"), true);
  tiles[1].listeners.click();
  assert.equal(modal.values.style, "warning");
  assert.deepEqual(tiles.map((tile) => tile.attrs["aria-checked"]), ["false", "true"]);
  assert.equal(tiles[0].classes.has("is-selected"), false);
  assert.equal(tiles[1].classes.has("is-selected"), true);
});

test("date/time format choices and custom formats insert actual local values", async () => {
  const h = setup(); const editor = new Editor("/日期"); await h.run("datetime", editor);
  await lastModal(h).onChooseItem(lastModal(h).getItems()[0]);
  assert.match(editor.value, /^\d{4}-\d{2}-\d{2}$/);
  const custom = new Editor("/时间"); await h.run("datetime", custom);
  await lastModal(h).onChooseItem(lastModal(h).getItems().at(-1));
  await lastModal(h).onSubmit({ format: "[今天是]YYYY年MM月DD日" });
  assert.match(custom.value, /^今天是\d{4}年\d{2}月\d{2}日$/);
});

test("release bundle has no local runtime module dependency", () => {
  assert.doesNotMatch(source, /require\(["']\.\//);
  assert.ok(source.includes("ExtraFeatures"));
});

test("native slash triggers after blank space and exits when a space ends the query", () => {
  const h = setup();
  for (const value of ["正文 /保存", "正文\t/scf", " /设置"]) {
    const editor = new Editor(value);
    assert.ok(h.suggest.onTrigger({ line: 0, ch: value.length }, editor));
  }
  for (const value of ["正文/保存", "https://example.com/", "/保存 ", "/one/two"]) {
    assert.equal(h.suggest.onTrigger({ line: 0, ch: value.length }, new Editor(value)), null);
  }
  h.plugin.settings.lineStartOnly = true;
  assert.equal(h.suggest.onTrigger({ line: 0, ch: 6 }, new Editor("正文 /保存")), null);
});

test("fuzzy search finds translated commands and preserves all original root entries", () => {
  const commands = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`test:${i}`, () => true]));
  commands["editor:save-file"] = () => true;
  const h = setup({ commands, commandNames: { "editor:save-file": "保存当前文件" }, settings: { pinnedCommandIds: ["test:10", "test:8"], recentCommandIds: ["test:3", "test:4", "test:5", "test:6", "test:7"] } });
  assert.equal(h.suggest.getSuggestions({ query: "scf" })[0].cmd.commandId, "editor:save-file");
  const root = h.suggest.getSuggestions({ query: "" }).map(({ cmd }) => cmd);
  const quick = root.filter((cmd) => cmd.action === "native-command");
  assert.equal(quick.length, 6);
  assert.deepEqual(Array.from(quick.slice(0, 3), (cmd) => cmd.commandId), ["test:10", "test:8", "test:3"]);
  assert.ok(root.some((cmd) => cmd.action === "command-browser"));
  h.api.COMMANDS.forEach((cmd) => assert.ok(root.some((entry) => entry.id === cmd.id), cmd.id));
  assert.equal(h.state.commands.length, 0, "Search must never execute commands");
  h.plugin.settings.nativeCommandSearch = false;
  assert.equal(h.suggest.getSuggestions({ query: "scf" }).length, 0);
  h.plugin.settings.showRecentCommands = false;
  assert.equal(h.suggest.getSuggestions({ query: "" }).filter(({ cmd }) => cmd.action === "native-command").length, 2);
});

test("all-commands dialog cancellation preserves slash text and stale source blocks execution", () => {
  const h = setup({ commands: { "app:open-settings": () => true } });
  const editor = new Editor("/命令\n已有文字");
  h.suggest.context = h.context(editor);
  h.suggest.selectSuggestion({ cmd: h.api.ALL_COMMANDS });
  const modal = lastModal(h);
  assert.equal(editor.value, "/命令\n已有文字");
  modal.close();
  assert.equal(editor.value, "/命令\n已有文字");
  editor.replaceRange("新内容", { line: 1, ch: 0 });
  modal.onChooseItem(modal.getItems()[0]);
  assert.equal(h.state.commands.length, 0);
  assert.equal(editor.value, "/命令\n新内容已有文字");
});

test("native commands consume only the slash query, record success and restore failed queries", async () => {
  let observed;
  const editor = new Editor("正文 /保存\n尾部");
  const h = setup({ commands: { "editor:save-file": () => { observed = editor.value; return true; } } });
  const cmd = h.api.rankedCommands(h.plugin, "scf")[0];
  h.plugin.dispatchCommand(cmd, h.context(editor, { line: 0, ch: 3 }, { line: 0, ch: 6 }));
  assert.equal(observed, "正文 \n尾部");
  assert.equal(editor.value, observed);
  assert.equal(h.plugin.settings.recentCommandIds[0], "editor:save-file");
  const failed = setup({ commands: { "test:fail": () => false } });
  const original = new Editor("/失败");
  failed.plugin.dispatchCommand(failed.api.rankedCommands(failed.plugin)[0], failed.context(original));
  assert.equal(original.value, "/失败");
  assert.equal(failed.plugin.settings.recentCommandIds.length, 0);
});

test("commands disappearing after search and command failures cannot overwrite user edits", () => {
  const h = setup({ commands: { "test:gone": () => true } });
  const cmd = h.api.rankedCommands(h.plugin)[0];
  h.app.commands.listCommands = () => [];
  const editor = new Editor("/gone");
  h.plugin.dispatchCommand(cmd, h.context(editor));
  assert.equal(editor.value, "/gone");
  assert.equal(h.state.commands.length, 0);
  const edited = new Editor("/fail");
  const failure = setup({ commands: { "test:fail": () => { edited.replaceRange("第三方内容", { line: 0, ch: 0 }); throw new Error("Late failure"); } } });
  failure.plugin.dispatchCommand(failure.api.rankedCommands(failure.plugin)[0], failure.context(edited));
  assert.equal(edited.value, "第三方内容");
});

test("native command launcher preserves selected text for editor callbacks", () => {
  const editor = new Editor("保留这段正文");
  let observed;
  const h = setup({ commands: { "test:selection": () => { observed = { value: editor.value, selected: editor.selected }; return true; } } });
  const ctx = selectedContext(h, editor, { line: 0, ch: 2 }, { line: 0, ch: 4 });
  h.plugin.openCommands(ctx);
  lastModal(h).onChooseItem(lastModal(h).getItems()[0]);
  assert.equal(observed.value, "保留这段正文");
  assert.equal(observed.selected.from.ch, 2);
  assert.equal(observed.selected.to.ch, 4);
});

test("core slash coexistence changes only SlashPlus priority and safely tolerates missing internals", () => {
  const h = setup(), before = {}, after = {}, core = {}, ours = {};
  h.app.internalPlugins.getPluginById = () => ({ instance: { suggest: core } });
  const list = [before, core, after, ours]; h.app.workspace.editorSuggest = { suggests: list };
  h.api.preferSlashPlus(h.app, ours);
  assert.deepEqual(list, [before, ours, core, after]);
  list.splice(list.indexOf(ours), 1);
  assert.deepEqual(list, [before, core, after]);
  assert.doesNotThrow(() => h.api.preferSlashPlus({ workspace: {} }, ours));
  assert.equal(h.api.availableCommands({}).length, 0);
  assert.equal(h.api.availableCommands({ commands: { listCommands() { throw new Error("Unloading"); } } }).length, 0);
});

test("native pin and recent migration copies data without changing the core plugin", () => {
  const h = setup();
  const palette = { options: { pinned: ["editor:save-file"] }, recentCommands: ["app:open-settings"] };
  const imported = h.api.coreCommandHistory({ internalPlugins: { getPluginById: () => ({ instance: palette }) } });
  assert.equal(imported.pinnedCommandIds[0], "editor:save-file");
  assert.equal(imported.recentCommandIds[0], "app:open-settings");
  imported.pinnedCommandIds.push("test:only-slash-plus");
  imported.recentCommandIds.length = 0;
  assert.deepEqual(palette.options.pinned, ["editor:save-file"]);
  assert.equal(palette.recentCommands.length, 1);
  assert.equal(h.api.coreCommandHistory({}).pinnedCommandIds.length, 0);
});

test("Enter on a focused pin never executes its command; normal activation forwards modifiers", () => {
  const h = setup({ commands: { "test:run": () => true } });
  let clicks = 0, prevented = 0;
  const event = { type: "keydown", key: "Enter", target: { closest: () => ({ click: () => clicks++ }) }, preventDefault: () => prevented++, stopPropagation() {} };
  h.suggest.context = h.context(new Editor("/test"));
  h.suggest.selectSuggestion({ cmd: h.api.rankedCommands(h.plugin)[0] }, event);
  assert.equal(clicks, 1);
  assert.equal(prevented, 1);
  assert.equal(h.state.commands.length, 0);
  const normal = { type: "keydown", key: "Enter", metaKey: true };
  h.suggest.selectSuggestion({ cmd: h.api.rankedCommands(h.plugin)[0] }, normal);
  assert.equal(h.state.commands.length, 1);
  assert.equal(h.state.events[0], normal);
});

test("all eleven diagrams parse with the Mermaid engine shipped in local Obsidian", async (t) => {
  const fs = require("node:fs");
  const asarPath = process.env.OBSIDIAN_ASAR || "/Applications/Obsidian.app/Contents/Resources/obsidian.asar";
  if (!fs.existsSync(asarPath)) { t.skip("Set OBSIDIAN_ASAR to validate against an installed Obsidian"); return; }
  const buffer = fs.readFileSync(asarPath);
  const header = JSON.parse(buffer.subarray(16, 16 + buffer.readUInt32LE(12)));
  const entry = header.files["lib"].files["mermaid.min.js"];
  const start = 8 + buffer.readUInt32LE(4) + Number(entry.offset);
  const { Window } = await import("happy-dom");
  const window = new Window({ settings: { enableJavaScriptEvaluation: true } });
  window.structuredClone = structuredClone;
  try {
    vm.runInContext(buffer.subarray(start, start + entry.size).toString(), vm.createContext(window));
    window.mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
    const h = setup();
    const snippets = [...["gantt", "mindmap", "flowchart", "class", "sequence", "state"].map((kind) => h.api.buildDiagramSnippet(kind)), ...["pie", "bar", "line", "timeline", "er"].map((kind) => h.features.buildChart(kind))];
    for (const snippet of snippets) {
      const content = snippet.replace(/%%CURSOR%%/g, "").split("\n").slice(1, -1).join("\n");
      assert.ok(await window.mermaid.parse(content), content.split("\n")[0]);
    }
  } finally { await window.happyDOM.close(); }
});

// This fixture was captured from the working 1.1.1 bundle before extracting UI text.
const preI18n = require("./fixtures/pre-i18n.json");
const plain = (value) => JSON.parse(JSON.stringify(value));

test("i18n keeps the entire command catalog, order, actions and Chinese display compatible", () => {
  for (const language of ["zh-CN", "en"]) {
    const h = setup({ settings: { language } });
    // The Spreadsheet and Internal link commands were intentionally removed from this build.
    const expectedIds = preI18n.rootIds.filter((id) => !["spreadsheet", "internal-link"].includes(id));
    const underline = { id: "underline", label: "下划线", icon: "underline", description: "为选中文本添加下划线（<u></u>）；未选中时插入空标签", action: "extra", keywords: ["下划线", "u", "underline", "html"], wrap: ["<u>", "</u>"], category: "文本格式" };
    const expectedCommands = preI18n.commands.filter((command) => !["spreadsheet", "internal-link"].includes(command.id)).map((command) => ({ ...command }));
    const formatMenu = expectedCommands.find((command) => command.id === "format-menu");
    formatMenu.childIds = [...formatMenu.childIds];
    formatMenu.childIds.splice(formatMenu.childIds.indexOf("italic") + 1, 0, "underline");
    formatMenu.description = formatMenu.description.replace("斜体 · 删除线", "斜体 · 下划线 · 删除线");
    expectedCommands.splice(expectedCommands.findIndex((command) => command.id === "italic") + 1, 0, underline);
    const emojiMenu = { id: "emoji-menu", label: "表情", icon: "smile", category: "高级", action: "group", description: "Emojiall 表情 · Lucide 图标", childIds: ["emoji-emojiall", "emoji-lucide"] };
    const emojiEmojiall = { id: "emoji-emojiall", label: "Emojiall 表情", icon: "smile", description: "从 Emojiall 选择表情并插入表情字符", action: "extra", keywords: ["表情", "表情符号", "emoji", "emojiall", "笑脸"], picker: "emojis", category: "表情" };
    const emojiLucide = { id: "emoji-lucide", label: "Lucide 图标", icon: "shapes", description: "从 Lucide 选择图标，插入在阅读视图和实时预览中显示为图标的 :图标名: 短代码", action: "extra", keywords: ["图标", "icon", "lucide", "短代码", "shortcode"], picker: "lucide", category: "表情" };
    expectedCommands.splice(expectedCommands.findIndex((command) => command.id === "video") + 1, 0, emojiMenu, emojiEmojiall, emojiLucide);
    expectedIds.splice(expectedIds.indexOf("media-menu") + 1, 0, "emoji-menu");
    assert.deepEqual(Array.from(h.api.COMMANDS, (c) => c.id), expectedIds);
    const current = h.features.flattenCommands([h.api.ALL_COMMANDS, ...h.api.COMMANDS]);
    assert.equal(current.length, expectedCommands.length);
    for (let i = 0; i < current.length; i++) {
      const { children, label, description, keywords, ...data } = plain(current[i]);
      const { childIds, label: oldLabel, description: oldDescription, keywords: oldKeywords, ...oldData } = expectedCommands[i];
      if (data.dependency) delete data.dependency.name;
      if (oldData.dependency) oldData.dependency = { ...oldData.dependency }; // Keep the fixture intact.
      if (oldData.dependency) delete oldData.dependency.name;
      assert.deepEqual(data, oldData, `${language}: action data for ${current[i].id}`);
      assert.deepEqual(children?.map((c) => c.id), childIds, `${language}: submenu order`);
      if (language === "zh-CN") {
        assert.equal(label, oldLabel, current[i].id);
        assert.equal(description, oldDescription, current[i].id);
      } else {
        assert.doesNotMatch(label, /[\p{Script=Han}]/u, current[i].id);
        assert.doesNotMatch(h.api.categoryLabel(current[i].category || ""), /[\p{Script=Han}]/u, current[i].id);
      }
      for (const term of oldKeywords || []) assert.ok(keywords.includes(term), `Preserve keyword ${term}`);
    }
    assert.deepEqual(Array.from(h.api.CALLOUT_ICON_PRESETS), preI18n.calloutPresets.map(([id]) => id));
    const { language: preference, selectionToolbar, disabledCommands, commandOrder, iconShortcodeSuggest, ...defaults } = plain(h.api.DEFAULT_SETTINGS);
    assert.equal(selectionToolbar, true);
    assert.equal(iconShortcodeSuggest, true);
    assert.equal(preference, "auto");
    assert.deepEqual(disabledCommands, []);
    assert.deepEqual(commandOrder, []);
    const { spreadsheetCommandId: removedSpreadsheetSetting, ...legacyDefaults } = preI18n.defaultSettings;
    assert.equal(removedSpreadsheetSetting, "");
    assert.deepEqual(defaults, legacyDefaults);
  }
});

test("i18n preserves every Mermaid, Bases, Dataview and control template byte for byte", () => {
  for (const language of ["zh-CN", "en"]) {
    const h = setup({ settings: { language } });
    for (const [kind, output] of Object.entries(preI18n.diagrams)) assert.equal(h.api.buildDiagramSnippet(kind, new Date(2026, 8, 11)), output);
    for (const [kind, output] of Object.entries(preI18n.charts)) assert.equal(h.features.buildChart(kind), output);
    for (const { file, type, output } of preI18n.bases) assert.equal(h.api.buildBaseSnippet(type, file), output);
    for (const { kind, folder, output } of preI18n.dataview) assert.equal(h.features.buildDataview(kind, folder), output);
    for (const { input, values, output } of preI18n.controls) assert.equal(h.features.buildControl(input, values), output);
  }
});

test("all four slash triggers and bilingual searches work in either interface language", () => {
  for (const language of ["zh-CN", "en"]) {
    const h = setup({ settings: { language } });
    for (const trigger of ["/", "／", "、", "\\"]) for (const word of ["标题", "heading", "h1"]) {
      const editor = new Editor(`  ${trigger}${word}`), context = h.suggest.onTrigger({ line: 0, ch: editor.value.length }, editor);
      assert.equal(context.start.ch, 2);
      assert.equal(context.query, word);
      const ids = h.suggest.getSuggestions(context).map(({ cmd }) => cmd.id);
      for (const id of word === "h1" ? ["h1"] : ["h1", "h2", "h3"]) assert.ok(ids.includes(id), `${language}: ${trigger}${word} → ${id}`);
      assert.equal(editor.value, `  ${trigger}${word}`);
    }
    for (const [query, id] of [["callout", "callout"], ["提示块", "callout"], ["numbered", "ol"], ["bullet", "ul"], ["音频", "audio"], ["audio", "audio"], ["properties", "property"]]) {
      assert.ok(h.suggest.getSuggestions({ query }).some(({ cmd }) => cmd.id === id), `${language}: ${query}`);
    }
  }
});

test("plugin startup and declarative language settings preserve saved values and refresh immediately", async () => {
  const saved = { aiCommandId: "ai:write", spreadsheetCommandId: "sheet:insert", lineStartOnly: true, nativeCommandSearch: false, showRecentCommands: false, pinnedCommandIds: ["custom:one"], recentCommandIds: ["custom:two"], customCalloutIcons: { "fscn-star": { kind: "lucide", value: "star" } }, futureSetting: { keep: "原配置" } };
  const h = setup({ saved, obsidianLanguage: "zh" });
  h.obsidian.getIcon = () => null;
  Object.assign(h.app.workspace, { onLayoutReady() {}, on() {} });
  await h.plugin.onload();
  assert.equal(h.plugin.settings.language, "auto");
  for (const key of Object.keys(saved)) assert.deepEqual(plain(h.plugin.settings[key]), saved[key]);
  const tab = h.state.settingTab;
  assert.equal(tab.getSettingDefinitions()[0].name, "语言");
  assert.deepEqual(plain(tab.getSettingDefinitions()[0].control.options), { auto: "跟随 Obsidian", "zh-CN": "简体中文", en: "English" });
  const suggest = h.state.registeredSuggest;
  const originalCommands = h.state.registeredCommands.map((c) => ({ id: c.id, callback: c.editorCallback }));
  const openForm = await h.run("property", new Editor("/属性"));
  openForm.values.key = "ExistingProperty";
  await tab.setControlValue("language", "en");
  assert.equal(tab.definitions[0].name, "Language");
  assert.equal(tab.definitions[0].control.options.auto, "Follow Obsidian");
  assert.equal(h.state.saved.language, "en");
  for (const key of Object.keys(saved)) assert.deepEqual(h.state.saved[key], saved[key]);
  assert.equal(suggest.getSuggestions({ query: "h1" })[0].cmd.label, "Heading 1");
  assert.equal(suggest.instructions[0].purpose, "Select");
  assert.equal(openForm.values.key, "ExistingProperty", "An open form must retain its input and state");
  assert.ok(!openForm.closed);
  assert.equal(h.state.registeredCommands[0].name, "SlashPlus: Open insert menu (supports selected text)");
  h.state.registeredCommands.forEach((c, i) => { assert.equal(c.id, originalCommands[i].id); assert.equal(c.editorCallback, originalCommands[i].callback); });
  const newForm = await h.run("property", new Editor("/property"));
  assert.equal(newForm.title, "Add property");
  assert.deepEqual(plain(newForm.fields[1].options), { text: "Text", list: "List", number: "Number", checkbox: "Checkbox", date: "Date", datetime: "Date and time", tags: "Tags" });
  await tab.setControlValue("language", "zh-CN");
  assert.equal(tab.definitions[0].name, "语言");
  assert.equal(suggest.getSuggestions({ query: "heading" }).find(({ cmd }) => cmd.id === "h1").cmd.label, "一级标题");
  await tab.setControlValue("language", "auto");
  assert.equal(h.plugin.settings.language, "auto");
  assert.equal(h.api.getCurrentLocale(), "zh-CN");
});

test("native command names follow language across all commands, pinned, recent and settings", async () => {
  const names = {
    "editor:toggle-comments": ["注释/取消注释", "Toggle comment"],
    "editor:toggle-bullet-list": ["无序列表", "Toggle bullet list"],
    "editor:toggle-numbered-list": ["有序列表", "Toggle numbered list"],
    "editor:download-attachments": ["下载当前文件内的所有附件", "Download attachments in current file"],
    "editor:save-file": ["保存当前文件", "Save current file"],
    "workspace:toggle-pin": ["解锁/锁定", "Toggle pin"],
    "workspace:split-vertical": ["左右分屏", "Split right"],
    "workspace:split-horizontal": ["上下分屏", "Split down"],
    "workspace:toggle-stacked-tabs": ["堆叠/取消堆叠标签页", "Toggle stacked tabs"],
  };
  const ids = Object.keys(names), pins = ids.slice(0, 3), recent = ids.slice(3, 5);
  const h = setup({
    obsidianLanguage: "zh-CN",
    settings: { language: "zh-CN", pinnedCommandIds: pins, recentCommandIds: recent },
    commands: Object.fromEntries(ids.map((id) => [id, () => true])),
    commandNames: Object.fromEntries(ids.map((id) => [id, names[id][0]])),
  });
  const tab = new h.api.SlashPlusSettingTab(h.app, h.plugin);
  const registry = plain(h.app.commands.listCommands());
  for (const language of ["en", "zh-CN", "auto", "en"]) {
    await tab.setControlValue("language", language);
    const index = language === "en" ? 1 : 0;
    const editor = new Editor("/commands");
    const modal = new h.api.CommandMenu(h.plugin, h.context(editor));
    for (const cmd of modal.getItems()) {
      assert.equal(cmd.label, names[cmd.commandId][index]);
      for (const query of names[cmd.commandId]) {
        assert.ok(modal.getSuggestions(query).some(({ item }) => item.commandId === cmd.commandId));
        assert.ok(h.suggest.getSuggestions({ query }).some(({ cmd: item }) => item.commandId === cmd.commandId));
      }
    }
    const quick = h.suggest.getSuggestions({ query: "" }).filter(({ cmd }) => cmd.action === "native-command");
    assert.deepEqual(Array.from(quick, ({ cmd }) => cmd.commandId), [...pins, ...recent]);
    for (const { cmd } of quick) {
      assert.equal(cmd.label, names[cmd.commandId][index]);
      assert.equal(cmd.category, pins.includes(cmd.commandId) ? "置顶命令" : "最近使用");
    }
    for (const id of pins) assert.ok(tab.definitions.some((entry) => entry.name.includes(names[id][index])));
    assert.deepEqual(plain(h.plugin.settings.pinnedCommandIds), pins);
    assert.deepEqual(plain(h.plugin.settings.recentCommandIds), recent);
    assert.deepEqual(plain(h.app.commands.listCommands()), registry, "Do not modify the host registry");
    assert.equal(h.state.commands.length, 0);
    assert.equal(editor.value, "/commands");
  }
  const editor = new Editor("/save");
  const modal = new h.api.CommandMenu(h.plugin, h.context(editor));
  modal.onChooseItem(modal.getSuggestions("保存当前文件")[0].item);
  assert.deepEqual(h.state.commands, ["editor:save-file"]);
  assert.equal(editor.value, "");
  assert.equal(h.plugin.settings.recentCommandIds[0], "editor:save-file");
  assert.deepEqual(plain(h.plugin.settings.pinnedCommandIds), pins);
});

test("native command localization keeps provider names searchable and unknown names intact", () => {
  const commandNames = {
    "editor:save-file": "Host-specific save label",
    "editor:future-command": "未来命令",
    "third-party:custom": "用户自己的命令",
  };
  const h = setup({ settings: { language: "en" }, commands: Object.fromEntries(Object.keys(commandNames).map((id) => [id, () => true])), commandNames });
  assert.equal(h.api.rankedCommands(h.plugin, commandNames["editor:save-file"])[0].label, "Save current file");
  for (const id of ["editor:future-command", "third-party:custom"]) {
    const cmd = h.api.rankedCommands(h.plugin, commandNames[id])[0];
    assert.equal(cmd.commandId, id);
    assert.equal(cmd.label, commandNames[id]);
  }
});

test("English forms, submenus, notices and native command names use the right owner and keep values", async () => {
  const h = setup({ settings: { language: "en" }, commands: { "third-party:custom": () => true }, commandNames: { "third-party:custom": "用户自己的命令" }, plugins: ["obsidian-tasks-plugin", "obsidian-meta-bind-plugin", "obsidian-tracker", "dataview"] });
  const submenu = await h.run("format-menu", new Editor("/format"));
  assert.equal(submenu.placeholder, "Text formatting");
  assert.match(submenu.getItemText(submenu.items[0]), /^Heading 4/);
  const callout = await h.run("fold-callout", new Editor("/callout"));
  assert.equal(callout.fields[0].options.warning, "Warning");
  assert.equal(callout.values.style, "note");
  assert.equal(callout.values.title, "提示", "Keep inserted default titles");
  const task = await h.run("tasks-create", new Editor("/task"));
  assert.equal(task.fields.find((f) => f.key === "repeat").options["every day"], "Every day");
  const control = await h.run("mb-inlineSelect", new Editor("/control"));
  assert.equal(control.values.key, "状态");
  assert.equal(control.values.options, "待办,进行中,完成");
  const tracker = await h.run("tracker-month", new Editor("/tracker"));
  assert.equal(tracker.title, "Configure data tracking");
  assert.equal(tracker.values.key, "运动");
  assert.equal(h.api.rankedCommands(h.plugin)[0].label, "用户自己的命令", "Never translate another plugin's command or user data");
  assert.throws(() => h.features.typedValue("number", "invalid"), /Enter a valid number/);
  h.plugin.runAICommand();
  assert.match(h.state.notices.at(-1), /Enter an AI command ID/);
  const editor = new Editor("/base");
  await h.run("base-link", editor);
  assert.match(h.state.notices.at(-1), /no .base files/);
  assert.equal(editor.value, "/base");
});

test("a missing Chinese resource falls back to English and never leaks a known translation key", () => {
  const h = setup();
  const key = "settings.language.name", original = h.api.zhCN[key];
  try { delete h.api.zhCN[key]; assert.equal(h.api.t(key), "Language"); }
  finally { h.api.zhCN[key] = original; }
  for (const [key, value] of Object.entries(h.api.en)) if (typeof value === "string") assert.notEqual(h.api.t(key), key);
});

test("rendered callout UI and command pins translate while Lucide/SVG IDs and Markdown stay stable", async () => {
  const { Window } = await import("happy-dom");
  const window = new Window(), document = window.document;
  // Obsidian's element convenience methods, applied only inside this DOM test.
  window.HTMLElement.prototype.addClass = function (...names) { this.classList.add(...names); };
  window.HTMLElement.prototype.empty = function () { this.replaceChildren(); };
  window.HTMLElement.prototype.createEl = function (tag, options = {}) {
    const el = document.createElement(tag);
    if (options.cls) el.className = options.cls;
    if (options.text) el.textContent = options.text;
    for (const [key, value] of Object.entries(options.attr || {})) el.setAttribute(key, value);
    this.appendChild(el); return el;
  };
  window.HTMLElement.prototype.createDiv = function (options) { return this.createEl("div", options); };
  window.HTMLElement.prototype.createSpan = function (options) { return this.createEl("span", options); };
  const globals = { document, DOMParser: window.DOMParser, XMLSerializer: window.XMLSerializer };
  const setIcon = (el, id) => { const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.setAttribute("data-icon", id); el.replaceChildren(svg); };
  const results = [];
  try {
    for (const language of ["zh-CN", "en"]) {
      const h = setup({ settings: { language, pinnedCommandIds: ["editor:toggle-comments"], recentCommandIds: ["editor:save-file"] }, commands: { "editor:toggle-comments": () => true, "editor:save-file": () => true }, commandNames: { "editor:toggle-comments": "注释/取消注释", "editor:save-file": "保存当前文件" }, globals, setIcon });
      const quick = h.suggest.getSuggestions({ query: "" }).filter(({ cmd }) => cmd.action === "native-command");
      for (const item of quick) {
        const row = document.createElement("div");
        h.suggest.renderSuggestion(item, row);
        assert.equal(row.querySelector(".fscn-label").textContent, language === "en" ? (item.cmd.commandId === "editor:save-file" ? "Save current file" : "Toggle comment") : (item.cmd.commandId === "editor:save-file" ? "保存当前文件" : "注释/取消注释"));
        assert.equal(row.querySelector(".fscn-category").textContent, h.api.categoryLabel(item.cmd.category));
        assert.ok(row.querySelector("button").getAttribute("aria-label").includes(item.cmd.label));
      }
      const browser = new h.api.CommandMenu(h.plugin, h.context(new Editor("/commands")));
      for (const result of browser.getSuggestions("")) {
        const row = document.createElement("div");
        browser.renderSuggestion(result, row);
        assert.equal(row.querySelector(".fscn-label").textContent, result.item.label);
      }
      const editor = new Editor("/callout");
      const open = (currentEditor) => {
        const target = new h.api.SlashInsertionTarget(h.app, h.context(currentEditor));
        const modal = new h.api.CalloutIconPickerModal(h.app, h.plugin, target);
        modal.modalEl = document.createElement("div"); modal.contentEl = modal.modalEl.createDiv();
        document.body.appendChild(modal.modalEl); modal.onOpen(); return modal;
      };
      const modal = open(editor);
      assert.equal(modal.contentEl.querySelector("h2").textContent, language === "en" ? "Choose a callout icon" : "选择提示块图标");
      const buttons = [...modal.contentEl.querySelectorAll(".fscn-callout-icon-card")];
      assert.equal(buttons.length, 20);
      for (let i = 0; i < buttons.length; i++) {
        const [id, zhLabel] = preI18n.calloutPresets[i];
        assert.equal(buttons[i].querySelector("svg").getAttribute("data-icon"), id);
        assert.equal(buttons[i].getAttribute("aria-label"), language === "zh-CN" ? zhLabel : h.api.en[`callout.presets.${id}`]);
      }
      buttons[0].click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.equal(editor.value, "> [!fscn-lightbulb] 提示\n> ");
      assert.deepEqual(plain(h.plugin.settings.customCalloutIcons["fscn-lightbulb"]), { kind: "lucide", value: "lightbulb" });
      const lucideEditor = new Editor("/lucide"), lucideModal = open(lucideEditor);
      assert.equal(lucideModal.contentEl.querySelector("textarea"), null, "Custom SVG input is removed");
      assert.equal(lucideModal.contentEl.querySelector(".fscn-callout-svg-footer"), null);
      const infoLink = lucideModal.contentEl.querySelector(".fscn-callout-info-link");
      assert.ok(infoLink, "Info icon next to the Lucide icon ID title");
      assert.equal(infoLink.getAttribute("href"), "https://lucide.dev/icons/");
      assert.equal(infoLink.getAttribute("aria-label"), language === "en" ? "View all icon IDs on lucide.dev" : "在 lucide.dev 查看全部图标 ID");
      assert.equal(infoLink.querySelector("svg").getAttribute("data-icon"), "info");
      const input = lucideModal.contentEl.querySelector(".fscn-callout-text-input");
      const useButton = lucideModal.contentEl.querySelector(".fscn-callout-input-row button");
      assert.equal(useButton.textContent, language === "en" ? "Use" : "使用");
      input.value = "star";
      input.dispatchEvent(new window.Event("input"));
      assert.equal(lucideModal.contentEl.querySelector(".fscn-callout-inline-preview svg").getAttribute("data-icon"), "star");
      useButton.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.equal(lucideEditor.value, "> [!fscn-star] 提示\n> ");
      results.push({ output: lucideEditor.value, icons: plain(h.plugin.settings.customCalloutIcons) });
      const row = document.createElement("div");
      const command = { label: "My command", description: "User plugin", commandId: "user:run" };
      h.api.renderCommand(h.plugin, command, row);
      const pin = row.querySelector("button");
      assert.equal(pin.title, language === "en" ? "Pin command" : "置顶命令");
      assert.equal(pin.getAttribute("aria-label"), language === "en" ? "Pin command: My command" : "置顶命令：My command");
      pin.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
      assert.equal(pin.title, language === "en" ? "Unpin" : "取消置顶");
      assert.deepEqual(Array.from(h.plugin.settings.pinnedCommandIds), ["editor:toggle-comments", "user:run"]);
      assert.equal(h.state.commands.length, 0, "Pinning must never execute a command");
      document.body.replaceChildren();
    }
    assert.deepEqual(results[0], results[1], "Custom icon IDs, stored data and insertion must match in both languages");
  } finally { await window.happyDOM.close(); }
});

test("disabling a menu option hides it from slash browsing, search and submenus", async () => {
  const h = setup();
  await h.plugin.setCommandEnabled("h2", false);
  assert.deepEqual(plain(h.plugin.settings.disabledCommands), ["h2"]);
  const browse = h.suggest.getSuggestions({ query: "" }).map(({ cmd }) => cmd.id);
  assert.ok(!browse.includes("h2"));
  assert.ok(browse.includes("h1") && browse.includes("h3"));
  assert.ok(!h.suggest.getSuggestions({ query: "二级标题" }).some(({ cmd }) => cmd.id === "h2"));
  assert.ok(!h.suggest.getSuggestions({ query: "h2" }).some(({ cmd }) => cmd.id === "h2"));
  assert.equal(new Set(browse).size, browse.length, "Filtering must not duplicate entries");

  await h.plugin.setCommandEnabled("bold", false);
  const submenu = await h.run("format-menu", new Editor("/format"));
  const childIds = submenu.items.map((cmd) => cmd.id);
  assert.ok(!childIds.includes("bold"));
  assert.ok(childIds.includes("italic"));

  // Turning a submenu off hides its entry and all of its children from browsing and search.
  await h.plugin.setCommandEnabled("format-menu", false);
  assert.ok(!h.suggest.getSuggestions({ query: "" }).some(({ cmd }) => cmd.id === "format-menu"));
  const formatChildren = new Set(h.command("format-menu").children.map((child) => child.id));
  for (const query of ["format", "formatting", "加粗", "bold", "标题"]) {
    const ids = h.suggest.getSuggestions({ query }).map(({ cmd }) => cmd.id);
    assert.ok(!ids.includes("format-menu"), query);
    assert.ok(!ids.some((id) => formatChildren.has(id)), query);
  }

  // Disabling every child also hides the parent entry, and the submenu reports no choices.
  await h.plugin.setCommandEnabled("format-menu", true);
  for (const id of formatChildren) await h.plugin.setCommandEnabled(id, false);
  assert.ok(!h.suggest.getSuggestions({ query: "" }).some(({ cmd }) => cmd.id === "format-menu"));
  assert.ok(!h.suggest.getSuggestions({ query: "format" }).some(({ cmd }) => cmd.id === "format-menu"));
  const modalsBefore = h.state.modals.length;
  await h.run("format-menu", new Editor("/format"));
  assert.equal(h.state.modals.length, modalsBefore);
  assert.equal(h.state.notices.at(-1), h.api.t("common.noChoices"));

  await h.plugin.setCommandEnabled("all-commands", false);
  assert.ok(!h.suggest.getSuggestions({ query: "" }).some(({ cmd }) => cmd.id === "all-commands"));
  assert.ok(!h.suggest.getSuggestions({ query: "命令" }).some(({ cmd }) => cmd.id === "all-commands"));
});

test("feature switches persist across reload, ignore unknown IDs and filter the palette insert menu", async () => {
  const h = setup({ saved: { disabledCommands: ["h3", "h3", "unknown-option", 7, null], commandOrder: ["h2", "h2", "unknown-option", 7, null], futureSetting: { keep: true } } });
  Object.assign(h.app.workspace, { onLayoutReady() {}, on() {} });
  h.obsidian.getIcon = () => null;
  await h.plugin.onload();
  assert.deepEqual(plain(h.plugin.settings.disabledCommands), ["h3"]);
  assert.deepEqual(plain(h.plugin.settings.commandOrder), ["h2"]);
  assert.deepEqual(plain(h.plugin.settings.futureSetting), { keep: true });
  const suggest = h.state.registeredSuggest;
  assert.ok(!suggest.getSuggestions({ query: "" }).some(({ cmd }) => cmd.id === "h3"));
  assert.ok(suggest.getSuggestions({ query: "" }).some(({ cmd }) => cmd.id === "h1"));
  const paletteEditor = new Editor("/命令");
  paletteEditor.getCursor = () => ({ line: 0, ch: 0 });
  paletteEditor.getSelection = () => "";
  h.state.registeredCommands.find((c) => c.id === "slash-plus:open-insert-menu").editorCallback(paletteEditor, { file: h.app.activeFile });
  const modal = lastModal(h);
  assert.ok(!modal.items.some((cmd) => cmd.id === "h3"));
  assert.ok(modal.items.some((cmd) => cmd.id === "h1"));
  assert.ok(modal.items.every((cmd) => !cmd.children));

  await h.plugin.setCommandEnabled("quote", false);
  assert.deepEqual(plain(h.state.saved.disabledCommands), ["h3", "quote"]);
  await h.plugin.setCommandEnabled("h3", true);
  assert.deepEqual(plain(h.state.saved.disabledCommands), ["quote"]);
  await h.plugin.setCommandEnabled("not-a-command", false);
  assert.deepEqual(plain(h.state.saved.disabledCommands), ["quote"]);
});

test("settings page toggles each menu option, reflects counts and enables all again", async () => {
  const h = setup({ obsidianLanguage: "zh-CN", settings: { language: "zh-CN" } });
  const tab = new h.api.SlashPlusSettingTab(h.app, h.plugin);
  const page = tab.getSettingDefinitions().at(-1);
  assert.equal(page.type, "page");
  assert.equal(tab.getSettingDefinitions().some((item) => item.id === "plugin-extensions"), false, "Standalone plugin extension section is removed");
  assert.equal(page.id, "feature-switches");
  assert.equal(page.name, "功能开关");
  const allIds = ["all-commands", ...h.features.flattenCommands(h.api.COMMANDS).map((cmd) => cmd.id)];
  const featureKey = (item) => `feature:${item.id.slice("feature-".length)}`;
  const featureRows = page.items.filter((item) => item.id?.startsWith("feature-") && !item.id.startsWith("feature-category-") && typeof item.render === "function");
  assert.deepEqual(plain(featureRows.map(featureKey)), allIds.map((id) => `feature:${id}`));
  assert.equal(featureRows.length, allIds.length);
  assert.ok(featureRows.every((item) => item.control === undefined && item.name && typeof item.render === "function"));
  assert.equal(page.items[0].id, "features-enable-all");
  assert.equal(page.items[1].id, "features-reset-order");
  assert.equal(page.items[1].name, "恢复默认顺序");
  const categoryRows = page.items.filter((item) => item.id?.startsWith("feature-category-"));
  const categoryNames = categoryRows.map((item) => item.name);
  assert.equal(categoryNames[0], "命令");
  assert.ok(categoryNames.includes("基础") && categoryNames.includes("绘图") && categoryNames.includes("插件扩展"));
  assert.equal(tab.isCategoryExpanded("命令"), true, "The 命令 category is expanded by default");
  for (const category of categoryNames.slice(1)) assert.equal(tab.isCategoryExpanded(category), false, `${category} starts collapsed`);
  const extensionRows = new Map(featureRows.map((item) => [featureKey(item), item]));
  const optionalNote = (name) => `可选扩展：在第三方插件中安装并启用「${name}」后，对应功能可用。`;
  assert.equal(extensionRows.get("feature:tasks-menu").desc, `子菜单 · 3 个选项；${optionalNote("Tasks")}`);
  assert.equal(extensionRows.get("feature:dataview-menu").desc, `子菜单 · 5 个选项；${optionalNote("Dataview")}`);
  assert.equal(extensionRows.get("feature:controls-menu").desc, `子菜单 · 7 个选项；${optionalNote("Meta Bind")}`);
  assert.equal(extensionRows.get("feature:maps-menu").desc, `子菜单 · 2 个选项；${optionalNote("Maps")}`);
  assert.equal(extensionRows.get("feature:templater").desc, `打开 Templater 模板选择器；${optionalNote("Templater")}`);
  assert.equal(extensionRows.get("feature:tracker-menu").desc, `子菜单 · 3 个选项；${optionalNote("Tracker")}`);
  assert.equal(extensionRows.get("feature:tasks-create").desc, "填写任务、截止日期和重复周期");
  const extensionIds = ["feature-tasks-menu", "feature-dataview-menu", "feature-controls-menu", "feature-maps-menu", "feature-templater", "feature-tracker-menu"];
  assert.ok(featureRows.filter((item) => !extensionIds.includes(item.id)).every((item) => !item.desc?.includes("可选扩展")));
  const installed = setup({ obsidianLanguage: "zh-CN", settings: { language: "zh-CN" }, plugins: ["obsidian-tasks-plugin"] });
  const installedTab = new h.api.SlashPlusSettingTab(installed.app, installed.plugin);
  const installedRows = installedTab.getSettingDefinitions().at(-1).items;
  assert.equal(installedRows.find((item) => item.id === "feature-tasks-menu").desc, "子菜单 · 3 个选项；已启用「Tasks」插件，对应功能可用。");
  assert.equal(installedRows.find((item) => item.id === "feature-dataview-menu").desc, `子菜单 · 5 个选项；${optionalNote("Dataview")}`);
  assert.equal(page.displayValue(), `已启用 ${allIds.length}/${allIds.length}`);
  const byKey = new Map(featureRows.map((item) => [featureKey(item), item]));
  const bold = byKey.get("feature:bold");
  assert.equal(bold.desc, "可应用到选中文本；从命令面板打开菜单保留选区");
  assert.equal(bold.visible(), false, "Category and parent are collapsed by default");
  tab.toggleCategoryExpanded("基础");
  assert.equal(tab.getSettingDefinitions().at(-1).items.find((item) => item.id === "feature-text").visible(), true, "Expanding 基础 reveals its top-level rows");
  assert.equal(tab.getSettingDefinitions().at(-1).items.find((item) => item.id === "feature-bold").visible(), false, "Nested children stay collapsed inside an expanded category");
  tab.toggleFeatureExpanded("format-menu");
  assert.equal(tab.getSettingDefinitions().at(-1).items.find((item) => item.id === "feature-bold").visible(), true, "Expanding the parent reveals its children");
  tab.toggleFeatureExpanded("format-menu");
  const collapsedPage = tab.getSettingDefinitions().at(-1);
  assert.equal(collapsedPage.items.find((item) => item.id === "feature-bold").visible(), false, "Collapsing hides children again");
  assert.equal(byKey.get("feature:format-menu").desc, `子菜单 · ${h.command("format-menu").children.length} 个选项`);

  // Reopening the settings window always starts from the default collapsed state.
  tab.toggleFeatureExpanded("format-menu");
  assert.equal(tab.isCategoryExpanded("基础"), true);
  assert.equal(tab.isFeatureExpanded("format-menu"), true);
  tab.hide();
  assert.equal(tab.isCategoryExpanded("基础"), false, "Closing the settings window collapses every other category");
  assert.equal(tab.isCategoryExpanded("命令"), true, "Only 命令 stays expanded after reopening");
  assert.equal(tab.isFeatureExpanded("format-menu"), false, "Closing the settings window collapses every submenu");
  const reopenedPage = tab.getSettingDefinitions().at(-1);
  assert.equal(reopenedPage.items.find((item) => item.id === "feature-bold").visible(), false);
  tab.toggleCategoryExpanded("基础");
  tab.toggleFeatureExpanded("format-menu");
  assert.equal(tab.isCategoryExpanded("基础"), true);
  tab.hide();
  assert.equal(tab.isCategoryExpanded("基础"), false, "Hiding the tab again resets expansion");

  assert.equal(tab.getControlValue("feature:h2"), true);
  assert.equal(tab.getControlValue("lineStartOnly"), false);
  await tab.setControlValue("feature:h2", false);
  assert.deepEqual(plain(h.plugin.settings.disabledCommands), ["h2"]);
  assert.deepEqual(plain(h.state.saved.disabledCommands), ["h2"]);
  assert.equal(tab.getControlValue("feature:h2"), false);
  assert.equal(tab.getSettingDefinitions().at(-1).displayValue(), `已启用 ${allIds.length - 1}/${allIds.length}`);
  assert.ok(!h.suggest.getSuggestions({ query: "" }).some(({ cmd }) => cmd.id === "h2"));

  await tab.setControlValue("feature:format-menu", false);
  assert.equal(tab.getControlValue("feature:format-menu"), false);
  assert.equal(tab.getControlValue("feature:bold"), true);
  const disabledPage = tab.getSettingDefinitions().at(-1);
  assert.equal(disabledPage.items.find((item) => item.id === "feature-bold").visible(), false);
  assert.ok(!h.suggest.getSuggestions({ query: "加粗" }).some(({ cmd }) => cmd.id === "bold"));

  // Language changes rebuild the page labels while keeping the saved choices.
  await tab.setControlValue("language", "en");
  const english = tab.definitions.find((item) => item.id === "feature-switches");
  assert.equal(english.name, "Feature switches");
  assert.equal(english.items[0].name, "Enable all features");
  assert.equal(english.items[1].name, "Reset item order");
  assert.equal(english.items.find((item) => item.id === "feature-category-命令").name, "Commands");
  assert.equal(english.items.find((row) => row.id === "feature-tasks-menu").desc, "Submenu · 3 options; Optional extension: install and enable the Tasks plugin under Community plugins to use related features.");
  assert.equal(tab.getControlValue("feature:h2"), false);
  assert.equal(tab.getControlValue("feature:format-menu"), false);

  let button;
  english.items[0].render({ addButton: (callback) => callback({ setButtonText(text) { button = { text }; return this; }, onClick(fn) { button.click = fn; return this; } }) });
  assert.equal(button.text, "Enable all");
  await button.click();
  assert.deepEqual(plain(h.plugin.settings.disabledCommands), []);
  assert.deepEqual(plain(h.plugin.settings.pinnedCommandIds), []);
  assert.equal(tab.getControlValue("feature:h2"), true);
  assert.equal(tab.definitions.at(-1).displayValue(), `${allIds.length} of ${allIds.length} enabled`);
});

test("feature switches reorder items by dragging the six-dot handle, update menus and reset", async () => {
  const h = setup({ obsidianLanguage: "zh-CN", settings: { language: "zh-CN" }, setIcon: (el, id) => { el.icon = id; } });
  const tab = new h.api.SlashPlusSettingTab(h.app, h.plugin);
  tab.update();
  const page = () => tab.definitions.at(-1);
  const definition = (id) => page().items.find((item) => item.id === `feature-${id}`);
  const categoryDefinition = (category) => page().items.find((item) => item.id === `feature-category-${category}`);
  function makeEl() {
    return {
      attrs: {}, listeners: {}, classes: new Set(), children: [], draggable: false,
      addClass(...names) { for (const name of names) this.classes.add(name); return this; },
      removeClass(...names) { for (const name of names) this.classes.delete(name); return this; },
      toggleClass(name, on) { if (on) this.classes.add(name); else this.classes.delete(name); return this; },
      setAttribute(key, value) { this.attrs[key] = value; },
      createDiv(options = {}) { const child = makeEl(); child.cls = options.cls; child.parent = this; for (const name of (options.cls || "").split(/\s+/).filter(Boolean)) child.classes.add(name); child.attrs = { ...(options.attr || {}) }; this.children.push(child); return child; },
      prepend(child) { const index = this.children.indexOf(child); if (index >= 0) this.children.splice(index, 1); this.children.unshift(child); this.firstChild = child; return this; },
      remove() { if (!this.parent) return; const index = this.parent.children.indexOf(this); if (index >= 0) this.parent.children.splice(index, 1); },
      querySelectorAll(selector) { const cls = selector.replace(/^\./, ""); return this.children.filter((child) => child.classes.has(cls)); },
      addEventListener(type, fn) { this.listeners[type] = fn; },
      removeEventListener(type, fn) { if (this.listeners[type] === fn) delete this.listeners[type]; },
      getBoundingClientRect() { return { top: 100, height: 40 }; },
    };
  }
  const fakeSetting = () => {
    const toggles = [];
    const rowEl = makeEl();
    const setting = {
      name: "", desc: "", settingEl: rowEl,
      setName(name) { setting.name = name; return setting; },
      setDesc(desc) { setting.desc = desc; return setting; },
      addToggle(cb) {
        const toggle = { value: null, change: null,
          setValue(value) { toggle.value = value; return toggle; },
          onChange(fn) { toggle.change = fn; return toggle; } };
        cb(toggle); toggles.push(toggle); return setting;
      },
    };
    return { setting, rowEl, toggles };
  };
  const renderRow = (id) => { const row = fakeSetting(); definition(id).render(row.setting, {}); return row; };
  const renderCategory = (category) => { const row = fakeSetting(); categoryDefinition(category).render(row.setting, {}); return row; };
  const dragEvent = (clientY) => ({
    clientY, prevented: false, dataTransfer: { data: {}, effectAllowed: "", dropEffect: "",
      setData(type, value) { this.data[type] = value; }, setDragImage(el, x, y) { this.image = { el, x, y }; } },
    preventDefault() { this.prevented = true; },
  });
  const basicIds = () => plain(h.plugin.menuCommands().filter((cmd) => cmd.category === "基础").map((cmd) => cmd.id));
  const initialBasic = ["text", "h1", "h2", "h3", "ol", "ul", "code", "quote", "divider", "link", "format-menu"];
  assert.deepEqual(basicIds(), initialBasic);

  const text = renderRow("text");
  const textHandle = text.rowEl.firstChild;
  assert.equal(textHandle.cls, "fscn-drag-handle");
  assert.equal(textHandle.icon, "grip-vertical");
  assert.equal(textHandle.attrs["aria-label"], "拖动调整顺序");
  assert.equal(textHandle.attrs.title, "拖动调整顺序");
  assert.equal(textHandle.draggable, true);
  assert.deepEqual(text.toggles.map((toggle) => toggle.value), [true]);
  assert.equal(text.rowEl.children.indexOf(textHandle), 0, "Handle is placed before the name and description");
  assert.equal(text.rowEl.classes.has("fscn-feature-setting"), true);

  const all = renderRow("all-commands");
  assert.equal(all.rowEl.firstChild.classes.has("is-disabled"), true);
  assert.equal(all.rowEl.firstChild.draggable, false);
  assert.equal(all.rowEl.firstChild.attrs["aria-disabled"], "true");

  // Re-rendering the same row (as Obsidian does after update()) must not add another handle.
  const reused = fakeSetting();
  definition("h2").render(reused.setting, {});
  const firstHandle = reused.rowEl.firstChild;
  definition("h2").render(reused.setting, {});
  definition("h2").render(reused.setting, {});
  assert.equal(reused.rowEl.children.filter((child) => child.classes.has("fscn-drag-handle")).length, 1);
  assert.notEqual(reused.rowEl.firstChild, firstHandle);
  assert.equal(Object.keys(firstHandle.listeners).length, 0, "Old handle listeners are detached");
  assert.equal(typeof reused.rowEl.listeners.dragstart, "undefined", "Handle events stay on the handle");

  // Category headings collapse every category except 命令 by default.
  assert.equal(definition("all-commands").visible(), true);
  assert.equal(definition("text").visible(), false, "基础 starts collapsed");
  assert.equal(definition("task").visible(), false, "常用 starts collapsed");
  const baseCategory = renderCategory("基础");
  const baseToggle = baseCategory.rowEl.children.find((child) => child.classes.has("fscn-category-toggle"));
  assert.ok(baseToggle, "Category headings have an expand/collapse control");
  assert.equal(baseCategory.setting.name, "基础");
  assert.equal(baseCategory.rowEl.classes.has("fscn-feature-category"), true);
  assert.equal(baseToggle.attrs.role, "button");
  assert.equal(baseToggle.attrs["aria-expanded"], "false");
  assert.equal(baseToggle.attrs["aria-label"], "展开「基础」分类");
  assert.equal(baseToggle.icon, "chevron-right");
  baseCategory.rowEl.listeners.click({ preventDefault() {}, stopPropagation() {} });
  assert.equal(definition("text").visible(), true, "Clicking a category heading expands its rows");
  const expandedCategory = renderCategory("基础");
  const expandedToggle = expandedCategory.rowEl.children.find((child) => child.classes.has("fscn-category-toggle"));
  assert.equal(expandedToggle.attrs["aria-expanded"], "true");
  assert.equal(expandedToggle.attrs["aria-label"], "折叠「基础」分类");
  assert.equal(expandedToggle.icon, "chevron-down");
  assert.equal(definition("bold").visible(), false, "Nested children stay collapsed until their parent opens");
  const reusedCategory = fakeSetting();
  categoryDefinition("基础").render(reusedCategory.setting, {});
  categoryDefinition("基础").render(reusedCategory.setting, {});
  assert.equal(reusedCategory.rowEl.children.filter((child) => child.classes.has("fscn-category-toggle")).length, 1, "Re-rendering keeps a single category toggle");

  // Submenu parents show a collapse arrow; children stay nested beneath them and collapsed by default.
  const formatRow = renderRow("format-menu");
  const formatToggle = formatRow.rowEl.children.find((child) => child.classes.has("fscn-collapse-toggle"));
  assert.ok(formatToggle, "Parent submenu rows have a collapse control");
  assert.equal(formatToggle.attrs.role, "button");
  assert.equal(formatToggle.attrs["aria-expanded"], "false");
  assert.equal(formatToggle.attrs["aria-label"], "展开「文本格式」的子选项");
  assert.equal(formatToggle.icon, "chevron-right");
  assert.equal(formatRow.rowEl.firstChild.cls, "fscn-drag-handle");
  assert.equal(formatRow.rowEl.children.indexOf(formatToggle), 1, "Collapse control follows the drag handle before the name");
  assert.equal(formatRow.rowEl.classes.has("is-parent"), true);
  assert.equal(formatRow.rowEl.classes.has("is-expanded"), false);
  assert.equal(definition("bold").visible(), false);
  formatToggle.listeners.click({ preventDefault() {}, stopPropagation() {} });
  assert.equal(definition("bold").visible(), true, "Expanding the parent reveals nested children");
  const boldRow = renderRow("bold");
  assert.equal(boldRow.rowEl.classes.has("is-child"), true, "Child rows are marked for indentation");
  assert.equal(boldRow.rowEl.firstChild.cls, "fscn-child-guide", "Child rows start with a real indent guide element");
  assert.equal(boldRow.rowEl.children[1].cls, "fscn-drag-handle", "The drag handle follows the indent guide");
  const reusedChild = fakeSetting();
  definition("bold").render(reusedChild.setting, {});
  definition("bold").render(reusedChild.setting, {});
  assert.equal(reusedChild.rowEl.children.filter((child) => child.classes.has("fscn-child-guide")).length, 1, "Re-rendering keeps a single indent guide");
  const expandedRow = renderRow("format-menu");
  const collapseToggle = expandedRow.rowEl.children.find((child) => child.classes.has("fscn-collapse-toggle"));
  assert.equal(collapseToggle.attrs["aria-expanded"], "true");
  assert.equal(collapseToggle.attrs["aria-label"], "折叠「文本格式」的子选项");
  assert.equal(collapseToggle.icon, "chevron-down");
  assert.equal(expandedRow.rowEl.classes.has("is-expanded"), true);
  assert.equal(expandedRow.rowEl.children.filter((child) => child.classes.has("fscn-collapse-toggle")).length, 1, "Re-rendering keeps a single collapse control");
  collapseToggle.listeners.keydown({ key: "Enter", preventDefault() {}, stopPropagation() {} });
  assert.equal(definition("bold").visible(), false, "Enter collapses the parent");
  renderRow("format-menu").rowEl.children.find((child) => child.classes.has("fscn-collapse-toggle")).listeners.click({ preventDefault() {}, stopPropagation() {} });
  assert.equal(definition("bold").visible(), true);
  await renderRow("format-menu").toggles[0].change(false);
  assert.equal(definition("bold").visible(), false);
  await renderRow("format-menu").toggles[0].change(true);
  assert.equal(definition("bold").visible(), false, "Re-enabling a parent keeps it collapsed by default");

  // Drag h2 above h1 (upper half of the target row).
  const h2 = renderRow("h2");
  const start = dragEvent(0);
  h2.rowEl.firstChild.listeners.dragstart(start);
  assert.equal(h2.rowEl.classes.has("is-dragging"), true);
  assert.equal(start.dataTransfer.effectAllowed, "move");
  assert.equal(start.dataTransfer.data["text/plain"], "h2");
  assert.equal(start.dataTransfer.image.el, h2.rowEl);
  const h1 = renderRow("h1");
  const over = dragEvent(105);
  h1.rowEl.listeners.dragover(over);
  assert.equal(over.prevented, true);
  assert.equal(over.dataTransfer.dropEffect, "move");
  assert.equal(h1.rowEl.classes.has("is-drop-before"), true);
  assert.equal(h1.rowEl.classes.has("is-drop-after"), false);
  const drop = dragEvent(105);
  await h1.rowEl.listeners.drop(drop);
  assert.equal(drop.prevented, true);
  assert.deepEqual(basicIds(), ["text", "h2", "h1", "h3", "ol", "ul", "code", "quote", "divider", "link", "format-menu"]);
  const savedIds = plain(h.state.saved.commandOrder);
  assert.equal(savedIds.length, h.features.flattenCommands([h.api.ALL_COMMANDS, ...h.api.COMMANDS]).length);
  assert.ok(savedIds.indexOf("h2") < savedIds.indexOf("h1"));
  const suggested = plain(h.suggest.getSuggestions({ query: "" }).map((item) => item.cmd).filter((cmd) => cmd.category === "基础").map((cmd) => cmd.id));
  assert.deepEqual(suggested, ["text", "h2", "h1", "h3", "ol", "ul", "code", "quote", "divider", "link", "format-menu"]);

  // Drag h2 below h3 (lower half of the target row): h2 moves after h3.
  const h2Again = renderRow("h2");
  h2Again.rowEl.firstChild.listeners.dragstart(dragEvent(0));
  const h3 = renderRow("h3");
  const overAfter = dragEvent(135);
  h3.rowEl.listeners.dragover(overAfter);
  assert.equal(h3.rowEl.classes.has("is-drop-after"), true);
  assert.equal(h3.rowEl.classes.has("is-drop-before"), false);
  const dropAfter = dragEvent(135);
  await h3.rowEl.listeners.drop(dropAfter);
  assert.deepEqual(basicIds(), ["text", "h1", "h3", "h2", "ol", "ul", "code", "quote", "divider", "link", "format-menu"]);

  // Submenu children reorder inside their own parent only.
  const bold = renderRow("bold");
  bold.rowEl.children.find((child) => child.classes.has("fscn-drag-handle")).listeners.dragstart(dragEvent(0));
  const h4 = renderRow("h4");
  const overChild = dragEvent(105);
  h4.rowEl.listeners.dragover(overChild);
  const dropChild = dragEvent(105);
  await h4.rowEl.listeners.drop(dropChild);
  assert.deepEqual(plain(h.plugin.orderedChildren(h.command("format-menu")).map((cmd) => cmd.id).slice(0, 4)), ["bold", "h4", "h5", "h6"]);
  const submenu = await h.run("format-menu", new Editor("/format"));
  assert.deepEqual(plain(submenu.items.map((cmd) => cmd.id).slice(0, 4)), ["bold", "h4", "h5", "h6"]);

  // Dropping onto another category is ignored and dragend clears all marks.
  const h2Again2 = renderRow("h2");
  h2Again2.rowEl.firstChild.listeners.dragstart(dragEvent(0));
  const task = renderRow("task");
  const crossOver = dragEvent(105);
  task.rowEl.listeners.dragover(crossOver);
  assert.equal(crossOver.prevented, false);
  assert.equal(task.rowEl.classes.has("is-drop-before"), false);
  h2Again2.rowEl.firstChild.listeners.dragend();
  assert.equal(h2Again2.rowEl.classes.has("is-dragging"), false);
  assert.deepEqual(basicIds(), ["text", "h1", "h3", "h2", "ol", "ul", "code", "quote", "divider", "link", "format-menu"]);

  // The row toggle still disables and hides items after reordering.
  const quote = renderRow("quote");
  await quote.toggles[0].change(false);
  assert.deepEqual(plain(h.plugin.settings.disabledCommands), ["quote"]);
  assert.ok(!h.suggest.getSuggestions({ query: "" }).some(({ cmd }) => cmd.id === "quote"));
  await renderRow("quote").toggles[0].change(true);
  assert.deepEqual(plain(h.plugin.settings.disabledCommands), []);

  // Reset order row restores the built-in order.
  let reset;
  page().items[1].render({ addButton: (callback) => callback({ setButtonText(text) { reset = { text }; return this; }, onClick(fn) { reset.click = fn; return this; } }) });
  assert.equal(reset.text, "恢复默认");
  await reset.click();
  assert.deepEqual(plain(h.plugin.settings.commandOrder), []);
  assert.deepEqual(plain(h.state.saved.commandOrder), []);
  assert.deepEqual(basicIds(), initialBasic);
  assert.deepEqual(plain(h.plugin.orderedChildren(h.command("format-menu")).map((cmd) => cmd.id).slice(0, 4)), ["h4", "h5", "h6", "bold"]);
  assert.equal(await h.plugin.moveCommandTo("h2", "h2", false), false);
  assert.equal(await h.plugin.moveCommandTo("h2", "task", false), false);
  assert.equal(await h.plugin.moveCommandTo("all-commands", "h2", false), false);
  assert.deepEqual(plain(h.plugin.settings.commandOrder), []);
});
