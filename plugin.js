// 插件入口源文件；运行 npm run build 生成可直接安装的 main.js。
import {
  Plugin,
  EditorSuggest,
  FuzzySuggestModal,
  Modal,
  Setting,
  Notice,
  PluginSettingTab,
  setIcon,
  normalizePath,
  requireApiVersion,
  stringifyYaml,
} from "obsidian";
import { EXTRA_COMMANDS, ExtraFeatures, flattenCommands } from "./features";
import { CalloutIcons, sanitizeSvg } from "./callout-icons";
import { inlineIconExtension, processInlineIcons } from "./inline-icons";
import { configureIconDataSource } from "./icon-data";
import { IconShortcodeSuggest } from "./icon-suggest";
import { SelectionTextStyle } from "./text-style";
import { ALL_COMMANDS, CommandMenu, availableCommands, coreCommandHistory, matchScore, rankedCommands, rememberCommand, renderCommand, preferSlashPlus, handlePinActivation } from "./command-menu";
import { t, configureI18n, languageOptions, localizeCommand, categoryLabel, categorySearchTerms, nativeCommandLabel } from "./i18n";

// 暂时隐藏 AI 菜单及配置入口，保留已有绑定便于后续恢复。
const AI_WRITE_ENABLED = false;

const DEFAULT_SETTINGS = {
  language: "auto",
  selectionToolbar: true,
  aiCommandId: "",
  lineStartOnly: false,
  nativeCommandSearch: true,
  showRecentCommands: true,
  iconShortcodeSuggest: true,
  pinnedCommandIds: [],
  recentCommandIds: [],
  customCalloutIcons: {},
  disabledCommands: [],
  commandOrder: [],
};

const CATEGORY_ORDER = ["", "基础", "常用", "多维表格", "绘图", "高级", "快捷操作", "插件扩展"];
const FEATURE_KEY_PREFIX = "feature:";
const COMMANDS = [
  ...(AI_WRITE_ENABLED ? [{
    id: "ai-write",
    icon: "sparkles",
    category: "",
    action: "ai",
  }] : []),

  { id: "text", icon: "type", category: "基础", snippet: "%%CURSOR%%" },
  { id: "h1", icon: "heading-1", category: "基础", snippet: "# %%CURSOR%%" },
  { id: "h2", icon: "heading-2", category: "基础", snippet: "## %%CURSOR%%" },
  { id: "h3", icon: "heading-3", category: "基础", snippet: "### %%CURSOR%%" },
  { id: "ol", icon: "list-ordered", category: "基础", snippet: "1. %%CURSOR%%" },
  { id: "ul", icon: "list", category: "基础", snippet: "- %%CURSOR%%" },
  { id: "code", icon: "code-2", category: "基础", snippet: "```\n%%CURSOR%%\n```" },
  { id: "quote", icon: "quote", category: "基础", snippet: "> %%CURSOR%%" },
  { id: "divider", icon: "minus", category: "基础", snippet: "---\n%%CURSOR%%" },
  { id: "link", icon: "link", category: "基础", snippet: "[%%CURSOR%%](https://)" },

  { id: "task", icon: "square-check-big", category: "常用", snippet: "- [ ] %%CURSOR%%" },
  { id: "table", icon: "table-2", category: "常用", snippet: "| 列 1 | 列 2 |\n| --- | --- |\n| %%CURSOR%% |  |" },
  { id: "callout", icon: "message-square-text", category: "常用", action: "callout" },

  { id: "base-table", icon: "table", category: "多维表格", action: "base", view: "table" },
  { id: "kanban", icon: "columns-3", category: "多维表格", action: "kanban" },
  { id: "gantt", icon: "chart-no-axes-gantt", category: "多维表格", action: "diagram", diagram: "gantt" },
  { id: "base-gallery", icon: "layout-grid", category: "多维表格", action: "base", view: "cards" },
  { id: "base-link", icon: "square-library", category: "多维表格", action: "base-link" },

  { id: "canvas", icon: "layout-dashboard", category: "绘图", action: "canvas" },
  { id: "drawing", icon: "pencil-ruler", category: "绘图", action: "drawing" },
  { id: "mindmap", icon: "git-fork", category: "绘图", action: "diagram", diagram: "mindmap" },
  { id: "flowchart", icon: "workflow", category: "绘图", action: "diagram", diagram: "flowchart" },
  { id: "uml", icon: "network", category: "绘图", action: "uml" },

  { id: "math", icon: "sigma", category: "高级", snippet: "$$\n%%CURSOR%%\n$$" },
  { id: "embed", icon: "file-input", category: "高级", snippet: "![[%%CURSOR%%]]" },
  { id: "attachment", icon: "paperclip", category: "高级", action: "attachment" },
  { id: "image", icon: "image", category: "高级", action: "image" },
  { id: "property", icon: "list-plus", category: "高级", action: "extra" },
  ...EXTRA_COMMANDS,
].map(localizeCommand).sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category));
const COMMAND_CATEGORIES = [...new Set([...CATEGORY_ORDER, ...COMMANDS.map((cmd) => cmd.category)])];

// 每个可开关的菜单项（含子菜单项），顺序即目录顺序；用于校验与设置页排序。
const TOGGLEABLE_COMMANDS = [ALL_COMMANDS, ...flattenCommands(COMMANDS)];
const TOGGLEABLE_COMMAND_IDS = new Set(TOGGLEABLE_COMMANDS.map((cmd) => cmd.id));

class SlashPlusPlugin extends Plugin {
  async onload() {
    const saved = await this.loadData();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, coreCommandHistory(this.app), saved);
    configureI18n(this.settings);
    if (!this.settings.customCalloutIcons || typeof this.settings.customCalloutIcons !== "object") {
      this.settings.customCalloutIcons = {};
    }
    for (const key of ["pinnedCommandIds", "recentCommandIds"]) {
      this.settings[key] = [...new Set(Array.isArray(this.settings[key]) ? this.settings[key].filter((id) => typeof id === "string") : [])].slice(0, key === "recentCommandIds" ? 12 : 100);
    }
    // 只保留已知菜单项的 ID，去重并按目录顺序保存；未知项忽略，旧设置默认全部开启。
    const disabledCommands = new Set(Array.isArray(this.settings.disabledCommands) ? this.settings.disabledCommands : []);
    this.settings.disabledCommands = [...TOGGLEABLE_COMMAND_IDS].filter((id) => disabledCommands.has(id));
    // 自定义顺序只保留已知菜单项 ID 并去重；未知项忽略，空数组表示内置顺序。
    const commandOrder = Array.isArray(this.settings.commandOrder) ? this.settings.commandOrder : [];
    this.settings.commandOrder = [...new Set(commandOrder.filter((id) => typeof id === "string" && TOGGLEABLE_COMMAND_IDS.has(id)))];
    this.modals = new Set();
    this.register(() => { for (const modal of this.modals) modal.close(); this.modals.clear(); });

    this.calloutIcons = new CalloutIcons(this);
    this.calloutIcons.load();
    // Icon and emoji tables live as separate files in the plugin folder and load on demand.
    configureIconDataSource((fileName) => this.readPluginFile(fileName));
    this.registerMarkdownPostProcessor((el) => processInlineIcons(el));
    this.registerEditorExtension(inlineIconExtension());

