import { App, Events, Notice, TFile, getLinkpath } from 'obsidian';
import { makeLookup, RelationGraph } from './core/graph';
import { Ontology } from './core/ontology';
import { Fields, formatRelation, insertRelation, LineProblem, parseNoteRelations, removeRelation } from './core/relfile';
import { Edge, Gender, RawEdge, UNRESOLVED } from './core/types';
import type { RelationGraphSettings } from './settings';

export interface NoteProblem extends LineProblem { path: string }

/**
 * Reads the `# Relations` section of every note, keeps the relation graph up
 * to date, and writes added or removed relations into the notes on both ends.
 * Besides that section, only the `gender` property is read (father vs mother).
 */
export class RelationIndex extends Events {
	ontology: Ontology;
	private raw = new Map<string, RawEdge[]>();
	private genders = new Map<string, Gender>();
	/** `${path}:${line}` -> fields of that line. */
	private fields = new Map<string, Fields>();
	private problemsByPath = new Map<string, LineProblem[]>();
	private cached: RelationGraph | null = null;
	private pending = new Set<string>();
	private timer: number | null = null;
	ready = false;

	constructor(private app: App, private settings: () => RelationGraphSettings) {
		super();
		this.ontology = new Ontology(settings().pairs);
	}

	get heading(): string {
		return this.settings().heading || 'Relations';
	}

	get graph(): RelationGraph {
		if (!this.cached) this.cached = new RelationGraph(this.ontology, this.raw, this.genders);
		return this.cached;
	}

	get problems(): NoteProblem[] {
		return [...this.problemsByPath].flatMap(([path, list]) => list.map((p) => ({ ...p, path })));
	}

	reloadOntology() {
		this.ontology = new Ontology(this.settings().pairs);
		void this.rebuild();
	}

	async rebuild() {
		this.raw.clear();
		this.genders.clear();
		this.fields.clear();
		this.problemsByPath.clear();
		const files = this.app.vault.getMarkdownFiles();
		for (const f of files) this.readGender(f);
		await Promise.all(files.filter((f) => this.hasSection(f)).map((f) => this.readNote(f)));
		this.cached = null;
		this.ready = true;
		this.trigger('updated');
	}

	private hasSection(file: TFile): boolean {
		const h = this.heading.toLowerCase();
		return (this.app.metadataCache.getFileCache(file)?.headings ?? []).some((x) => x.level === 1 && x.heading.trim().toLowerCase() === h);
	}

	private readGender(file: TFile): boolean {
		const g: unknown = this.app.metadataCache.getFileCache(file)?.frontmatter?.gender;
		const before = this.genders.get(file.path);
		if (g === 'male' || g === 'female') this.genders.set(file.path, g);
		else this.genders.delete(file.path);
		return before !== this.genders.get(file.path);
	}

	resolve(linktext: string, from: string): string {
		const lp = getLinkpath(linktext);
		const dest = this.app.metadataCache.getFirstLinkpathDest(lp, from);
		return dest ? dest.path : UNRESOLVED + lp;
	}

	private forget(path: string) {
		this.raw.delete(path);
		this.problemsByPath.delete(path);
		for (const k of [...this.fields.keys()]) if (k.startsWith(`${path}:`)) this.fields.delete(k);
	}

	private async readNote(file: TFile) {
		this.forget(file.path);
		const text = await this.app.vault.cachedRead(file);
		const parsed = parseNoteRelations(text, (k) => this.ontology.isRelationKey(k), this.heading);
		if (parsed.problems.length) this.problemsByPath.set(file.path, parsed.problems);
		const list: RawEdge[] = [];
		for (const r of parsed.relations) {
			for (const t of r.targets) list.push({ source: file.path, key: r.key, target: this.resolve(t, file.path), line: r.line });
			if (Object.keys(r.fields).length) this.fields.set(`${file.path}:${r.line}`, r.fields);
		}
		if (list.length) this.raw.set(file.path, list);
	}

	/** Re-read the queued notes soon (several events often arrive together). */
	private schedule(path?: string) {
		if (!this.ready) return;
		if (path) this.pending.add(path);
		if (this.timer) window.clearTimeout(this.timer);
		this.timer = window.setTimeout(() => void this.flush(), 300);
	}

	private async flush() {
		this.timer = null;
		const paths = [...this.pending];
		this.pending.clear();
		for (const p of paths) {
			const f = this.app.vault.getAbstractFileByPath(p);
			if (f instanceof TFile && this.hasSection(f)) await this.readNote(f);
			else this.forget(p);
		}
		this.cached = null;
		this.trigger('updated');
	}

