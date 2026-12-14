import { App, Notice, PluginSettingTab, Setting } from 'obsidian';
import { DEFAULT_PAIRS, DEFAULT_RULES } from './core/defaults';
import type { InferenceRule, RelationPair } from './core/types';
import type RelationGraphPlugin from './main';

export interface RelationGraphSettings {
	pairs: RelationPair[];
	rules: InferenceRule[];
	/** Write inverse keys automatically when a note changes. */
	autoSync: boolean;
	/** Folder prefixes the plugin never writes into. */
	noWriteFolders: string[];
	/** Folder prefixes hidden from the graph and panel. */
	hiddenFolders: string[];
	showDerived: boolean;
	graphDepth: number;
	collapseAbove: number;
	layout: 'cose' | 'breadthfirst' | 'concentric';
}

export const DEFAULT_SETTINGS: RelationGraphSettings = {
	pairs: DEFAULT_PAIRS,
	rules: DEFAULT_RULES,
	autoSync: false,
	noWriteFolders: ['Archives/', 'Journals/', 'Resources/'],
	hiddenFolders: [],
	showDerived: true,
	graphDepth: 1,
	collapseAbove: 8,
	layout: 'concentric',
};

export class RelationGraphSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: RelationGraphPlugin) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		const s = this.plugin.settings;
		containerEl.empty();

		new Setting(containerEl)
			.setName('Tự ghi chiều ngược')
			.setDesc('Khi một note thêm hoặc xoá quan hệ, tự sửa frontmatter của note bên kia (chỉ với các cặp có writeInverse). Nên chạy lệnh "Kiểm tra toàn vault" trước khi bật.')
			.addToggle((t) => t.setValue(s.autoSync).onChange(async (v) => {
				s.autoSync = v;
				await this.plugin.saveSettings();
			}));

		new Setting(containerEl)
			.setName('Không ghi vào các thư mục')
			.setDesc('Mỗi dòng một tiền tố đường dẫn. Plugin vẫn đọc các note này, chỉ không sửa chúng.')
			.addTextArea((t) => t.setValue(s.noWriteFolders.join('\n')).onChange(async (v) => {
				s.noWriteFolders = lines(v);
				await this.plugin.saveSettings();
			}));

		new Setting(containerEl)
			.setName('Ẩn khỏi graph và panel')
			.setDesc('Mỗi dòng một tiền tố đường dẫn, ví dụ Archives/.')
			.addTextArea((t) => t.setValue(s.hiddenFolders.join('\n')).onChange(async (v) => {
				s.hiddenFolders = lines(v);
				await this.plugin.saveSettings(true);
			}));

		new Setting(containerEl)
			.setName('Hiện quan hệ suy ra')
			.addToggle((t) => t.setValue(s.showDerived).onChange(async (v) => {
				s.showDerived = v;
				await this.plugin.saveSettings(true);
			}));

		new Setting(containerEl)
			.setName('Gom cạnh khi nhiều hơn')
			.setDesc('Một note có nhiều hơn số này cạnh cùng loại thì gom thành một node "+N", bấm để bung ra.')
			.addText((t) => t.setValue(String(s.collapseAbove)).onChange(async (v) => {
				const n = Number(v);
				if (Number.isFinite(n) && n > 0) {
					s.collapseAbove = n;
					await this.plugin.saveSettings(true);
				}
			}));

		jsonSetting(containerEl, 'Các cặp quan hệ (JSON)',
			'key = vai trò của note đích với note này. inverse = key ghi ở note kia. writeInverse=false: chỉ tính khi hiển thị. gender: giới tính của note mà key trỏ tới (dùng để chọn father/mother).',
			s.pairs, async (v) => {
				if (!Array.isArray(v) || !v.every(isPair)) throw new Error('Mỗi phần tử cần key, inverse, label, inverseLabel, group, writeInverse');
				s.pairs = v as RelationPair[];
				await this.plugin.saveSettings(true);
			});

		jsonSetting(containerEl, 'Quy tắc suy ra (JSON)',
			'path: [key1, key2] nhìn từ note trung tâm. Ví dụ ["owns", "ecosystem"] → "Dùng hệ sinh thái".',
			s.rules, async (v) => {
				if (!Array.isArray(v)) throw new Error('Cần một mảng');
				s.rules = v as InferenceRule[];
				await this.plugin.saveSettings(true);
			});

		new Setting(containerEl)
			.setName('Khôi phục mặc định')
			.setDesc('Đặt lại các cặp quan hệ và quy tắc suy ra. Không đụng tới note.')
			.addButton((b) => b.setButtonText('Khôi phục').onClick(async () => {
				s.pairs = DEFAULT_PAIRS;
				s.rules = DEFAULT_RULES;
				await this.plugin.saveSettings(true);
				this.display();
			}));
	}
}

const lines = (v: string) => v.split('\n').map((x) => x.trim()).filter(Boolean);

function isPair(p: unknown): boolean {
	const o = p as Record<string, unknown>;
	return !!o && typeof o.key === 'string' && typeof o.inverse === 'string' && typeof o.label === 'string'
		&& typeof o.inverseLabel === 'string' && typeof o.group === 'string' && typeof o.writeInverse === 'boolean';
}

function jsonSetting(el: HTMLElement, name: string, desc: string, value: unknown, save: (v: unknown) => Promise<void>) {
	const setting = new Setting(el).setName(name).setDesc(desc);
	setting.settingEl.addClass('relation-graph-json-setting');
	setting.addTextArea((t) => {
		t.inputEl.rows = 14;
		t.inputEl.addClass('relation-graph-json');
		t.setValue(JSON.stringify(value, null, 2));
		t.inputEl.addEventListener('blur', () => {
			try {
				void save(JSON.parse(t.getValue())).catch((e: Error) => new Notice(`Relation Graph: ${e.message}`));
			} catch (e) {
				new Notice(`Relation Graph: JSON không hợp lệ (${(e as Error).message})`);
			}
		});
	});
}
