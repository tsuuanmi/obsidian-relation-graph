import { App, Events, Notice, TAbstractFile, TFile, getLinkpath, normalizePath } from 'obsidian';
import { GROUP_LABELS } from './core/defaults';
import { makeLookup, RelationGraph } from './core/graph';
import { Ontology } from './core/ontology';
import { Fields, formatRelation, insertRelation, ParseResult, parseRelations, removeRelation } from './core/relfile';
import { Edge, Gender, RawEdge, UNRESOLVED } from './core/types';
import type { RelationGraphSettings } from './settings';

const NEW_FILE = `# Relations

One relation per line: \`- [[Note]] key [[Other note]]\`, read as "Note's key is Other note".
Write each relation once; the Relation Graph plugin shows the inverse on the other note.
Several notes can share one line: \`- [[Dad]] children [[A]], [[B]]\`.
Optional fields at the end: \`(since:: 2024)\`, \`(until:: 2025-06)\`, \`(comment:: any text)\`.
`;

/**
 * Reads the Relations file, keeps the relation graph up to date, and
 * writes new or removed relations back to that file. Notes are never changed;
 * only their `gender` property is read (to tell father from mother).
 */
export class RelationIndex extends Events {
	ontology: Ontology;
	private raw = new Map<string, RawEdge[]>();
	private genders = new Map<string, Gender>();
	private fields = new Map<number, Fields>();
	private cached: RelationGraph | null = null;
	private timer: number | null = null;
	parsed: ParseResult = { relations: [], problems: [] };
	ready = false;

	constructor(private app: App, private settings: () => RelationGraphSettings) {
		super();
		this.ontology = new Ontology(settings().pairs);
	}

	get path(): string {
		const p = normalizePath(this.settings().relationsFile || 'Resources/Relations.md');
		return p.endsWith('.md') ? p : `${p}.md`;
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

	resolve(linktext: string): string {
		const lp = getLinkpath(linktext);
		const dest = this.app.metadataCache.getFirstLinkpathDest(lp, this.path);
		return dest ? dest.path : UNRESOLVED + lp;
	}

	private async readRelations() {
		const file = this.file;
		const text = file ? await this.app.vault.cachedRead(file) : '';
		this.parsed = parseRelations(text, (k) => this.ontology.isRelationKey(k));
		this.raw.clear();
		this.fields.clear();
		for (const r of this.parsed.relations) {
			const source = this.resolve(r.source);
			const list = this.raw.get(source) ?? [];
			for (const t of r.targets) list.push({ source, key: r.key, target: this.resolve(t), line: r.line });
			this.raw.set(source, list);
			if (Object.keys(r.fields).length) this.fields.set(r.line, r.fields);
		}
		this.cached = null;
		this.trigger('updated');
	}

	/** Re-read the Relations file soon (several events often arrive together). */
	private schedule() {
		if (!this.ready) return;
		if (this.timer) window.clearTimeout(this.timer);
		this.timer = window.setTimeout(() => {
			this.timer = null;
			void this.readRelations();
		}, 300);
	}

	onChanged(file: TFile) {
		if (!this.ready || file.extension !== 'md') return;
		if (file.path === this.path) this.schedule();
		else if (this.readGender(file)) {
			this.cached = null;
			this.trigger('updated');
		}
	}

	/** A note was created, deleted or renamed: links in the Relations file may resolve differently. Obsidian rewrites the links itself. */
	onFilesChanged(file: TAbstractFile, oldPath?: string) {
		if (!this.ready) return;
		if (oldPath) this.genders.delete(oldPath);
		this.genders.delete(file.path);
		if (file instanceof TFile && file.extension === 'md' && this.app.vault.getAbstractFileByPath(file.path)) this.readGender(file);
		this.schedule();
	}

	linkFor(target: string): string {
		const f = this.app.vault.getAbstractFileByPath(target);
		if (f instanceof TFile) return `[[${this.app.metadataCache.fileToLinktext(f, this.path, true)}]]`;
		return `[[${target.replace(/^unresolved:/, '').replace(/\.md$/, '')}]]`;
	}

	private async ensureFile(): Promise<TFile> {
		const existing = this.file;
		if (existing) return existing;
		const dir = this.path.includes('/') ? this.path.slice(0, this.path.lastIndexOf('/')) : '';
		if (dir && !this.app.vault.getAbstractFileByPath(dir)) await this.app.vault.createFolder(dir);
		return this.app.vault.create(this.path, NEW_FILE);
	}

	/** Add "`target` is `source`'s `key`" to the Relations file. Returns false when it already exists. */
	async addRelation(source: TFile, key: string, target: TFile, fields: Fields = {}): Promise<boolean> {
		const c = this.ontology.canonicalize({ source: source.path, key, target: target.path }, makeLookup(this.raw, this.genders));
		if (c && this.graph.edges.has(this.ontology.edgeId(c))) return false;
		const group = this.ontology.pairOfKey(key)?.group ?? 'knowledge';
		const heading = GROUP_LABELS[group] ?? 'Other';
		const item = formatRelation(this.linkFor(source.path), key, [this.linkFor(target.path)], fields);
		const file = await this.ensureFile();
		await this.app.vault.process(file, (text) => insertRelation(text, heading, item));
		return true;
	}

	/** Remove every line (or part of a line) that declares `edge`. */
	async removeEdge(edge: Edge) {
		const file = this.file;
		if (!file) return;
		// Bottom-up so earlier line numbers stay valid when a line is dropped.
		const lines = [...new Set(edge.declared)].filter((l) => l >= 0).sort((a, b) => b - a);
		const ends = new Set([edge.from, edge.to]);
		await this.app.vault.process(file, (text) => {
			for (const l of lines) text = removeRelation(text, l, (lt) => ends.has(this.resolve(lt)));
			return text;
		});
		new Notice('Relation removed from the Relations file.');
	}

	/** Optional fields of an edge, from the first line that declares it. */
	fieldsOf(edge: Edge): Fields {
		const l = edge.declared[0];
		return (l === undefined ? undefined : this.fields.get(l)) ?? {};
	}

	/** Open the Relations file, optionally at a line. */
	async open(line?: number) {
		const file = await this.ensureFile();
		const leaf = this.app.workspace.getLeaf(false);
		await leaf.openFile(file, line === undefined ? undefined : { eState: { line } });
	}
}
