import { App, Events, Notice, TAbstractFile, TFile, getLinkpath, normalizePath } from 'obsidian';
import { makeLookup, RelationGraph } from './core/graph';
import { Ontology } from './core/ontology';
import { emptyStore, ParsedStore, parseStore, serializeStore, storeSchema, StoredEdge } from './core/store';
import { Edge, Gender, RawEdge, UNRESOLVED } from './core/types';
import type { RelationGraphSettings } from './settings';

/**
 * Reads relations.json, keeps the relation graph up to date, and writes
 * added, removed and renamed relations back to it. Notes are never changed;
 * only their `gender` property is read (to tell father from mother).
 */
export class RelationIndex extends Events {
	ontology: Ontology;
	private raw = new Map<string, RawEdge[]>();
	private genders = new Map<string, Gender>();
	private cached: RelationGraph | null = null;
	private timer: number | null = null;
	/** Resolved paths of each stored edge, by index, from the last read. */
	private resolved: { from: string; to: string }[] = [];
	store: ParsedStore = emptyStore();
	ready = false;

	constructor(private app: App, private settings: () => RelationGraphSettings) {
		super();
		this.ontology = new Ontology(settings().pairs);
	}

	get path(): string {
		const p = normalizePath(this.settings().relationsFile || 'Resources/relations.json');
		return p.endsWith('.json') ? p : `${p}.json`;
	}

	get schemaPath(): string {
		return this.path.replace(/[^/]*$/, 'relations.schema.json');
	}

	get file(): TFile | null {
		const f = this.app.vault.getAbstractFileByPath(this.path);
		return f instanceof TFile ? f : null;
	}

	get graph(): RelationGraph {
		if (!this.cached) this.cached = new RelationGraph(this.ontology, this.raw, this.genders);
		return this.cached;
	}

	reloadOntology() {
		this.ontology = new Ontology(this.settings().pairs);
		void this.rebuild();
	}

	async rebuild() {
		this.genders.clear();
		for (const f of this.app.vault.getMarkdownFiles()) this.readGender(f);
		await this.readRelations();
		this.ready = true;
	}

	private readGender(file: TFile): boolean {
		const g: unknown = this.app.metadataCache.getFileCache(file)?.frontmatter?.gender;
		const before = this.genders.get(file.path);
		if (g === 'male' || g === 'female') this.genders.set(file.path, g);
		else this.genders.delete(file.path);
		return before !== this.genders.get(file.path);
	}

	private resolve(linktext: string): string {
		const lp = getLinkpath(linktext);
		const dest = this.app.metadataCache.getFirstLinkpathDest(lp, '');
		return dest ? dest.path : UNRESOLVED + lp;
	}

	private async readRelations() {
		const file = this.file;
		const text = file ? await this.app.vault.cachedRead(file) : '';
		this.store = parseStore(text, (t) => this.ontology.isRelationKey(t));
		this.raw.clear();
		this.resolved = [];
		this.store.edges.forEach((e, index) => {
			if (!e) return;
			const from = this.resolve(e.from);
			const to = this.resolve(e.to);
			this.resolved[index] = { from, to };
			const list = this.raw.get(from) ?? [];
			list.push({ source: from, key: e.type, target: to, index });
			this.raw.set(from, list);
		});
		this.cached = null;
		this.trigger('updated');
	}

	/** Re-read soon (several events often arrive together). */
	private schedule() {
		if (!this.ready) return;
		if (this.timer) window.clearTimeout(this.timer);
		this.timer = window.setTimeout(() => {
			this.timer = null;
			void this.readRelations();
		}, 300);
	}

	onModified(file: TAbstractFile) {
		if (this.ready && file.path === this.path) this.schedule();
	}

	onChanged(file: TFile) {
		if (!this.ready || file.extension !== 'md') return;
		if (this.readGender(file)) {
			this.cached = null;
			this.trigger('updated');
		}
	}

	onCreatedOrDeleted(file: TAbstractFile) {
		if (!this.ready) return;
		if (!(file instanceof TFile) || file.extension !== 'md') { if (file.path === this.path) this.schedule(); return; }
		this.genders.delete(file.path);
		if (this.app.vault.getAbstractFileByPath(file.path)) this.readGender(file);
		this.schedule();
	}

