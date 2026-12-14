import type { Gender, RawEdge, RelationPair } from './types';

export interface Canonical {
	pair: RelationPair;
	from: string;
	to: string;
}

export interface Lookup {
	gender(path: string): Gender | undefined;
	/** Does `path` declare `key` pointing at `target`? */
	declares(path: string, key: string, target: string): boolean;
}

export class Ontology {
	readonly pairs: RelationPair[];
	private forward = new Map<string, RelationPair>();
	private backward = new Map<string, RelationPair[]>();

	constructor(pairs: RelationPair[]) {
		this.pairs = pairs;
		for (const p of pairs) {
			if (!this.forward.has(p.key)) this.forward.set(p.key, p);
			if (p.inverse !== p.key) {
				const list = this.backward.get(p.inverse) ?? [];
				list.push(p);
				this.backward.set(p.inverse, list);
			}
		}
	}

	isRelationKey(key: string): boolean {
		return this.forward.has(key) || this.backward.has(key);
	}

	keys(): string[] {
		return [...new Set([...this.forward.keys(), ...this.backward.keys()])];
	}

	/** Label of `key` as seen from the note that holds it (what the target is to it). */
	labelOf(key: string): string {
		const f = this.forward.get(key);
		if (f) return f.label;
		const b = this.backward.get(key)?.[0];
		return b ? b.inverseLabel : key;
	}

	pairOfKey(key: string): RelationPair | undefined {
		return this.forward.get(key) ?? this.backward.get(key)?.[0];
	}

	isSingle(key: string): boolean {
		const f = this.forward.get(key);
		if (f) return !!f.single;
		const b = this.backward.get(key);
		return !!b && b.every((p) => p.inverseSingle);
	}

	/** Turn a written link into the edge it declares, oriented from `pair.key` to `pair.inverse`. */
	canonicalize(raw: RawEdge, look: Lookup): Canonical | null {
		const f = this.forward.get(raw.key);
		if (f) {
			if (f.inverse === f.key && raw.target < raw.source) {
				return { pair: f, from: raw.target, to: raw.source };
			}
			return { pair: f, from: raw.source, to: raw.target };
		}
		const cands = this.backward.get(raw.key);
		if (!cands || cands.length === 0) return null;
		const pair = this.pickInverse(cands, raw, look);
		return { pair, from: raw.target, to: raw.source };
	}

	/** `raw.source` wrote the inverse key; pick which forward pair it belongs to. */
	private pickInverse(cands: RelationPair[], raw: RawEdge, look: Lookup): RelationPair {
		if (cands.length === 1) return cands[0]!;
		// The other side already says which one it is.
		const declared = cands.find((p) => look.declares(raw.target, p.key, raw.source));
		if (declared) return declared;
		const g = look.gender(raw.source);
		if (g) {
			const byGender = cands.find((p) => p.gender === g);
			if (byGender) return byGender;
		}
		return cands.find((p) => !p.gender) ?? cands[0]!;
	}

	edgeId(c: Canonical): string {
		return `${c.pair.key}|${c.from}|${c.to}`;
	}
}
