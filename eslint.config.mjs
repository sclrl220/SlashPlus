import obsidianmd from "eslint-plugin-obsidianmd";

export default [
  { ignores: ["main.js", "scripts/**", "tests/**", "eslint.config.mjs", ".baoyu-skills/**"] },
  ...obsidianmd.configs.recommended,
  {
    files: ["package.json"],
    rules: {
      // Tests use the same date API as Obsidian. Production imports moment
      // from Obsidian; this development dependency is never bundled.
      "depend/ban-dependencies": ["error", { allowed: ["moment"] }],
    },
  },
  {
    files: ["**/*.js"],
    rules: {
      "obsidianmd/ui/sentence-case": ["warn", {
        brands: ["SlashPlus", "Obsidian", "Lucide", "Mermaid", "Bases", "Canvas", "Excalidraw", "Dataview", "Templater", "Workbooks", "Sheet Plus", "Advanced Tables", "Tasks", "QuickAdd", "KaTeX", "LaTeX"],
        acronyms: ["AI", "SVG", "UML", "URL", "ID", "PDF", "HTML", "CSS", "JSON", "YAML", "CSV"],
      }],
    },
  },
];