	/** Keep relations.json pointing at a renamed or moved note. */
	async onRenamed(file: TAbstractFile, oldPath: string) {
		if (!this.ready) return;
		if (file.path === this.path || oldPath === this.path) { this.schedule(); return; }
		if (!(file instanceof TFile) || file.extension !== 'md') return;
		this.genders.delete(oldPath);
		this.readGender(file);
		const hits = this.resolved.flatMap((r, i) => (r && (r.from === oldPath || r.to === oldPath) ? [i] : []));
		if (!hits.length || !this.store.writable) { this.schedule(); return; }
		const link = this.linkFor(file.path);
		await this.write((items) => {
			for (const i of hits) {
				const e = items[i] as Record<string, unknown> | undefined;
				if (!e) continue;
				if (this.resolved[i]!.from === oldPath) e.from = link;
				if (this.resolved[i]!.to === oldPath) e.to = link;
			}
			return items;
		});
	}

	/** Shortest link text that still points at `path`. */
	linkFor(path: string): string {
		const f = this.app.vault.getAbstractFileByPath(path);
		if (f instanceof TFile) return this.app.metadataCache.fileToLinktext(f, '', true);
		return path.replace(/^unresolved:/, '').replace(/\.md$/, '');
	}

	/** Read the file fresh, let `fn` change the edges array, write it back with the schema next to it. */
	private async write(fn: (items: unknown[]) => unknown[]): Promise<boolean> {
		let file = this.file;
		if (!file) {
			const dir = this.path.includes('/') ? this.path.slice(0, this.path.lastIndexOf('/')) : '';
			if (dir && !this.app.vault.getAbstractFileByPath(dir)) await this.app.vault.createFolder(dir);
			file = await this.app.vault.create(this.path, serializeStore([]));
		}
		let ok = true;
		await this.app.vault.process(file, (text) => {
			const cur = parseStore(text, (t) => this.ontology.isRelationKey(t));
			if (!cur.writable) {
				ok = false;
				return text;
			}
			return serializeStore(fn([...cur.raw]), cur.extra, `./${this.schemaPath.split('/').pop()}`);
		});
		if (!ok) {
			new Notice('Relation Graph: relations.json is not valid JSON, so nothing was written. Fix it or see "Check relations".');
			return false;
		}
		await this.writeSchema();
		await this.readRelations();
		return true;
	}

	/** relations.schema.json, so editors can validate and complete relations.json. */
	async writeSchema() {
		const text = JSON.stringify(storeSchema(this.ontology.keys()), null, 2) + '\n';
		const f = this.app.vault.getAbstractFileByPath(this.schemaPath);
		if (f instanceof TFile) {
			if ((await this.app.vault.read(f)) !== text) await this.app.vault.modify(f, text);
		} else if (this.file) {
			await this.app.vault.create(this.schemaPath, text);
		}
	}

	/** Add "`target` is `source`'s `key`". Returns false when it already exists. */
	async addRelation(source: TFile, key: string, target: TFile, extra: Partial<StoredEdge> = {}): Promise<boolean> {
		const c = this.ontology.canonicalize({ source: source.path, key, target: target.path }, makeLookup(this.raw, this.genders));
		if (c && this.graph.edges.has(this.ontology.edgeId(c))) return false;
		const edge: StoredEdge = { from: this.linkFor(source.path), type: key, to: this.linkFor(target.path), ...extra };
		return this.write((items) => [...items, edge]);
	}

	/** Remove every entry that declares `edge`. */
	async removeEdge(edge: Edge) {
		const drop = new Set(edge.declared.filter((i) => i >= 0));
		if (await this.write((items) => items.filter((_, i) => !drop.has(i)))) new Notice('Relation removed.');
	}

	/** Stored fields of an edge (comment, since, until), from its first entry. */
	entry(edge: Edge): StoredEdge | undefined {
		const i = edge.declared[0];
		return i === undefined ? undefined : this.store.edges[i];
	}

	/** Open relations.json in the system's default app (Obsidian does not edit JSON). */
	openFile() {
		const file = this.file;
		if (!file) {
			new Notice('Relation Graph: no relations.json yet. Add a relation first.');
			return;
		}
		const app = this.app as unknown as { openWithDefaultApp?: (p: string) => void };
		if (app.openWithDefaultApp) app.openWithDefaultApp(file.path);
		else new Notice(`Relation Graph: open ${file.path} in a text editor.`);
	}
}
