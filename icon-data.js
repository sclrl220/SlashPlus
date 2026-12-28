// Lazily loaded Lucide and emoji datasets. The tables live next to main.js as
// gzip-compressed JSON and are only read when a feature needs them, so the plugin
// bundle stays small and startup never parses the full icon catalog.
//
// The exported arrays and objects are filled in place after loading, so modules
// that hold a reference to them (inline rendering, pickers) see the data as soon
// as it arrives.

export const LUCIDE_ICONS = [];
export const LUCIDE_SVGS = {};
export const LUCIDE_ICON_CATEGORIES = {};
export const EMOJIS = [];

let readFile = null;
let lucidePromise = null;
let emojiPromise = null;
let lucideLoaded = false;
const loadedListeners = new Set();

// Set by the plugin: (fileName) => Promise<Uint8Array> reading a file from the plugin folder.
export function configureIconDataSource(loader) {
  readFile = typeof loader === "function" ? loader : null;
}

export function isLucideDataLoaded() {
  return lucideLoaded;
}

export function hasLucideIcon(name) {
  return Object.hasOwn(LUCIDE_SVGS, name);
}

// Called once after the Lucide data is available; runs immediately when already loaded.
export function onLucideDataLoaded(listener) {
  if (lucideLoaded) {
    listener();
    return () => {};
  }
  loadedListeners.add(listener);
  return () => { loadedListeners.delete(listener); };
}

async function readGzipJson(fileName) {
  if (!readFile) throw new Error("Icon data source is not configured");
  const compressed = await readFile(fileName);
  if (!compressed || !compressed.byteLength) throw new Error(`Missing icon data: ${fileName}`);
  if (typeof DecompressionStream === "undefined") throw new Error("DecompressionStream is unavailable");
  const stream = new Response(compressed).body.pipeThrough(new DecompressionStream("gzip"));
  return JSON.parse(await new Response(stream).text());
}

export function loadLucideData() {
  if (lucideLoaded) return Promise.resolve();
  if (!lucidePromise) {
    lucidePromise = (async () => {
      const data = await readGzipJson("lucide-data.json.gz");
      LUCIDE_ICONS.push(...(Array.isArray(data.icons) ? data.icons : []));
      Object.assign(LUCIDE_SVGS, data.svgs || {});
      Object.assign(LUCIDE_ICON_CATEGORIES, data.categories || {});
      lucideLoaded = true;
      const listeners = [...loadedListeners];
      loadedListeners.clear();
      for (const listener of listeners) listener();
    })().catch((error) => {
      lucidePromise = null;
      throw error;
    });
  }
  return lucidePromise;
}

export function loadEmojiData() {
  if (emojiPromise) return emojiPromise;
  emojiPromise = (async () => {
    const data = await readGzipJson("emoji-data.json.gz");
    EMOJIS.length = 0;
    EMOJIS.push(...(Array.isArray(data.emojis) ? data.emojis : []));
  })().catch((error) => {
    emojiPromise = null;
    throw error;
  });
  return emojiPromise;
}