    const suggest = new SlashPlusSuggest(this);
    this.registerEditorSuggest(suggest);
    this.iconSuggest = new IconShortcodeSuggest(this);
    this.registerEditorSuggest(this.iconSuggest);
    preferSlashPlus(this.app, suggest);
    this.insertMenuCommand = this.addCommand({
      id: "open-insert-menu",
      name: t("palette.openInsert"),
      icon: "list-plus",
      editorCallback: (editor, view) => {
        const context = { editor, file: view.file, start: editor.getCursor("from"), end: editor.getCursor("to"), selection: editor.getSelection(), fromSelection: true };
        const commands = [
          ...(this.isCommandEnabled(ALL_COMMANDS.id) ? [ALL_COMMANDS] : []),
          ...this.enabledCommandEntries().filter((cmd) => !cmd.children),
        ];
        this.extras.menu(commands, context);
      },
    });
    this.searchAllCommand = this.addCommand({
      id: "search-all",
      name: t("palette.searchAll"),
      icon: "terminal",
      editorCallback: (editor, view) => this.openCommands({ editor, file: view.file, start: editor.getCursor("from"), end: editor.getCursor("to"), selection: editor.getSelection(), fromSelection: true }),
    });
    this.textStyle = new SelectionTextStyle(this, SlashInsertionTarget);
    this.textStyle.load();
    this.slashPlusSettings = new SlashPlusSettingTab(this.app, this);
    this.addSettingTab(this.slashPlusSettings);
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  // Reads a data file next to main.js; the vault adapter works on desktop and mobile.
  async readPluginFile(fileName) {
    const dir = String(this.manifest?.dir || "").replace(/\\/g, "/").replace(/\/+$/, "");
    const adapter = this.app?.vault?.adapter;
    if (!dir || typeof adapter?.readBinary !== "function") throw new Error("Plugin folder is unavailable");
    const base = typeof adapter.getBasePath === "function" ? String(adapter.getBasePath() || "").replace(/\\/g, "/").replace(/\/+$/, "") : "";
    const relative = base && (dir === base || dir.startsWith(`${base}/`)) ? dir.slice(base.length + 1) : dir;
    const data = await adapter.readBinary(`${relative}/${fileName}`);
    return new Uint8Array(data);
  }

  refreshLanguage() {
    // addCommand returns the registered command. Change only its display name.
    const prefix = `${this.manifest.name}: `;
    if (this.insertMenuCommand) this.insertMenuCommand.name = prefix + t("palette.openInsert");
    if (this.searchAllCommand) this.searchAllCommand.name = prefix + t("palette.searchAll");
    this.textStyle?.refresh();
  }

  isCommandEnabled(id) {
    return !(this.settings.disabledCommands || []).includes(id);
  }

  async setCommandEnabled(id, enabled) {
    if (!TOGGLEABLE_COMMAND_IDS.has(id)) return;
    const disabled = new Set(this.settings.disabledCommands || []);
    if (enabled) disabled.delete(id);
    else disabled.add(id);
    this.settings.disabledCommands = [...TOGGLEABLE_COMMAND_IDS].filter((entry) => disabled.has(entry));
    await this.saveSettings();
  }

  async enableAllCommands() {
    this.settings.disabledCommands = [];
    await this.saveSettings();
  }

  commandOrder() {
    return (this.settings.commandOrder || []).filter((id) => TOGGLEABLE_COMMAND_IDS.has(id));
  }

  sortByCommandOrder(commands) {
    const order = this.commandOrder();
    if (!order.length) return [...commands];
    const rank = new Map(order.map((id, index) => [id, index]));
    return [...commands].sort((a, b) => {
      const left = rank.has(a.id) ? rank.get(a.id) : Infinity;
      const right = rank.has(b.id) ? rank.get(b.id) : Infinity;
      if (left === right) return 0;
      return left < right ? -1 : 1;
    });
  }

  orderedChildren(cmd) {
    return cmd.children?.length ? this.sortByCommandOrder(cmd.children) : [];
  }

  // 同一分组内可互相换位的菜单项：同分类的顶层项，或同一子菜单下的子项。
  siblingCommands(id) {
    if (id === ALL_COMMANDS.id) return [ALL_COMMANDS];
    for (const cmd of COMMANDS) {
      if (cmd.id === id) return this.sortByCommandOrder(COMMANDS.filter((entry) => entry.category === cmd.category));
      if (cmd.children?.some((child) => child.id === id)) return this.sortByCommandOrder(cmd.children);
    }
    return [];
  }

  // 按当前自定义顺序展开的完整 ID 列表（父项后紧跟其子项），用于保存新的顺序。
  currentCommandOrder() {
    const ids = [ALL_COMMANDS.id];
    for (const category of COMMAND_CATEGORIES) {
      for (const cmd of this.sortByCommandOrder(COMMANDS.filter((entry) => entry.category === category))) {
        ids.push(cmd.id);
        ids.push(...this.orderedChildren(cmd).map((child) => child.id));
      }
    }
    return ids;
  }

  // 可互相排序的分组：同一分类的顶层项，或同一子菜单下的子项。
  commandGroupKey(id) {
    if (id === ALL_COMMANDS.id) return "all-commands";
    for (const cmd of COMMANDS) {
      if (cmd.id === id) return `category:${cmd.category}`;
      if (cmd.children?.some((child) => child.id === id)) return `parent:${cmd.id}`;
    }
    return "";
  }

  canReorderCommand(id) {
    return id !== ALL_COMMANDS.id && TOGGLEABLE_COMMAND_IDS.has(id) && this.siblingCommands(id).length > 1;
  }

  // 把拖动的菜单项移动到目标项之前或之后；只允许同一分组内移动。
  async moveCommandTo(id, targetId, after = false) {
    if (id === targetId || id === ALL_COMMANDS.id || targetId === ALL_COMMANDS.id) return false;
    if (!TOGGLEABLE_COMMAND_IDS.has(id) || !TOGGLEABLE_COMMAND_IDS.has(targetId)) return false;
    if (this.commandGroupKey(id) !== this.commandGroupKey(targetId)) return false;
    const order = this.currentCommandOrder();
    const isChild = COMMANDS.some((cmd) => cmd.children?.some((child) => child.id === id));
    if (isChild) {
      const from = order.indexOf(id);
      if (from < 0) return false;
      order.splice(from, 1);
      const targetIndex = order.indexOf(targetId);
      if (targetIndex < 0) return false;
      order.splice(targetIndex + (after ? 1 : 0), 0, id);
    } else {
      // 顶层项连同它的全部子项作为一个整体移动，保证子菜单内容跟随父项。
      const sourceCmd = COMMANDS.find((cmd) => cmd.id === id);
      const targetCmd = COMMANDS.find((cmd) => cmd.id === targetId);
      if (!sourceCmd || !targetCmd) return false;
      const sourceStart = order.indexOf(id);
      if (sourceStart < 0) return false;
      const sourceBlock = order.splice(sourceStart, 1 + (sourceCmd.children?.length || 0));
      const targetStart = order.indexOf(targetId);
      if (targetStart < 0) return false;
      const targetLength = 1 + (targetCmd.children?.length || 0);
      order.splice(targetStart + (after ? targetLength : 0), 0, ...sourceBlock);
    }
    this.settings.commandOrder = order;
    await this.saveSettings();
    return true;
  }

  async resetCommandOrder() {
    this.settings.commandOrder = [];
    await this.saveSettings();
  }

  enabledCommandCount() {
    return [...TOGGLEABLE_COMMAND_IDS].filter((id) => this.isCommandEnabled(id)).length;
  }

  // 开启的顶层菜单项（按分类与自定义顺序排列）；子菜单没有任何开启子项时整体隐藏。
  menuCommands() {
    const visible = (cmd) => this.isCommandEnabled(cmd.id) && (!cmd.children || cmd.children.some((child) => this.isCommandEnabled(child.id)));
    return COMMAND_CATEGORIES.flatMap((category) => this.sortByCommandOrder(COMMANDS.filter((cmd) => cmd.category === category && visible(cmd))));
  }

