import { App, Notice, PluginSettingTab, Setting } from 'obsidian';
import { DEFAULT_PAIRS, DEFAULT_RULES } from './core/defaults';
import type { InferenceRule, RelationPair } from './core/types';
import type RelationGraphPlugin from './main';

export interface RelationGraphSettings {
	pairs: RelationPair[];
	rules: InferenceRule[];
	/** Top-level heading that holds a note's relations. */
	heading: string;
	/** Folder prefixes the plugin reads but never writes into. */
	noWriteFolders: string[];
	/** Folder prefixes hidden from the graph and panel. */
	hiddenFolders: string[];
	showDerived: boolean;
	graphDepth: number;
	collapseAbove: number;
	layout: 'cose' | 'breadthfirst' | 'concentric';
	/** Bumped when the default pairs change; older saved pairs are replaced. */
	version: number;
}

export const DEFAULT_SETTINGS: RelationGraphSettings = {
	pairs: DEFAULT_PAIRS,
	rules: DEFAULT_RULES,
	heading: 'Relations',
	noWriteFolders: ['Journals/'],
	hiddenFolders: [],
	showDerived: true,
	graphDepth: 1,
	collapseAbove: 8,
	layout: 'concentric',
	version: 7,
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
			.setName('Relations heading')
			.setDesc('Top-level heading in each note that lists its relations, one per line: - key [[Other note]] (since:: 2024) (comment:: …).')
			.addText((t) => t.setValue(s.heading).onChange(async (v) => {
				s.heading = v.trim() || DEFAULT_SETTINGS.heading;
				await this.plugin.saveSettings(true);
			}));

		new Setting(containerEl)
			.setName('Read-only folders')
			.setDesc('One path prefix per line. Relations in these notes are read but the plugin never writes there.')
			.addTextArea((t) => t.setValue(s.noWriteFolders.join('\n')).onChange(async (v) => {
				s.noWriteFolders = lines(v);
				await this.plugin.saveSettings();
			}));

		new Setting(containerEl)
			.setName('Hidden folders')
			.setDesc('One path prefix per line, e.g. Archives/. Hidden from the graph and the panel.')
			.addTextArea((t) => t.setValue(s.hiddenFolders.join('\n')).onChange(async (v) => {
				s.hiddenFolders = lines(v);
				await this.plugin.saveSettings(true);
			}));

		new Setting(containerEl)
			.setName('Show inferred relations')
			.addToggle((t) => t.setValue(s.showDerived).onChange(async (v) => {
				s.showDerived = v;
				await this.plugin.saveSettings(true);
			}));

		new Setting(containerEl)
			.setName('Collapse edges above')
			.setDesc('More edges of one type than this are grouped into a "+N" node; click it to expand.')
			.addText((t) => t.setValue(String(s.collapseAbove)).onChange(async (v) => {
				const n = Number(v);
				if (Number.isFinite(n) && n > 0) {
					s.collapseAbove = n;
					await this.plugin.saveSettings(true);
				}
			}));

		jsonSetting(containerEl, 'Relation pairs (JSON)',
			'key = the role of the second note for the first one, as written in a note\'s Relations section. inverse = the same relation seen from the other note. single = at most one per note. gender = gender of the note the key points to (picks father or mother).',
			s.pairs, async (v) => {
				if (!Array.isArray(v) || !v.every(isPair)) throw new Error('Each item needs key, inverse, label, inverseLabel and group');
				s.pairs = v as RelationPair[];
				await this.plugin.saveSettings(true);
			});

		jsonSetting(containerEl, 'Inference rules (JSON)',
			'path: [key1, key2] seen from the centre note, e.g. ["owns", "ecosystem"] → "Uses ecosystem".',
			s.rules, async (v) => {
				if (!Array.isArray(v)) throw new Error('Expected an array');
				s.rules = v as InferenceRule[];
				await this.plugin.saveSettings(true);
			});

		new Setting(containerEl)
			.setName('Restore defaults')
			.setDesc('Reset relation pairs and inference rules. Notes are not touched.')
			.addButton((b) => b.setButtonText('Restore').onClick(async () => {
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
		&& typeof o.inverseLabel === 'string' && typeof o.group === 'string';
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
				new Notice(`Relation Graph: invalid JSON (${(e as Error).message})`);
			}
		});
	});
}
