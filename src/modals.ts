import { App, FuzzySuggestModal, Modal, Notice, Setting, TFile } from 'obsidian';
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

/** Report on every note's Relations section: counts, unreadable lines, missing sides, conflicts, duplicates, missing notes. */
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
		const problems = this.index.problems;
		const missing = g.missing();
		const unresolved = [...g.edges.values()].filter((e) => isUnresolved(e.from) || isUnresolved(e.to));
		el.createEl('p', { text: `${g.edges.size} relations · ${problems.length} line problems · ${missing.length} missing sides · ${conflicts.length} conflicts · ${dupes.length} written twice · ${unresolved.length} pointing to missing notes` });

		const list = (title: string, items: { text: string; path?: string; line?: number }[]) => {
			if (!items.length) return;
			el.createEl('h5', { text: title });
			const ul = el.createEl('ul', { cls: 'relation-graph-report' });
			for (const t of items.slice(0, 200)) {
				const li = ul.createEl('li', { text: t.text });
				if (t.path && t.line !== undefined && t.line >= 0) {
					const a = li.createEl('a', { text: ` (${basename(t.path)}, line ${t.line + 1})`, cls: 'relation-graph-tool' });
					a.onclick = (ev) => { ev.preventDefault(); void this.index.open(t.path!, t.line); this.close(); };
				}
			}
			if (items.length > 200) el.createEl('p', { text: `… and ${items.length - 200} more` });
		};
		const name = (p: string) => (isUnresolved(p) ? p.slice(UNRESOLVED.length) : basename(p));
		list('Line problems', problems.map((p) => ({ text: `${p.message}: ${p.text}`, path: p.path, line: p.line })));
		list('Listed in one note only (the other side is missing)', missing.map((m) => ({ text: `${name(m.path)} needs: ${m.key} [[${name(m.target)}]]${this.index.canWrite(m.path) ? '' : ' (read-only folder)'}`, path: m.edge.declared[0]?.source, line: m.edge.declared[0]?.line })));
		list('Conflicts (one-only relation with several notes)', conflicts.map((c) => ({ text: `${name(c.path)}: ${c.key} = ${c.targets.map(name).join(', ')}` })));
		list('Written more than once', dupes.map((e) => ({ text: `${name(e.from)} ${e.pair.key} ${name(e.to)}`, path: e.declared[e.declared.length - 1]?.source, line: e.declared[e.declared.length - 1]?.line })));
		list('Pointing to missing notes', unresolved.map((e) => ({ text: `${name(e.from)} ${e.pair.key} ${name(e.to)}`, path: e.declared[0]?.source, line: e.declared[0]?.line })));

		new Setting(el)
			.addButton((b) => b.setButtonText(`Write ${missing.filter((m) => this.index.canWrite(m.path)).length} missing sides`).setCta().setDisabled(!missing.length).onClick(async () => {
				b.setDisabled(true);
				const n = await this.index.writeMissing();
				new Notice(`Relation Graph: wrote ${n} lines.`);
				this.close();
			}))
			.addButton((b) => b.setButtonText('Close').onClick(() => this.close()));
	}
	onClose() { this.contentEl.empty(); }
}