  // 搜索与「插入菜单」使用的扁平列表：关闭的项、关闭子菜单下的子项都不出现，顺序遵循自定义排序。
  enabledCommandEntries() {
    const expand = (commands) => commands.flatMap((cmd) => [cmd, ...(cmd.children?.length ? expand(this.orderedChildren(cmd)) : [])]);
    return expand(this.menuCommands()).filter((cmd) => this.isCommandEnabled(cmd.id));
  }

  async registerCalloutIcon(config) {
    let type;
    if (config.kind === "lucide") {
      const icon = normalizeLucideId(config.value || "");
      if (!icon) throw new Error("invalid-lucide");
      type = `fscn-${icon}`;
      config = { kind: "lucide", value: icon };
    } else if (config.kind === "svg") {
      const svg = sanitizeSvg(config.value || "");
      if (!svg) throw new Error("invalid-svg");
      type = `fscn-svg-${hashString(svg)}`;
      config = { kind: "svg", value: svg };
    } else {
      throw new Error("invalid-callout-icon-kind");
    }

    this.settings.customCalloutIcons[type] = config;
    await this.saveSettings();
    this.calloutIcons?.refresh();
    return type;
  }

  openCalloutIconPicker(context) {
    const modal = new CalloutIconPickerModal(this.app, this, new SlashInsertionTarget(this.app, context));
    this.modals?.add(modal);
    modal.open();
  }

  async insertCalloutWithIcon(target, config) {
    try {
      if (!target.check()) return;
      const type = await this.registerCalloutIcon(config);
      target.insert(`> [!${type}] 提示\n> %%CURSOR%%`);
    } catch (err) {
      console.error("[slash-plus] callout icon error", err);
      new Notice(t("notices.calloutIconFailed"), 4000);
    }
  }

  runAICommand() {
    const id = (this.settings.aiCommandId || "").trim();
    if (!id) {
      new Notice(t("notices.configureAI"), 5000);
      return;
    }
    const ok = this.app.commands.executeCommandById(id);
    if (!ok) new Notice(t("notices.aiNotFound", { id }), 5000);
  }

  hasCorePlugin(id) {
    return !!this.app.internalPlugins?.getPluginById?.(id)?.enabled;
  }

  hasCommunityPlugin(id) {
    return !!this.app.plugins?.getPlugin?.(id);
  }

  hasCommand(id) {
    return !!(this.app.commands.findCommand?.(id) || this.app.commands.commands?.[id]);
  }

  get extras() {
    return this._extras || (this._extras = new ExtraFeatures(this, { Target: SlashInsertionTarget, buildBase: buildBaseSnippet }));
  }

  openCommands(context) {
    if (!availableCommands(this.app).length) { new Notice(t("notices.noCommands"), 4000); return; }
    const modal = new CommandMenu(this, context);
    this.modals?.add(modal);
    modal.open();
  }

  dispatchCommand(cmd, context) {
    if (cmd.action === "command-browser") return this.openCommands(context);
    if (cmd.action === "native-command") {
      const target = new SlashInsertionTarget(this.app, context);
      if (!target.check()) return;
      context.editor.focus();
      if (context.fromSelection) context.editor.setSelection(context.start, context.end);
      if (!availableCommands(this.app).some((entry) => entry.id === cmd.commandId)) { new Notice(t("notices.commandUnavailable"), 4000); return; }
      if (target.executeCommand(cmd.commandId)) void rememberCommand(this, cmd.commandId);
      return;
    }
    if (cmd.action === "extra" || cmd.action === "group") return this.extras.run(cmd, context);
    if (DATA_AND_DRAWING_ACTIONS.has(cmd.action)) return this.runDataOrDrawingCommand(cmd, context);
    const suggest = new SlashPlusSuggest(this);
    suggest.context = context;
    suggest.selectSuggestion({ cmd });
  }

  getFeatureState(cmd) {
    if (cmd.action === "command-browser") return { available: true, badge: t("badges.search"), description: cmd.description };
    if (cmd.action === "native-command") return { available: true, badge: t("badges.command"), description: cmd.description };
    if (cmd.action === "extra" || cmd.action === "group") return this.extras.state(cmd);
    const bases = this.hasCorePlugin("bases");
    const baseState = {
      available: bases,
      badge: bases ? "Bases" : t("badges.enableBases"),
      description: bases ? "" : t("features.bases.disabled"),
    };
    if (cmd.action === "base" || cmd.action === "base-link") {
      if (bases) baseState.description = cmd.action === "base-link"
        ? t("features.bases.link")
        : cmd.view === "cards" ? t("features.bases.cards") : t("features.bases.table");
      return baseState;
    }
    if (cmd.action === "kanban") {
      if (bases && typeof requireApiVersion === "function" && requireApiVersion("1.14.0")) {
        return { available: true, badge: "Bases", mode: "base", description: t("features.kanban.native") };
      }
      if (this.hasCommunityPlugin("obsidian-kanban")) {
        return { available: true, badge: t("badges.kanbanPlugin"), mode: "plugin", description: t("features.kanban.plugin") };
      }
      return { available: false, badge: t("badges.kanbanRequired"), description: t("features.kanban.disabled") };
    }
    if (cmd.action === "canvas") {
      const available = this.hasCorePlugin("canvas");
      return { available, badge: available ? "Canvas" : t("badges.enableCanvas"), description: available ? t("features.canvas.ready") : t("features.canvas.disabled") };
    }
    if (cmd.action === "drawing") {
      const commandId = "obsidian-excalidraw-plugin:excalidraw-autocreate-and-embed";
      const available = this.hasCommand(commandId);
      return { available, badge: available ? "Excalidraw" : t("badges.requireExcalidraw"), commandId, description: available ? t("features.drawing.ready") : t("features.drawing.disabled") };
    }
    return { available: true, badge: cmd.action === "diagram" || cmd.action === "uml" ? "Mermaid" : "", description: cmd.description || "" };
  }

  async runDataOrDrawingCommand(cmd, context) {
    const state = this.getFeatureState(cmd);
    if (!state.available) {
      new Notice(state.description, 7000);
      return;
    }
    const target = new SlashInsertionTarget(this.app, context);
    if (!target.check()) return;

    try {
      if (state.commandId) {
        target.executeCommand(state.commandId);
      } else if (cmd.action === "base" || (cmd.action === "kanban" && state.mode === "base")) {
        target.insert(buildBaseSnippet(cmd.view || "kanban", target.file), true);
      } else if (cmd.action === "diagram") {
        target.insert(buildDiagramSnippet(cmd.diagram), true);
      } else if (cmd.action === "uml") {
        new UmlPickerModal(this.app, (kind) => target.insert(buildDiagramSnippet(kind), true)).open();
      } else if (cmd.action === "base-link") {
        const files = this.app.vault.getFiles().filter((file) => file.extension === "base");
        if (!files.length) {
          new Notice(t("notices.noBases"), 6000);
          return;
        }
        new BaseFilePickerModal(this.app, files, (file) => {
          if (this.app.vault.getAbstractFileByPath(file.path) !== file) {
            new Notice(t("notices.baseRemoved"), 4000);
            return;
          }
          if (!this.hasCorePlugin("bases")) {
            new Notice(t("notices.enableBases"), 4000);
            return;
          }
          target.insert(this.makeFileLink(file, target.file, true), true);
        }).open();
      } else if (cmd.action === "canvas" || cmd.action === "kanban") {
        const isCanvas = cmd.action === "canvas";
        const content = isCanvas
          ? JSON.stringify({ nodes: [{ id: "fscn-start", type: "text", text: "双击编辑文字，也可以拖入笔记或图片。", x: 0, y: 0, width: 360, height: 180 }], edges: [] }, null, 2)
          : "---\nkanban-plugin: board\n---\n\n## 待办\n\n- [ ] 新任务\n\n## 进行中\n\n\n## 已完成\n";
        const created = await this.createCompanionFile(target.file, isCanvas ? "画板" : "看板", isCanvas ? "canvas" : "md", content);
        if (!target.insert(this.makeFileLink(created, target.file, isCanvas), isCanvas)) {
          new Notice(t("notices.createdNoLink", { path: created.path }), 6000);
          return;
        }
        try {
          await this.app.workspace.getLeaf("tab").openFile(created);
        } catch (err) {
          console.error("[slash-plus] open companion file error", err);
          new Notice(t("notices.openCreated", { name: created.name }), 6000);
        }
      }
    } catch (err) {
      console.error("[slash-plus] data/drawing error", err);
      new Notice(t("notices.featureFailedPreserved", { label: cmd.label }), 5000);
    }
  }

