import { FuzzySuggestModal, Notice, prepareFuzzySearch, setIcon } from "obsidian";
import { t, localizeCommand, searchAliases, nativeCommandLabel } from "./i18n";

export const ALL_COMMANDS = localizeCommand({ id: "all-commands", icon: "terminal", category: "命令", action: "command-browser" });

// Obsidian has no public API for enumerating commands. Keep the small,
// feature-detected bridge here; insertion features do not depend on it.
export function availableCommands(app) {
  const manager = app.commands;
  try {
    if (typeof manager?.listCommands === "function") return manager.listCommands().filter((cmd) => typeof cmd.id === "string" && typeof cmd.name === "string");
  } catch { /* A third-party availability check may fail during unloading. */ }
  return [];
}

export function coreCommandHistory(app) {
  const palette = app.internalPlugins?.getPluginById?.("command-palette")?.instance;
  return {
    pinnedCommandIds: Array.isArray(palette?.options?.pinned) ? [...palette.options.pinned] : [],
    recentCommandIds: Array.isArray(palette?.recentCommands) ? [...palette.recentCommands] : [],
  };
}

export function commandSource(app, id) {
  const prefix = id.split(":")[0];
  const plugin = app.plugins?.getPlugin?.(prefix);
  return plugin?.manifest?.name || "Obsidian";
}

export function matchScore(query, values) {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const fuzzy = prepareFuzzySearch(q);
  let score = -Infinity;
  for (const value of values) {
    if (!value) continue;
    const text = value.toLowerCase();
    if (text === q) score = Math.max(score, 10000);
    else if (text.includes(q)) score = Math.max(score, 5000 - text.indexOf(q) - text.length / 100);
    else {
      const result = fuzzy(text);
      if (result) score = Math.max(score, result.score);
    }
  }
  return score;
}

export function commandItems(plugin) {
  const own = plugin.manifest?.id || "slash-plus";
  return availableCommands(plugin.app)
    .filter((cmd) => ![`${own}:open-insert-menu`, `${own}:search-all`].includes(cmd.id))
    .map((cmd) => ({ id: `command:${cmd.id}`, commandId: cmd.id, label: nativeCommandLabel(cmd.id, cmd.name), action: "native-command", icon: cmd.icon || "terminal", category: "命令", description: commandSource(plugin.app, cmd.id), keywords: [cmd.name, ...searchAliases(cmd.id)] }));
}

export function rankedCommands(plugin, query = "") {
  const pins = plugin.settings.pinnedCommandIds || [];
  const recent = plugin.settings.recentCommandIds || [];
  return commandItems(plugin).map((cmd, index) => ({ cmd, index, score: matchScore(query, [cmd.label, cmd.commandId, ...cmd.keywords]) }))
    .filter((entry) => Number.isFinite(entry.score))
    .sort((a, b) => {
      if (query && a.score !== b.score) return b.score - a.score;
      const priority = (entry) => pins.includes(entry.cmd.commandId) ? pins.indexOf(entry.cmd.commandId) : 100 + (recent.includes(entry.cmd.commandId) ? recent.indexOf(entry.cmd.commandId) : 100);
      return priority(a) - priority(b) || a.index - b.index;
    }).map((entry) => entry.cmd);
}

export async function rememberCommand(plugin, id) {
  plugin.settings.recentCommandIds = [id, ...(plugin.settings.recentCommandIds || []).filter((value) => value !== id)].slice(0, 12);
  try { await plugin.saveSettings(); } catch { new Notice(t("commands.historySaveFailed"), 4000); }
}

export function handlePinActivation(evt) {
  const pin = evt?.target?.closest?.(".fscn-command-pin");
  if (!pin) return false;
  evt.preventDefault();
  evt.stopPropagation();
  if (evt.type === "keydown" && evt.key === "Enter") pin.click();
  return true;
}

