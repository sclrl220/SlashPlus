const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const test = require("node:test");
const { buildSync, transformSync } = require("esbuild");
const root = path.join(__dirname, "..");
const source = buildSync({ entryPoints: [path.join(root, "i18n/index.js")], bundle: true, write: false, format: "cjs", external: ["obsidian"] }).outputFiles[0].text;

function setup(getLanguage = () => "en") {
  const module = { exports: {} };
  const context = { module, require: () => ({ getLanguage }) };
  // These must never be read, even when the official language API is unavailable.
  for (const name of ["navigator", "localStorage", "window", "process"]) Object.defineProperty(context, name, { get() { throw new Error(`Unexpected access: ${name}`); } });
  vm.runInNewContext(source, context);
  return module.exports;
}
function locale(file, name) {
  const module = { exports: {} };
  vm.runInNewContext(transformSync(readFileSync(path.join(root, `i18n/${file}.js`), "utf8"), { format: "cjs" }).code, { module });
  return JSON.parse(JSON.stringify(module.exports[name]));
}

test("language priority uses manual preference, then Obsidian, then English", () => {
  const scenarios = [
    ["zh", "auto", "zh-CN"], ["zh-CN", "auto", "zh-CN"], ["zh-TW", "auto", "zh-CN"],
    ["zh-Hans", "auto", "zh-CN"], [" ZH_hant ", "auto", "zh-CN"],
    ["en", "auto", "en"], ["en-GB", "auto", "en"],
    ["zh", "en", "en"], ["en", "zh-CN", "zh-CN"],
    ["ja", "auto", "en"], ["de", "auto", "en"], ["", "auto", "en"],
    [null, "auto", "en"], [undefined, "auto", "en"], [42, "auto", "en"],
  ];
  for (const [obsidianLanguage, language, expected] of scenarios) {
    const i18n = setup(() => obsidianLanguage);
    i18n.configureI18n({ language });
    assert.equal(i18n.getCurrentLocale(), expected, `${obsidianLanguage} / ${language}`);
    assert.equal(i18n.t("settings.language.name"), expected === "en" ? "Language" : "语言");
    assert.deepEqual(JSON.parse(JSON.stringify(i18n.languageOptions())), { auto: expected === "en" ? "Follow Obsidian" : "跟随 Obsidian", "zh-CN": "简体中文", en: "English" });
  }
});

test("missing or throwing official API falls back without OS or browser access", () => {
  for (const api of [null, () => { throw new Error("API unavailable"); }]) {
    const i18n = setup(api);
    i18n.configureI18n({ language: "auto" });
    assert.equal(i18n.getCurrentLocale(), "en");
    i18n.configureI18n({ language: "zh-CN" });
    assert.equal(i18n.getCurrentLocale(), "zh-CN");
  }
  const i18n = setup(() => { assert.fail("Manual preference must not read the host language"); });
  i18n.configureI18n({ language: "en" });
  assert.equal(i18n.getCurrentLocale(), "en");
});

test("missing or invalid language adds auto without changing any other settings", () => {
  const i18n = setup(() => "zh");
  for (const language of [undefined, null, "fr", "", "constructor", "__proto__", 42, {}]) {
    const settings = { language, lineStartOnly: true, aiCommandId: "my-ai:write", spreadsheetCommandId: "custom:sheet", customCalloutIcons: { "fscn-star": { kind: "lucide", value: "star" } }, pinnedCommandIds: ["custom:one"], recentCommandIds: ["custom:two"], futureSetting: { keep: true } };
    const { language: ignored, ...original } = structuredClone(settings);
    i18n.configureI18n(settings);
    assert.equal(settings.language, "auto");
    const { language: normalized, ...rest } = settings;
    assert.deepEqual(rest, original);
  }
});

test("the same translator follows runtime preference and host language changes", () => {
  let host = "zh-CN";
  const i18n = setup(() => host), settings = { language: "auto" };
  i18n.configureI18n(settings);
  const command = i18n.localizeCommand({ id: "h1", category: "基础", snippet: "# %%CURSOR%%" });
  assert.equal(command.label, "一级标题");
  settings.language = "en";
  assert.equal(command.label, "Heading 1");
  assert.equal(i18n.categoryLabel(command.category), "Basic");
  assert.equal(command.category, "基础");
  assert.equal(command.snippet, "# %%CURSOR%%");
  host = "ja"; settings.language = "auto";
  assert.equal(command.label, "Heading 1");
  host = "zh-TW";
  assert.equal(command.label, "一级标题");
});

test("known native commands translate in both directions with English fallback", () => {
  const i18n = setup(() => "en");
  i18n.configureI18n({ language: "zh-CN" });
  assert.equal(i18n.nativeCommandLabel("editor:save-file", "Save current file"), "保存当前文件");
  assert.equal(i18n.nativeCommandLabel("third-party:custom", "My command"), "My command");
  i18n.configureI18n({ language: "auto" });
  assert.equal(i18n.nativeCommandLabel("editor:save-file", "保存当前文件"), "Save current file");
  assert.ok(i18n.searchAliases("editor:save-file").includes("保存当前文件"));
  assert.ok(i18n.searchAliases("editor:save-file").includes("Save current file"));
  const unsupported = setup(() => "de");
  assert.equal(unsupported.nativeCommandLabel("editor:save-file", "Datei speichern"), "Save current file");
});

test("translations interpolate user data once without altering it", () => {
  const i18n = setup();
  const name = '{key} $& ${name} <svg> A:B 中文';
  assert.equal(i18n.t("notices.inserted", { name }), `Inserted: ${name}`);
  assert.equal(i18n.t("missing.key"), "missing.key");
  assert.equal(i18n.t("notices.inserted"), "Inserted: {name}");
});

test("locale keys, value types and interpolation parameters match", () => {
  const en = locale("en", "en"), zh = locale("zh-CN", "zhCN");
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort());
  for (const key of Object.keys(en)) {
    assert.equal(typeof en[key], typeof zh[key], key);
    if (Array.isArray(en[key])) { assert.ok(Array.isArray(zh[key]), key); continue; }
    assert.ok(en[key].length && zh[key].length, key);
    const params = (value) => [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    assert.deepEqual(params(en[key]), params(zh[key]), key);
  }
  for (const file of ["plugin.js", "features.js", "command-menu.js", "text-style.js"]) {
    const code = readFileSync(path.join(root, file), "utf8");
    for (const match of code.matchAll(/\bt\("([^"]+)"/g)) assert.equal(typeof en[match[1]], "string", `${file}: ${match[1]}`);
  }
});
