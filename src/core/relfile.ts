/**
 * The Relations file: one section per note, one relation per list item.
 *
 *   ## [[Tran Nhat Tan]]
 *   - father [[Dad]]
 *   - employer [[GeneStory]] (since:: 2024-03)
 *   - owns [[Smartphone]], [[Mac Mini]]
 *
 *   ## [[Dad]]
 *   - children [[Tran Minh Quang]], [[Tran Nhat Tan]]
 *
 * Read an item as "<section note>'s <key> is <each linked note>". A
 * relation is listed in the sections of both notes, each with its own key
 * (`father` in the child, `children` in the parent); the plugin writes the
 * other side when you add a relation and reports a side that is missing.
 * Fields use the Dataview inline syntax `(name:: value)` and apply to every
 * target on the line.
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
const NOTE_HEADING = /^\[\[([^\]]+?)\]\]$/;
const ITEM = /^\s*[-*+]\s+(.*)$/;
const DATE = /^\d{4}(-\d{2}(-\d{2})?)?$/;

/** Link text of a wikilink body: `Smartphone|iPhone` -> `Smartphone`, `A#h` -> `A`. */
export const linkTarget = (body: string) => body.split('|')[0]!.split('#')[0]!.trim();

/** The note a heading line names (`## [[Note]]`), or null for any other heading, or undefined when the line is not a heading. */
export function headingNote(raw: string): string | null | undefined {
	const h = HEADING.exec(raw);
	if (!h) return undefined;
	const m = NOTE_HEADING.exec(h[2]!);
	return m ? linkTarget(m[1]!) : null;
}

/** Read one list item inside the section of `source`. */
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

export function parseRelations(text: string, isKey: (k: string) => boolean): ParseResult {
	const relations: RelationLine[] = [];
	const problems: LineProblem[] = [];
	let fence = false;
	let frontmatter = false;
	let section: string | null = null;
	text.split('\n').forEach((raw, line) => {
		if (line === 0 && raw.trim() === '---') { frontmatter = true; return; }
		if (frontmatter) { if (raw.trim() === '---') frontmatter = false; return; }
		if (/^\s*(```|~~~)/.test(raw)) { fence = !fence; return; }
		if (fence) return;
		const h = headingNote(raw);
		if (h !== undefined) { section = h; return; }
		const m = ITEM.exec(raw);
		if (!m) return;
		if (section === null) {
			if (/^\[\[[^\]]+\]\]\s+[A-Za-z][\w-]*\s+.*\[\[/.test(m[1]!)) {
				problems.push({ line, message: 'Relations go under a ## [[Note]] heading', text: raw.trim() });
			}
			return;
		}
		const r = parseItem(section, m[1]!.trim(), line, raw, isKey);
		problems.push(...r.problems);
		if (r.relation) relations.push(r.relation);
	});
	return { relations, problems };
}

export function formatRelation(key: string, targets: string[], fields: Fields = {}): string {
	const f = FIELDS.filter((k) => fields[k]).map((k) => ` (${k}:: ${fields[k]!.replace(/[()]/g, '')})`).join('');
	return `- ${key} ${targets.join(', ')}${f}`;
}

/**
 * Add `item` to the section of a note. `isSection` tells whether a heading's
 * link text is that note. A missing section is created as `## <link>`, in
 * alphabetical order among the note sections.
 */
export function insertRelation(text: string, isSection: (linktext: string) => boolean, link: string, item: string): string {
	const lines = text.split('\n');
	let start = -1;
	lines.forEach((l, i) => {
		if (start >= 0) return;
		const h = headingNote(l);
		if (h && isSection(h)) start = i;
	});
	if (start < 0) {
		const name = linkTarget(link.replace(/^\[\[|\]\]$/g, '')).toLowerCase();
		let at = lines.length;
		for (let i = 0; i < lines.length; i++) {
			const h = headingNote(lines[i]!);
			if (h && h.toLowerCase().localeCompare(name) > 0) { at = i; break; }
		}
		const block = [`## ${link}`, '', item, ''];
		if (at === lines.length) {
			while (lines.length && lines[lines.length - 1]!.trim() === '') lines.pop();
			lines.push('', ...block);
		} else {
			lines.splice(at, 0, ...block);
		}
		return lines.join('\n');
	}
	let end = lines.length;
	for (let i = start + 1; i < lines.length; i++) {
		if (headingNote(lines[i]!) !== undefined) { end = i; break; }
	}
	let last = -1;
	let fence = false;
	for (let i = start + 1; i < end; i++) {
		if (/^\s*(```|~~~)/.test(lines[i]!)) fence = !fence;
		else if (!fence && ITEM.test(lines[i]!)) last = i;
	}
	if (last >= 0) {
		lines.splice(last + 1, 0, item);
	} else {
		lines.splice(start + 1, 0, '', item);
		if (lines[start + 3] !== undefined && lines[start + 3]!.trim() !== '') lines.splice(start + 3, 0, '');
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
