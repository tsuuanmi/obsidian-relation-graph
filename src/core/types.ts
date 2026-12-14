export type Gender = 'male' | 'female';

/**
 * One relation type. `key` is written in note A and names B's role for A
 * (`employer: [[GeneStory]]` in A = GeneStory is A's employer).
 * `inverse` is the key that belongs in B, pointing back to A.
 * A symmetric relation has `inverse === key`.
 */
export interface RelationPair {
	key: string;
	inverse: string;
	/** What B is to A, shown next to B. */
	label: string;
	/** What A is to B, shown next to A. */
	inverseLabel: string;
	group: string;
	/** Unused since relations live in one file; kept so older settings still load. */
	writeInverse?: boolean;
	/** `key` holds one link, not a list. */
	single?: boolean;
	/** `inverse` holds one link, not a list. */
	inverseSingle?: boolean;
	/**
	 * Gender of the note that `key` points to. Used to pick the forward key
	 * when only the inverse was written (`children: [[B]]` in a male note -> `father`).
	 */
	gender?: Gender;
}

/** X -path[0]-> Y -path[1]-> Z  gives "Z is X's <label>" (computed, never written). */
export interface InferenceRule {
	path: [string, string];
	label: string;
	group?: string;
}

/** One `[[source]] key [[target]]` as written in the Relations file. */
export interface RawEdge {
	/** Resolved file path, or `unresolved:<linktext>`. */
	source: string;
	key: string;
	/** Resolved file path, or `unresolved:<linktext>`. */
	target: string;
	/** 0-based line in the Relations file. */
	line?: number;
}

/** One relation between two notes, however many sides declare it. */
export interface Edge {
	id: string;
	pair: RelationPair;
	/** The note that holds `pair.key`. */
	from: string;
	/** The note that holds `pair.inverse`. */
	to: string;
	/** Where this edge is written: the line in the Relations file and the section note it is under. */
	declared: { line: number; source: string }[];
}

/** An edge seen from one of its ends. */
export interface ViewEdge {
	edgeId: string;
	other: string;
	/** Key as it would be written in this note. */
	key: string;
	/** What `other` is to this note. */
	label: string;
	/** What this note is to `other`. */
	backLabel: string;
	group: string;
	derived?: boolean;
	via?: string;
}

export const UNRESOLVED = 'unresolved:';
export const isUnresolved = (p: string) => p.startsWith(UNRESOLVED);
