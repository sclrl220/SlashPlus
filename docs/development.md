# Development

## Build and test

Use Node.js 22.13+ and npm:

```sh
npm ci --ignore-scripts
npm run lint
npm test
npm run check:release
```

`npm test` builds and runs tests once. The runtime imports only Obsidian; development dependencies support tests and do not ship in the plugin.

| File | Purpose |
| --- | --- |
| `inline-icons.js` / `icon-data.js` | Inline `:icon-name:` rendering and lazy loading of the icon and emoji tables |
| `icon-suggest.js` | Colon-triggered Lucide icon suggestions in the editor |
| `lucide-icons.js` / `emoji-data.js` | SVG builder, category order, shortcode styles and the `EMOJIS` re-export; data lives in the `.json.gz` files |
| `lucide-data.json.gz` / `emoji-data.json.gz` | Gzip-compressed Lucide and Emoji tables loaded on demand from the plugin folder |
| `plugin.js` | Lifecycle, slash suggestions, core insertions, dependencies, callout UI |
| `features.js` | Nested command catalog, forms, additional integrations |
| `command-menu.js` | Native command bridge, fuzzy ranking, pins, history and command picker |
| `callout-icons.js` | Static SVG allowlist, callout rendering and lifecycle cleanup |
| `i18n/index.js` / `i18n/en.js` / `i18n/zh-CN.js` | Locale resolution, interface resources and bilingual search terms; see [i18n](i18n.md) |
| `main.js` | Generated CommonJS bundle; edit source files instead |
| `styles.css` | Theme-aware menus and modals |
| `manifest.json` / `versions.json` | Plugin metadata and version compatibility |
| `tests/menu.test.cjs` | Dispatch, selections, YAML preservation, cancellation, concurrency and integration configuration |
| `tests/callout-icons.test.cjs` | SVG security, gradient isolation, live DOM updates and restoration on unload |
| `tests/i18n.test.cjs` / `tests/fixtures/pre-i18n.json` | Locale selection and resource checks; original catalog/output fixture used by menu compatibility tests |
| `eslint.config.mjs` | Official Obsidian recommendations; zero-warning release gate |
| `scripts/check-release.cjs` | Metadata, assets, bundle and release-document checks |

When a local Obsidian installation is available, the Mermaid test parses all 11 generated diagrams using its actual Mermaid engine. Set `OBSIDIAN_ASAR` to `obsidian.asar` for a nonstandard installation. This test is skipped on CI when Obsidian is absent; that run does not validate the actual renderer.

Test doubles do not replace testing third-party interfaces. The mobile manifest setting permits installation; it does not imply device verification.

The command catalog, command execution, hotkey labels and core slash priority require a small internal-API bridge because there is no public command-enumeration API. Feature detection handles missing catalog/priority APIs; recheck this bridge against future Obsidian releases. SlashPlus calls existing registered commands and does not include core-plugin implementation code. Public registration removes its suggester on unload and restores the other suggesters' order.

Settings use the declarative API available in the minimum supported version. The Lucide and emoji tables are stored as gzip-compressed JSON next to `main.js` and read with the vault adapter plus `DecompressionStream` on first use, which keeps the bundle small; keep the two `.json.gz` files beside `main.js` when installing. Callout icons use sanitized SVG nodes and static CSS, never dynamically attached style tags. The only dependency-lint exception is `moment` in development dependencies: tests mirror Obsidian's built-in date API, and the runtime imports it from Obsidian. Generated output, scripts and tests are excluded from source lint; release checks verify the bundle has no unexpected runtime imports.

## Test in Obsidian

Use a separate test vault. Copy the five release files (`main.js`, `manifest.json`, `styles.css`, `lucide-data.json.gz` and `emoji-data.json.gz`) into `.obsidian/plugins/slash-plus/`, reload and enable SlashPlus. Add `examples/demo-vault` notes and enable Bases.

Check slash search, keyboard selection, pin buttons (including keyboard activation), selected-text commands, modal cancellation, presets and custom icons, Bases and Mermaid rendering. Enable the core slash plugin alongside SlashPlus and verify it resumes after disabling SlashPlus. Check settings save, search and close, plus callout icons in Live Preview, Reading view and a popout. Try narrow and short windows: the icon picker and command picker must wrap controls and scroll vertically without a horizontal scrollbar. Check enabled and missing-dependency paths for optional integrations.

No development server is required. Rebuild and reload the plugin after source edits.

## Screenshots

The ten PNGs referenced by the READMEs were captured on Windows desktop with Obsidian 1.9.14, using the default theme in a light appearance. They come from a scratch note named `demo` in the author's working vault, not from `examples/demo-vault`. That vault has personal CSS snippets and fonts enabled, so typography and spacing differ slightly from a stock installation. The captures show only plugin menus, pickers and that scratch note; no vault name, file path or private note content is visible.

Other enabled plugins (Calendar, Copilot, Nutstore Sync) contribute commands to the command list, which is why third-party entries such as Copilot appear in `slash-menu.png`. SlashPlus only lists and runs them.

`project-dashboard.png` is the one remaining capture from the upstream macOS demo vault (Obsidian 1.13.7). It still shows the old `InkSlash Demo` vault name and the `欢迎使用墨令` note, so neither README references it any more; the file is kept for history.

To reproduce a Bases/Mermaid view, open `项目仪表盘.md` from `examples/demo-vault` in Reading view with Bases enabled. If prompted, allow Mermaid in the trusted test vault. Set `截止日期` to the Date property type for date formatting in Bases. All project names and people in the demo vault are fictional.

## Migrating from the local feishu-slash-cn version

1. Disable the old plugin.
2. Back up `.obsidian/plugins/feishu-slash-cn/data.json`.
3. Install the release files in `.obsidian/plugins/slash-plus/`.
4. Copy that `data.json` to the new directory, then enable SlashPlus.
5. Verify settings and icons before removing the old installation.

Do not enable both copies simultaneously. The `fscn-` CSS and callout IDs intentionally remain stable. Moving the source repository is unnecessary. Future updates replace the five release files and preserve `data.json`.

## Contributions

Describe the problem and resulting behavior. Include Obsidian version, OS, relevant integration/version and a small example without private notes. Run the build and relevant tests before proposing runtime changes.
