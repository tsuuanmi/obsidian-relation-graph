import type { InferenceRule, RelationPair } from './types';

export const DEFAULT_PAIRS: RelationPair[] = [
	{ key: 'father', inverse: 'children', label: 'Father', inverseLabel: 'Child', group: 'family', writeInverse: true, single: true, gender: 'male' },
	{ key: 'mother', inverse: 'children', label: 'Mother', inverseLabel: 'Child', group: 'family', writeInverse: true, single: true, gender: 'female' },
	{ key: 'parents', inverse: 'children', label: 'Parent', inverseLabel: 'Child', group: 'family', writeInverse: true },
	{ key: 'spouse', inverse: 'spouse', label: 'Spouse', inverseLabel: 'Spouse', group: 'family', writeInverse: true, single: true, inverseSingle: true },
	{ key: 'siblings', inverse: 'siblings', label: 'Sibling', inverseLabel: 'Sibling', group: 'family', writeInverse: true },
	{ key: 'partner', inverse: 'partner', label: 'Partner', inverseLabel: 'Partner', group: 'personal', writeInverse: true, single: true, inverseSingle: true },
	{ key: 'friends', inverse: 'friends', label: 'Friend', inverseLabel: 'Friend', group: 'personal', writeInverse: true },
	{ key: 'colleagues', inverse: 'colleagues', label: 'Colleague', inverseLabel: 'Colleague', group: 'work', writeInverse: true },
	{ key: 'employer', inverse: 'employees', label: 'Employer', inverseLabel: 'Employee', group: 'work', writeInverse: true, single: true },
	{ key: 'projects', inverse: 'contributors', label: 'Project', inverseLabel: 'Contributor', group: 'project', writeInverse: true },
	{ key: 'organization', inverse: 'org_projects', label: 'Organization', inverseLabel: 'Project', group: 'project', writeInverse: false, single: true },
	{ key: 'owns', inverse: 'owner', label: 'Owns', inverseLabel: 'Owner', group: 'things', writeInverse: true },
	{ key: 'ecosystem', inverse: 'ecosystem_members', label: 'Ecosystem', inverseLabel: 'Ecosystem product', group: 'things', writeInverse: false, single: true },
	{ key: 'brand', inverse: 'products', label: 'Brand', inverseLabel: 'Product', group: 'things', writeInverse: false, single: true },
	{ key: 'events', inverse: 'participants', label: 'Event', inverseLabel: 'Participant', group: 'events', writeInverse: false },
	{ key: 'part_of', inverse: 'parts', label: 'Part of', inverseLabel: 'Has part', group: 'knowledge', writeInverse: true },
	{ key: 'uses', inverse: 'used_by', label: 'Uses', inverseLabel: 'Used by', group: 'knowledge', writeInverse: false },
	{ key: 'related', inverse: 'related', label: 'Related', inverseLabel: 'Related', group: 'knowledge', writeInverse: false },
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
];

export const GROUP_COLORS: Record<string, string> = {
	family: '#e8590c',
	personal: '#d6336c',
	work: '#1c7ed6',
	project: '#2f9e44',
	things: '#7048e8',
	events: '#f08c00',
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
};
