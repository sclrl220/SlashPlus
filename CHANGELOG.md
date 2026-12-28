# Changelog

## 0.1.0 - 2026-12-28

First GitHub release of SlashPlus. Version numbering restarts at 0.1.0; the 1.x entries below are inherited from the upstream-based development history.

- Credit the upstream open-source project [InkSlash](https://github.com/JeffShanCha/inkslash) by [JeffShanCha](https://github.com/JeffShanCha) in both READMEs and the MIT license notice.

- Add Lucide icon suggestions while typing in the editor: a colon followed by letters such as `:car` opens a popup list ranked by exact name, word prefix, prefix, word start, substring and subsequence match, with icon previews, category hints and Enter to insert the `:name:` shortcode. Add a **Suggest Lucide icons while typing** setting (on by default); suggestions stay out of code, math and frontmatter, and times, paths and URLs do not trigger them.

- Move the 2,537 Lucide icons and 1,858 emoji tables out of `main.js` into `lucide-data.json.gz` and `emoji-data.json.gz`, loaded on demand from the plugin folder through `DecompressionStream`. Inline `:icon-name:` rendering waits for the data and finishes when it arrives; the icon and emoji finders load their table when opened. `main.js` shrinks from about 1.1 MB to about 250 KB, with about 160 KB of compressed data shipped separately, and startup no longer parses the tables.

- Collapse the Lucide customizer by default into a single header row with the title, a live summary of non-default settings (`默认` when untouched) and an expand chevron; the reset button only appears while expanded, and the color, stroke width and size controls now sit in three aligned single-line rows instead of stacked label-and-control blocks.

- Compact the two-row Lucide category chips: split them into two flex rows balanced by rendered width inside one scroll container so chips keep their natural widths and pack left without empty column gaps; keep horizontal scrolling (and wheel-to-scroll) across both rows.

- Polish the Lucide customizer: add a sliders icon to the header, turn the live style summary into a pill badge, give the value readouts chip backgrounds, constrain the hex field width, and draw custom range tracks with an accent fill tracking the current value plus a ringed thumb and focus/hover states.

- Show long category chip lists in two rows that scroll horizontally to the right (a vertical mouse wheel scrolls them sideways) instead of a single long row.

- Add official Lucide category filters (45 categories from https://lucide.dev/icons/) to the Lucide icon finder: a horizontally scrollable chip bar between the search field and the customizer filters by category, combine with search and show localized category names. All 2,537 icons are categorized; the 325 legacy alias names inherit the categories of the canonical icon with the same SVG markup.

- Add a Lucide-style customizer to the Lucide icon finder: color (swatch plus hex input, empty for `[default]`), stroke width slider (0.5–4 px, default 2), size slider (12–48, default 24) and a reset button. Cards preview the chosen style live, and picking an icon encodes non-default values into the shortcode, for example `:phone-call|e03131|3|30:` (color without `#` so Markdown never turns it into a tag). Plain `:icon-name:` is still inserted when everything is at its default.

- Restore the inline `:icon-name:` icon sizing rules (lost during the finder restyle) so icons such as `:call:` render at text size instead of filling the note.

- Restyle the emoji and Lucide finder: a fixed-height modal that fits the window with no outer scrollbar, search icon inside the field, pill category chips, bordered card area, hoverable cards, two-line shortcode labels and fully rendered cards (grid rows use `max-content` so emoji and names are no longer clipped).

- Keep the emoji and Lucide finder at a fixed height while typing: the card area always occupies `min(48vh, 420px)`, the empty state overlays it, and the result-limit hint reserves its footer height when hidden, so the dialog no longer jumps as the number of matches changes.

- Bundle all 2,537 Lucide SVGs so the Lucide icon finder and `:icon-name:` inline icons render every icon even when the installed Obsidian version does not include it; clamp long shortcodes to two lines inside picker cards so names no longer overflow into neighbouring cards.

- Replace the emoji and Lucide suggestion lists with a finder dialog: title and description, search box with clear button, Emoji category chips (all, smileys, gestures, people, animals, nature, food, travel, objects, activities, symbols, flags), live result count, card grid, empty state and Enter-to-pick. Emoji cards show the character with its shortcode; Lucide cards show the icon with `:icon-name:`. Shortcodes and categories for the 1,858 Emojiall emojis come from emoji-datasource 16.0.0.

- Add an **Emoji** (表情) submenu under **Advanced** with two independently switchable entries: **Emojiall emoji** inserts a character picked from the 1,858 basic emojis on https://www.emojiall.com/zh-hans/all-emojis?type=normal; **Lucide icon** inserts a `:icon-name:` shortcode picked from all 2,537 Lucide icons on https://lucide.dev/icons/; known shortcodes render as inline Lucide icons in reading view and Live Preview (except inside code, links and metadata).

- Reset **Feature switches** expansion when the settings window closes: reopening it always starts with only **Commands** expanded and every other category or submenu collapsed.

- Make **Feature switches** categories collapsible: all categories except **Commands** (命令) start collapsed, and clicking a category heading expands or collapses its rows.

- Add **Underline** to **Text format**: it wraps the selected text in `<u>…</u>`, or inserts an empty `<u></u>` with the cursor between the tags when nothing is selected.

- Nest submenu entries under their parent in **Feature switches** with indentation and a left guide line; parents have an expand/collapse arrow and start collapsed, while child descriptions now show each option's own description instead of “In …”.

- Fix double focus rings in the text color and size modal: Obsidian's `button:focus-visible` and input `:focus` box-shadows no longer stack with the plugin's outline. Color-group labels use `aria-labelledby` so hovering them no longer shows a stray tooltip.

- Replace the custom font-size input with preset sizes: Default, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 46, 52, 58, 64 and 70 px.

- Add a **Common colors** dropdown to the custom-color field containing all 210 colors from https://rgbpal.cn/commoncolors, grouped into 13 categories with localized names and HEX codes, plus name/HEX search and keyboard selection.

- Show the twelve colour-wheel hues (red, red-orange, orange, yellow-orange, yellow, yellow-green, green, blue-green, blue, blue-violet, violet, red-violet) as the default text-color palette; the default-color button remains first, with custom hex input still available.

- Make the **Text color and size** modal adapt to the viewport height and width, tighten its vertical spacing, and hide the right-side scrollbar (inner scrolling remains available on very short windows).

- Remove the Internal link command and its **Feature switches** entry; other link and embed commands remain available.

- Remove the standalone **Keyboard controls** description row from the main SlashPlus settings page.

- Let every entry in **Feature switches** be reordered within its category or submenu by dragging the six-dot handle before its name (an accent insertion line marks the drop position), with a **Reset item order** action. The order is saved in `commandOrder` and applied to slash-menu browsing, search tie-breaking, submenus and the command palette insert menu.

- Remove the standalone collapsible **Plugin extension features** section from settings; each optional plugin entry under **Feature switches → Plugin extensions** now names the required plugin inline (for example “install and enable the Tasks plugin” or “The Tasks plugin is enabled”).

- Remove the custom SVG input section from the callout icon picker (previously saved SVG icons still render), and add an info icon next to **Lucide icon ID** that opens https://lucide.dev/icons/.

- Remove the Spreadsheet command and its Data category, the **Spreadsheet command ID** setting, the **Data and diagrams** settings entry, and their translations. Older saved `spreadsheetCommandId` values stay untouched in existing settings files.
- Show the **Foldable callout** style and fold-mode choices as flat, single-select grids of icon + label tiles instead of dropdown menus: 8 style tiles per row (all 13 callout styles keep their matching Lucide icon), with wider tiles for the three fold modes.
- Rebrand as **SlashPlus** by **sclrl220**: use the SlashPlus display name, set the manifest version to `1.0.0`, and drop the upstream `authorUrl`.
- Set the plugin ID to `slash-plus` (display name **SlashPlus**), so the manual install folder is `.obsidian/plugins/slash-plus/` and command IDs use the `slash-plus:` prefix.
- Add per-option feature switches under **Settings → SlashPlus → Feature switches**: every slash-menu entry and submenu item can be turned on or off, grouped by category, with an enabled count and an **Enable all features** reset.
- Hide disabled options from slash browsing, fuzzy search, submenu pickers and the command-palette insert menu; a submenu whose children are all off is hidden as well. Choices persist in `disabledCommands`; existing settings and default behavior are unchanged.

## 1.3.0

- Add a floating toolbar for selected plain text with color and font size controls, a preview, custom hex colors, 8–72 px sizes, and reset to defaults.
- Provide editor context-menu and command-palette access, bilingual labels, keyboard support, and a setting to disable the automatic toolbar.
- Save styles as inline HTML; update SlashPlus spans in place and preserve selected text on cancellation or stale-note detection. Reject unsupported Markdown contexts instead of rewriting them.
- Cover selection retention, repeated styling, reset, validation, bilingual DOM rendering, and toolbar lifecycle with regression tests.

- Fix keyboard handling so Tab focuses the selection toolbar without indenting the note, and modal focus follows the chosen color or size control. Verified in Obsidian 1.13.7 on macOS.

## 1.2.1

- Fix Obsidian command names remaining in the host language after switching SlashPlus's language in All commands, Pinned commands, Recent commands, and pinned-command settings.
- Add bilingual display names for known Obsidian command IDs; retain original names as search aliases and preserve third-party names, command execution, pins, and history.

## 1.2.0

- Add a formal English and Simplified Chinese interface with **Follow Obsidian** as the default language setting and English fallback for unsupported locales.
- Apply language changes immediately to settings and newly opened menus and dialogs without requiring a plugin restart.
- Search commands using Chinese or English names and keywords in either interface language.
- Localize SlashPlus-owned slash menus, nested menus, settings, forms, notices, dependency messages, Callout/Lucide/SVG controls and accessibility labels.
- Preserve existing settings, menu structure, command IDs, four slash triggers, Lucide and custom SVG identifiers, integrations and generated Markdown.
- Add locale consistency, upgrade, runtime switching, bilingual search, DOM rendering and byte-for-byte output compatibility tests.

## 1.1.1

- Address Community directory CSS review warnings: scope the slash popover with a dedicated class, and use selector specificity instead of `!important` while preserving menu spacing and sizing.
- Publish only the three installable plugin assets in new releases.
- Document the local file-path enumeration used by note, media and Bases pickers.

## 1.1.0

- Search and execute available Obsidian and enabled community-plugin commands alongside content insertions. The dedicated all-commands picker preserves editor selections.
- Match the core slash workflow: line start or whitespace triggers, fuzzy search, arrow keys and Enter, Escape or Space to dismiss. Existing trigger preferences are preserved.
- Pin commands, show recent commands and display source names and hotkeys. Initially inherit the core command palette's pins and recent history; later changes remain local to SlashPlus.
- Coexist with the core slash plugin and restore its suggestions when SlashPlus unloads. Cancelled pickers preserve slash queries; failed commands restore the query when safe.
- Replace dynamic callout style elements with static SVG rendering in Reading view, Live Preview and popout windows. Restrict custom SVG to static shapes and local references.
- Use declarative, searchable settings. Fix keyboard activation of pin buttons and clean up open command/icon dialogs on unload.
- Add the official Obsidian ESLint recommendations to CI and releases. Bundle ES module sources with esbuild; ship no additional runtime dependencies.

## 1.0.0

First public release as **SlashPlus**, by **sclrl220**.

- Chinese insertion menu with four trigger characters, keyword search and nested groups.
- Text formatting, callout icons, templates, references, media, properties and note actions.
- Bases, Canvas, 11 Mermaid diagram templates and optional community integrations.
- Responsive callout icon picker with vertical scrolling and no horizontal scrolling.
- English and Chinese documentation, example notes and real Obsidian screenshots.
- Installable release assets, version metadata and automated build/release workflows.

The plugin ID is `slash-plus`. Existing `fscn-` callout types remain supported. Early `feishu-slash-cn` local installations can migrate their `data.json`; see the migration guide.

Earlier 0.x versions were local development builds, not releases from this repository.
