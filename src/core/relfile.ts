/**
 * The Relations file: one relation per list item.
 *
 *   - [[Tran Nhat Tan]] employer [[GeneStory]]
 *   - [[Dad]] children [[Tran Minh Quang]], [[Tran Nhat Tan]]
 *
 * Read it as "<first note>'s <key> is <each later note>". Each relation is
 * written once; the plugin shows the inverse on the other note.
 */

export interface RelationLine {
	/** 0-based line number in the file. */
	line: number;
	/** Link text of the first note, without alias or heading. */
	source: string;
	key: string;
	targets: string[];
}

export interface ParseResult {
	relations: RelationLine[];
	/** List items that look like relations but use a key the ontology does not know. */
	unknown: { line: number; key: string; text: string }[];
}

const LINK = /\[\[([^\]]+?)\]\]/g;
const ITEM = /^\s*(?:[-*+]\s+)?\[\[([^\]]+?)\]\]\s+([A-Za-z][\w-]*)\s+(.*\[\[.*)$/;

/** Link text of a wikilink body: `Smartphone|iPhone` -> `Smartphone`, `A#h` -> `A`. */
export const linkTarget = (body: string) => body.split('|')[0]!.split('#')[0]!.trim();

export function parseRelations(text: string, isKey: (k: string) => boolean): ParseResult {
	const relations: RelationLine[] = [];
	const unknown: ParseResult['unknown'] = [];
	let fence = false;
	let frontmatter = false;
	text.split('\n').forEach((raw, line) => {
		if (line === 0 && raw.trim() === '---') { frontmatter = true; return; }
		if (frontmatter) { if (raw.trim() === '---') frontmatter = false; return; }
		if (/^\s*(```|~~~)/.test(raw)) { fence = !fence; return; }
		if (fence) return;
		const m = ITEM.exec(raw);
		if (!m) return;
		const key = m[2]!;
		if (!isKey(key)) {
			unknown.push({ line, key, text: raw.trim() });
			return;
		}
		const targets = [...m[3]!.matchAll(LINK)].map((x) => linkTarget(x[1]!)).filter(Boolean);
		if (targets.length) relations.push({ line, source: linkTarget(m[1]!), key, targets });
	});
	return { relations, unknown };
}

export const formatRelation = (source: string, key: string, targets: string[]) =>
	`- ${source} ${key} ${targets.join(', ')}`;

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
	const m = ITEM.exec(raw);
	if (!m) return text;
	const links = [...m[3]!.matchAll(LINK)];
	const keep = links.filter((x) => !drop(linkTarget(x[1]!)));
	if (keep.length === links.length) return text;
	if (!keep.length) lines.splice(line, 1);
	else lines[line] = raw.slice(0, raw.length - m[3]!.length) + keep.map((x) => x[0]).join(', ');
	return lines.join('\n');
}
