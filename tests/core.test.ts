import { describe, expect, it } from 'vitest';
import { DEFAULT_PAIRS, DEFAULT_RULES } from '../src/core/defaults';
import { RelationGraph } from '../src/core/graph';
import { Ontology } from '../src/core/ontology';
import { formatRelation, insertRelation, parseRelations, removeRelation } from '../src/core/relfile';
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

describe('Relations file', () => {
	const isKey = (k: string) => ont.isRelationKey(k);
	const text = [
		'---',
		'tags: [Resource]',
		'---',
		'# Relations',
		'Read `- [[Note]] key [[Other]]` as a sentence.',
		'',
		'## Family',
		'',
		'- [[Tran Nhat Tan]] father [[Dad]]',
		'- [[Dad]] children [[Tran Minh Quang]], [[Tran Nhat Tan|Tan]]',
		'',
		'## Things',
		'',
		'- [[Smartphone|iPhone 16 Pro]] ecosystem [[Apple#Products]] (since:: 2024-09) (comment:: bought in Hanoi)',
		'- [[A]] boss [[B]]',
		'- [[A]] spouse',
		'- [[A]] spouse [[B]] (when:: 2020)',
		'- [[A]] spouse [[B]] (since:: last year)',
		'- [[A]] spouse [[B]] since forever',
		'- [[Just a link]]',
		'- plain bullet, not a relation',
		'```',
		'- [[X]] father [[Y]]',
		'```',
	].join('\n');

	it('parses targets, aliases, headings and fields', () => {
		const r = parseRelations(text, isKey);
		expect(r.relations.slice(0, 3)).toEqual([
			{ line: 8, source: 'Tran Nhat Tan', key: 'father', targets: ['Dad'], fields: {} },
			{ line: 9, source: 'Dad', key: 'children', targets: ['Tran Minh Quang', 'Tran Nhat Tan'], fields: {} },
			{ line: 13, source: 'Smartphone', key: 'ecosystem', targets: ['Apple'], fields: { since: '2024-09', comment: 'bought in Hanoi' } },
		]);
	});

	it('reports broken lines with a reason, keeping relations whose only issue is a field', () => {
		const r = parseRelations(text, isKey);
		const byLine = Object.fromEntries(r.problems.map((p) => [p.line, p.message]));
		expect(byLine[14]).toContain('Unknown relation type "boss"');
		expect(byLine[15]).toContain('No target note');
		expect(byLine[16]).toContain('Unknown field "when"');
		expect(byLine[17]).toContain('since must be');
		expect(byLine[18]).toContain('Unexpected text "since forever"');
		expect(byLine[19]).toContain('Expected');
		expect(r.problems.map((p) => p.line)).not.toContain(20);
		expect(r.relations.map((x) => x.line)).toEqual([8, 9, 13, 16, 17]);
	});

	it('formats fields at the end', () => {
		expect(formatRelation('[[Tan]]', 'employer', ['[[GeneStory]]'], { since: '2024', comment: 'R&D (team)' }))
			.toBe('- [[Tan]] employer [[GeneStory]] (since:: 2024) (comment:: R&D team)');
	});

	it('appends inside an existing section', () => {
		const out = insertRelation(text, 'Family', formatRelation('[[Mom]]', 'children', ['[[Tran Nhat Tan]]']));
		expect(out.split('\n')[10]).toBe('- [[Mom]] children [[Tran Nhat Tan]]');
		expect(out.split('\n')[11]).toBe('');
	});

	it('creates a missing section at the end', () => {
		const out = insertRelation('# Relations\n', 'Work', '- [[Tan]] employer [[GeneStory]]');
		expect(out).toBe('# Relations\n\n## Work\n\n- [[Tan]] employer [[GeneStory]]\n');
	});

	it('removes one target or the whole line, keeping fields', () => {
		const one = removeRelation(text, 9, (t) => t === 'Tran Nhat Tan');
		expect(one.split('\n')[9]).toBe('- [[Dad]] children [[Tran Minh Quang]]');
		const all = removeRelation(text, 8, (t) => t === 'Dad');
		expect(all.split('\n')[8]).toBe('- [[Dad]] children [[Tran Minh Quang]], [[Tran Nhat Tan|Tan]]');
		const withFields = removeRelation('- [[Tan]] owns [[A]], [[B]] (since:: 2020)', 0, (t) => t === 'A');
		expect(withFields).toBe('- [[Tan]] owns [[B]] (since:: 2020)');
	});
});
