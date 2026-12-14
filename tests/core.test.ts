import { describe, expect, it } from 'vitest';
import { DEFAULT_PAIRS, DEFAULT_RULES } from '../src/core/defaults';
import { applyToFrontmatter, diffInverse, linkpathOf } from '../src/core/diff';
import { makeLookup, RelationGraph } from '../src/core/graph';
import { Ontology } from '../src/core/ontology';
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
		expect(edge.declaredBy.size).toBe(2);
	});

	it('shows each side with its own label', () => {
		const g = graph([e('Tan.md', 'employer', 'GeneStory.md')]);
		expect(g.neighbours('Tan.md')[0]).toMatchObject({ other: 'GeneStory.md', label: 'Nơi làm việc', backLabel: 'Nhân viên' });
		expect(g.neighbours('GeneStory.md')[0]).toMatchObject({ other: 'Tan.md', key: 'employees', label: 'Nhân viên' });
	});

	it('picks father or mother for children from gender', () => {
		const g = graph([e('Dad.md', 'children', 'Tan.md'), e('Mom.md', 'children', 'Tan.md')], { 'Dad.md': 'male', 'Mom.md': 'female' });
		const keys = g.neighbours('Tan.md').map((v) => v.key).sort();
		expect(keys).toEqual(['father', 'mother']);
	});

	it('trusts the other side when gender is missing', () => {
		const g = graph([e('Tan.md', 'father', 'Dad.md'), e('Dad.md', 'children', 'Tan.md')]);
		expect(g.edges.size).toBe(1);
		expect(g.missing()).toEqual([]);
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

describe('missing inverses and conflicts', () => {
	it('lists the side that must be written', () => {
		const g = graph([e('Tan.md', 'employer', 'GeneStory.md'), e('Phone.md', 'ecosystem', 'Apple.md')]);
		expect(g.missing()).toEqual([expect.objectContaining({ path: 'GeneStory.md', key: 'employees', target: 'Tan.md' })]);
	});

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
		expect(d).toEqual(['Khang.md:Cháu', 'Nga.md:Anh/chị/em dâu, rể']);
	});

	it('derives ecosystem use from owned items', () => {
		const g = graph([e('Tan.md', 'owns', 'Phone.md'), e('Phone.md', 'ecosystem', 'Apple.md')]);
		expect(g.infer('Tan.md', DEFAULT_RULES)).toEqual([expect.objectContaining({ other: 'Apple.md', label: 'Dùng hệ sinh thái', via: 'Phone.md' })]);
	});
});

describe('diff', () => {
	const look = (edges: RawEdge[], genders: Record<string, Gender> = {}) => {
		const raw = new Map<string, RawEdge[]>();
		for (const r of edges) raw.set(r.source, [...(raw.get(r.source) ?? []), r]);
		return makeLookup(raw, new Map(Object.entries(genders)));
	};

	it('adds the inverse in the other note', () => {
		const after = [e('Tan.md', 'employer', 'GeneStory.md')];
		expect(diffInverse(ont, look(after), 'Tan.md', [], after)).toEqual([
			{ path: 'GeneStory.md', action: 'add', key: 'employees', target: 'Tan.md', single: false },
		]);
	});

	it('writes father into the child when a male note adds children', () => {
		const after = [e('Dad.md', 'children', 'Tan.md')];
		expect(diffInverse(ont, look(after, { 'Dad.md': 'male' }), 'Dad.md', [], after)).toEqual([
			{ path: 'Tan.md', action: 'add', key: 'father', target: 'Dad.md', single: true },
		]);
	});

	it('removes the inverse when a link is removed', () => {
		const before = [e('A.md', 'spouse', 'B.md')];
		expect(diffInverse(ont, look([]), 'A.md', before, [])).toEqual([
			{ path: 'B.md', action: 'remove', key: 'spouse', target: 'A.md', single: true },
		]);
	});

	it('does nothing for computed-only pairs and unresolved links', () => {
		const after = [e('Phone.md', 'ecosystem', 'Apple.md'), e('Tan.md', 'friends', 'unresolved:Ghost')];
		expect(diffInverse(ont, look(after), 'Phone.md', [], after)).toEqual([]);
	});
});

describe('frontmatter edits', () => {
	const resolve = (lp: string) => `${lp}.md`;
	const link = (p: string) => `[[${p.replace(/\.md$/, '')}]]`;

	it('parses wikilinks', () => {
		expect(linkpathOf('[[Dad|Trần Văn Long]]')).toBe('Dad');
		expect(linkpathOf('[[Note#Head]]')).toBe('Note');
		expect(linkpathOf('plain')).toBeNull();
	});

	it('appends to lists without duplicates', () => {
		const fm: Record<string, unknown> = { children: ['[[Quang|Trần Minh Quang]]'] };
		applyToFrontmatter(fm, [{ path: 'Dad.md', action: 'add', key: 'children', target: 'Tan.md', single: false }], resolve, link);
		applyToFrontmatter(fm, [{ path: 'Dad.md', action: 'add', key: 'children', target: 'Tan.md', single: false }], resolve, link);
		expect(fm.children).toEqual(['[[Quang|Trần Minh Quang]]', '[[Tan]]']);
	});

	it('never overwrites a single key', () => {
		const fm: Record<string, unknown> = { father: '[[Other]]' };
		const c = applyToFrontmatter(fm, [{ path: 'Tan.md', action: 'add', key: 'father', target: 'Dad.md', single: true }], resolve, link);
		expect(fm.father).toBe('[[Other]]');
		expect(c).toHaveLength(1);
	});

	it('removes and deletes empty keys', () => {
		const fm: Record<string, unknown> = { spouse: '[[A]]', employees: ['[[A]]', '[[B]]'] };
		applyToFrontmatter(
			fm,
			[
				{ path: 'B.md', action: 'remove', key: 'spouse', target: 'A.md', single: true },
				{ path: 'B.md', action: 'remove', key: 'employees', target: 'A.md', single: false },
			],
			resolve,
			link,
		);
		expect(fm).toEqual({ employees: ['[[B]]'] });
	});
});
