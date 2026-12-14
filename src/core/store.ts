/**
 * relations.json: every typed relation of the vault, one object per edge.
 *
 *   {
 *     "$schema": "./relations.schema.json",
 *     "version": 1,
 *     "edges": [
 *       { "from": "Tran Nhat Tan", "type": "employer", "to": "GeneStory" },
 *       { "from": "Dad", "type": "children", "to": "Tran Nhat Tan", "since": "2000", "comment": "…" }
 *     ]
 *   }
 *
 * Read an edge as "<to> is <from>'s <type>". Each relation is stored once;
 * the plugin shows the inverse on the other note. `from` and `to` are link
 * texts, as in a wikilink without brackets: a note name, or a path when the
 * name is not unique.
 */

export const STORE_VERSION = 1;

export interface StoredEdge {
	from: string;
	type: string;
	to: string;
	/** Free text shown next to the relation. */
	comment?: string;
	/** ISO date or year. */
	since?: string;
	until?: string;
}

export interface StoreProblem {
	/** Index in `edges`, or -1 for the whole file. */
	index: number;
	message: string;
}

export interface ParsedStore {
	/** Valid edges by their index in the file; invalid slots are empty. */
	edges: (StoredEdge | undefined)[];
	/** The `edges` array as written, kept whole so a write never drops an entry the plugin could not read. */
	raw: unknown[];
	/** false when the file could not be read as JSON: the plugin then refuses to write it. */
	writable: boolean;
	problems: StoreProblem[];
	/** Keys at the top level other than $schema, version and edges, kept on write. */
	extra: Record<string, unknown>;
}

const FIELDS = new Set(['from', 'type', 'to', 'comment', 'since', 'until']);
const DATE = /^\d{4}(-\d{2}(-\d{2})?)?$/;

export function emptyStore(): ParsedStore {
	return { edges: [], raw: [], writable: true, problems: [], extra: {} };
}

/** Parse and validate. Invalid edges are reported and skipped; their slots stay so indices match the file. */
export function parseStore(text: string, isType: (t: string) => boolean): ParsedStore {
	const out = emptyStore();
	if (!text.trim()) return out;
	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch (e) {
		out.problems.push({ index: -1, message: `Not valid JSON: ${(e as Error).message}` });
		out.writable = false;
		return out;
	}
	if (!data || typeof data !== 'object' || Array.isArray(data)) {
		out.problems.push({ index: -1, message: 'The file must be an object with an "edges" array' });
		out.writable = false;
		return out;
	}
	const obj = data as Record<string, unknown>;
	for (const [k, v] of Object.entries(obj)) if (!['$schema', 'version', 'edges'].includes(k)) out.extra[k] = v;
	if (!Array.isArray(obj.edges)) {
		out.problems.push({ index: -1, message: 'Missing "edges" array' });
		out.writable = obj.edges === undefined;
		return out;
	}
	out.raw = obj.edges as unknown[];
	obj.edges.forEach((raw: unknown, index) => {
		const err = (message: string): void => { out.problems.push({ index, message }); };
		if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return err('Edge must be an object');
		const e = raw as Record<string, unknown>;
		for (const k of ['from', 'type', 'to']) {
			if (typeof e[k] !== 'string' || !(e[k]).trim()) return err(`"${k}" must be a non-empty string`);
		}
		for (const k of ['comment', 'since', 'until']) {
			if (e[k] !== undefined && typeof e[k] !== 'string') return err(`"${k}" must be a string`);
		}
		for (const k of ['since', 'until']) {
			if (typeof e[k] === 'string' && !DATE.test(e[k])) return err(`"${k}" must be YYYY, YYYY-MM or YYYY-MM-DD`);
		}
		const unknownField = Object.keys(e).find((k) => !FIELDS.has(k));
		if (unknownField) return err(`Unknown field "${unknownField}"`);
		const edge = { ...e } as unknown as StoredEdge;
		edge.from = stripLink(edge.from);
		edge.to = stripLink(edge.to);
		if (!isType(edge.type)) return err(`Unknown type "${edge.type}"`);
		out.edges[index] = edge;
	});
	return out;
}

/** Accept `[[Note|alias]]` as well as `Note`. */
export const stripLink = (s: string) => s.trim().replace(/^\[\[/, '').replace(/\]\]$/, '').split('|')[0]!.split('#')[0]!.trim();

/** Stable output: one edge per line, so diffs and hand edits stay readable. */
export function serializeStore(items: unknown[], extra: Record<string, unknown> = {}, schema = './relations.schema.json'): string {
	const order = ['from', 'type', 'to', 'since', 'until', 'comment'];
	const line = (item: unknown) => {
		if (!item || typeof item !== 'object' || Array.isArray(item)) return `    ${JSON.stringify(item)}`;
		const e = item as Record<string, unknown>;
		const keys = [...order.filter((k) => k in e), ...Object.keys(e).filter((k) => !order.includes(k))];
		const parts = keys.filter((k) => e[k] !== undefined).map((k) => `${JSON.stringify(k)}: ${JSON.stringify(e[k])}`);
		return `    { ${parts.join(', ')} }`;
	};
	const head = [`  "$schema": ${JSON.stringify(schema)}`, `  "version": ${STORE_VERSION}`];
	for (const [k, v] of Object.entries(extra)) head.push(`  ${JSON.stringify(k)}: ${JSON.stringify(v)}`);
	const body = items.length ? `[\n${items.map(line).join(',\n')}\n  ]` : '[]';
	return `{\n${head.join(',\n')},\n  "edges": ${body}\n}\n`;
}

/** JSON Schema for the file, with the relation types of the current ontology. */
export function storeSchema(types: string[]): object {
	return {
		$schema: 'https://json-schema.org/draft/2020-12/schema',
		title: 'Relation Graph relations',
		description: 'Typed relations between Obsidian notes. Read each edge as "to is from\'s type". Store each relation once.',
		type: 'object',
		required: ['version', 'edges'],
		properties: {
			$schema: { type: 'string' },
			version: { const: STORE_VERSION },
			edges: {
				type: 'array',
				items: {
					type: 'object',
					required: ['from', 'type', 'to'],
					additionalProperties: false,
					properties: {
						from: { type: 'string', minLength: 1, description: 'Link text of the first note (name, or path if the name is not unique)' },
						type: { enum: [...types].sort(), description: 'Role of "to" for "from"' },
						to: { type: 'string', minLength: 1, description: 'Link text of the second note' },
						since: { type: 'string', pattern: DATE.source },
						until: { type: 'string', pattern: DATE.source },
						comment: { type: 'string' },
					},
				},
			},
		},
	};
}
