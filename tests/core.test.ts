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
		expect(g.duplicates()).toHaveLength(0);
		expect(g.missing()).toEqual([]);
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

describe('missing sides', () => {
	it('lists the note that does not list the relation yet, with its own key', () => {
		const g = graph([e('Dad.md', 'children', 'Tan.md')], { 'Dad.md': 'male' });
		expect(g.missing()).toEqual([expect.objectContaining({ path: 'Tan.md', key: 'father', target: 'Dad.md' })]);
	});
	it('flags the same relation twice under one note', () => {
		const g = graph([e('Tan.md', 'employer', 'G.md'), e('Tan.md', 'employer', 'G.md')]);
		expect(g.duplicates()).toHaveLength(1);
	});
});

describe('Relations file', () => {
	const isKey = (k: string) => ont.isRelationKey(k);
	const text = [
		'---',
		'tags: [Resource]',
		'---',
		'# Relations',
		'- intro bullet, ignored',
		'- [[Old]] father [[Style]]',
		'',
		'## [[Tran Nhat Tan]]',
		'',
		'- father [[Dad]]',
		'- owns [[Smartphone|iPhone 16 Pro]], [[Mac Mini]] (since:: 2024-09) (comment:: bought in Hanoi)',
		'- boss [[B]]',
		'- spouse',
		'- spouse [[B]] (when:: 2020)',
		'- spouse [[B]] (since:: last year)',
		'- spouse [[B]] since forever',
		'- [[A]] spouse [[B]]',
		'',
		'## Notes',
		'- father [[Ignored]]',
		'',
		'## [[Dad|Bố]]',
		'- children [[Tran Nhat Tan]]',
		'```',
		'- father [[Y]]',
		'```',
	].join('\n');

	it('reads sections, targets, aliases and fields', () => {
		const r = parseRelations(text, isKey);
		expect(r.relations.map((x) => [x.line, x.source, x.key, x.targets])).toEqual([
			[9, 'Tran Nhat Tan', 'father', ['Dad']],
			[10, 'Tran Nhat Tan', 'owns', ['Smartphone', 'Mac Mini']],
			[13, 'Tran Nhat Tan', 'spouse', ['B']],
			[14, 'Tran Nhat Tan', 'spouse', ['B']],
			[22, 'Dad', 'children', ['Tran Nhat Tan']],
		]);
		expect(r.relations[1]!.fields).toEqual({ since: '2024-09', comment: 'bought in Hanoi' });
	});

	it('reports broken lines with a reason', () => {
		const r = parseRelations(text, isKey);
		const byLine = Object.fromEntries(r.problems.map((p) => [p.line, p.message]));
		expect(byLine[5]).toContain('## [[Note]] heading');
		expect(byLine[11]).toContain('Unknown relation type "boss"');
		expect(byLine[12]).toContain('No target note');
		expect(byLine[13]).toContain('Unknown field "when"');
		expect(byLine[14]).toContain('since must be');
		expect(byLine[15]).toContain('Unexpected text "since forever"');
		expect(byLine[16]).toContain('Start the line with the relation type');
		expect(Object.keys(byLine).map(Number)).not.toContain(4);
		expect(Object.keys(byLine).map(Number)).not.toContain(19);
	});

	it('formats fields at the end', () => {
		expect(formatRelation('employer', ['[[GeneStory]]'], { since: '2024', comment: 'R&D (team)' }))
			.toBe('- employer [[GeneStory]] (since:: 2024) (comment:: R&D team)');
	});

	it('appends to the section of the note', () => {
		const out = insertRelation(text, (lt) => lt === 'Dad', '[[Dad]]', '- spouse [[Mom]]').split('\n');
		expect(out[23]).toBe('- spouse [[Mom]]');
	});

	it('creates a missing section in alphabetical order', () => {
		const base = '# Relations\n\n## [[Bong]]\n- partner [[Tan]]\n\n## [[Tan]]\n- partner [[Bong]]\n';
		const out = insertRelation(base, (lt) => lt === 'Dad', '[[Dad]]', '- children [[Tan]]');
		expect(out).toBe('# Relations\n\n## [[Bong]]\n- partner [[Tan]]\n\n## [[Dad]]\n\n- children [[Tan]]\n\n## [[Tan]]\n- partner [[Bong]]\n');
		const end = insertRelation(base, (lt) => lt === 'Zed', '[[Zed]]', '- friends [[Tan]]');
		expect(end.endsWith('## [[Zed]]\n\n- friends [[Tan]]\n')).toBe(true);
	});

	it('removes one target or the whole line, keeping fields', () => {
		expect(removeRelation('- owns [[A]], [[B]] (since:: 2020)', 0, (t) => t === 'A')).toBe('- owns [[B]] (since:: 2020)');
		expect(removeRelation('x\n- father [[Dad]]\ny', 1, (t) => t === 'Dad')).toBe('x\ny');
	});
});