  makeFileLink(file, sourceFile, embed) {
    const link = this.app.fileManager.generateMarkdownLink(file, sourceFile.path);
    return embed && !link.startsWith("!") ? `!${link}` : link;
  }

  async createCompanionFile(sourceFile, title, extension, content) {
    const folder = sourceFile.parent?.path || "/";
    const baseName = `${sourceFile.basename} - ${title}`;
    for (let index = 0; ; index += 1) {
      const suffix = index ? ` ${index + 1}` : "";
      const path = normalizePath(`${folder === "/" ? "" : `${folder}/`}${baseName}${suffix}.${extension}`);
      if (this.app.vault.getAbstractFileByPath(path)) continue;
      try {
        return await this.app.vault.create(path, content);
      } catch (err) {
        // 其他窗口同时创建同名文件时换一个名字，不覆盖已有文件。
        if (!this.app.vault.getAbstractFileByPath(path)) throw err;
      }
    }
  }

  async pickAndInsertAttachment(editor, cursor, accept) {
    const activeFile = this.app.workspace.getActiveFile();
    if (!activeFile) {
      new Notice(t("notices.openNote"), 3000);
      return;
    }

    const input = document.createElement("input");
    input.type = "file";
    input.multiple = false;
    if (accept) input.accept = accept;
    input.className = "fscn-file-input";
    document.body.appendChild(input);

    input.addEventListener("change", async () => {
      try {
        const file = input.files && input.files[0];
        if (!file) return;
        const binary = await file.arrayBuffer();
        const path = await this.app.fileManager.getAvailablePathForAttachment(file.name, activeFile.path);
        const created = await this.app.vault.createBinary(path, binary);
        let link = this.app.fileManager.generateMarkdownLink(created, activeFile.path);
        if (!link.startsWith("!")) link = "!" + link;
        editor.replaceRange(link, cursor);
        const end = advancePosition(cursor, link);
        editor.setCursor(end);
        new Notice(t("notices.inserted", { name: file.name }), 2500);
      } catch (err) {
        console.error("[slash-plus] attachment error", err);
        new Notice(t("notices.attachmentFailed"), 5000);
      } finally {
        input.remove();
      }
    }, { once: true });

    input.addEventListener("cancel", () => input.remove(), { once: true });
    this.register(() => input.remove());

    input.click();
  }

  openPropertyModal() {
    const file = this.app.workspace.getActiveFile();
    if (!file) {
      new Notice(t("notices.openNote"), 3000);
      return;
    }
    new PropertyModal(this.app, async (key, value) => {
      try {
        await this.app.fileManager.processFrontMatter(file, (fm) => {
          fm[key] = parsePropertyValue(value);
        });
        new Notice(t("notices.propertyAdded", { key }), 2500);
      } catch (err) {
        console.error("[slash-plus] property error", err);
        new Notice(t("notices.propertyFailed"), 4000);
      }
    }).open();
  }
}

const TRIGGER_CHARS = ["/", "／", "、", "\\"];
const DATA_AND_DRAWING_ACTIONS = new Set(["base", "base-link", "kanban", "canvas", "drawing", "diagram", "uml"]);

// 文件选择或异步创建完成前不删除 /关键词；原笔记变化时停止插入。
class SlashInsertionTarget {
  constructor(app, context) {
    this.app = app;
    this.editor = context.editor;
    this.start = { ...context.start };
    this.end = { ...context.end };
    this.file = context.file || app.workspace.getActiveFile();
    this.original = context.original ?? this.editor.getValue();
    this.selection = context.selection || "";
    this.event = context.event;
    this.fromSelection = !!context.fromSelection;
    this.used = false;
  }

  check() {
    if (!this.file || this.used || this.app.workspace.getActiveFile() !== this.file || this.editor.getValue() !== this.original) {
      new Notice(t("notices.staleTarget"), 5000);
      return false;
    }
    return true;
  }

  insert(snippet, block = false, literal = false) {
    if (!this.check()) return false;
    let start = { ...this.start };
    const end = { ...this.end };
    if (block) {
      const before = this.editor.getLine(start.line).slice(0, start.ch);
      const after = this.editor.getLine(end.line).slice(end.ch);
      if (before.trim()) {
        snippet = `\n\n${snippet}`;
      } else {
        start.ch = 0;
        if (start.line > 0 && this.editor.getLine(start.line - 1).trim()) snippet = `\n${snippet}`;
      }
      if (after.trim()) {
        snippet += "\n\n";
      } else {
        end.ch += after.length;
        // 留出正文输入行，并和下一段隔开。
        snippet += "\n";
      }
    }
    insertSnippet(this.editor, start, snippet, end, literal);
    this.used = true;
    this.editor.focus();
    return true;
  }

  replaceDocument(text, cursor) {
    if (!this.check()) return false;
    const lines = this.original.split("\n");
    this.editor.replaceRange(text, { line: 0, ch: 0 }, { line: lines.length - 1, ch: lines.at(-1).length });
    this.editor.setCursor(cursor);
    this.used = true;
    this.editor.focus();
    return true;
  }

  executeCommand(id) {
    if (!this.check()) return false;
    // 命令面板入口保留选区，便于高级模板等命令处理原文。
    if (this.fromSelection) {
      this.editor.setSelection(this.start, this.end);
      this.editor.focus();
      try {
        const success = !!this.app.commands.executeCommandById(id, this.event);
        this.used = true;
        if (!success) new Notice(t("notices.cannotExecute"), 5000);
        return success;
      } catch { new Notice(t("notices.commandFailed"), 5000); }
      this.used = true;
      return false;
    }
    const token = this.editor.getRange(this.start, this.end);
    this.editor.replaceRange("", this.start, this.end);
    this.editor.setCursor(this.start);
    const cleared = this.editor.getValue();
    this.editor.focus();
    this.used = true;
    try {
      if (this.app.commands.executeCommandById(id, this.event)) return true;
    } catch (err) {
      console.error("[slash-plus] external command error", err);
    }
    // 仅撤回本次删除，不覆盖第三方命令或用户写入的内容。
    if (this.editor.getValue() === cleared && this.app.workspace.getActiveFile() === this.file) {
      this.editor.replaceRange(token, this.start);
      this.editor.setCursor(this.end);
    }
    new Notice(t("notices.pluginCommandFailed"), 5000);
    return false;
  }
}

function buildBaseSnippet(type, sourceFile) {
  const filters = ['file.ext == "md"'];
  const folder = sourceFile.parent?.path;
  if (folder && folder !== "/") filters.push(`file.inFolder(${JSON.stringify(folder)})`);
  const view = {
    type,
    name: { table: "表格", cards: "画册", kanban: "看板", list: "列表" }[type],
    order: ["file.name", "note.状态", "note.截止日期"],
  };
  if (type === "cards") view.image = "note.封面";
  if (type === "kanban") view.groupBy = { property: "note.状态", direction: "ASC" };
  return `\`\`\`base\n${stringifyYaml({ filters: { and: filters }, views: [view] }).trimEnd()}\n\`\`\``;
}

