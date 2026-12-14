import { App, Notice, PluginSettingTab, Setting } from 'obsidian';
import { DEFAULT_PAIRS, DEFAULT_RULES } from './core/defaults';
import type { InferenceRule, RelationPair } from './core/types';
import type RelationGraphPlugin from './main';

export interface RelationGraphSettings {
	pairs: RelationPair[];
	rules: InferenceRule[];
	/** Vault path of the file that holds every relation. */
	relationsFile: string;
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
	relationsFile: 'Resources/relations.json',
	hiddenFolders: [],
	showDerived: true,
	graphDepth: 1,
	collapseAbove: 8,
	layout: 'concentric',
	version: 4,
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
			.setName('Relations file')
			.setDesc('JSON file with every relation, one object per edge: {"from": "Note", "type": "employer", "to": "Other note"}. Created on the first "Add relation", with relations.schema.json next to it.')
			.addText((t) => t.setValue(s.relationsFile).onChange(async (v) => {
				s.relationsFile = v.trim() || DEFAULT_SETTINGS.relationsFile;
				await this.plugin.saveSettings(true);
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
			'key = the role of the second note for the first one, as stored in relations.json. inverse = the same relation seen from the other note. single = at most one per note. gender = gender of the note the key points to (picks father or mother).',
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
			.setDesc('Reset relation pairs and inference rules. relations.json is not touched.')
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
