const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const root = path.join(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const json = (file) => JSON.parse(read(file));
const manifest = json("manifest.json");
const pkg = json("package.json");
const lock = json("package-lock.json");
const versions = json("versions.json");

assert.match(manifest.id, /^[a-z]+(?:-[a-z]+)*$/);
assert.equal(manifest.id, "slash-plus");
assert.equal(manifest.name, "SlashPlus");
assert.equal(manifest.author, "sclrl220");
assert.equal(pkg.author, manifest.author);
assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
assert.match(manifest.minAppVersion, /^\d+\.\d+\.\d+$/);
assert.equal(pkg.version, manifest.version);
assert.equal(lock.version, manifest.version);
assert.equal(lock.packages[""].version, manifest.version);
assert.equal(pkg.name, manifest.id);
assert.equal(lock.name, pkg.name);
assert.equal(versions[manifest.version], manifest.minAppVersion);
assert.equal(typeof manifest.isDesktopOnly, "boolean");
assert.ok(manifest.description.length > 0 && manifest.description.length <= 250);
assert.ok(manifest.description.endsWith("."));
assert.doesNotMatch(manifest.description, /^This is a plugin/i);
assert.match(manifest.description, /^[\x20-\x7e]+$/, "Use plain English description text without emoji or special symbols");
assert.equal(pkg.license, "MIT");
assert.match(read("LICENSE"), /Copyright \(c\) 2026 sclrl220/);
if (process.env.GITHUB_REF_TYPE === "tag") assert.equal(process.env.GITHUB_REF_NAME, manifest.version, "Tag must match manifest.version");

for (const file of ["main.js", "styles.css", "README.md", "README.zh-CN.md", "CHANGELOG.md", `docs/releases/${manifest.version}.md`]) {
  assert.ok(read(file).trim().length > 0, `${file} must not be empty`);
}
// The icon and emoji tables ship as gzip-compressed files next to main.js and load on demand.
for (const file of ["lucide-data.json.gz", "emoji-data.json.gz"]) {
  const data = fs.readFileSync(path.join(root, file));
  assert.ok(data.length > 10000, `${file} must contain icon data`);
  assert.equal(data.subarray(0, 2).toString("hex"), "1f8b", `${file} must be gzip-compressed`);
}
const bundle = read("main.js");
assert.ok(!bundle.includes("zodiac-ophiuchus"), "Icon tables must stay in lucide-data.json.gz, not main.js");
const runtimeDependencies = new Set(["obsidian", "@codemirror/state", "@codemirror/view", "@codemirror/language", "@lezer/common", "@lezer/highlight"]);
for (const match of bundle.matchAll(/require\(["']([^"']+)["']\)/g)) assert.ok(runtimeDependencies.has(match[1]), `Unexpected runtime dependency: ${match[1]}`);
execFileSync(process.execPath, ["--check", path.join(root, "main.js")], { stdio: "inherit" });
for (const file of ["README.md", "README.zh-CN.md"]) {
  const screenshots = [...read(file).matchAll(/!\[[^\]]*\]\((docs\/images\/[^)]+)\)/g)];
  assert.ok(screenshots.length >= 3, "README must include screenshots");
  for (const match of screenshots) {
    const data = fs.readFileSync(path.join(root, match[1]));
    assert.ok(data.length > 1000, `${match[1]} must contain an image`);
    assert.equal(data.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  }
}
if (fs.existsSync(path.join(root, ".git"))) {
  const tracked = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
  assert.ok(!tracked.some((p) => /(^|\/)(data\.json|\.env(?:\.[^/]*)?|\.obsidian|node_modules)(\/|$)/.test(p)), "Personal data must not be tracked");
}
console.log(`Release ${manifest.version} verified: author, metadata, assets, bundle and screenshots.`);
