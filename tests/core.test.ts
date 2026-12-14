import { describe, expect, it } from 'vitest';
import { DEFAULT_PAIRS, DEFAULT_RULES } from '../src/core/defaults';
import { RelationGraph } from '../src/core/graph';
import { Ontology } from '../src/core/ontology';
import { parseStore, serializeStore, storeSchema } from '../src/core/store';
import { Gender, RawEdge } from '../src/core/types';

const ont = new Ontology(DEFAULT_PAIRS);
const e = (source: string, key: string, target: string): RawEdge => ({ source, key, target });

function graph(edges: RawEdge[], genders: Record<string, Gender> = {}) {
	const raw = new Map<string, RawEdge[]>();
	for (const r of edges) raw.set(r.source, [...(raw.get(r.source) ?? []), r]);
	return new RelationGraph(ont, raw, new Map(Object.entries(genders)));
}

describe('ontology', () => {
	it('merges both sides of one relation into one edge', () => {
		const g = graph([e('Tan.md', 'employer', 'GeneStory.md'), e('GeneStory.md', 'employees', 'Tan.md')]);
		expect(g.edges.size).toBe(1);
		const edge = [...g.edges.values()][0]!;
		expect(edge.from).toBe('Tan.md');
		expect(edge.declared.length).toBe(2);
		expect(g.duplicates()).toHaveLength(1);
	});

	it('shows each side with its own label', () => {
		const g = graph([e('Tan.md', 'employer', 'GeneStory.md')]);
		expect(g.neighbours('Tan.md')[0]).toMatchObject({ other: 'GeneStory.md', label: 'Employer', backLabel: 'Employee' });
		expect(g.neighbours('GeneStory.md')[0]).toMatchObject({ other: 'Tan.md', key: 'employees', label: 'Employee' });
	});

	it('picks father or mother for children from gender', () => {
		const g = graph([e('Dad.md', 'children', 'Tan.md'), e('Mom.md', 'children', 'Tan.md')], { 'Dad.md': 'male', 'Mom.md': 'female' });
		const keys = g.neighbours('Tan.md').map((v) => v.key).sort();
		expect(keys).toEqual(['father', 'mother']);
	});

	it('trusts the other side when gender is missing', () => {
		const g = graph([e('Tan.md', 'father', 'Dad.md'), e('Dad.md', 'children', 'Tan.md')]);
		expect(g.edges.size).toBe(1);
	});

	it('falls back to parents without gender', () => {
		const g = graph([e('X.md', 'children', 'Y.md')]);
		expect(g.neighbours('Y.md')[0]!.key).toBe('parents');
	});

	it('treats symmetric relations as one edge', () => {
		const g = graph([e('A.md', 'spouse', 'B.md'), e('B.md', 'spouse', 'A.md')]);
		expect(g.edges.size).toBe(1);
	});
});

describe('conflicts', () => {
	it('flags two fathers', () => {
		const g = graph([e('Tan.md', 'father', 'A.md'), e('Tan.md', 'father', 'B.md')]);
		expect(g.conflicts()).toEqual([{ path: 'Tan.md', key: 'father', targets: ['A.md', 'B.md'] }]);
	});
});

describe('inference', () => {
	it('derives grandchild and sister-in-law, skipping direct links', () => {
		const g = graph(
			[
				e('Tan.md', 'father', 'Dad.md'),
				e('Tan.md', 'siblings', 'Quang.md'),
				e('Quang.md', 'father', 'Dad.md'),
				e('Quang.md', 'spouse', 'Nga.md'),
				e('Khang.md', 'father', 'Quang.md'),
			],
			{ 'Dad.md': 'male', 'Quang.md': 'male' },
		);
		const d = g.infer('Tan.md', DEFAULT_RULES).map((v) => `${v.other}:${v.label}`).sort();
		expect(d).toEqual(['Khang.md:Niece/nephew', 'Nga.md:Sibling-in-law']);
	});

	it('derives ecosystem use from owned items', () => {
		const g = graph([e('Tan.md', 'owns', 'Phone.md'), e('Phone.md', 'ecosystem', 'Apple.md')]);
		expect(g.infer('Tan.md', DEFAULT_RULES)).toEqual([expect.objectContaining({ other: 'Apple.md', label: 'Uses ecosystem', via: 'Phone.md' })]);
	});
});

describe('relations.json', () => {
	const isType = (k: string) => ont.isRelationKey(k);
	const text = JSON.stringify({
		$schema: './relations.schema.json',
		version: 1,
		edges: [
			{ from: 'Tran Nhat Tan', type: 'employer', to: 'GeneStory', since: '2024-03' },
			{ from: '[[Dad|Bố]]', type: 'children', to: 'Tran Nhat Tan' },
			{ from: 'A', type: 'boss', to: 'B' },
			{ from: 'A', type: 'spouse' },
			{ from: 'A', type: 'spouse', to: 'B', since: 'last year' },
			{ from: 'A', type: 'spouse', to: 'B', colour: 'red' },
		],
	});

	it('reads valid edges and reports the rest by index', () => {
		const s = parseStore(text, isType);
		expect(s.edges[0]).toEqual({ from: 'Tran Nhat Tan', type: 'employer', to: 'GeneStory', since: '2024-03' });
		expect(s.edges[1]).toMatchObject({ from: 'Dad', to: 'Tran Nhat Tan' });
		expect(s.problems.map((p) => p.index)).toEqual([2, 3, 4, 5]);
		expect(s.problems[0]!.message).toContain('boss');
		expect(s.raw).toHaveLength(6);
		expect(s.writable).toBe(true);
	});

	it('refuses to write a broken file', () => {
		expect(parseStore('{ "edges": [', isType).writable).toBe(false);
		expect(parseStore('', isType).writable).toBe(true);
	});

	it('writes one edge per line, keeping entries it could not read', () => {
		const s = parseStore(text, isType);
		const out = serializeStore(s.raw);
		expect(out.split('\n')[4]).toBe('    { "from": "Tran Nhat Tan", "type": "employer", "to": "GeneStory", "since": "2024-03" },');
		expect(JSON.parse(out)).toEqual(JSON.parse(text));
	});

	it('lists the ontology types in the schema', () => {
		const schema = storeSchema(ont.keys()) as { properties: { edges: { items: { properties: { type: { enum: string[] } } } } } };
		expect(schema.properties.edges.items.properties.type.enum).toContain('employer');
	});
});
