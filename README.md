# Relation Graph

Typed, two-way relations between Obsidian notes, kept in one Markdown file, with a side panel and an ego graph that labels both directions of every edge. Note properties stay untouched.

```markdown
<!-- Resources/Relations.md -->
## Family
- [[Dad]] children [[Tran Minh Quang]], [[Tran Nhat Tan]]

## Work
- [[Tran Nhat Tan]] employer [[GeneStory]] (since:: 2024)

## Things
- [[Tran Nhat Tan]] owns [[Smartphone]] (comment:: iPhone 16 Pro)
- [[Smartphone]] ecosystem [[Apple]]
```

From these lines the plugin knows that Tan's father is Dad, GeneStory's employees include Tan, and Apple's ecosystem includes the iPhone, and it infers that Tan uses the Apple ecosystem.

## Concepts

- **One line per relation.** `- [[A]] key [[B]]` reads "A's key is B". Several targets can share a line, separated by commas. Headings, prose, plain bullets and code blocks are ignored; a list item that starts with a wikilink is read as a relation.
- **Optional fields** at the end of the line, in Dataview inline syntax: `(since:: YYYY[-MM[-DD]])`, `(until:: …)`, `(comment:: text)`. They apply to every target on the line and show under the relation in the panel.
- **Checked as you type.** A relation line the plugin cannot read (unknown key, no target, unknown field, bad date, stray text) is underlined in the editor with the reason, and listed in "Check relations". A line whose only problem is a field still counts as a relation.
- **Written once.** Each relation is stored once, from either side. The plugin shows the inverse on the other note, so `[[Tan]] employer [[GeneStory]]` and `[[GeneStory]] employees [[Tan]]` are the same edge (the check flags it if both are written).
- **Pairs.** Each relation type is a pair `key ↔ inverse` with a label for each direction (`employer` "Employer" ↔ `employees` "Employee"). Symmetric pairs use the same key on both sides (`spouse`, `siblings`, `partner`).
- **Gender.** `father` / `mother` share the inverse `children`. For `[[Dad]] children [[Tan]]` the plugin picks `father` or `mother` from the parent's `gender: male | female` property, and falls back to `parents`. `gender` is the only property the plugin reads from notes.
- **Inference.** Two-step rules such as `["owns", "ecosystem"] → "Uses ecosystem"` or `["siblings", "children"] → "Niece/nephew"` are shown dashed and never written.
- **Renames.** Links in the Relations file are ordinary wikilinks, so Obsidian updates them when a note is renamed, and backlinks of each note show its relation lines.

Default pairs and rules live in `src/core/defaults.ts` and can be edited as JSON in the plugin settings. The file path is a setting (default `Resources/Relations.md`). Tip: add `-path:"Resources/Relations.md"` to the core graph filter so the file does not show up as a hub.

## Features

- **Panel** (`Open relations panel`): every relation of the active note, grouped by label, with its fields and inferred relations below. Hover an item for `edit` (jump to its line) and `×` (remove it from the file).
- **Graph** (ribbon icon or `Open relation graph for current note`): ego graph of the active note, depth 1 to 3, labels for both directions near the node they describe, two-way arrows, group filters, collapse of more than N edges of one type into a `+N` node, circle / force / tree layouts. Click a node to recentre, double-click or Ctrl/Cmd-click to open it.
- **Add relation** (`Add relation to current note…`): pick a relation type, then a note. Appends one line under the group's heading in the Relations file (created on first use). Existing relations are not added twice.
- **Check relations**: line problems, conflicts (a one-only relation such as `father` with several notes), relations written twice and links to notes that do not exist, each with a link to its line.

## Develop

```bash
npm install
npm test          # vitest, pure core in src/core (no Obsidian needed)
npm run build     # type-check + bundle to main.js
npm run dev       # watch mode
```

Install into a vault by copying `main.js`, `manifest.json` and `styles.css` to `<vault>/.obsidian/plugins/relation-graph/`, then enable **Relation Graph** under Settings → Community plugins.

`RG_VAULT_JSON=<file> npm test` also runs `tests/vault.test.ts` against an export of real edges (`{"edges": [[source, key, target], …], "gender": {path: "male"}}`).

## Layout

```
src/core/      pure logic: ontology, graph index, inference, Relations file parse/validate/edit, defaults (tested)
src/index.ts   RelationIndex: reads the Relations file and genders, adds and removes lines
src/editor.ts  CodeMirror extension that marks unreadable lines in the Relations file
src/views/     panel.ts (sidebar list), graph.ts (Cytoscape ego graph)
src/modals.ts  add-relation pickers and the check report
src/main.ts    plugin entry: views, commands, events
```