	onChanged(file: TFile) {
		if (!this.ready || file.extension !== 'md') return;
		const genderChanged = this.readGender(file);
		if (this.hasSection(file) || this.raw.has(file.path) || this.problemsByPath.has(file.path)) this.schedule(file.path);
		else if (genderChanged) this.schedule();
	}

	/** A note was created, deleted or renamed: links may resolve differently. Obsidian rewrites the links itself. */
	onFilesChanged(path: string, oldPath?: string) {
		if (!this.ready) return;
		if (oldPath) {
			this.genders.delete(oldPath);
			this.forget(oldPath);
		}
		// Every note's links are re-resolved: a new note can satisfy an unresolved link.
		for (const p of this.raw.keys()) this.pending.add(p);
		this.schedule(path);
	}

	canWrite(path: string): boolean {
		return !this.settings().noWriteFolders.some((p) => path.startsWith(p));
	}

	linkFor(target: string, from: string): string {
		const f = this.app.vault.getAbstractFileByPath(target);
		if (f instanceof TFile) return `[[${this.app.metadataCache.fileToLinktext(f, from, true)}]]`;
		return `[[${target.replace(/^unresolved:/, '').replace(/\.md$/, '')}]]`;
	}

	/** Write `key [[target]]` lines into the Relations section of their notes. Returns notes it could not write. */
	private async writeItems(items: { path: string; key: string; target: string; fields?: Fields }[]): Promise<string[]> {
		const skipped: string[] = [];
		const byPath = new Map<string, typeof items>();
		for (const it of items) byPath.set(it.path, [...(byPath.get(it.path) ?? []), it]);
		for (const [path, list] of byPath) {
			const file = this.app.vault.getAbstractFileByPath(path);
			if (!(file instanceof TFile) || !this.canWrite(path)) {
				skipped.push(path);
				continue;
			}
			await this.app.vault.process(file, (text) => {
				for (const it of list) text = insertRelation(text, formatRelation(it.key, [this.linkFor(it.target, path)], it.fields ?? {}), this.heading);
				return text;
			});
			this.pending.add(path);
		}
		this.schedule();
		if (skipped.length) new Notice(`Relation Graph: not written (read-only folder or missing note): ${skipped.join(', ')}`);
		return skipped;
	}

	/** Add "`target` is `source`'s `key`" to both notes. Returns false when it already exists. */
	async addRelation(source: TFile, key: string, target: TFile, fields: Fields = {}): Promise<boolean> {
		const c = this.ontology.canonicalize({ source: source.path, key, target: target.path }, makeLookup(this.raw, this.genders));
		if (!c || this.graph.edges.has(this.ontology.edgeId(c))) return false;
		// The canonical edge runs from the note that holds pair.key to the one that holds pair.inverse.
		const back = c.from === source.path ? c.pair.inverse : c.pair.key;
		await this.writeItems([
			{ path: source.path, key, target: target.path, fields },
			{ path: target.path, key: back, target: source.path, fields },
		]);
		return true;
	}

	/** Write the missing side of every relation that is listed in one note only. */
	async writeMissing(): Promise<number> {
		const m = this.graph.missing().filter((x) => this.canWrite(x.path));
		await this.writeItems(m.map((x) => ({ path: x.path, key: x.key, target: x.target, fields: this.fieldsOf(x.edge) })));
		return m.length;
	}

	/** Remove every line (or part of a line) that declares `edge`, in both notes. */
	async removeEdge(edge: Edge) {
		const byPath = new Map<string, number[]>();
		for (const d of edge.declared) if (d.line >= 0) byPath.set(d.source, [...(byPath.get(d.source) ?? []), d.line]);
		const ends = new Set([edge.from, edge.to]);
		for (const [path, lines] of byPath) {
			const file = this.app.vault.getAbstractFileByPath(path);
			if (!(file instanceof TFile) || !this.canWrite(path)) continue;
			// Bottom-up so earlier line numbers stay valid when a line is dropped.
			const sorted = [...new Set(lines)].sort((a, b) => b - a);
			await this.app.vault.process(file, (text) => {
				for (const l of sorted) text = removeRelation(text, l, (lt) => ends.has(this.resolve(lt, path)));
				return text;
			});
			this.pending.add(path);
		}
		this.schedule();
		new Notice('Relation removed from both notes.');
	}

	/** Optional fields of an edge, from the first line that has any. */
	fieldsOf(edge: Edge): Fields {
		for (const d of edge.declared) {
			const f = this.fields.get(`${d.source}:${d.line}`);
			if (f) return f;
		}
		return {};
	}

	/** Open a note, optionally at a line. */
	async open(path: string, line?: number) {
		const file = this.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) return;
		const leaf = this.app.workspace.getLeaf(false);
		await leaf.openFile(file, line === undefined ? undefined : { eState: { line } });
	}
}