export function renderCommand(plugin, cmd, el) {
  el.addClass("fscn-command-item");
  const row = el.createDiv({ cls: "fscn-row" });
  const icon = row.createDiv({ cls: "fscn-icon" });
  setIcon(icon, cmd.icon || "terminal");
  const copy = row.createDiv({ cls: "fscn-copy" });
  copy.createDiv({ cls: "fscn-label", text: cmd.label });
  copy.createDiv({ cls: "fscn-description", text: cmd.description });
  const shortcut = plugin.app.hotkeyManager?.printHotkeyForCommand?.(cmd.commandId);
  if (shortcut) row.createSpan({ cls: "fscn-command-hotkey", text: shortcut });
  const pin = row.createEl("button", { cls: "fscn-command-pin clickable-icon", attr: { type: "button" } });
  const update = () => {
    const pinned = (plugin.settings.pinnedCommandIds || []).includes(cmd.commandId);
    pin.setAttribute("aria-label", t("commands.pinLabel", { action: pinned ? t("commands.unpin") : t("commands.pin"), label: cmd.label }));
    pin.setAttribute("aria-pressed", String(pinned));
    pin.title = pinned ? t("commands.unpin") : t("commands.pin");
    pin.classList.toggle("is-pinned", pinned);
    setIcon(pin, "pin");
  };
  update();
  pin.addEventListener("mousedown", (evt) => { evt.preventDefault(); evt.stopPropagation(); });
  pin.addEventListener("click", async (evt) => {
    evt.preventDefault(); evt.stopPropagation();
    const before = plugin.settings.pinnedCommandIds || [];
    plugin.settings.pinnedCommandIds = before.includes(cmd.commandId) ? before.filter((id) => id !== cmd.commandId) : [...before, cmd.commandId];
    update();
    try { await plugin.saveSettings(); plugin.slashPlusSettings?.update(); }
    catch { plugin.settings.pinnedCommandIds = before; update(); new Notice(t("commands.pinSaveFailed"), 4000); }
  });
}

export class CommandMenu extends FuzzySuggestModal {
  constructor(plugin, context) {
    super(plugin.app);
    this.plugin = plugin;
    this.context = { ...context, original: context.original ?? context.editor.getValue() };
    this.limit = 100;
    this.modalEl.addClass("fscn-command-modal");
    this.setPlaceholder(t("commands.placeholder"));
    this.setInstructions([{ command: "↑↓", purpose: t("commands.select") }, { command: "↵", purpose: t("commands.execute") }, { command: "esc", purpose: t("commands.back") }]);
  }
  getItems() { return rankedCommands(this.plugin); }
  getItemText(cmd) { return cmd.label; }
  getSuggestions(query) { return rankedCommands(this.plugin, query).slice(0, this.limit).map((cmd) => ({ item: cmd, match: { score: 0, matches: [] } })); }
  renderSuggestion(result, el) { renderCommand(this.plugin, result.item, el); }
  selectSuggestion(result, evt) {
    // Obsidian's Enter handler runs before a focused button's default action.
    if (handlePinActivation(evt)) return;
    super.selectSuggestion(result, evt);
  }
  onChooseItem(cmd, evt) { this.plugin.dispatchCommand(cmd, { ...this.context, event: evt }); }
  onClose() { super.onClose(); this.plugin.modals?.delete(this); }
}

export function preferSlashPlus(app, suggest) {
  // Preserve the order of all other suggesters. Public registration takes care
  // of removal on unload, restoring the core slash menu automatically.
  const core = app.internalPlugins?.getPluginById?.("slash-command")?.instance?.suggest;
  const list = app.workspace.editorSuggest?.suggests;
  if (!core || !Array.isArray(list)) return;
  const ours = list.indexOf(suggest), theirs = list.indexOf(core);
  if (ours > theirs && theirs >= 0) { list.splice(ours, 1); list.splice(theirs, 0, suggest); }
}
