import { getLanguage } from "obsidian";
import { en } from "./en";
import { zhCN } from "./zh-CN";

/** @typedef {'zh-CN' | 'en'} SupportedLocale */
/** @typedef {'auto' | SupportedLocale} LanguagePreference */
/** @typedef {keyof typeof en} TranslationKey */

const locales = { "zh-CN": zhCN, en };
let settings = { language: "auto" };

export function normalizeLanguagePreference(value) {
  return value === "auto" || Object.hasOwn(locales, value) ? value : "auto";
}

// Keep a reference to the existing settings object; never replace other settings.
export function configureI18n(pluginSettings) {
  settings = pluginSettings;
  settings.language = normalizeLanguagePreference(settings.language);
}

/** @returns {SupportedLocale} */
export function getCurrentLocale() {
  const preference = normalizeLanguagePreference(settings.language);
  if (preference !== "auto") return preference;
  try {
    const language = typeof getLanguage === "function" ? getLanguage() : "en";
    const code = typeof language === "string" ? language.trim().replace(/_/g, "-").toLowerCase() : "";
    const registered = Object.keys(locales).find((locale) => locale.toLowerCase() === code || locale === code.split("-")[0]);
    if (registered) return registered;
    if (code === "zh" || code.startsWith("zh-")) return "zh-CN";
  } catch { /* Unsupported hosts use English, without consulting OS/browser state. */ }
  return "en";
}

/** @param {TranslationKey} key */
export function t(key, parameters = {}) {
  const value = locales[getCurrentLocale()][key] ?? en[key];
  if (typeof value !== "string") return key;
  return value.replace(/\{(\w+)\}/g, (token, name) => Object.hasOwn(parameters, name) ? String(parameters[name]) : token);
}

export function languageOptions() {
  return { auto: t("settings.language.auto"), ...Object.fromEntries(Object.keys(locales).map((locale) => [locale, locales[locale]["languageName"]])) };
}

function searchValues(key) {
  return Object.values(locales).flatMap((locale) => locale[key] ?? []);
}

export function searchAliases(commandId) {
  return [...new Set([...searchValues(`nativeAliases.${commandId}`), ...searchValues(`nativeCommands.${commandId}`)])];
}

// Translate only known host command IDs, without changing the command registry.
// Unknown and community commands retain the provider's (possibly user-defined) name.
export function nativeCommandLabel(commandId, originalName) {
  const key = `nativeCommands.${commandId}`;
  return Object.hasOwn(en, key) ? t(key) : originalName;
}

// Existing category strings are also sorting/grouping IDs and data attributes.
export function categoryLabel(category) {
  const key = `categories.${category}`;
  return Object.hasOwn(en, key) ? t(key) : category;
}

export function categorySearchTerms(category) {
  return searchValues(`categories.${category}`);
}

// Only display/search fields are localized. Action data and category IDs stay intact.
// Getters let the existing static catalogs follow language changes without rebuilding.
export function localizeCommand(command) {
  const prefix = `commands.${command.id}`;
  return {
    ...command,
    get label() { return t(`${prefix}.label`); },
    get description() {
      return command.children ? command.children.map((child) => child.label).join(" · ")
        : Object.hasOwn(en, `${prefix}.description`) ? t(`${prefix}.description`) : undefined;
    },
    get keywords() {
      return [...new Set(["label", "keywords"].flatMap((field) => searchValues(`${prefix}.${field}`)))];
    },
  };
}
