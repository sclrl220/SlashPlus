# SlashPlus

**Start with a slash. Give your ideas structure.**

[简体中文](README.zh-CN.md) · [Download](https://github.com/sclrl220/SlashPlus/releases/latest) · [Report an issue](https://github.com/sclrl220/SlashPlus/issues)

SlashPlus is a bilingual, Chinese-first insertion menu for [Obsidian](https://obsidian.md). Write `/` to insert text, choose a callout icon, create a diagram, work with note properties, or open a note action. Search reaches items inside submenus, too.

**SlashPlus** puts text, callouts, diagrams, note properties and common actions one slash away. Its interface supports English and Simplified Chinese, while inserted examples retain their established text and structure for compatibility.

![SlashPlus in a clean Obsidian demo vault](docs/images/slash-menu.png)

## Quick start

1. In an editable Markdown note, type `/`, `／`, `、`, or `\` at line start or after whitespace.
2. Browse or type a keyword in either language: `/heading`, `/callout`, `/流程图`, or `/属性`.
3. Use arrow keys and Enter to insert content or run a command. Complete its picker or form when offered. Escape or Space dismisses the inline slash menu.
4. To format existing text, select it first, then run **SlashPlus: Open insert menu (supports selected text)** from the command palette. You can assign this command a hotkey. Command names follow the selected interface language.

New installations support line start and whitespace triggers. Upgrades preserve your existing line-start-only preference; change it in **Settings → SlashPlus**. Use Live Preview or Reading view to see rendered diagrams and embeds.

## Selected text: color and size

Select a single line of plain text in an editable note to show the floating **Text color / Font size** toolbar. The palette shows the twelve hues of the colour wheel (red, red-orange, orange, yellow-orange, yellow, yellow-green, green, blue-green, blue, blue-violet, violet and red-violet) by default, and you can also enter a `#RRGGBB` value. Click the arrow beside the custom color field to open the **Common colors** dropdown, which lists all **210 colors** from [rgbpal.cn common colors](https://rgbpal.cn/commoncolors) across 13 categories (basic, reds, oranges, yellows, greens, blues, purples, pinks, grays, whites, eye protection, special and web-safe), showing names and HEX codes with search by Chinese name, English name or HEX and arrow-key/Enter selection. Choose a size from Default, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 46, 52, 58, 64 or 70 px. Review the preview and click **Apply**; cancelling leaves the note unchanged.

You can also use the editor's right-click menu or **SlashPlus: Text color and size** in the command palette. Disable the automatic toolbar in **Settings → SlashPlus → Selection toolbar**. Keyboard users can select text, press Tab to focus the toolbar, use Left/Right to switch buttons, and press Enter; Escape dismisses it.

Formatting is saved as an inline HTML `span` and remains readable without SlashPlus. Source mode shows the tags; rendering in Live Preview follows Obsidian's HTML support. Select the complete styled text again to edit it without nesting spans, or use **Reset color and size → Apply** to remove SlashPlus's styling. Code, properties, links, multiline selections and selections containing Markdown formatting syntax are rejected rather than rewritten. Existing slash insertions and their output are unchanged. See [Obsidian's HTML limitations](https://obsidian.md/help/html).

Available in **1.3.0+**. Verified in Obsidian 1.13.7 on macOS, including Live Preview, reading view, cancellation, undo, reset, keyboard controls, language switching and the toolbar setting.

## Interface language

Choose a language in **Settings → SlashPlus → Language**:

| Setting | Behavior |
| --- | --- |
| **Follow Obsidian** (default) | Uses Simplified Chinese when Obsidian is set to a Chinese locale; otherwise uses English |
| **简体中文** | Always displays the SlashPlus interface in Simplified Chinese |
| **English** | Always displays the SlashPlus interface in English |

The settings page updates immediately after a language change, and newly opened slash menus and dialogs use the new language. Search accepts both Chinese and English command names and keywords in either interface language, so `/标题`, `/heading`, and `/h1` all find heading commands.

Known Obsidian command names also follow this setting in **All commands**, **Pinned commands**, **Recent commands**, and the pinned-command settings list. Their original names remain searchable. Community plugins and unrecognized commands keep their provider's names.

Language selection changes interface text only. Existing settings, `/` / `／` / `、` / `\` triggers, command behavior, icon IDs, stored data, and generated Markdown remain compatible. Inserted examples and default property names keep their established Chinese content. See the [i18n implementation and verification notes](docs/i18n.md) for technical details.

## Feature switches

Open **Settings → SlashPlus → Feature switches** to turn individual slash-menu options on or off. Options are listed by category, and every category except **Commands** starts collapsed — click a category heading to expand or collapse it. Submenu entries are nested and indented beneath their parent, and parents start collapsed — click the arrow before a parent to expand or collapse it. A disabled option, and every item of a disabled submenu, is hidden from the slash menu's browse list and search results; turning it back on restores it immediately without reloading.

Each option has a six-dot drag handle before its name; drag it to change the order within the same category or submenu, with an accent-colored insertion line marking the drop position. The slash menu's browse order, search tie-breaking and the command palette's **Open insert menu** follow this order immediately. Use **Enable all features** to restore the default menu, or **Reset item order** to restore the built-in order. Choices are saved in `disabledCommands` and the order in `commandOrder`; other settings, native commands, pins and recent history are not changed. New options added in later versions are on by default at their built-in position.

## Features

| Area | What you can insert |
| --- | --- |
| All commands | Currently available Obsidian and enabled community-plugin commands, fuzzy search, pins, recent commands and hotkey hints |
| Writing | Headings 1–6, lists, tasks, Markdown tables, quotes, dividers, links, code, math, bold, italic, underline (`<u></u>`), strikethrough, highlights, comments and tags |
| Callouts | Preset Lucide icons, icon IDs with preview and collapsible callouts |
| Content and references | Core templates, date/time, footnotes, embedded search, heading links, block links, section and block embeds |
| Bases | Table, cards and list views; existing `.base` embeds; version-aware kanban |
| Visual thinking | Canvas; Mermaid flowchart, mind map, Gantt, class, sequence, state, pie, bar, line, timeline and entity relationship diagrams |
| Media and properties | Attachments, images, audio, video, PDF pages; emoji (Emojiall characters and Lucide `:icon-name:` shortcodes; finders with search, category chips, result count and a card grid; the Lucide finder has the 45 official Lucide category filters in a horizontally scrollable chip bar that combines with search, plus a customizer for color, stroke width and size whose non-default values are encoded in the shortcode such as `:phone-call|e03131|3|30:`; shortcodes render as icons in reading view and Live Preview; type a colon followed by a name such as `:car` to pick a matching Lucide icon from a popup list and press Enter to insert the shortcode, on by default and switchable in settings); text, list, number, checkbox, date, datetime and tag properties |
| Note actions | Daily notes, recording commands, slides, extract text into a note, outline, local graph and bookmarks |
| Optional integrations | Tasks, Dataview, Meta Bind, Maps, Templater, Tracker, Excalidraw and Kanban |

### Keep useful commands close

Try `/保存`, `/settings`, or `/scf` to find an available command. Choose **All commands** (or **全部命令** in Chinese) to open a dedicated picker that also accepts queries containing spaces. Results show the command source and assigned hotkey.

Pin commands with the pin button. Up to six pinned or recent commands appear above the complete insertion menu. On first upgrade, SlashPlus inherits the core command palette's pins and recent history; subsequent changes stay in SlashPlus. Manage pins and recent-command visibility in its settings.

![All commands with pins and hotkey hints](docs/images/all-commands.png)

For commands that operate on selected text, use **SlashPlus: Search all commands (keep selected text)** from the command palette. Cancelling a picker preserves the original text; unavailable commands preserve the query. The core Slash commands plugin may remain enabled. Its menu resumes when SlashPlus is disabled.

### Give callouts a familiar icon

Choose a preset or enter a Lucide icon ID. The picker adapts to window width and scrolls vertically when needed.

![Responsive callout icon picker](docs/images/callout-icons.png)

Custom icon mappings live in local plugin settings. Previously saved SVG icons still render and are sanitized: static shapes, gradients and internal references are kept; scripts, events, external resources and animation are removed. Icons render in Reading view, Live Preview and popout windows. The `fscn-` callout IDs remain compatible with early local versions. Notes remain readable without SlashPlus, but custom icons may fall back to Obsidian's default.

### Turn notes into a project view

Bases displays note properties; Mermaid renders a text-defined workflow. The notes in this screenshot are included in the repository.

![A Bases project table and a Mermaid workflow](docs/images/project-dashboard.png)

A Bases row represents a file, rather than an arbitrary spreadsheet cell. New views include Markdown notes in the current note's folder and its subfolders; a root-level note includes the whole vault. Edit filters and displayed properties in Bases. Gantt diagrams use independent Mermaid data and do not automatically synchronize with tasks or Bases.

![Searching for data views with dependency information](docs/images/data-views.png)

## Requirements

**Obsidian 1.13.7+.** Desktop screenshots and UI checks use macOS and Obsidian 1.13.7. The runtime uses Obsidian and Web APIs and permits mobile installation; physical-device testing is still pending. Media codec support and third-party features vary by platform.

| Feature | Dependency |
| --- | --- |
| Text, callouts, Markdown tables, Mermaid | No additional community plugin. Obsidian may ask you to allow Mermaid for the vault |
| Bases table, cards, list and embeds | Enable the **Bases** core plugin |
| Native kanban / colored highlights | **Obsidian 1.14.0+**; native kanban also needs Bases |
| Kanban on earlier versions | [Kanban](https://github.com/mgmeyers/obsidian-kanban); creates a linked Markdown board |
| Canvas / templates / daily notes / recording / slides / outline / graph / bookmarks | Enable the corresponding core plugin. Templates also need a configured template folder |
| Hand drawing | [Excalidraw](https://github.com/zsviczian/obsidian-excalidraw-plugin) |
| Due dates, priorities, recurring tasks and task queries | [Tasks](https://github.com/obsidian-tasks-group/obsidian-tasks) |
| Lists, tables, tasks, calendars and note counts | [Dataview](https://github.com/blacksmithgu/obsidian-dataview) |
| Property-bound inputs and command buttons | [Meta Bind](https://github.com/mProjectsCode/obsidian-meta-bind-plugin) |
| Map view | [Maps](https://github.com/obsidianmd/obsidian-maps) and Bases. Adding coordinates alone requires neither |
| Advanced template picker | [Templater](https://github.com/SilentVoid13/Templater) |
| Habit calendars and tracking charts | [Tracker](https://github.com/pyrochlore/obsidian-tracker) |

Missing dependencies and version requirements appear in the menu. SlashPlus does not install plugins or upgrade Obsidian. The compact Tasks form uses Tasks Emoji format and its configured global filter; use the full Tasks editor for other formats. Dialogs opened by third-party commands follow that plugin's behavior.

## Installation

For manual installation:

1. Download `main.js`, `manifest.json`, `styles.css`, `lucide-data.json.gz`, and `emoji-data.json.gz` from the [latest release](https://github.com/sclrl220/SlashPlus/releases/latest).
2. Create `<your-vault>/.obsidian/plugins/slash-plus/` and put those five files directly inside it.
3. Reload Obsidian. In **Settings → Community plugins**, enable community plugins if needed, then enable **SlashPlus**.

Update those five files while keeping `data.json` to preserve settings and icons. The two `.gz` files hold the Lucide and emoji tables and are read only when an icon feature is first used, so keep them next to `main.js`. The core Slash commands plugin can stay enabled; compatibility with other community slash menus depends on those plugins. Coming from the local `feishu-slash-cn` version? Follow the [migration guide](docs/development.md#migrating-from-the-local-feishu-slash-cn-version).

## Data and privacy

- SlashPlus makes no network requests, collects no telemetry, and requires no account, API key or payment. This release has no AI writing service.
- Content stays in your vault. Language preference, other settings, custom icons, pins and up to twelve recent command IDs are stored in the plugin's local `data.json`. Initial history import does not change core-plugin settings.
- Note, media and Bases pickers enumerate vault file paths to offer existing files for selection. These lists stay local and are not transmitted.
- The attachment/image picker reads the file you explicitly choose, which may be outside the vault, and copies it into the vault. It does not scan outside folders.
- Remote image URLs and third-party plugins may access the network under Obsidian's or that plugin's settings. Their accounts and terms are separate.
- Templates add missing properties and retain existing values. New typed properties do not overwrite existing properties. Multi-step content forms check for edits to the source note while open.
- Extracting a note creates a separate file and replaces selected text with a link. Undoing the source edit does not delete the created file.

## Examples and development

Try [examples/demo-vault](examples/demo-vault) in a test vault with Bases and SlashPlus enabled. All screenshot names and projects are fictional demo data.

```sh
npm ci --ignore-scripts
npm run lint
npm test
npm run check:release
```

Requires Node.js 22.13+ for tooling. `main.js` is generated from `plugin.js`, `features.js`, `command-menu.js`, `text-style.js`, `callout-icons.js` and the locale files in `i18n/`; no additional runtime packages are bundled. Official Obsidian ESLint rules run in CI and before releases. See [development](docs/development.md), [i18n notes](docs/i18n.md), [release instructions](docs/releasing.md) and the [changelog](CHANGELOG.md).

## Author and license

Created by **sclrl220** · [MIT License](LICENSE)

Obsidian and the optional integrations are independent projects; SlashPlus is not affiliated with them.
