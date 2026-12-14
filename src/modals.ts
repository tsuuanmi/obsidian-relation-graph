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

/** Report on the Relations file: counts, conflicts, duplicates, unknown keys, missing notes. */
export class CheckModal extends Modal {
	constructor(app: App, private index: RelationIndex, private openAt: (line?: number) => void) {
		super(app);
	}
	onOpen() {
		const el = this.contentEl;
		const g = this.index.graph;
		this.setTitle('Relation graph: check relations');
		const conflicts = g.conflicts();
		const dupes = g.duplicates();
		const unknown = this.index.parsed.unknown;
		const unresolved = [...g.edges.values()].filter((e) => isUnresolved(e.from) || isUnresolved(e.to));
		el.createEl('p', { text: `${this.index.path}: ${g.edges.size} relations · ${conflicts.length} conflicts · ${dupes.length} written twice · ${unknown.length} unknown keys · ${unresolved.length} pointing to missing notes` });

		const list = (title: string, items: { text: string; line?: number }[]) => {
			if (!items.length) return;
			el.createEl('h5', { text: title });
			const ul = el.createEl('ul', { cls: 'relation-graph-report' });
			for (const t of items.slice(0, 200)) {
				const li = ul.createEl('li', { text: t.text });
				if (t.line !== undefined) {
					const a = li.createEl('a', { text: ` (line ${t.line + 1})`, cls: 'relation-graph-tool' });
					a.onclick = (ev) => { ev.preventDefault(); this.openAt(t.line); this.close(); };
				}
			}
			if (items.length > 200) el.createEl('p', { text: `… and ${items.length - 200} more` });
		};
		const name = (p: string) => (isUnresolved(p) ? p.slice(UNRESOLVED.length) : basename(p));
		list('Conflicts (one-only relation with several notes)', conflicts.map((c) => ({ text: `${name(c.path)}: ${c.key} = ${c.targets.map(name).join(', ')}` })));
		list('Written more than once', dupes.map((e) => ({ text: `${name(e.from)} ${e.pair.key} ${name(e.to)}`, line: e.declared[1]?.line })));
		list('Unknown keys (add them in settings or fix the line)', unknown.map((u) => ({ text: u.text, line: u.line })));
		list('Pointing to missing notes', unresolved.map((e) => ({ text: `${name(e.from)} ${e.pair.key} ${name(e.to)}`, line: e.declared[0]?.line })));

		new Setting(el)
			.addButton((b) => b.setButtonText('Open Relations file').setCta().onClick(() => { this.openAt(); this.close(); }))
			.addButton((b) => b.setButtonText('Close').onClick(() => this.close()));
	}
	onClose() { this.contentEl.empty(); }
}
