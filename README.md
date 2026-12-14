# Relation Graph

Typed, two-way relations between Obsidian notes, kept in a `# Relations` section of each note, with a side panel and an ego graph that draws both directions of every relation. Frontmatter stays untouched, and every note carries its own relations, so a person or an agent reading one note sees them all.

```markdown
<!-- Tran Nhat Tan.md -->
# Relations

- father [[Dad]]
- employer [[GeneStory]] (since:: 2024)
- owns [[Smartphone]] (comment:: iPhone 16 Pro)

<!-- Dad.md -->
# Relations

- children [[Tran Minh Quang]], [[Tran Nhat Tan]]
```

The graph draws two edges between Tan and Dad, one per direction: Tan → Dad labelled "Father" and Dad → Tan labelled "Child".

## Concepts

- **A section per note.** The top-level `# Relations` heading (name configurable) holds the note's relations; each list item is `- key [[Other]]`, read as "this note's key is Other". Several targets can share a line, separated by commas. `##` subheadings inside the section are fine; the section ends at the next top-level heading. When the plugin creates the section it goes before `# Insights & Learning`, `# Reflection` or `# Gratitude`, or at the end of the note.
- **Both sides.** A relation is listed in both notes, each with its own key (`father [[Dad]]` in the child, `children [[Tan]]` in Dad). "Add relation" writes both lines and `×` in the panel removes both. A side written by hand only once still shows in both directions, and "Check relations" lists it with a button to write the missing side.
- **Optional fields** at the end of the line, in Dataview inline syntax: `(since:: YYYY[-MM[-DD]])`, `(until:: …)`, `(comment:: text)`. They apply to every target on the line and show under the relation in the panel.
- **Checked as you type.** A line in the section that the plugin cannot read (unknown key, no target, unknown field, bad date, stray text) is underlined in the editor with the reason, and listed in "Check relations".
- **Pairs.** Each relation type is a pair `key ↔ inverse` with a label for each direction (`employer` "Employer" ↔ `employees` "Employee"). Symmetric pairs use the same key on both sides (`spouse`, `siblings`, `partner`).
- **Gender.** `father` / `mother` share the inverse `children`. For `children [[Tan]]` in Dad the plugin picks `father` or `mother` from Dad's `gender: male | female` property, and falls back to `parents`.
- **Inference.** Two-step rules such as `["owns", "ecosystem"] → "Uses ecosystem"` or `["siblings", "children"] → "Niece/nephew"` are shown dashed and never written.
- **Renames.** Relations are ordinary wikilinks, so Obsidian updates them when a note is renamed, and they count in backlinks and the core graph.
- **Read-only folders** (default `Journals/`): relations there are read, but the plugin never writes into those notes.

Default pairs and rules live in `src/core/defaults.ts` and can be edited as JSON in the plugin settings.

## Features

- **Panel** (`Open relations panel`): every relation of the active note, grouped by label, with its fields and inferred relations below. Hover an item for `edit` (jump to its line) and `×` (remove it from both notes).
- **Graph** (ribbon icon or `Open relation graph for current note`): ego graph of the active note, depth 1 to 3, two edges per relation (one per direction, each with its own label), neutral theme colours with the hovered note's edges highlighted, group filters, collapse of more than N edges of one type into a `+N` node, circle / force / tree layouts. Click a node to recentre, double-click or Ctrl/Cmd-click to open it.
- **Add relation** (`Add relation to current note…`): pick a relation type, then a note. Adds a line to the Relations section of both notes (created when missing). Existing relations are not added twice.
- **Check relations**: line problems, relations listed in one note only (with a button to write the other side), conflicts (a one-only relation such as `father` with several notes), relations written twice and links to notes that do not exist, each with a link to its note and line.

## Install

The plugin is not in the community store; install it from this GitHub repository with [BRAT](https://github.com/TfTHacker/obsidian42-brat):

1. Settings → Community plugins → Browse, install and enable **BRAT**.
2. The repository is private, so first create a GitHub token that can read it (fine-grained, this repository, *Contents: Read-only*) and paste it in BRAT's settings under **Personal access token**.
3. Command palette → **BRAT: Add a beta plugin for testing** → `tsuuanmi/obsidian-relation-graph` → pick the latest version.
4. Enable **Relation Graph** under Community plugins. BRAT checks for new releases on start-up.

Manual install: download `main.js`, `manifest.json` and `styles.css` from the latest release into `<vault>/.obsidian/plugins/relation-graph/`.

## Release

Bump the version (`npm version patch`, which also updates `manifest.json` and `versions.json`), push the commit, then push a tag equal to the version without a `v` (`git push origin 0.1.1`), or on github.com use Releases → Draft a new release with a new tag `0.1.1`. The Release workflow tests, builds and attaches the three files.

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
src/core/      pure logic: ontology, graph index, inference, Relations section parse/validate/edit, defaults (tested)
src/index.ts   RelationIndex: reads every note's Relations section and gender, adds and removes lines in both notes
src/editor.ts  CodeMirror extension that marks unreadable lines in a Relations section
src/views/     panel.ts (sidebar list), graph.ts (Cytoscape ego graph)
src/modals.ts  add-relation pickers and the check report
src/main.ts    plugin entry: views, commands, events
```
