/**
 * Relations live in each note, under a `# Relations` heading:
 *
 *   # Relations
 *
 *   - father [[Dad]]
 *   - employer [[GeneStory]] (since:: 2024-03)
 *   - owns [[Smartphone]], [[Mac Mini]]
 *
 * Read an item as "<this note>'s <key> is <each linked note>". A relation is
 * listed in both notes, each with its own key (`father` in the child,
 * `children` in the parent); the plugin writes the other side when you add a
 * relation and reports a side that is missing. Fields use the Dataview inline
 * syntax `(name:: value)` and apply to every target on the line.
 */

export const FIELDS = ['since', 'until', 'comment'] as const;
export type FieldName = (typeof FIELDS)[number];
export type Fields = Partial<Record<FieldName, string>>;

export interface RelationLine {
	/** 0-based line number in the file. */
	line: number;
	/** Link text of the section's note, without alias or heading. */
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
	/** Lines that look like relations but cannot be read, or carry a bad field. */
	problems: LineProblem[];
}

const LINK = /\[\[([^\]]+?)\]\]/g;
const FIELD = /\(\s*([A-Za-z][\w-]*)\s*::\s*([^)]*)\)/g;
const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const ITEM = /^\s*[-*+]\s+(.*)$/;
const DATE = /^\d{4}(-\d{2}(-\d{2})?)?$/;

/** Link text of a wikilink body: `Smartphone|iPhone` -> `Smartphone`, `A#h` -> `A`. */
export const linkTarget = (body: string) => body.split('|')[0]!.split('#')[0]!.trim();

/** Read one list item of the Relations section of `source`. */
export function parseItem(source: string, content: string, line: number, raw: string, isKey: (k: string) => boolean): { relation?: RelationLine; problems: LineProblem[] } {
	const problems: LineProblem[] = [];
	const bad = (message: string) => problems.push({ line, message, text: raw.trim() });
	if (content.startsWith('[[')) {
		bad('Start the line with the relation type: - key [[Other note]]');
		return { problems };
	}
	const km = /^([A-Za-z][\w-]*)(?:\s+(.*))?$/.exec(content);
	if (!km) {
		bad('Expected: - key [[Other note]]');
		return { problems };
	}
	const key = km[1]!;
	if (!isKey(key)) bad(`Unknown relation type "${key}"`);
	const fields: Fields = {};
	let body = km[2] ?? '';
	for (const f of body.matchAll(FIELD)) {
		const name = f[1]!;
		const value = f[2]!.trim();
		if (!(FIELDS as readonly string[]).includes(name)) bad(`Unknown field "${name}" (use ${FIELDS.join(', ')})`);
		else if ((name === 'since' || name === 'until') && !DATE.test(value)) bad(`${name} must be YYYY, YYYY-MM or YYYY-MM-DD`);
		else if (value) fields[name as FieldName] = value;
	}
	body = body.replace(FIELD, ' ');
	const targets = [...body.matchAll(LINK)].map((x) => linkTarget(x[1]!)).filter(Boolean);
	if (!targets.length) bad('No target note: add [[Other note]] after the type');
	const stray = body.replace(LINK, ' ').replace(/[,\s]+/g, ' ').trim();
	if (stray) bad(`Unexpected text "${stray}" (put it in (comment:: …))`);
	const fatal = problems.some((p) => !p.message.startsWith('Unknown field') && !p.message.includes('must be'));
	return fatal ? { problems } : { relation: { line, source, key, targets, fields }, problems };
}

export function formatRelation(key: string, targets: string[], fields: Fields = {}): string {
	const f = FIELDS.filter((k) => fields[k]).map((k) => ` (${k}:: ${fields[k]!.replace(/[()]/g, '')})`).join('');
	return `- ${key} ${targets.join(', ')}${f}`;
}

const isHeading = (raw: string, name: string) => {
	const h = HEADING.exec(raw);
	return !!h && h[1] === '#' && h[2]!.toLowerCase() === name.toLowerCase();
};

