# SlashPlus

**Start with a slash. Give your ideas structure.**

[简体中文](README.zh-CN.md) · [Download](https://github.com/sclrl220/SlashPlus/releases/latest) · [Report an issue](https://github.com/sclrl220/SlashPlus/issues)

SlashPlus is a bilingual, Chinese-first insertion menu for [Obsidian](https://obsidian.md). Type `/` to insert text, choose a callout icon, create a diagram, work with note properties, or run a command. Search reaches items inside submenus, too.

The interface supports English and Simplified Chinese, while inserted examples and default property names keep their established text and structure for compatibility.

![The slash menu with recent commands and the command entry](docs/images/slash-menu.png)

## Quick start

1. In an editable Markdown note, type `/`, `／`, `、`, or `\` at line start or after whitespace.
2. Browse the menu or type a keyword in either language: `/heading`, `/callout`, `/流程图`, or `/属性`.
3. Use the arrow keys and Enter to insert content or run a command. Complete its picker or form when offered. Escape or Space dismisses the inline menu.
4. To work on existing text, select it first, then run **SlashPlus: Open insert menu (supports selected text)** from the command palette. You can assign this command a hotkey. Command names follow the selected interface language.

New installations support line-start and after-space triggers. Upgrades keep an existing line-start-only preference; change it in **Settings → SlashPlus → Trigger only at the start of a line**. Use Live Preview or Reading view to see rendered diagrams, embeds and icons.

## Features

| Area | What you can insert or run |
| --- | --- |
| All commands | Currently available Obsidian and enabled community-plugin commands, fuzzy search, pins, recent commands and hotkey hints |
| Writing | Headings 1–6, ordered and unordered lists, tasks, Markdown tables, quotes, dividers, links, code blocks, block math |
| Text formatting | Bold, italic, underline (`<u></u>`), strikethrough, highlights, inline code, inline math, comments, tags; colored highlights need Obsidian 1.14.0+ |
| Callouts | Preset Lucide icons, icon IDs with preview, and collapsible callouts |
| Content and references | Core templates, date/time, foldable callouts, footnotes, dynamic search results, heading links, heading embeds, block links, block embeds |
| Bases | Table, cards and list views; existing `.base` embeds; version-aware kanban |
| Visual thinking | Canvas, Excalidraw drawing integration; Mermaid flowchart, mind map, Gantt, class, sequence, state, pie, bar, line, timeline and entity relationship diagrams |
| Icons and emoji | Lucide `:name:` shortcode suggestions while typing, 2,537-icon Lucide finder with 45 category filters and style customizer, 1,858-emoji Emojiall finder, Reading view and Live Preview rendering |
| Media and properties | Attachments, images, audio, video, PDF pages; text, list, number, checkbox, date, datetime and tag properties |
| Note actions | Daily notes, recording commands, slides, slides template, extract text into a note, outline, local graph and bookmarks |
| Optional integrations | Tasks, Dataview, Meta Bind, Maps, Templater, Tracker, Excalidraw and Kanban |

## Commands: all commands, pins and recent history

Try `/保存`, `/settings`, or `/scf` to find an available command. Choose **All commands** (or **全部命令** in Chinese) to open a dedicated picker that also accepts queries containing spaces. Results show the command source and assigned hotkey.

Pin commands with the pin button. Up to six pinned or recent commands appear above the complete insertion menu, as in the screenshot at the top of this page. On first upgrade, SlashPlus inherits the core command palette's pins and recent history; subsequent changes stay in SlashPlus. Manage pins and recent-command visibility in its settings.

The command list comes from Obsidian and the plugins you currently have enabled, so commands from other plugins (Copilot, for example) appear in the screenshot. SlashPlus only lists and runs them; it does not modify those plugins.

For commands that operate on selected text, use **SlashPlus: Search all commands (keep selected text)** from the command palette. Cancelling a picker preserves the original text; unavailable commands preserve the query. The core Slash commands plugin may remain enabled. Its menu resumes when SlashPlus is disabled.

## Writing and text formatting

The **Writing** category offers plain text, headings 1–6, ordered and unordered lists, code blocks, quotes, dividers and links. The **Text formatting** submenu holds bold, italic, underline, strikethrough, highlights, inline code, inline math, comments and tags. Submenus are marked with a submenu arrow in the browse list, and their individual entries appear directly in search results.

![The writing category and the text formatting submenu](docs/images/all-commands.png)

## Callouts and their icons

### Search finds them

Type `/callout` or `/提示块`: the preset **Callout** insertion, **Foldable callout** under content and references, and Obsidian's own **Insert callout** command all appear together.

![Searching callout matches insertions and the native command](docs/images/callout.png)

### Give callouts a familiar icon

Choose a preset or enter a Lucide icon ID. The picker adapts to window width and scrolls vertically when needed.

![Responsive callout icon picker](docs/images/callout-icons.png)

Custom icon mappings live in local plugin settings. Previously saved SVG icons still render and are sanitized: static shapes, gradients and internal references are kept; scripts, events, external resources and animation are removed. Icons render in Reading view, Live Preview and popout windows. Notes remain readable without SlashPlus, but custom icons may fall back to Obsidian's default.

## Icons and emoji

### Type `:name:` to insert an icon

Type a colon followed by letters, digits or hyphens at the end of plain text — for example `:car` — to open a popup list of matching Lucide icons. Each row shows an icon preview, its `:name:` shortcode and its Lucide categories. Press Enter to insert the shortcode and place the cursor after the closing colon, or use the arrow keys to choose another match and Escape to close the list.

![Lucide suggestions opened by typing a car shortcode](docs/images/icon-suggest.png)

- Up to 10 matches are shown. Results are ranked by exact name, whole-word prefix, plain prefix, word start, substring, then subsequence; subsequence matching starts at two characters.
- Suggestions only appear at the end of the current line in plain text. They stay out of YAML frontmatter, fenced code blocks, inline code, inline math and `$$` math blocks.
- A colon preceded by a digit, underscore, slash or colon does not trigger, so times, paths and URLs such as `12:30` or `https://` are left alone.
- The query is limited to 32 characters. The list uses **↑↓**, **Enter** and **Esc**.
- The feature is on by default. Turn it off in **Settings → SlashPlus → Suggest Lucide icons while typing** to stop colons from opening suggestions.

### Open the finders from the menu

The **Advanced → Emoji** submenu holds the Emojiall emoji and Lucide icon entries. Typing `/表情` finds the submenu and both of its entries directly.

![Searching emoji finds the submenu and both finders](docs/images/emoji-menu.png)

### Emoji finder

All 1,858 Emojiall emoji with Chinese names and shortcodes. Search by name or shortcode, filter by 11 categories (smileys, gestures, people, animals, nature, food, travel, objects, activities, symbols and flags), and watch the live result count above the card grid. Cards show the character with its shortcode; Enter inserts it. At most 300 results are listed, and the footer tells you to keep typing to narrow them down.

![Emoji finder with category chips, result count and card grid](docs/images/emoji.png)

### Lucide icon finder

All 2,537 Lucide icons with the 45 official Lucide categories. Category chips sit in two horizontally scrollable rows and combine with search; at most 160 results are listed, with the same keep-typing hint. The customizer starts collapsed as a single row and expands to color, stroke width (0.5–4 px, default 2) and size (12–48, default 24). Non-default values are encoded in the shortcode, for example `:phone-call|e03131|3|30:` (the hex color omits `#`). A plain `:icon-name:` is inserted when every value is at its default.

![Lucide icon finder with official categories and the style customizer](docs/images/lucide-finder.png)

### How shortcodes render

- `:icon-name:` and styled `:icon-name|color|stroke|size:` shortcodes render as Lucide icons in Reading view and Live Preview. They are skipped inside code, links, callout icons, frontmatter, metadata and math, and remain readable text when SlashPlus is disabled.
- Icon and emoji data lives in `lucide-data.json.gz` and `emoji-data.json.gz` next to `main.js`, and is loaded on demand instead of at startup. Data is read only when you first trigger a colon suggestion, open a finder, or a note contains a shortcode that needs rendering. Emoji and Lucide tables are loaded independently.
- If a note contains shortcode-like text before the data has loaded, inline rendering waits for the data and finishes once it arrives. If the data files are missing, icon features are unavailable and the finders show an error notice.

## Selected text: color and size

Select a single line of plain text in an editable note to show the floating **Text color / Font size** toolbar. The palette shows the twelve hues of the color wheel (red, red-orange, orange, yellow-orange, yellow, yellow-green, green, blue-green, blue, blue-violet, violet and red-violet) by default, and you can also enter a `#RRGGBB` value. Click the arrow beside the custom color field to open the **Common colors** dropdown, which lists all **210 colors** from [rgbpal.cn common colors](https://rgbpal.cn/commoncolors) across 13 categories (basic, reds, oranges, yellows, greens, blues, purples, pinks, grays, whites, eye protection, special and web-safe), showing names and HEX codes with search by Chinese name, English name or HEX and arrow-key/Enter selection. Choose a size from Default, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 46, 52, 58, 64 or 70 px. Review the preview and click **Apply**; cancelling leaves the note unchanged.

![Text color and size dialog with hues, custom color, sizes and preview](docs/images/text-style.png)

You can also use the editor's right-click menu or **SlashPlus: Text color and size** in the command palette. Disable the automatic toolbar in **Settings → SlashPlus → Selection toolbar**. Keyboard users can select text, press Tab to focus the toolbar, use Left/Right to switch buttons, and press Enter; Escape dismisses it.

Formatting is saved as an inline HTML `span` (`data-slash-plus="text"`) and remains readable without SlashPlus. Source mode shows the tags; rendering in Live Preview follows Obsidian's HTML support. Select the complete styled text again to edit it without nesting spans, or use **Reset color and size → Apply** to remove SlashPlus's styling. Code, properties, links, multiline selections and selections containing Markdown formatting syntax are rejected rather than rewritten. See [Obsidian's HTML limitations](https://obsidian.md/help/html).

## Bases and diagrams

Typing `/多维表格` finds the Bases table and list views, with the required Bases core plugin labelled on the right.

![Searching data views finds the Bases table and list views](docs/images/data-views.png)

Bases displays note properties; Mermaid renders a text-defined workflow. A Bases row represents a file, rather than an arbitrary spreadsheet cell. New views include Markdown notes in the current note's folder and its subfolders; a root-level note includes the whole vault. Edit filters and displayed properties in Bases. Gantt diagrams use independent Mermaid data and do not automatically synchronize with tasks or Bases. Copy [examples/demo-vault](examples/demo-vault) into a test vault to see the rendered result.

## Interface language

Choose a language in **Settings → SlashPlus → Language**:

| Setting | Behavior |
| --- | --- |
| **Follow Obsidian** (default) | Uses Simplified Chinese when Obsidian is set to a Chinese locale; otherwise uses English |
| **简体中文** | Always displays the SlashPlus interface in Simplified Chinese |
| **English** | Always displays the SlashPlus interface in English |

The settings page updates immediately after a language change, and newly opened slash menus and dialogs use the new language. Search accepts both Chinese and English command names and keywords in either interface language, so `/标题`, `/heading`, and `/h1` all find heading commands.

Known Obsidian command names also follow this setting in **All commands**, **Pinned commands**, **Recent commands**, and the pinned-command settings list. Their original names remain searchable. Community plugins and unrecognized commands keep their provider's names.

Language selection changes interface text only. Existing settings, `/` / `／` / `、` / `\` triggers, command behavior, icon IDs, stored data, and generated Markdown remain compatible. See the [i18n implementation and verification notes](docs/i18n.md) for technical details.

## Feature switches and menu order

Open **Settings → SlashPlus → Feature switches** to turn individual slash-menu options on or off. Options are listed by category, and every category except **Commands** starts collapsed — click a category heading to expand or collapse it. Submenu entries are nested and indented beneath their parent, and parents start collapsed — click the arrow before a parent to expand or collapse it. A disabled option, and every item of a disabled submenu, is hidden from the slash menu's browse list and search results; turning it back on restores it immediately without reloading.

Each option has a six-dot drag handle before its name; drag it to change the order within the same category or submenu, with an accent-colored insertion line marking the drop position. The slash menu's browse order, search tie-breaking and the command palette's **Open insert menu** follow this order immediately. Use **Enable all features** to restore the default menu, or **Reset item order** to restore the built-in order. Choices are saved in `disabledCommands` and the order in `commandOrder`; other settings, native commands, pins and recent history are not changed. New options added in later versions are on by default at their built-in position.

## Requirements and dependencies

**Obsidian 1.13.7+.** The plugin uses Obsidian and Web APIs and permits mobile installation; media codec support and third-party features vary by platform.

| Feature | Dependency |
| --- | --- |
| Text, callouts, Markdown tables, Mermaid, icons and emoji | No additional community plugin. Obsidian may ask you to allow Mermaid for the vault |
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

## Installation and update

For manual installation:

1. Download `main.js`, `manifest.json`, `styles.css`, `lucide-data.json.gz`, and `emoji-data.json.gz` from the [latest release](https://github.com/sclrl220/SlashPlus/releases/latest).
2. Create `<your-vault>/.obsidian/plugins/slash-plus/` and put those five files directly inside it.
3. Reload Obsidian. In **Settings → Community plugins**, enable community plugins if needed, then enable **SlashPlus**.

The five files are all required: `lucide-data.json.gz` and `emoji-data.json.gz` hold the Lucide and emoji tables and must stay next to `main.js`. They are loaded on demand, so normal Markdown editing never parses them. Update those five files while keeping `data.json` to preserve settings, custom callout icons, pins and history.

The core Slash commands plugin can stay enabled; compatibility with other community slash menus depends on those plugins. If you previously used the `feishu-slash-cn` build, see the [migration guide](docs/development.md#migrating-from-the-local-feishu-slash-cn-version).

## Data and privacy

- SlashPlus makes no network requests, collects no telemetry, and requires no account, API key or payment. It does not include an AI writing service.
- Content stays in your vault. Language preference, other settings, custom icons, pins and up to twelve recent command IDs are stored in the plugin's local `data.json`. Initial history import does not change core-plugin settings.
- Icon and emoji tables are read from the two local `.gz` files in the plugin folder; they never leave the device.
- Note, media and Bases pickers enumerate vault file paths to offer existing files for selection. These lists stay local and are not transmitted.
- The attachment/image picker reads the file you explicitly choose, which may be outside the vault, and copies it into the vault. It does not scan outside folders.
- Remote image URLs and third-party plugins may access the network under Obsidian's or that plugin's settings. Their accounts and terms are separate.
- Templates add missing properties and retain existing values. New typed properties do not overwrite existing properties. Multi-step content forms check for edits to the source note while open.
- Extracting a note creates a separate file and replaces selected text with a link. Undoing the source edit does not delete the created file.

## Project structure and development

| Path | Purpose |
| --- | --- |
| `plugin.js` | Plugin lifecycle, settings page, core command list, slash-menu trigger, file access for lazy data |
| `features.js` | Extra commands, pickers (emoji, Lucide, callouts, files, properties), content forms and diagram builders |
| `icon-suggest.js` | Colon-triggered Lucide icon suggestions, ranking and shortcode insertion |
| `icon-data.js` | On-demand gzip JSON loader and cache for the Lucide and emoji tables |
| `inline-icons.js` | `:icon-name:` parsing and inline rendering in Reading view and Live Preview |
| `lucide-icons.js`, `emoji-data.js` | Data module interfaces, SVG builder and Lucide shortcode style helpers |
| `command-menu.js` | All-commands browser, command source labels, pins and recent history |
| `text-style.js`, `common-colors.js` | Selection color/size toolbar and the 210-color palette |
| `callout-icons.js` | Callout icon picker and sanitized SVG rendering |
| `i18n/` | English and Simplified Chinese interface strings |
| `lucide-data.json.gz`, `emoji-data.json.gz` | Compressed Lucide (2,537 icons, 45 categories) and Emoji (1,858 rows) data tables |
| `docs/images/` | Feature screenshots used in this document |
| `scripts/` | Build (`build.cjs`) and release verification (`check-release.cjs`) |
| `tests/` | Node test suite covering menu, i18n, text styles, callouts, icon rendering/suggestions and release metadata |

`main.js` is generated by esbuild from the modules above; no runtime packages are bundled. Run the checks with Node.js 22+:

```sh
npm ci --ignore-scripts
npm run lint
npm test
npm run check:release
```

`npm test` rebuilds `main.js` and runs the full test suite; `npm run check:release` verifies metadata, `LICENSE`, the five release assets and the compressed data files. Try [examples/demo-vault](examples/demo-vault) in a test vault with Bases and SlashPlus enabled; all screenshot names and projects are fictional demo data.

See [development notes](docs/development.md), [i18n notes](docs/i18n.md), [release instructions](docs/releasing.md) and the [changelog](CHANGELOG.md).

## Author, acknowledgements and license

Created by **sclrl220** · [MIT License](LICENSE)

SlashPlus builds on [InkSlash](https://github.com/JeffShanCha/inkslash), an open-source Obsidian plugin by [JeffShanCha](https://github.com/JeffShanCha). Thank you to JeffShanCha for making it available under the MIT License.

Obsidian and the optional integrations are independent projects; SlashPlus is not affiliated with them.