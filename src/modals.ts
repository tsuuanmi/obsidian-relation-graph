import { App, FuzzySuggestModal, Modal, Setting, TFile } from 'obsidian';
import type { RelationGraph } from './core/graph';
import type { Ontology } from './core/ontology';
import { basename } from './views/panel';

interface KeyChoice { key: string; label: string; group: string }

/** Step 1: pick the relation type. */
export class KeyModal extends FuzzySuggestModal<KeyChoice> {
	constructor(app: App, private ontology: Ontology, private onPick: (k: string) => void) {
		super(app);
		this.setPlaceholder('Loại quan hệ: note kia là gì của note này?');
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
		this.setPlaceholder(`Chọn note là "${label}"`);
	}
	getItems() { return this.app.vault.getMarkdownFiles().filter((f) => f.path !== this.exclude); }
	getItemText(f: TFile) { return f.path.replace(/\.md$/, ''); }
	onChooseItem(f: TFile) { this.onPick(f); }
}

/** Report of the whole vault, with a button to write missing inverses. */
export class CheckModal extends Modal {
	constructor(app: App, private graph: RelationGraph, private canWrite: (p: string) => boolean, private onSync: () => Promise<void>) {
		super(app);
	}
	onOpen() {
		const el = this.contentEl;
		const g = this.graph;
		this.setTitle('Relation graph: kiểm tra toàn vault');
		const missing = g.missing();
		const writable = missing.filter((m) => this.canWrite(m.path));
		const conflicts = g.conflicts();
		const unresolved = [...g.edges.values()].filter((e) => e.from.startsWith('unresolved:') || e.to.startsWith('unresolved:'));
		el.createEl('p', { text: `${g.edges.size} quan hệ · ${missing.length} thiếu chiều ngược (${writable.length} ghi được) · ${conflicts.length} xung đột · ${unresolved.length} trỏ tới note chưa có` });

		const list = (title: string, items: string[]) => {
			if (!items.length) return;
			el.createEl('h5', { text: title });
			const ul = el.createEl('ul', { cls: 'relation-graph-report' });
			for (const t of items.slice(0, 200)) ul.createEl('li', { text: t });
			if (items.length > 200) el.createEl('p', { text: `… và ${items.length - 200} dòng nữa` });
		};
		list('Sẽ ghi', writable.map((m) => `${basename(m.path)}: ${m.key} → ${basename(m.target)}`));
		list('Thiếu nhưng nằm trong thư mục không ghi', missing.filter((m) => !this.canWrite(m.path)).map((m) => `${m.path}: ${m.key} → ${basename(m.target)}`));
		list('Xung đột (key một giá trị có nhiều link)', conflicts.map((c) => `${basename(c.path)}: ${c.key} = ${c.targets.map(basename).join(', ')}`));
		list('Trỏ tới note chưa có', unresolved.map((e) => `${basename(e.from)} —${e.pair.key}→ ${basename(e.to)}`));

		new Setting(el)
			.addButton((b) => b.setButtonText(`Ghi ${writable.length} chiều ngược`).setCta().setDisabled(!writable.length).onClick(async () => {
				b.setDisabled(true);
				await this.onSync();
				this.close();
			}))
			.addButton((b) => b.setButtonText('Đóng').onClick(() => this.close()));
	}
	onClose() { this.contentEl.empty(); }
}
