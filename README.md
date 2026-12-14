# Relation Graph

Typed, two-way relations between Obsidian notes, stored in frontmatter, with a side panel and an ego graph that labels both directions of every edge.

```yaml
# Tran Nhat Tan.md
father: "[[Dad]]"
employer: "[[GeneStory]]"
owns:
  - "[[Smartphone|iPhone 16 Pro]]"

# Smartphone.md
ecosystem: "[[Apple]]"
```

From these lines the plugin knows that Dad's `children` include Tan, GeneStory's `employees` include Tan, and Apple's ecosystem includes the iPhone, and it infers that Tan uses the Apple ecosystem.

## Concepts

- **Key = the target's role for this note.** `employer: "[[GeneStory]]"` in note A means GeneStory is A's employer.
- **Pairs.** Each relation type is a pair `key ↔ inverse` with a Vietnamese label for each direction (`employer` "Nơi làm việc" ↔ `employees` "Nhân viên"). Symmetric pairs use the same key on both sides (`spouse`, `siblings`, `partner`).
- **Write or compute.** A pair with `writeInverse: true` gets its inverse key written into the other note. With `false` (for hubs such as Apple or an organization) the inverse is only computed for display, so the hub's frontmatter stays short.
- **Gender.** `father` / `mother` share the inverse `children`. When only `children` is written, the plugin picks `father` or `mother` from the parent's `gender: male | female`, or from what the child already declares, and falls back to `parents`.
- **Inference.** Two-step rules such as `["owns", "ecosystem"] → "Dùng hệ sinh thái"` or `["siblings", "children"] → "Cháu"` are shown dashed and never written.

Default pairs and rules live in `src/core/defaults.ts` and can be edited as JSON in the plugin settings.

## Features

- **Panel** (`Mở panel quan hệ`): every relation of the active note, grouped by label, with inferred ones and missing inverses flagged.
- **Graph** (ribbon icon or `Mở graph quan hệ của note hiện tại`): ego graph of the active note, depth 1 to 3, labels for both directions near the node they describe, group filters, collapse of more than N edges of one type into a `+N` node, free / circle / tree layouts. Click a node to recentre, double-click or Ctrl/Cmd-click to open it.
- **Add relation** (`Thêm quan hệ cho note hiện tại…`): pick a relation type, then a note. Writes the key and, when allowed, the inverse.
- **Check vault** (`Kiểm tra toàn vault`): preview of missing inverses, conflicts (a single-valued key with several links) and links to notes that do not exist, with a button to write the missing inverses.
- **Auto-sync** (off by default): after a note changes (1 s debounce), add or remove the inverse in the other note. Writes only frontmatter through `processFrontMatter`, never overwrites a single-valued key, never creates notes, and skips the folders listed under "Không ghi vào các thư mục" (default `Archives/`, `Journals/`, `Resources/`).

## Develop

```bash
npm install
npm test          # vitest, pure core in src/core (no Obsidian needed)
npm run build     # type-check + bundle to main.js
npm run dev       # watch mode
```

Install into a vault by copying `main.js`, `manifest.json` and `styles.css` to `<vault>/.obsidian/plugins/relation-graph/`, then enable **Relation Graph** under Settings → Community plugins.

`RG_VAULT_JSON=<file> npm test` also runs `tests/vault.test.ts` against an export of real frontmatter edges (`{"edges": [[source, key, target], …], "gender": {path: "male"}}`).

## Layout

```
src/core/      pure logic: ontology, graph index, inference, diff, defaults (tested)
src/index.ts   RelationIndex: reads metadataCache, keeps snapshots, writes inverses
src/views/     panel.ts (sidebar list), graph.ts (Cytoscape ego graph)
src/modals.ts  add-relation pickers and the vault check report
src/main.ts    plugin entry: views, commands, events
```
