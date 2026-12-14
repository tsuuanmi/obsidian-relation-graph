import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { DEFAULT_PAIRS, DEFAULT_RULES } from '../src/core/defaults';
import { RelationGraph } from '../src/core/graph';
import { Ontology } from '../src/core/ontology';
import type { Gender, RawEdge } from '../src/core/types';

const file = process.env.RG_VAULT_JSON;
it.skipIf(!file || !existsSync(file))('pilot vault data is consistent', () => {
	const data = JSON.parse(readFileSync(file!, 'utf8')) as { edges: [string, string, string][]; gender: Record<string, Gender> };
	const raw = new Map<string, RawEdge[]>();
	for (const [source, key, target] of data.edges) raw.set(source, [...(raw.get(source) ?? []), { source, key, target }]);
	const g = new RelationGraph(new Ontology(DEFAULT_PAIRS), raw, new Map(Object.entries(data.gender)));
	console.log('edges', g.edges.size, 'duplicates', g.duplicates().length, 'conflicts', g.conflicts());
	console.log(g.neighbours('Tran Nhat Tan.md').map((v) => `${v.label} → ${v.other} (${v.backLabel})`));
	console.log(g.neighbours('Apple.md').map((v) => `${v.label} → ${v.other}`));
	console.log(g.infer('Tran Nhat Tan.md', DEFAULT_RULES).map((v) => `${v.label} → ${v.other} via ${v.via}`));
	expect(g.duplicates()).toEqual([]);
	expect(g.conflicts()).toEqual([]);
});
