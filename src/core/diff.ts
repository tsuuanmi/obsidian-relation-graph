import { Lookup, Ontology } from './ontology';
import { RawEdge, isUnresolved } from './types';

export interface SyncOp {
	/** Note to change. */
	path: string;
	action: 'add' | 'remove';
	key: string;
	/** Note the link points to. */
	target: string;
	single: boolean;
}

const sig = (r: RawEdge) => `${r.key}|${r.target}`;

/**
 * What must change in other notes after `path` went from `before` to `after`.
 * Only pairs with `writeInverse` produce operations.
 */
export function diffInverse(
	ontology: Ontology,
	look: Lookup,
	path: string,
	before: RawEdge[],
	after: RawEdge[],
): SyncOp[] {
	const b = new Map(before.map((r) => [sig(r), r]));
	const a = new Map(after.map((r) => [sig(r), r]));
	const removed = [...b.entries()].filter(([k]) => !a.has(k)).map(([, r]) => r);
	const added = [...a.entries()].filter(([k]) => !b.has(k)).map(([, r]) => r);

	const ops: SyncOp[] = [];
	const toOp = (r: RawEdge, action: 'add' | 'remove'): SyncOp | null => {
		if (r.target === path || isUnresolved(r.target)) return null;
		const c = ontology.canonicalize(r, look);
		if (!c || !c.pair.writeInverse) return null;
		const p = c.pair;
		const atFrom = c.from === path;
		if (p.key === p.inverse) {
			return { path: r.target, action, key: p.key, target: path, single: !!p.single };
		}
		return atFrom
			? { path: c.to, action, key: p.inverse, target: path, single: !!p.inverseSingle }
			: { path: c.from, action, key: p.key, target: path, single: !!p.single };
	};
	for (const r of removed) {
		const op = toOp(r, 'remove');
		if (op) ops.push(op);
	}
	for (const r of added) {
		const op = toOp(r, 'add');
		if (op) ops.push(op);
	}
	return ops;
}

/** `[[Some Note#h|Alias]]` -> `Some Note`. Returns null when the value is not a wikilink. */
export function linkpathOf(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const m = value.match(/^\s*\[\[([^\]|#^]+)/);
	return m ? m[1]!.trim() : null;
}

/**
 * Apply ops to one note's frontmatter object (mutates `fm`).
 * `resolve(linkpath)` returns the path a link points to.
 * Returns conflicts that were not applied.
 */
export function applyToFrontmatter(
	fm: Record<string, unknown>,
	ops: SyncOp[],
	resolve: (linkpath: string) => string | null,
	linkFor: (target: string) => string,
): string[] {
	const conflicts: string[] = [];
	const points = (v: unknown, target: string) => {
		const lp = linkpathOf(v);
		return lp !== null && resolve(lp) === target;
	};
	for (const op of ops) {
		const cur = fm[op.key];
		const list: unknown[] = cur == null || cur === '' ? [] : Array.isArray(cur) ? [...(cur as unknown[])] : [cur];
		const has = list.some((v) => points(v, op.target));
		if (op.action === 'add') {
			if (has) continue;
			if (op.single && list.length > 0) {
				conflicts.push(`${op.key} already has ${String(list[0])}`);
				continue;
			}
			list.push(linkFor(op.target));
		} else {
			if (!has) continue;
			const kept = list.filter((v) => !points(v, op.target));
			list.length = 0;
			list.push(...kept);
		}
		if (list.length === 0) delete fm[op.key];
		else if (op.single || (list.length === 1 && !Array.isArray(cur) && cur != null && cur !== '')) fm[op.key] = list[0];
		else fm[op.key] = list;
	}
	return conflicts;
}
