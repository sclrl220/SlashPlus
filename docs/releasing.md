# Releasing SlashPlus

## GitHub release

1. Set the same version in `manifest.json`, `package.json` and `package-lock.json`.
2. Add its minimum Obsidian version in `versions.json`.
3. Update `CHANGELOG.md` and add `docs/releases/<version>.md`.
4. Run `npm ci --ignore-scripts`, `npm run lint`, `npm test` and `npm run check:release`. Inspect the UI in a test vault.
5. Commit sources, documentation and generated `main.js`. Push `main` and wait for CI.
6. Tag the commit with the exact manifest version, e.g. `1.0.0`, without a `v` prefix. Push the tag.

The tag workflow rebuilds, tests and verifies the version. It creates a GitHub Release with exactly the five installable files: `main.js`, `manifest.json`, `styles.css`, `lucide-data.json.gz` and `emoji-data.json.gz`. The workflow also attests provenance for the plugin assets. The MIT license remains in the repository.

A stale committed bundle, lint warning/error or mismatched tag fails validation. Each release needs a release-note file. The lint gate uses the official `eslint-plugin-obsidianmd` recommendations.

## Obsidian Community directory

A GitHub Release does not submit or approve the plugin in the Community directory.

Follow the current [official submission guide](https://docs.obsidian.md/plugins/releasing/submit-plugin): sign in to the [Community directory](https://community.obsidian.md), connect the owner's GitHub account and use Add plugin to submit the public repository URL. Review scanner feedback and make required corrections. Keep directory acceptance separate from GitHub release status.

Review the [manifest reference](https://docs.obsidian.md/Reference/Manifest), [submission requirements](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins), [developer policies](https://docs.obsidian.md/community-directory/developer-policies) and [plugin guidelines](https://docs.obsidian.md/Plugins/Releasing/Plugin%20guidelines). Acceptance depends on the directory's review.

The public repository includes README, MIT LICENSE, manifest, sources and built assets. Documentation discloses dependencies, minimum version, platform verification, file-picker access and network behavior. Keep local `data.json`, credentials, vault configuration and dependency folders out of Git.
