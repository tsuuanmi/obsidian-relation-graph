import type { InferenceRule, RelationPair } from './types';

export const DEFAULT_PAIRS: RelationPair[] = [
	{ key: 'father', inverse: 'children', label: 'Father', inverseLabel: 'Child', group: 'family', single: true, gender: 'male' },
	{ key: 'mother', inverse: 'children', label: 'Mother', inverseLabel: 'Child', group: 'family', single: true, gender: 'female' },
	{ key: 'parents', inverse: 'children', label: 'Parent', inverseLabel: 'Child', group: 'family' },
	{ key: 'spouse', inverse: 'spouse', label: 'Spouse', inverseLabel: 'Spouse', group: 'family', single: true, inverseSingle: true },
	{ key: 'siblings', inverse: 'siblings', label: 'Sibling', inverseLabel: 'Sibling', group: 'family' },
	{ key: 'relatives', inverse: 'relatives', label: 'Relative', inverseLabel: 'Relative', group: 'family' },
	{ key: 'partner', inverse: 'partner', label: 'Partner', inverseLabel: 'Partner', group: 'personal', single: true, inverseSingle: true },
	{ key: 'friends', inverse: 'friends', label: 'Friend', inverseLabel: 'Friend', group: 'personal' },
	{ key: 'colleagues', inverse: 'colleagues', label: 'Colleague', inverseLabel: 'Colleague', group: 'work' },
	{ key: 'manager', inverse: 'reports', label: 'Manager', inverseLabel: 'Report', group: 'work', single: true },
	{ key: 'school', inverse: 'alumni', label: 'School', inverseLabel: 'Student', group: 'study' },
	{ key: 'supervisor', inverse: 'students', label: 'Supervisor', inverseLabel: 'Supervised student', group: 'study' },
	{ key: 'employer', inverse: 'employees', label: 'Employer', inverseLabel: 'Employee', group: 'work', single: true },
	{ key: 'projects', inverse: 'contributors', label: 'Project', inverseLabel: 'Contributor', group: 'project' },
	{ key: 'organization', inverse: 'org_projects', label: 'Organization', inverseLabel: 'Project', group: 'project', single: true },
	{ key: 'owns', inverse: 'owner', label: 'Owns', inverseLabel: 'Owner', group: 'things' },
	{ key: 'ecosystem', inverse: 'ecosystem_members', label: 'Ecosystem', inverseLabel: 'Ecosystem product', group: 'things', single: true },
	{ key: 'brand', inverse: 'products', label: 'Brand', inverseLabel: 'Product', group: 'things', single: true },
	{ key: 'home', inverse: 'residents', label: 'Home', inverseLabel: 'Resident', group: 'places' },
	{ key: 'events', inverse: 'participants', label: 'Event', inverseLabel: 'Participant', group: 'events' },
	{ key: 'part_of', inverse: 'parts', label: 'Part of', inverseLabel: 'Has part', group: 'knowledge' },
	{ key: 'uses', inverse: 'used_by', label: 'Uses', inverseLabel: 'Used by', group: 'knowledge' },
	{ key: 'related', inverse: 'related', label: 'Related', inverseLabel: 'Related', group: 'knowledge' },
];

export const DEFAULT_RULES: InferenceRule[] = [
	{ path: ['father', 'children'], label: 'Sibling' },
	{ path: ['mother', 'children'], label: 'Sibling' },
	{ path: ['father', 'father'], label: 'Paternal grandfather' },
	{ path: ['father', 'mother'], label: 'Paternal grandmother' },
	{ path: ['mother', 'father'], label: 'Maternal grandfather' },
	{ path: ['mother', 'mother'], label: 'Maternal grandmother' },
	{ path: ['children', 'children'], label: 'Grandchild' },
	{ path: ['siblings', 'children'], label: 'Niece/nephew' },
	{ path: ['siblings', 'spouse'], label: 'Sibling-in-law' },
	{ path: ['employer', 'employees'], label: 'Colleague', group: 'work' },
	{ path: ['projects', 'contributors'], label: 'Co-contributor', group: 'project' },
	{ path: ['owns', 'ecosystem'], label: 'Uses ecosystem', group: 'things' },
	{ path: ['employer', 'org_projects'], label: 'Employer project', group: 'work' },
	{ path: ['home', 'residents'], label: 'Housemate', group: 'places' },
	{ path: ['school', 'alumni'], label: 'Classmate', group: 'study' },
	{ path: ['manager', 'reports'], label: 'Teammate', group: 'work' },
	{ path: ['supervisor', 'students'], label: 'Fellow student', group: 'study' },
];

/** Add default pairs and rules that saved settings do not have yet, keeping the user's own edits. */
export function mergeDefaults(pairs: RelationPair[], rules: InferenceRule[]): { pairs: RelationPair[]; rules: InferenceRule[]; added: number } {
	const keys = new Set(pairs.flatMap((p) => [p.key, p.inverse]));
	const newPairs = DEFAULT_PAIRS.filter((p) => !keys.has(p.key));
	const ruleId = (r: InferenceRule) => r.path.join('.');
	const have = new Set(rules.map(ruleId));
	const newRules = DEFAULT_RULES.filter((r) => !have.has(ruleId(r)));
	return { pairs: [...pairs, ...newPairs], rules: [...rules, ...newRules], added: newPairs.length + newRules.length };
}

export const GROUP_COLORS: Record<string, string> = {
	family: '#e8590c',
	personal: '#d6336c',
	work: '#1c7ed6',
	project: '#2f9e44',
	things: '#7048e8',
	events: '#f08c00',
	study: '#0c8599',
	places: '#5c940d',
	knowledge: '#868e96',
};

export const GROUP_LABELS: Record<string, string> = {
	family: 'Family',
	personal: 'Personal',
	work: 'Work',
	project: 'Projects',
	things: 'Things',
	events: 'Events',
	knowledge: 'Knowledge',
	study: 'Study',
	places: 'Places',
};