function buildDiagramSnippet(kind, now = new Date()) {
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const diagrams = {
    gantt: `gantt\n    title 项目计划\n    dateFormat YYYY-MM-DD\n    axisFormat %m/%d\n    section 规划\n    %%CURSOR%%需求整理 :a1, ${date}, 3d\n    方案设计 :a2, after a1, 2d\n    section 执行\n    开发实现 :a3, after a2, 5d\n    测试验收 :a4, after a3, 2d`,
    mindmap: "mindmap\n  root((%%CURSOR%%中心主题))\n    分支一\n      想法一\n      想法二\n    分支二\n      想法三",
    flowchart: "flowchart TD\n    A[开始] --> B[%%CURSOR%%处理步骤]\n    B --> C{是否完成}\n    C -->|是| D[结束]\n    C -->|否| B",
    class: "classDiagram\n    class Project {\n        +String name\n        +%%CURSOR%%start()\n    }\n    class Task {\n        +String title\n        +Boolean done\n        +complete()\n    }\n    Project \"1\" --> \"*\" Task : contains",
    sequence: "sequenceDiagram\n    actor User as 用户\n    participant App as 应用\n    participant Service as 服务\n    User->>App: %%CURSOR%%发起请求\n    App->>Service: 处理请求\n    Service-->>App: 返回结果\n    App-->>User: 展示结果",
    state: "stateDiagram-v2\n    state \"%%CURSOR%%待处理\" as Todo\n    state \"进行中\" as Doing\n    state \"已完成\" as Done\n    [*] --> Todo\n    Todo --> Doing: 开始\n    Doing --> Done: 完成\n    Done --> [*]",
  };
  if (!diagrams[kind]) throw new Error(`Unknown diagram: ${kind}`);
  return `\`\`\`mermaid\n${diagrams[kind]}\n\`\`\``;
}

class BaseFilePickerModal extends FuzzySuggestModal {
  constructor(app, files, onChoose) {
    super(app);
    this.files = files;
    this.onChoose = onChoose;
    this.setPlaceholder(t("basePicker.placeholder"));
  }

  getItems() { return this.files; }
  getItemText(file) { return file.path; }
  onChooseItem(file) { this.onChoose(file); }
}

class UmlPickerModal extends FuzzySuggestModal {
  constructor(app, onChoose) {
    super(app);
    this.onChoose = onChoose;
    this.setPlaceholder(t("uml.placeholder"));
  }

  getItems() {
    return [
      { id: "class", label: t("uml.class.label"), description: t("uml.class.description") },
      { id: "sequence", label: t("uml.sequence.label"), description: t("uml.sequence.description") },
      { id: "state", label: t("uml.state.label"), description: t("uml.state.description") },
    ];
  }
  getItemText(item) { return `${item.label} · ${item.description}`; }
  onChooseItem(item) { this.onChoose(item.id); }
}

function parseTriggerToken(token) {
  if (!token) return null;
  const trigger = TRIGGER_CHARS.find((char) => token.startsWith(char));
  if (!trigger) return null;

  const query = token.slice(trigger.length);
  // 一个 token 里再次出现触发符时，不把它当作斜杠菜单查询，避免误触。
  if (TRIGGER_CHARS.some((char) => query.includes(char))) return null;
  return { trigger, query };
}

class SlashPlusSuggest extends EditorSuggest {
  constructor(plugin) {
    super(plugin.app);
    this.plugin = plugin;
    this.limit = 50;
    this.refreshInstructions();
  }

  refreshInstructions() {
    this.setInstructions([{ command: "↑↓", purpose: t("common.select") }, { command: "↵", purpose: t("common.insertExecute") }, { command: t("instructions.closeKeys"), purpose: t("common.close") }]);
  }

  onTrigger(cursor, editor) {
    const line = editor.getLine(cursor.line);
    const before = line.substring(0, cursor.ch);

    // 在行首唤醒，允许前面有缩进空格。
    // 同时兼容英文 /、中文全角 ／、中文顿号 、 和反斜杠 \。
    const leadingSpaces = (before.match(/^\s*/u) || [""])[0].length;
    const startToken = before.slice(leadingSpaces);
    if (startToken && !/\s/u.test(startToken)) {
      const parsed = parseTriggerToken(startToken);
      if (parsed) {
        return {
          start: { line: cursor.line, ch: leadingSpaces },
          end: cursor,
          query: parsed.query || "",
        };
      }
    }

    // 默认也允许在正文的空格后唤醒；保留旧设置的行首限制。
    if (!this.plugin.settings.lineStartOnly) {
      const tokenMatch = before.match(/(?:^|\s)([^\s]+)$/u);
      if (tokenMatch) {
        const token = tokenMatch[1];
        const parsed = parseTriggerToken(token);
        if (parsed) {
          const tokenStart = before.length - token.length;
          return {
            start: { line: cursor.line, ch: tokenStart },
            end: cursor,
            query: parsed.query || "",
          };
        }
      }
    }

    return null;
  }

  getSuggestions(context) {
    this.refreshInstructions();
    const q = (context.query || "").trim().toLowerCase();
    const allCommands = this.plugin.isCommandEnabled(ALL_COMMANDS.id) ? [ALL_COMMANDS] : [];
    let filtered;
    if (!q) {
      const pinned = this.plugin.settings.pinnedCommandIds || [];
      const recent = this.plugin.settings.showRecentCommands ? this.plugin.settings.recentCommandIds || [] : [];
      const quick = rankedCommands(this.plugin).filter((cmd) => pinned.includes(cmd.commandId) || recent.includes(cmd.commandId)).slice(0, 6)
        .map((cmd) => ({ ...cmd, category: pinned.includes(cmd.commandId) ? "置顶命令" : "最近使用" }));
      filtered = [...quick, ...allCommands, ...this.plugin.menuCommands()];
    } else {
      const content = [...allCommands, ...this.plugin.enabledCommandEntries()].map((cmd, index) => ({ cmd, index, score: matchScore(q, [cmd.label, cmd.id, cmd.category, ...categorySearchTerms(cmd.category), cmd.dependency?.name || "", cmd.description || "", ...(cmd.keywords || [])]) }))
        .filter((entry) => Number.isFinite(entry.score));
      const represented = new Set(content.map(({ cmd }) => cmd.commandId).filter(Boolean));
      const native = this.plugin.settings.nativeCommandSearch ? rankedCommands(this.plugin, q).filter((cmd) => !represented.has(cmd.commandId))
        .map((cmd, index) => ({ cmd, index: index + 1000, score: matchScore(q, [cmd.label, cmd.commandId, ...cmd.keywords]) })) : [];
      filtered = [...content, ...native].sort((a, b) => b.score - a.score || a.index - b.index).map((entry) => entry.cmd);
    }
    filtered = filtered.slice(0, this.limit);

    let lastCategory = Symbol("init");
    return filtered.map((cmd) => {
      const showCategory = cmd.category !== lastCategory;
      lastCategory = cmd.category;
      return { cmd, showCategory };
    });
  }

  renderSuggestion(item, el) {
    const { cmd, showCategory } = item;
    el.closest(".suggestion-container")?.classList.add("fscn-suggestion-container");
    el.addClass("fscn-suggestion-item");

    if (showCategory && cmd.category) {
      el.createDiv({ cls: "fscn-category", text: categoryLabel(cmd.category) });
    }
    if (cmd.action === "native-command") { renderCommand(this.plugin, cmd, el); return; }

    const state = this.plugin.getFeatureState(cmd);
    const row = el.createDiv({ cls: "fscn-row", attr: { "data-category": cmd.category } });
    if (!state.available) row.addClass("fscn-unavailable");
    row.title = state.description;
    const icon = row.createDiv({ cls: "fscn-icon" });
    setIcon(icon, cmd.icon);
    const copy = row.createDiv({ cls: "fscn-copy" });
    copy.createDiv({ cls: "fscn-label", text: cmd.label });
    if (state.description) copy.createDiv({ cls: "fscn-description", text: state.description });
    if (state.badge) row.createSpan({ cls: "fscn-badge", text: state.badge });
  }

