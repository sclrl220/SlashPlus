# SlashPlus 1.1.0 verification

Historical record of the 1.1.0 release checks, run on macOS with Obsidian 1.13.7 in an isolated demo vault. Author: sclrl220. The platform and version below describe that verification run only; the screenshots currently in `docs/images` were re-captured later on Windows and are not from this run.

| Check | Result |
| --- | --- |
| Official Obsidian ESLint recommendations | 0 errors, 0 warnings across all four runtime source modules and package metadata |
| Automated tests | 71 passed locally, including parsing all 11 diagrams with Obsidian's Mermaid engine |
| Dependency audit against the npm registry | 0 vulnerabilities, including development dependencies |
| Release metadata | ID, author, versions, description, MIT license, asset files and screenshot references verified |
| Runtime dependencies | The built CommonJS entry imports only `obsidian` |
| Core slash compatibility | SlashPlus wins the slash trigger when both are enabled; disabling it restores the core menu |
| Command execution | `/scf` saves, whitespace triggers work, selected text remains selected for bold, a registered community-plugin command executes and displays its source |
| Cancellation and pins | Escape/Space dismiss; cancelling pickers preserves the query; mouse and keyboard pin activation do not execute the command |
| Settings | Declarative toggles save; pin removal refreshes; closing settings leaves no renderer errors |
| Callout icons | Presets and sanitized SVG render in Reading view, Live Preview and popouts; unload restores original icons |
| Window layout | At 400 × 600, both pickers stay within the viewport and have zero horizontal overflow; callout content scrolls vertically |
| Cleanup | Modal tracking and popout observers return to their expected counts after closing |

At the time of this run, `docs/images/slash-menu.png`, `all-commands.png` and `callout-icons.png` were macOS application captures, and the remaining 1.0.0 screenshots illustrated the unchanged Bases and Mermaid features. Those files have since been replaced: the ten screenshots referenced by the READMEs are now Windows captures taken with Obsidian 1.9.14, and `project-dashboard.png` is the only surviving macOS image (it still shows upstream `InkSlash Demo` branding and is no longer referenced). See [development notes](development.md#screenshots) for the current capture environment.

CI skips the Mermaid-engine test when Obsidian is not installed. Mobile devices and every optional third-party integration have not been tested. The internal command bridge requires rechecking against future Obsidian changes; see [development notes](development.md).

The official lint gate checks source code. It is not a Community directory acceptance decision. Current requirements: [submission requirements](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins), [developer policies](https://docs.obsidian.md/community-directory/developer-policies), [slash command behavior](https://obsidian.md/help/plugins/slash-commands).
