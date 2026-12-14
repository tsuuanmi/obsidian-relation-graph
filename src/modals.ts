import { App, FuzzySuggestModal, Modal, Setting, TFile } from 'obsidian';
import type { Ontology } from './core/ontology';
import { isUnresolved, UNRESOLVED } from './core/types';
import type { RelationIndex } from './index';
import { basename } from './views/panel';

interface KeyChoice { key: string; label: string; group: string }

/** Step 1: pick the relation type. */
export class KeyModal extends FuzzySuggestModal<KeyChoice> {
	constructor(app: App, private ontology: Ontology, private onPick: (k: string) => void) {
		super(app);
		this.setPlaceholder('Relation type: what is the other note to this one?');
	}
	getItems(): KeyChoice[] {
		return this.ontology.keys().map((key) => ({ key, label: this.ontology.labelOf(key), group: this.ontology.pairOfKey(key)?.group ?? '' }));
	}
	getItemText(i: KeyChoice) { return `${i.label} (${i.key})`; }
	onChooseItem(i: KeyChoice) { this.onPick(i.key); }
}

/** Step 2: pick the other note. */
export class NoteModal extends FuzzySuggestModal<TFile> {
	constructor(app: App, private exclude: string, label: string, private onPick: (f: TFile) => void) {
		super(app);
		this.setPlaceholder(`Pick the note that is the ${label.toLowerCase()}`);
	}
	getItems() { return this.app.vault.getMarkdownFiles().filter((f) => f.path !== this.exclude); }
	getItemText(f: TFile) { return f.path.replace(/\.md$/, ''); }
	onChooseItem(f: TFile) { this.onPick(f); }
}

/** Report on relations.json: counts, invalid entries, conflicts, duplicates, missing notes. */
export class CheckModal extends Modal {
	constructor(app: App, private index: RelationIndex) {
		super(app);
	}
	onOpen() {
		const el = this.contentEl;
		const g = this.index.graph;
		this.setTitle('Relation graph: check relations');
		const conflicts = g.conflicts();
		const dupes = g.duplicates();
		const problems = this.index.store.problems;
		const unresolved = [...g.edges.values()].filter((e) => isUnresolved(e.from) || isUnresolved(e.to));
		el.createEl('p', { text: `${this.index.path}: ${g.edges.size} relations · ${problems.length} invalid entries · ${conflicts.length} conflicts · ${dupes.length} stored twice · ${unresolved.length} pointing to missing notes` });

		const list = (title: string, items: string[]) => {
			if (!items.length) return;
			el.createEl('h5', { text: title });
			const ul = el.createEl('ul', { cls: 'relation-graph-report' });
			for (const t of items.slice(0, 200)) ul.createEl('li', { text: t });
			if (items.length > 200) el.createEl('p', { text: `… and ${items.length - 200} more` });
		};
		const name = (p: string) => (isUnresolved(p) ? p.slice(UNRESOLVED.length) : basename(p));
		const at = (i: number | undefined) => (i === undefined || i < 0 ? '' : ` (edges[${i}])`);
		list('Invalid entries (skipped)', problems.map((p) => `${p.index < 0 ? 'File' : `edges[${p.index}]`}: ${p.message}`));
		list('Conflicts (one-only relation with several notes)', conflicts.map((c) => `${name(c.path)}: ${c.key} = ${c.targets.map(name).join(', ')}`));
		list('Stored more than once', dupes.map((e) => `${name(e.from)} ${e.pair.key} ${name(e.to)}${at(e.declared[1])}`));
		list('Pointing to missing notes', unresolved.map((e) => `${name(e.from)} ${e.pair.key} ${name(e.to)}${at(e.declared[0])}`));

		new Setting(el)
			.addButton((b) => b.setButtonText('Open relations.json').setCta().onClick(() => { this.index.openFile(); this.close(); }))
			.addButton((b) => b.setButtonText('Close').onClick(() => this.close()));
	}
	onClose() { this.contentEl.empty(); }
}