  selectSuggestion(item, evt) {
    if (handlePinActivation(evt)) return;
    if (!this.context) return;
    const { cmd } = item;
    const editor = this.context.editor;
    const start = this.context.start;
    const end = this.context.end;

    if (["native-command", "command-browser"].includes(cmd.action)) {
      const context = { ...this.context, event: evt };
      this.close();
      this.plugin.dispatchCommand(cmd, context);
      return;
    }
    if (cmd.action === "callout") {
      const context = { ...this.context };
      this.close();
      this.plugin.openCalloutIconPicker(context);
      return;
    }

    if (cmd.action === "extra" || cmd.action === "group") {
      const context = { ...this.context };
      this.close();
      void this.plugin.extras.run(cmd, context);
      return;
    }

    if (DATA_AND_DRAWING_ACTIONS.has(cmd.action)) {
      const context = { ...this.context };
      this.close();
      void this.plugin.runDataOrDrawingCommand(cmd, context);
      return;
    }

    // 先移除 /关键词，再执行命令。
    editor.replaceRange("", start, end);
    editor.setCursor(start);

    if (cmd.action === "ai") {
      this.plugin.runAICommand();
      return;
    }
    if (cmd.action === "attachment") {
      this.plugin.pickAndInsertAttachment(editor, start, "");
      return;
    }
    if (cmd.action === "image") {
      this.plugin.pickAndInsertAttachment(editor, start, "image/*");
      return;
    }
    if (cmd.action === "property") {
      this.plugin.openPropertyModal();
      return;
    }

    insertSnippet(editor, start, cmd.snippet || "%%CURSOR%%");
  }
}

function insertSnippet(editor, start, rawSnippet, end = start, literal = false) {
  const marker = "%%CURSOR%%";
  const markerIndex = literal ? -1 : rawSnippet.indexOf(marker);
  const snippet = literal ? rawSnippet : rawSnippet.replace(marker, "");
  editor.replaceRange(snippet, start, end);

  if (markerIndex >= 0) {
    const beforeMarker = rawSnippet.slice(0, markerIndex);
    editor.setCursor(advancePosition(start, beforeMarker));
  } else {
    editor.setCursor(advancePosition(start, snippet));
  }
}

function advancePosition(start, text) {
  const parts = text.split("\n");
  if (parts.length === 1) {
    return { line: start.line, ch: start.ch + parts[0].length };
  }
  return {
    line: start.line + parts.length - 1,
    ch: parts[parts.length - 1].length,
  };
}

function parsePropertyValue(value) {
  const v = value.trim();
  if (v === "true") return true;
  if (v === "false") return false;
  if (v !== "" && !Number.isNaN(Number(v))) return Number(v);
  if (v.includes(",")) return v.split(",").map((x) => x.trim()).filter(Boolean);
  return value;
}

const CALLOUT_ICON_PRESETS = ["lightbulb", "info", "circle-alert", "triangle-alert", "circle-check-big", "circle-help", "pin", "bookmark", "star", "quote", "message-square-text", "bell", "flag", "heart", "flame", "zap", "sparkles", "rocket", "target", "badge-check"];

function normalizeLucideId(value) {
  let v = String(value || "").trim().toLowerCase();
  if (v.startsWith("lucide-")) v = v.slice(7);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(v)) return "";
  return v;
}

