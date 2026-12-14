# Relation Graph

Typed, two-way relations between Obsidian notes, kept in one JSON file with a schema, with a side panel and an ego graph that labels both directions of every edge. Note properties stay untouched.

```json
{
  "$schema": "./relations.schema.json",
  "version": 1,
  "edges": [
    { "from": "Dad", "type": "children", "to": "Tran Nhat Tan" },
    { "from": "Tran Nhat Tan", "type": "employer", "to": "GeneStory", "since": "2024" },
    { "from": "Tran Nhat Tan", "type": "owns", "to": "Smartphone", "comment": "iPhone 16 Pro" },
    { "from": "Smartphone", "type": "ecosystem", "to": "Apple" }
  ]
}
```

From these edges the plugin knows that Tan's father is Dad, GeneStory's employees include Tan, and Apple's ecosystem includes the iPhone, and it infers that Tan uses the Apple ecosystem.

## Concepts

- **One object per edge.** `{ "from": A, "type": t, "to": B }` reads "B is A's t". Required: `from`, `type`, `to`. Optional: `since`, `until` (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`) and `comment`. Any other field is rejected. `from` and `to` are link texts: the note name, or its path when the name is not unique.
- **Schema.** The plugin writes `relations.schema.json` next to the file, with `type` limited to the keys of the current ontology, so editors such as VS Code validate and complete it. The plugin validates on read too: an invalid entry is skipped and listed in "Check relations", never dropped on write. A file that is not valid JSON is never overwritten.
- **Stored once.** Each relation is stored once, from either side. The plugin shows the inverse on the other note, so `Tan employer GeneStory` and `GeneStory employees Tan` are the same edge (the check flags it if both are stored).
- **Pairs.** Each relation type is a pair `key ↔ inverse` with a label for each direction (`employer` "Employer" ↔ `employees` "Employee"). Symmetric pairs use the same key on both sides (`spouse`, `siblings`, `partner`).
- **Gender.** `father` / `mother` share the inverse `children`. For `Dad children Tan` the plugin picks `father` or `mother` from the parent's `gender: male | female` property, and falls back to `parents`. `gender` is the only property the plugin reads from notes.
- **Inference.** Two-step rules such as `["owns", "ecosystem"] → "Uses ecosystem"` or `["siblings", "children"] → "Niece/nephew"` are shown dashed and never stored.
- **Renames.** Obsidian does not update links inside JSON, so the plugin rewrites `from` / `to` itself when a note is renamed or moved.

Default pairs and rules live in `src/core/defaults.ts` and can be edited as JSON in the plugin settings. The file path is a setting (default `Resources/relations.json`). Obsidian Sync copies `.json` files in the vault only when "Sync all other types" is on.

## Features

- **Panel** (`Open relations panel`): every relation of the active note, grouped by label, with `since`–`until` and `comment` under each item and inferred relations below. Hover an item for `×` to remove it.
- **Graph** (ribbon icon or `Open relation graph for current note`): ego graph of the active note, depth 1 to 3, labels for both directions near the node they describe, two-way arrows, group filters, collapse of more than N edges of one type into a `+N` node, circle / force / tree layouts. Click a node to recentre, double-click or Ctrl/Cmd-click to open it.
- **Add relation** (`Add relation to current note…`): pick a relation type, then a note. Appends one edge to relations.json (created on first use). Existing relations are not added twice.
- **Check relations**: invalid entries, conflicts (a one-only relation such as `father` with several notes), relations stored twice and links to notes that do not exist, with their index in `edges`.
- **Open relations.json in default app**: Obsidian does not edit JSON, so the file opens in the system editor.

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
src/core/      pure logic: ontology, graph index, inference, relations.json parse/validate/serialize and schema, defaults (tested)
src/index.ts   RelationIndex: reads relations.json and genders, adds, removes and renames edges
schema/        relations.schema.json for the default ontology
src/views/     panel.ts (sidebar list), graph.ts (Cytoscape ego graph)
src/modals.ts  add-relation pickers and the check report
src/main.ts    plugin entry: views, commands, events
```