/** Line range of the `# <heading>` section: [start = heading line, end = next top-level heading or EOF). */
export function findSection(lines: string[], heading: string): { start: number; end: number } | null {
	let fence = false;
	let start = -1;
	for (let i = 0; i < lines.length; i++) {
		const raw = lines[i]!;
		if (i === 0 && raw.trim() === '---') {
			const close = lines.findIndex((l, j) => j > 0 && l.trim() === '---');
			if (close > 0) { i = close; continue; }
		}
		if (/^\s*(```|~~~)/.test(raw)) { fence = !fence; continue; }
		if (fence) continue;
		const h = HEADING.exec(raw);
		if (!h) continue;
		if (start >= 0 && h[1] === '#') return { start, end: i };
		if (start < 0 && isHeading(raw, heading)) start = i;
	}
	return start >= 0 ? { start, end: lines.length } : null;
}

/** Relations of one note, from its `# <heading>` section. `source` is filled in by the caller. */
export function parseNoteRelations(text: string, isKey: (k: string) => boolean, heading = 'Relations'): ParseResult {
	const relations: RelationLine[] = [];
	const problems: LineProblem[] = [];
	const lines = text.split('\n');
	const sec = findSection(lines, heading);
	if (!sec) return { relations, problems };
	let fence = false;
	for (let line = sec.start + 1; line < sec.end; line++) {
		const raw = lines[line]!;
		if (/^\s*(```|~~~)/.test(raw)) { fence = !fence; continue; }
		if (fence || HEADING.test(raw)) continue;
		const m = ITEM.exec(raw);
		if (!m) continue;
		const r = parseItem('', m[1]!.trim(), line, raw, isKey);
		problems.push(...r.problems);
		if (r.relation) relations.push(r.relation);
	}
	return { relations, problems };
}

/** Top-level headings the Relations section is placed before, when a note has none yet. */
const PLACE_BEFORE = ['insights & learning', 'reflection', 'gratitude'];

/**
 * Add `item` to the note's `# <heading>` section. A missing section is created
 * before `# Insights & Learning` / `# Reflection` / `# Gratitude`, or at the end.
 */
export function insertRelation(text: string, item: string, heading = 'Relations'): string {
	const lines = text.split('\n');
	const sec = findSection(lines, heading);
	if (!sec) {
		let at = -1;
		let fence = false;
		let fm = lines[0]?.trim() === '---';
		for (let i = 0; i < lines.length; i++) {
			const raw = lines[i]!;
			if (fm) { if (i > 0 && raw.trim() === '---') fm = false; continue; }
			if (/^\s*(```|~~~)/.test(raw)) { fence = !fence; continue; }
			if (fence) continue;
			const h = HEADING.exec(raw);
			if (h && h[1] === '#' && PLACE_BEFORE.includes(h[2]!.toLowerCase())) { at = i; break; }
		}
		const block = [`# ${heading}`, '', item, ''];
		if (at < 0) {
			while (lines.length && lines[lines.length - 1]!.trim() === '') lines.pop();
			lines.push('', ...block);
		} else {
			if (at > 0 && lines[at - 1]!.trim() !== '') block.unshift('');
			lines.splice(at, 0, ...block);
		}
		return lines.join('\n');
	}
	let last = -1;
	let fence = false;
	for (let i = sec.start + 1; i < sec.end; i++) {
		if (/^\s*(```|~~~)/.test(lines[i]!)) fence = !fence;
		else if (!fence && ITEM.test(lines[i]!)) last = i;
	}
	if (last >= 0) {
		lines.splice(last + 1, 0, item);
	} else {
		lines.splice(sec.start + 1, 0, '', item);
		if (lines[sec.start + 3] !== undefined && lines[sec.start + 3]!.trim() !== '') lines.splice(sec.start + 3, 0, '');
	}
	return lines.join('\n');
}

/** Remove the targets matching `drop` from the item on `line`; drop the line when none is left. */
export function removeRelation(text: string, line: number, drop: (linktext: string) => boolean): string {
	const lines = text.split('\n');
	const raw = lines[line];
	if (raw === undefined) return text;
	const m = /^(\s*[-*+]\s+)([A-Za-z][\w-]*)\s+(.*)$/.exec(raw);
	if (!m) return text;
	const fields = [...m[3]!.matchAll(FIELD)].map((f) => f[0]).join(' ');
	const links = [...m[3]!.replace(FIELD, '').matchAll(LINK)];
	const keep = links.filter((x) => !drop(linkTarget(x[1]!)));
	if (keep.length === links.length) return text;
	if (!keep.length) lines.splice(line, 1);
	else lines[line] = `${m[1]}${m[2]} ${keep.map((x) => x[0]).join(', ')}${fields ? ` ${fields}` : ''}`;
	return lines.join('\n');
}
