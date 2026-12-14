import type { InferenceRule, RelationPair } from './types';

export const DEFAULT_PAIRS: RelationPair[] = [
	{ key: 'father', inverse: 'children', label: 'Bố', inverseLabel: 'Con', group: 'family', writeInverse: true, single: true, gender: 'male' },
	{ key: 'mother', inverse: 'children', label: 'Mẹ', inverseLabel: 'Con', group: 'family', writeInverse: true, single: true, gender: 'female' },
	{ key: 'parents', inverse: 'children', label: 'Bố/Mẹ', inverseLabel: 'Con', group: 'family', writeInverse: true },
	{ key: 'spouse', inverse: 'spouse', label: 'Vợ/Chồng', inverseLabel: 'Vợ/Chồng', group: 'family', writeInverse: true, single: true, inverseSingle: true },
	{ key: 'siblings', inverse: 'siblings', label: 'Anh/chị/em', inverseLabel: 'Anh/chị/em', group: 'family', writeInverse: true },
	{ key: 'partner', inverse: 'partner', label: 'Người yêu', inverseLabel: 'Người yêu', group: 'personal', writeInverse: true, single: true, inverseSingle: true },
	{ key: 'friends', inverse: 'friends', label: 'Bạn', inverseLabel: 'Bạn', group: 'personal', writeInverse: true },
	{ key: 'colleagues', inverse: 'colleagues', label: 'Đồng nghiệp', inverseLabel: 'Đồng nghiệp', group: 'work', writeInverse: true },
	{ key: 'employer', inverse: 'employees', label: 'Nơi làm việc', inverseLabel: 'Nhân viên', group: 'work', writeInverse: true, single: true },
	{ key: 'projects', inverse: 'contributors', label: 'Dự án', inverseLabel: 'Người tham gia', group: 'project', writeInverse: true },
	{ key: 'organization', inverse: 'org_projects', label: 'Thuộc tổ chức', inverseLabel: 'Dự án của tổ chức', group: 'project', writeInverse: false, single: true },
	{ key: 'owns', inverse: 'owner', label: 'Đang sở hữu', inverseLabel: 'Chủ sở hữu', group: 'things', writeInverse: true },
	{ key: 'ecosystem', inverse: 'ecosystem_members', label: 'Hệ sinh thái', inverseLabel: 'Sản phẩm trong hệ sinh thái', group: 'things', writeInverse: false, single: true },
	{ key: 'brand', inverse: 'products', label: 'Hãng', inverseLabel: 'Sản phẩm', group: 'things', writeInverse: false, single: true },
	{ key: 'events', inverse: 'participants', label: 'Sự kiện đã tham gia', inverseLabel: 'Người tham gia', group: 'events', writeInverse: false },
	{ key: 'part_of', inverse: 'parts', label: 'Là một phần của', inverseLabel: 'Gồm có', group: 'knowledge', writeInverse: true },
	{ key: 'uses', inverse: 'used_by', label: 'Dùng', inverseLabel: 'Được dùng bởi', group: 'knowledge', writeInverse: false },
	{ key: 'related', inverse: 'related', label: 'Liên quan', inverseLabel: 'Liên quan', group: 'knowledge', writeInverse: false },
];

export const DEFAULT_RULES: InferenceRule[] = [
	{ path: ['father', 'children'], label: 'Anh/chị/em' },
	{ path: ['mother', 'children'], label: 'Anh/chị/em' },
	{ path: ['father', 'father'], label: 'Ông nội' },
	{ path: ['father', 'mother'], label: 'Bà nội' },
	{ path: ['mother', 'father'], label: 'Ông ngoại' },
	{ path: ['mother', 'mother'], label: 'Bà ngoại' },
	{ path: ['children', 'children'], label: 'Cháu' },
	{ path: ['siblings', 'children'], label: 'Cháu' },
	{ path: ['siblings', 'spouse'], label: 'Anh/chị/em dâu, rể' },
	{ path: ['employer', 'employees'], label: 'Đồng nghiệp', group: 'work' },
	{ path: ['projects', 'contributors'], label: 'Cùng dự án', group: 'project' },
	{ path: ['owns', 'ecosystem'], label: 'Dùng hệ sinh thái', group: 'things' },
	{ path: ['employer', 'org_projects'], label: 'Dự án ở nơi làm việc', group: 'work' },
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
	family: 'Gia đình',
	personal: 'Cá nhân',
	work: 'Công việc',
	project: 'Dự án',
	things: 'Đồ vật',
	events: 'Sự kiện',
	knowledge: 'Kiến thức',
};
