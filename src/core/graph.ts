import { Lookup, Ontology } from './ontology';
import { Edge, Gender, InferenceRule, RawEdge, ViewEdge, isUnresolved } from './types';

/** All typed edges of the vault, built from the Relations file. Raw edges are grouped by source note. */
export class RelationGraph {
	readonly edges = new Map<string, Edge>();
	readonly adj = new Map<string, ViewEdge[]>();

	constructor(
		readonly ontology: Ontology,
		readonly raw: Map<string, RawEdge[]>,
		readonly genders: Map<string, Gender>,
	) {
		const look = makeLookup(raw, genders);
		for (const list of raw.values()) {
			for (const r of list) {
				if (r.target === r.source) continue;
				const c = ontology.canonicalize(r, look);
				if (!c) continue;
				const id = ontology.edgeId(c);
				let e = this.edges.get(id);
				if (!e) {
					e = { id, pair: c.pair, from: c.from, to: c.to, declared: [] };
					this.edges.set(id, e);
				}
				e.declared.push({ line: r.line ?? -1, source: r.source });
			}
		}
		for (const e of this.edges.values()) {
			const p = e.pair;
			this.push(e.from, {
				edgeId: e.id, other: e.to, key: p.key, label: p.label, backLabel: p.inverseLabel, group: p.group,
			});
			this.push(e.to, {
				edgeId: e.id, other: e.from, key: p.inverse, label: p.inverseLabel, backLabel: p.label, group: p.group,
			});
		}
	}

	private push(path: string, v: ViewEdge) {
		const l = this.adj.get(path) ?? [];
		l.push(v);
		this.adj.set(path, l);
	}

	neighbours(path: string): ViewEdge[] {
		return this.adj.get(path) ?? [];
	}

	/** Two-step relations of `center` from the rules, skipping notes already linked directly. */
	infer(center: string, rules: InferenceRule[]): ViewEdge[] {
		const direct = new Set(this.neighbours(center).map((v) => v.other));
		const out = new Map<string, ViewEdge>();
		for (const a of this.neighbours(center)) {
			if (isUnresolved(a.other)) continue;
			for (const b of this.neighbours(a.other)) {
				const z = b.other;
				if (z === center || direct.has(z)) continue;
				for (const rule of rules) {
					if (rule.path[0] !== a.key || rule.path[1] !== b.key) continue;
					const k = `${z}|${rule.label}`;
					if (out.has(k)) continue;
					out.set(k, {
						edgeId: `derived|${center}|${k}`,
						other: z,
						key: `${a.key}.${b.key}`,
						label: rule.label,
						backLabel: '',
						group: rule.group ?? a.group,
						derived: true,
						via: a.other,
					});
				}
			}
		}
		return [...out.values()];
	}

	/** Edges written more than once in the same note's section. */
	duplicates(): Edge[] {
		return [...this.edges.values()].filter((e) => new Set(e.declared.map((d) => d.source)).size < e.declared.length);
	}

	/** Sides that do not list an edge yet: `path`'s section should get `key [[target]]`. */
	missing(): { edge: Edge; path: string; key: string; target: string }[] {
		const res: { edge: Edge; path: string; key: string; target: string }[] = [];
		for (const e of this.edges.values()) {
			if (isUnresolved(e.from) || isUnresolved(e.to)) continue;
			const sources = new Set(e.declared.map((d) => d.source));
			if (!sources.has(e.from)) res.push({ edge: e, path: e.from, key: e.pair.key, target: e.to });
			if (!sources.has(e.to)) res.push({ edge: e, path: e.to, key: e.pair.inverse, target: e.from });
		}
		return res;
	}

	/** Single-valued keys that hold more than one link. */
	conflicts(): { path: string; key: string; targets: string[] }[] {
		const res: { path: string; key: string; targets: string[] }[] = [];
		for (const [path, views] of this.adj) {
			const byKey = new Map<string, string[]>();
			for (const v of views) {
				if (!this.ontology.isSingle(v.key)) continue;
				const l = byKey.get(v.key) ?? [];
				l.push(v.other);
				byKey.set(v.key, l);
			}
			for (const [key, targets] of byKey) {
				if (targets.length > 1) res.push({ path, key, targets });
			}
		}
		return res;
	}
}

export function makeLookup(raw: Map<string, RawEdge[]>, genders: Map<string, Gender>): Lookup {
	return {
		gender: (p) => genders.get(p),
		declares: (path, key, target) => (raw.get(path) ?? []).some((r) => r.key === key && r.target === target),
	};
}
