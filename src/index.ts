import { App, Events, Notice, TFile, getLinkpath } from 'obsidian';
import { applyToFrontmatter, diffInverse, SyncOp } from './core/diff';
import { makeLookup, RelationGraph } from './core/graph';
import { Ontology } from './core/ontology';
import { Gender, RawEdge, UNRESOLVED } from './core/types';
import type { RelationGraphSettings } from './settings';

/**
 * Reads typed relation keys from every note's frontmatter, keeps the
 * vault graph up to date, and writes missing inverse keys.
 */
export class RelationIndex extends Events {
	ontology: Ontology;
	private raw = new Map<string, RawEdge[]>();
	private genders = new Map<string, Gender>();
	/** What each note declared the last time we synced it. */
	private synced = new Map<string, RawEdge[]>();
	private timers = new Map<string, number>();
	private cached: RelationGraph | null = null;
	ready = false;

	constructor(private app: App, private settings: () => RelationGraphSettings) {
		super();
		this.ontology = new Ontology(settings().pairs);
	}

	get graph(): RelationGraph {
		if (!this.cached) this.cached = new RelationGraph(this.ontology, this.raw, this.genders);
		return this.cached;
	}

	reloadOntology() {
		this.ontology = new Ontology(this.settings().pairs);
		this.rebuild();
	}

	rebuild() {
		this.raw.clear();
		this.genders.clear();
		for (const f of this.app.vault.getMarkdownFiles()) this.read(f);
		this.synced = new Map(this.raw);
		this.cached = null;
		this.ready = true;
		this.trigger('updated');
	}

	private read(file: TFile): RawEdge[] {
		const cache = this.app.metadataCache.getFileCache(file);
		const g: unknown = cache?.frontmatter?.gender;
		if (g === 'male' || g === 'female') this.genders.set(file.path, g);
		else this.genders.delete(file.path);
		const edges: RawEdge[] = [];
		for (const l of cache?.frontmatterLinks ?? []) {
			const key = l.key.split('.')[0]!;
			if (!this.ontology.isRelationKey(key)) continue;
			const lp = getLinkpath(l.link);
			const dest = this.app.metadataCache.getFirstLinkpathDest(lp, file.path);
			edges.push({ source: file.path, key, target: dest ? dest.path : UNRESOLVED + lp });
		}
		if (edges.length) this.raw.set(file.path, edges);
		else this.raw.delete(file.path);
		return edges;
	}

	onChanged(file: TFile) {
		if (!this.ready || file.extension !== 'md') return;
		this.read(file);
		this.cached = null;
		this.trigger('updated');
		if (!this.settings().autoSync) {
			this.synced.set(file.path, this.raw.get(file.path) ?? []);
			return;
		}
		const old = this.timers.get(file.path);
		if (old) window.clearTimeout(old);
		this.timers.set(file.path, window.setTimeout(() => {
			this.timers.delete(file.path);
			void this.syncFile(file.path);
		}, 1000));
	}

	onDeleted(path: string) {
		this.raw.delete(path);
		this.synced.delete(path);
		this.genders.delete(path);
		this.cached = null;
		this.trigger('updated');
	}

	onRenamed(file: TFile, oldPath: string) {
		// Obsidian rewrites links in other notes and fires `changed` for them.
		this.onDeleted(oldPath);
		this.read(file);
		this.synced.set(file.path, this.raw.get(file.path) ?? []);
		this.cached = null;
		this.trigger('updated');
	}

	private async syncFile(path: string) {
		const before = this.synced.get(path) ?? [];
		const after = this.raw.get(path) ?? [];
		this.synced.set(path, after);
		const ops = diffInverse(this.ontology, makeLookup(this.raw, this.genders), path, before, after);
		if (ops.length) await this.apply(ops);
	}

	canWrite(path: string): boolean {
		return !this.settings().noWriteFolders.some((p) => path.startsWith(p));
	}

	/** Apply sync operations, grouped per note. Returns how many notes changed and the conflicts. */
	async apply(ops: SyncOp[]): Promise<{ changed: number; skipped: string[]; conflicts: string[] }> {
		const byPath = new Map<string, SyncOp[]>();
		const skipped: string[] = [];
		for (const op of ops) {
			if (!this.canWrite(op.path)) {
				skipped.push(`${op.path}: ${op.key} → ${op.target}`);
				continue;
			}
			byPath.set(op.path, [...(byPath.get(op.path) ?? []), op]);
		}
		const conflicts: string[] = [];
		let changed = 0;
		for (const [path, list] of byPath) {
			const file = this.app.vault.getAbstractFileByPath(path);
			if (!(file instanceof TFile)) continue;
			await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => {
				const c = applyToFrontmatter(
					fm,
					list,
					(lp) => this.app.metadataCache.getFirstLinkpathDest(lp, path)?.path ?? null,
					(target) => this.linkFor(target, path),
				);
				conflicts.push(...c.map((x) => `${path}: ${x}`));
			});
			changed++;
		}
		if (conflicts.length) new Notice(`Relation Graph: ${conflicts.length} xung đột, không ghi đè. Xem lệnh "Kiểm tra toàn vault".`);
		return { changed, skipped, conflicts };
	}

	linkFor(target: string, from: string): string {
		const f = this.app.vault.getAbstractFileByPath(target);
		if (f instanceof TFile) return `[[${this.app.metadataCache.fileToLinktext(f, from, true)}]]`;
		return `[[${target.replace(/\.md$/, '')}]]`;
	}

	/** Add a relation from the UI: writes the key in `source`, and the inverse right away when allowed. */
	async addRelation(source: TFile, key: string, target: TFile) {
		const single = this.ontology.isSingle(key);
		const op: SyncOp = { path: source.path, action: 'add', key, target: target.path, single };
		const writable = this.canWrite(source.path);
		if (writable) await this.apply([op]);
		const look = makeLookup(this.raw, this.genders);
		const inverse = diffInverse(this.ontology, look, source.path, [], [{ source: source.path, key, target: target.path }]);
		if (inverse.length) await this.apply(inverse);
		if (!writable) new Notice(`Relation Graph: ${source.path} nằm trong thư mục không ghi, chỉ ghi được chiều ngược.`);
	}

	/** Write every missing inverse in the vault. */
	async syncAll() {
		const ops: SyncOp[] = this.graph.missing().map((m) => ({
			path: m.path,
			action: 'add',
			key: m.key,
			target: m.target,
			single: this.ontology.isSingle(m.key),
		}));
		return this.apply(ops);
	}
}
