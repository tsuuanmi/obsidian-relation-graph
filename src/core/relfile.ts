/**
 * The Relations file: one relation per list item, with optional fields.
 *
 *   - [[Tran Nhat Tan]] employer [[GeneStory]] (since:: 2024-03)
 *   - [[Dad]] children [[Tran Minh Quang]], [[Tran Nhat Tan]]
 *   - [[Tran Nhat Tan]] owns [[Smartphone]] (comment:: iPhone 16 Pro)
 *
 * Read it as "<first note>'s <key> is <each later note>". Each relation is
 * written once; the plugin shows the inverse on the other note. Fields use
 * the Dataview inline syntax `(name:: value)` and apply to every target on
 * the line.
 */

export const FIELDS = ['since', 'until', 'comment'] as const;
export type FieldName = (typeof FIELDS)[number];
export type Fields = Partial<Record<FieldName, string>>;

export interface RelationLine {
	/** 0-based line number in the file. */
	line: number;
	/** Link text of the first note, without alias or heading. */
	source: string;
	key: string;
	targets: string[];
	fields: Fields;
}

export interface LineProblem {
	line: number;
	message: string;
	text: string;
}

export interface ParseResult {
	relations: RelationLine[];
	/** Lines that start like a relation but cannot be read, or carry a bad field. */
	problems: LineProblem[];
}

const LINK = /\[\[([^\]]+?)\]\]/g;
const FIELD = /\(\s*([A-Za-z][\w-]*)\s*::\s*([^)]*)\)/g;
/** A list item whose first content is a wikilink: a relation, or a broken one. */
const START = /^\s*(?:[-*+]\s+)?\[\[([^\]]+?)\]\]\s*(.*)$/;
const DATE = /^\d{4}(-\d{2}(-\d{2})?)?$/;

/** Link text of a wikilink body: `Smartphone|iPhone` -> `Smartphone`, `A#h` -> `A`. */
export const linkTarget = (body: string) => body.split('|')[0]!.split('#')[0]!.trim();

/** Read one line. Returns null for lines that are not relations at all (headings, prose). */
export function parseLine(raw: string, line: number, isKey: (k: string) => boolean): { relation?: RelationLine; problems: LineProblem[] } | null {
	const m = START.exec(raw);
	if (!m) return null;
	if (!/^\s*[-*+]\s+/.test(raw)) return null;
	const problems: LineProblem[] = [];
	const bad = (message: string) => problems.push({ line, message, text: raw.trim() });
	const rest = m[2]!;
	const km = /^([A-Za-z][\w-]*)\s+(.*)$/.exec(rest) ?? /^([A-Za-z][\w-]*)()$/.exec(rest);
	if (!km) {
		bad('Expected: - [[Note]] key [[Other note]]');
		return { problems };
	}
	const key = km[1]!;
	if (!isKey(key)) bad(`Unknown relation type "${key}"`);

	const fields: Fields = {};
	let body = km[2]!;
	for (const f of body.matchAll(FIELD)) {
		const name = f[1]!;
		const value = f[2]!.trim();
		if (!(FIELDS as readonly string[]).includes(name)) bad(`Unknown field "${name}" (use ${FIELDS.join(', ')})`);
		else if ((name === 'since' || name === 'until') && !DATE.test(value)) bad(`${name} must be YYYY, YYYY-MM or YYYY-MM-DD`);
		else if (value) fields[name as FieldName] = value;
	}
	body = body.replace(FIELD, ' ');
	const targets = [...body.matchAll(LINK)].map((x) => linkTarget(x[1]!)).filter(Boolean);
	if (!targets.length) bad('No target note: add [[Other note]] after the key');
	const stray = body.replace(LINK, ' ').replace(/[,\s]+/g, ' ').trim();
	if (stray) bad(`Unexpected text "${stray}" (put it in (comment:: …))`);
	if (problems.some((p) => !p.message.startsWith('Unknown field') && !p.message.includes('must be'))) return { problems };
	return { relation: { line, source: linkTarget(m[1]!), key, targets, fields }, problems };
}

export function parseRelations(text: string, isKey: (k: string) => boolean): ParseResult {
	const relations: RelationLine[] = [];
	const problems: LineProblem[] = [];
	let fence = false;
	let frontmatter = false;
	text.split('\n').forEach((raw, line) => {
		if (line === 0 && raw.trim() === '---') { frontmatter = true; return; }
		if (frontmatter) { if (raw.trim() === '---') frontmatter = false; return; }
		if (/^\s*(```|~~~)/.test(raw)) { fence = !fence; return; }
		if (fence) return;
		const r = parseLine(raw, line, isKey);
		if (!r) return;
		problems.push(...r.problems);
		if (r.relation) relations.push(r.relation);
	});
	return { relations, problems };
}

export function formatRelation(source: string, key: string, targets: string[], fields: Fields = {}): string {
	const f = FIELDS.filter((k) => fields[k]).map((k) => ` (${k}:: ${fields[k]!.replace(/[()]/g, '')})`).join('');
	return `- ${source} ${key} ${targets.join(', ')}${f}`;
}
/**
 * Insert `item` at the end of the `## heading` section, creating the
 * section at the end of the file when it does not exist.
 */
export function insertRelation(text: string, heading: string, item: string): string {
	const lines = text.split('\n');
	const start = lines.findIndex((l) => l.trim().toLowerCase() === `## ${heading}`.toLowerCase());
	if (start < 0) {
		while (lines.length && lines[lines.length - 1]!.trim() === '') lines.pop();
		lines.push('', `## ${heading}`, '', item, '');
		return lines.join('\n');
	}
	let end = lines.length;
	for (let i = start + 1; i < lines.length; i++) {
		if (/^#{1,2}\s/.test(lines[i]!)) { end = i; break; }
	}
	let at = end;
	while (at > start + 1 && lines[at - 1]!.trim() === '') at--;
	if (at === start + 1) {
		lines.splice(at, 0, '', item);
		if (lines[at + 2] !== undefined && lines[at + 2]!.trim() !== '') lines.splice(at + 2, 0, '');
	} else {
		lines.splice(at, 0, item);
	}
	return lines.join('\n');
}

/** Remove the targets matching `drop` from the item on `line`; drop the line when none is left. */
export function removeRelation(text: string, line: number, drop: (linktext: string) => boolean): string {
	const lines = text.split('\n');
	const raw = lines[line];
	if (raw === undefined) return text;
	const m = START.exec(raw);
	if (!m) return text;
	const head = raw.slice(0, raw.length - m[2]!.length);
	const rest = m[2]!;
	const fields = [...rest.matchAll(FIELD)].map((f) => f[0]).join(' ');
	const noFields = rest.replace(FIELD, '');
	const key = /^\S+/.exec(noFields)?.[0] ?? '';
	const links = [...noFields.matchAll(LINK)];
	const keep = links.filter((x) => !drop(linkTarget(x[1]!)));
	if (keep.length === links.length) return text;
	if (!keep.length) lines.splice(line, 1);
	else lines[line] = `${head}${key} ${keep.map((x) => x[0]).join(', ')}${fields ? ` ${fields}` : ''}`;
	return lines.join('\n');
}