function hashString(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function canRenderLucideIcon(iconId) {
  const icon = normalizeLucideId(iconId);
  if (!icon) return false;
  const holder = document.createElement("span");
  try { setIcon(holder, icon); } catch { return false; }
  return !!holder.querySelector("svg");
}

class CalloutIconPickerModal extends Modal {
  constructor(app, plugin, target) {
    super(app);
    this.plugin = plugin;
    this.target = target;
  }

  onOpen() {
    const { contentEl } = this;
    this.modalEl.addClass("fscn-callout-picker-shell");
    contentEl.addClass("fscn-callout-picker-modal");

    const header = contentEl.createDiv({ cls: "fscn-callout-picker-header" });
    header.createEl("h2", { text: t("callout.title") });
    header.createDiv({ cls: "fscn-callout-picker-subtitle", text: t("callout.subtitle") });

    contentEl.createDiv({ cls: "fscn-callout-picker-section-title", text: t("callout.presetsTitle") });
    const grid = contentEl.createDiv({ cls: "fscn-callout-icon-grid" });
    for (const iconId of CALLOUT_ICON_PRESETS) {
      const label = t(`callout.presets.${iconId}`);
      const btn = grid.createEl("button", { cls: "fscn-callout-icon-card", attr: { type: "button", "aria-label": label } });
      const iconEl = btn.createDiv({ cls: "fscn-callout-icon-preview" });
      setIcon(iconEl, iconId);
      btn.createDiv({ cls: "fscn-callout-icon-name", text: label });
      btn.addEventListener("click", async () => {
        this.close();
        await this.plugin.insertCalloutWithIcon(this.target, { kind: "lucide", value: iconId });
      });
    }

    const lucideTitle = contentEl.createDiv({ cls: "fscn-callout-picker-section-title fscn-callout-picker-section-title-row" });
    lucideTitle.createSpan({ text: t("callout.lucideTitle") });
    const lucideInfo = lucideTitle.createEl("a", { cls: "fscn-callout-info-link", attr: { href: "https://lucide.dev/icons/", target: "_blank", rel: "noopener", "aria-label": t("callout.lucideInfo"), title: t("callout.lucideInfo") } });
    setIcon(lucideInfo, "info");
    lucideInfo.addEventListener("click", (evt) => {
      evt.preventDefault();
      window.open("https://lucide.dev/icons/", "_blank");
    });
    const lucideBox = contentEl.createDiv({ cls: "fscn-callout-custom-box" });
    const lucideRow = lucideBox.createDiv({ cls: "fscn-callout-input-row" });
    const lucideInput = lucideRow.createEl("input", { cls: "fscn-callout-text-input", attr: { type: "text", placeholder: t("callout.lucidePlaceholder") } });
    const lucidePreview = lucideRow.createDiv({ cls: "fscn-callout-inline-preview" });
    const lucideButton = lucideRow.createEl("button", { text: t("common.use"), cls: "mod-cta", attr: { type: "button" } });

    const refreshLucidePreview = () => {
      lucidePreview.empty();
      const icon = normalizeLucideId(lucideInput.value);
      if (!icon) return;
      setIcon(lucidePreview, icon);
    };
    lucideInput.addEventListener("input", refreshLucidePreview);
    lucideInput.addEventListener("keydown", (evt) => {
      if (evt.key === "Enter") {
        evt.preventDefault();
        lucideButton.click();
      }
    });
    lucideButton.addEventListener("click", async () => {
      const icon = normalizeLucideId(lucideInput.value);
      if (!icon || !canRenderLucideIcon(icon)) {
        new Notice(t("callout.iconNotFound"), 4500);
        return;
      }
      this.close();
      await this.plugin.insertCalloutWithIcon(this.target, { kind: "lucide", value: icon });
    });
    lucideBox.createDiv({ cls: "fscn-callout-help", text: t("callout.lucideHelp") });
  }

  onClose() {
    this.contentEl.empty();
    this.plugin.modals?.delete(this);
  }
}

class PropertyModal extends Modal {
  constructor(app, onSubmit) {
    super(app);
    this.onSubmit = onSubmit;
    this.key = "";
    this.value = "";
  }

  onOpen() {
    const { contentEl } = this;
    contentEl.addClass("fscn-property-modal");
    contentEl.createEl("h2", { text: t("property.title") });

    new Setting(contentEl)
      .setName(t("property.name"))
      .addText((text) => text
        .setPlaceholder(t("property.namePlaceholder"))
        .onChange((value) => { this.key = value; }));

    new Setting(contentEl)
      .setName(t("property.value"))
      .setDesc(t("property.legacyHint"))
      .addText((text) => text
        .setPlaceholder(t("property.valuePlaceholder"))
        .onChange((value) => { this.value = value; }));

    new Setting(contentEl)
      .addButton((btn) => btn
        .setButtonText(t("common.add"))
        .setCta()
        .onClick(async () => {
          const key = this.key.trim();
          if (!key) {
            new Notice(t("property.nameRequired"), 2500);
            return;
          }
          this.close();
          await this.onSubmit(key, this.value);
        }));
  }

  onClose() {
    this.contentEl.empty();
  }
}

class SlashPlusSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  async setControlValue(key, value) {
    if (typeof key === "string" && key.startsWith(FEATURE_KEY_PREFIX)) {
      await this.plugin.setCommandEnabled(key.slice(FEATURE_KEY_PREFIX.length), !!value);
      this.update();
      return;
    }
    await super.setControlValue(key, value);
    if (key === "selectionToolbar") this.plugin.textStyle?.hide();
    if (key === "language") {
      this.plugin.refreshLanguage();
      this.update();
    }
  }

  getControlValue(key) {
    if (typeof key === "string" && key.startsWith(FEATURE_KEY_PREFIX)) {
      return this.plugin.isCommandEnabled(key.slice(FEATURE_KEY_PREFIX.length));
    }
    return super.getControlValue ? super.getControlValue(key) : this.plugin.settings[key];
  }

  // Closing the settings window collapses every category and submenu again, so the next visit starts from the default.
  hide() {
    this.resetFeatureExpansion();
    return super.hide?.();
  }

  resetFeatureExpansion() {
    this.expandedFeatures = new Set();
    this.expandedCategories = new Set([ALL_COMMANDS.category]);
  }

  isFeatureExpanded(id) {
    return !!this.expandedFeatures?.has(id);
  }

  toggleFeatureExpanded(id) {
    (this.expandedFeatures ||= new Set());
    if (this.expandedFeatures.has(id)) this.expandedFeatures.delete(id);
    else this.expandedFeatures.add(id);
    this.update();
  }

  // Category sections start collapsed except the 命令 category.
  isCategoryExpanded(category) {
    return (this.expandedCategories ||= new Set([ALL_COMMANDS.category])).has(category);
  }

  toggleCategoryExpanded(category) {
    (this.expandedCategories ||= new Set([ALL_COMMANDS.category]));
    if (this.expandedCategories.has(category)) this.expandedCategories.delete(category);
    else this.expandedCategories.add(category);
    this.update();
  }

  categoryHeaderDefinition(category) {
    return {
      id: `feature-category-${category}`,
      name: categoryLabel(category),
      render: (setting) => this.renderCategoryHeader(setting, category),
    };
  }

  renderCategoryHeader(setting, category) {
    const label = categoryLabel(category);
    const expanded = this.isCategoryExpanded(category);
    setting.setName(label);
    const rowEl = setting.settingEl;
    rowEl.addClass("fscn-feature-category");
    rowEl._fscnCategoryCleanup?.();
    for (const stale of rowEl.querySelectorAll?.(".fscn-category-toggle") || []) stale.remove();
    rowEl.toggleClass("is-expanded", expanded);
    const toggle = rowEl.createDiv({
      cls: "fscn-collapse-toggle fscn-category-toggle",
      attr: { role: "button", tabindex: "0", "aria-expanded": String(expanded), "aria-label": t(expanded ? "settings.features.collapseCategory" : "settings.features.expandCategory", { label }), title: t(expanded ? "settings.features.collapseCategory" : "settings.features.expandCategory", { label }) },
    });
    setIcon(toggle, expanded ? "chevron-down" : "chevron-right");
    rowEl.prepend(toggle);
    const activate = (evt) => {
      evt?.preventDefault();
      evt?.stopPropagation();
      this.toggleCategoryExpanded(category);
    };
    const keydown = (evt) => {
      if (evt.key !== "Enter" && evt.key !== " ") return;
      activate(evt);
    };
    rowEl.addEventListener("click", activate);
    toggle.addEventListener("keydown", keydown);
    rowEl._fscnCategoryCleanup = () => {
      rowEl.removeEventListener("click", activate);
      toggle.removeEventListener("keydown", keydown);
      toggle.remove();
    };
  }

  featureToggleDefinition(cmd, description, parentId = "", category = "") {
    const definition = {
      id: `feature-${cmd.id}`,
      name: cmd.label,
      render: (setting) => this.renderFeatureToggle(setting, cmd, description, parentId),
    };
    if (description) definition.desc = description;
    if (cmd.keywords?.length) definition.aliases = [...cmd.keywords];
    // Submenu entries stay nested under their parent and start collapsed; categories collapse as well.
    if (parentId) definition.visible = () => this.isCategoryExpanded(category) && this.plugin.isCommandEnabled(parentId) && this.isFeatureExpanded(parentId);
    else if (category) definition.visible = () => this.isCategoryExpanded(category);
    return definition;
  }

  renderFeatureToggle(setting, cmd, description, parentId = "") {
    setting.setName(cmd.label);
    if (description) setting.setDesc(description);
    const rowEl = setting.settingEl;
    rowEl.addClass("fscn-feature-setting");
    // Declarative settings may call render again on the same row element; clean up the previous handle and listeners first.
    rowEl._fscnFeatureCleanup?.();
    for (const stale of rowEl.querySelectorAll?.(".fscn-drag-handle") || []) stale.remove();
    for (const stale of rowEl.querySelectorAll?.(".fscn-collapse-toggle") || []) stale.remove();
    for (const stale of rowEl.querySelectorAll?.(".fscn-child-guide") || []) stale.remove();
    rowEl.removeClass("is-drop-before");
    rowEl.removeClass("is-drop-after");
    rowEl.removeClass("is-dragging");
    rowEl.toggleClass("is-child", !!parentId);
    const isParent = !!cmd.children?.length;
    const expanded = isParent && this.isFeatureExpanded(cmd.id);
    rowEl.toggleClass("is-parent", isParent);
    rowEl.toggleClass("is-expanded", expanded);
    let collapse = null;
    if (isParent) {
      const label = t(expanded ? "settings.features.collapse" : "settings.features.expand", { label: cmd.label });
      collapse = rowEl.createDiv({
        cls: "fscn-collapse-toggle",
        attr: { role: "button", tabindex: "0", "aria-expanded": String(expanded), "aria-label": label, title: label },
      });
      setIcon(collapse, expanded ? "chevron-down" : "chevron-right");
      rowEl.prepend(collapse);
    }
    const draggable = this.plugin.canReorderCommand(cmd.id);
    const handle = rowEl.createDiv({
      cls: `fscn-drag-handle${draggable ? "" : " is-disabled"}`,
      attr: { "aria-label": t("settings.features.dragHandle"), title: t("settings.features.dragHandle"), role: "button" },
    });
    setIcon(handle, "grip-vertical");
    if (draggable) handle.draggable = true;
    else handle.setAttribute("aria-disabled", "true");
    rowEl.prepend(handle);
    // A real child element (not only a row class) guarantees the nested indent and guide line.
    let guide = null;
    if (parentId) {
      guide = rowEl.createDiv({ cls: "fscn-child-guide", attr: { "aria-hidden": "true" } });
      rowEl.prepend(guide);
    }
    const listeners = [];
    const listen = (el, type, fn) => {
      el.addEventListener(type, fn);
      listeners.push([el, type, fn]);
    };
    rowEl._fscnFeatureCleanup = () => {
      for (const [el, type, fn] of listeners) el.removeEventListener(type, fn);
      handle.remove();
      collapse?.remove();
      guide?.remove();
    };
    if (collapse) {
      listen(collapse, "click", (evt) => { evt.preventDefault(); evt.stopPropagation(); this.toggleFeatureExpanded(cmd.id); });
      listen(collapse, "keydown", (evt) => {
        if (evt.key !== "Enter" && evt.key !== " ") return;
        evt.preventDefault();
        evt.stopPropagation();
        this.toggleFeatureExpanded(cmd.id);
      });
    }
    if (draggable) {
      (this.featureRowEls ||= new Set()).add(rowEl);
      const clearDropMarks = () => {
        for (const el of this.featureRowEls || []) {
          el.removeClass("is-drop-before");
          el.removeClass("is-drop-after");
        }
        rowEl.removeClass("is-dragging");
      };
      listen(handle, "dragstart", (evt) => {
        this.dragCommandId = cmd.id;
        rowEl.addClass("is-dragging");
        if (evt.dataTransfer) {
          evt.dataTransfer.effectAllowed = "move";
          evt.dataTransfer.setData?.("text/plain", cmd.id);
          evt.dataTransfer.setDragImage?.(rowEl, 24, 16);
        }
      });
      listen(handle, "dragend", () => {
        this.dragCommandId = null;
        clearDropMarks();
      });
      const accepts = () => !!this.dragCommandId && this.dragCommandId !== cmd.id && this.plugin.commandGroupKey(this.dragCommandId) === this.plugin.commandGroupKey(cmd.id);
      const dropAfter = (evt) => {
        const rect = rowEl.getBoundingClientRect();
        return evt.clientY > rect.top + rect.height / 2;
      };
      listen(rowEl, "dragover", (evt) => {
        if (!accepts()) return;
        evt.preventDefault();
        if (evt.dataTransfer) evt.dataTransfer.dropEffect = "move";
        const after = dropAfter(evt);
        rowEl.toggleClass("is-drop-before", !after);
        rowEl.toggleClass("is-drop-after", after);
      });
      listen(rowEl, "dragleave", () => {
        rowEl.removeClass("is-drop-before");
        rowEl.removeClass("is-drop-after");
      });
      listen(rowEl, "drop", async (evt) => {
        if (!accepts()) return;
        evt.preventDefault();
        const dragId = this.dragCommandId;
        const after = dropAfter(evt);
        this.dragCommandId = null;
        clearDropMarks();
        if (await this.plugin.moveCommandTo(dragId, cmd.id, after)) this.update();
      });
    }
    setting.addToggle((toggle) => {
      toggle.setValue(this.plugin.isCommandEnabled(cmd.id)).onChange(async (value) => {
        await this.plugin.setCommandEnabled(cmd.id, value);
        if (!value && cmd.children?.length) this.expandedFeatures?.delete(cmd.id);
        this.update();
      });
    });
  }

  dependencyNote(cmd) {
    let dependency = cmd.dependency;
    if (!dependency && cmd.children?.length) {
      const found = new Map();
      for (const child of cmd.children) {
        if (!child.dependency?.plugin) continue;
        const entry = found.get(child.dependency.plugin) || { count: 0, dependency: child.dependency };
        entry.count += 1;
        found.set(child.dependency.plugin, entry);
      }
      dependency = [...found.values()].sort((a, b) => b.count - a.count)[0]?.dependency;
    }
    if (!dependency?.plugin) return "";
    return this.plugin.hasCommunityPlugin(dependency.plugin) ? t("settings.dependencyEnabled", { name: dependency.name }) : t("settings.dependencyOptional", { name: dependency.name });
  }

  featureDescription(category, cmd, base) {
    const note = category === "插件扩展" ? this.dependencyNote(cmd) : "";
    return [base, note].filter(Boolean).join(t("settings.features.separator"));
  }

  featureSettingItems() {
    this.featureRowEls = new Set();
    const items = [{
      id: "features-enable-all",
      name: t("settings.features.reset.name"),
      desc: t("settings.features.reset.description"),
      render: (setting) => {
        setting.addButton((button) => button.setButtonText(t("settings.features.reset.button")).onClick(async () => {
          await this.plugin.enableAllCommands();
          this.update();
        }));
      },
    }, {
      id: "features-reset-order",
      name: t("settings.features.orderReset.name"),
      desc: t("settings.features.orderReset.description"),
      render: (setting) => {
        setting.addButton((button) => button.setButtonText(t("settings.features.orderReset.button")).onClick(async () => {
          await this.plugin.resetCommandOrder();
          this.update();
        }));
      },
    }];
    for (const category of new Set([ALL_COMMANDS.category, ...CATEGORY_ORDER])) {
      const entries = category === ALL_COMMANDS.category
        ? [ALL_COMMANDS]
        : this.plugin.sortByCommandOrder(COMMANDS.filter((entry) => entry.category === category));
      const rows = [];
      for (const cmd of entries) {
        if (cmd.children?.length) {
          const submenu = t("settings.features.submenu", { count: cmd.children.length });
          rows.push(this.featureToggleDefinition(cmd, this.featureDescription(category, cmd, submenu), "", category));
          for (const child of this.plugin.orderedChildren(cmd)) rows.push(this.featureToggleDefinition(child, child.description || "", cmd.id, category));
        } else {
          rows.push(this.featureToggleDefinition(cmd, this.featureDescription(category, cmd, cmd.description || ""), "", category));
        }
      }
      if (rows.length) items.push(this.categoryHeaderDefinition(category), ...rows);
    }
    return items;
  }

  featureSettingsPage() {
    return {
      type: "page",
      id: "feature-switches",
      name: t("settings.features.name"),
      desc: t("settings.features.description"),
      displayValue: () => t("settings.features.displayValue", { enabled: this.plugin.enabledCommandCount(), total: TOGGLEABLE_COMMAND_IDS.size }),
      items: this.featureSettingItems(),
    };
  }

  getSettingDefinitions() {
    const definitions = [
      { name: t("settings.language.name"), desc: t("settings.language.description"), control: { type: "dropdown", key: "language", defaultValue: "auto", options: languageOptions() } },
      { name: t("textStyle.setting"), desc: t("textStyle.settingDescription"), control: { type: "toggle", key: "selectionToolbar" } },
      { name: t("settings.lineStartOnly.name"), desc: t("settings.lineStartOnly.description"), control: { type: "toggle", key: "lineStartOnly" } },
      { name: t("settings.nativeCommandSearch.name"), desc: t("settings.nativeCommandSearch.description"), control: { type: "toggle", key: "nativeCommandSearch" } },
      { name: t("settings.showRecentCommands.name"), desc: t("settings.showRecentCommands.description"), control: { type: "toggle", key: "showRecentCommands" } },
      { name: t("settings.iconSuggest.name"), desc: t("settings.iconSuggest.description"), control: { type: "toggle", key: "iconShortcodeSuggest" } },
    ];
    for (const id of this.plugin.settings.pinnedCommandIds || []) {
      definitions.push({
        name: t("settings.pinnedCommand", { name: nativeCommandLabel(id, this.app.commands?.findCommand?.(id)?.name || id) }),
        render: (setting) => {
          setting.addButton((button) => button.setButtonText(t("commands.unpin")).onClick(async () => {
            this.plugin.settings.pinnedCommandIds = this.plugin.settings.pinnedCommandIds.filter((entry) => entry !== id);
            await this.plugin.saveSettings();
            this.update();
          }));
        },
      });
    }
    definitions.push(this.featureSettingsPage());
    return definitions;
  }
}

export default SlashPlusPlugin;
