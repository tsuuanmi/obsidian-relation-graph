import { Notice, Plugin, TFile, WorkspaceLeaf } from 'obsidian';
import { relationLint } from './editor';
import { RelationIndex } from './index';
import { CheckModal, KeyModal, NoteModal } from './modals';
import { DEFAULT_SETTINGS, RelationGraphSettings, RelationGraphSettingTab } from './settings';
import { GRAPH_VIEW, RelationGraphView } from './views/graph';
import { PANEL_VIEW, RelationPanelView } from './views/panel';

export default class RelationGraphPlugin extends Plugin {
	settings!: RelationGraphSettings;
	index!: RelationIndex;

	async onload() {
		await this.loadSettings();
		this.index = new RelationIndex(this.app, () => this.settings);

		this.registerView(PANEL_VIEW, (leaf) => new RelationPanelView(leaf, this));
		this.registerView(GRAPH_VIEW, (leaf) => new RelationGraphView(leaf, this));

		this.app.workspace.onLayoutReady(() => {
			const start = () => void this.index.rebuild();
			// Wait for the metadata cache on a cold start.
			if (this.app.metadataCache.resolvedLinks && Object.keys(this.app.metadataCache.resolvedLinks).length) start();
			else this.registerEvent(this.app.metadataCache.on('resolved', () => { if (!this.index.ready) start(); }));
			this.registerEvent(this.app.metadataCache.on('changed', (file) => this.index.onChanged(file)));
			this.registerEvent(this.app.vault.on('create', (f) => this.index.onFilesChanged(f)));
			this.registerEvent(this.app.vault.on('delete', (f) => this.index.onFilesChanged(f)));
			this.registerEvent(this.app.vault.on('rename', (f, old) => this.index.onFilesChanged(f, old)));
		});

		this.registerEditorExtension(relationLint(this.index));

		this.addRibbonIcon('waypoints', 'Relation graph', () => void this.openGraph());

		this.addCommand({ id: 'open-graph', name: 'Open relation graph for current note', callback: () => void this.openGraph() });
		this.addCommand({ id: 'open-panel', name: 'Open relations panel', callback: () => void this.openPanel() });
		this.addCommand({
			id: 'add-relation',
			name: 'Add relation to current note…',
			checkCallback: (checking) => {
				const f = this.app.workspace.getActiveFile();
				if (!f || f.extension !== 'md') return false;
				if (!checking) this.openAddRelation(f);
				return true;
			},
		});
		this.addCommand({ id: 'open-relations-file', name: 'Open Relations file', callback: () => void this.index.open() });
		this.addCommand({
			id: 'check-vault',
			name: 'Check relations',
			callback: () => new CheckModal(this.app, this.index, (line) => void this.index.open(line)).open(),
		});

		this.addSettingTab(new RelationGraphSettingTab(this.app, this));
	}

	openAddRelation(file: TFile) {
		new KeyModal(this.app, this.index.ontology, (key) => {
			new NoteModal(this.app, file.path, this.index.ontology.labelOf(key), (target) => {
				void this.index.addRelation(file, key, target).then((added) => new Notice(added
					? `Added: ${target.basename} is ${file.basename}'s ${this.index.ontology.labelOf(key).toLowerCase()}`
					: `Already there: ${target.basename} — ${file.basename}`));
			}).open();
		}).open();
	}

	async openGraph(path?: string) {
		const center = path ?? this.app.workspace.getActiveFile()?.path;
		let leaf: WorkspaceLeaf | undefined = this.app.workspace.getLeavesOfType(GRAPH_VIEW)[0];
		if (!leaf) {
			leaf = this.app.workspace.getLeaf('tab');
			await leaf.setViewState({ type: GRAPH_VIEW, active: true });
		}
		await this.app.workspace.revealLeaf(leaf);
		if (center && leaf.view instanceof RelationGraphView) leaf.view.setCenter(center);
	}

	async openPanel() {
		let leaf: WorkspaceLeaf | null | undefined = this.app.workspace.getLeavesOfType(PANEL_VIEW)[0];
		if (!leaf) {
			leaf = this.app.workspace.getRightLeaf(false);
			if (!leaf) return;
			await leaf.setViewState({ type: PANEL_VIEW, active: true });
		}
		await this.app.workspace.revealLeaf(leaf);
	}

	async loadSettings() {
		const saved = ((await this.loadData()) ?? {}) as Partial<RelationGraphSettings>;
		this.settings = Object.assign({}, DEFAULT_SETTINGS, saved);
		if ((saved.version ?? 1) < DEFAULT_SETTINGS.version) {
			// v1 shipped Vietnamese labels; take the new defaults.
			if ((saved.version ?? 1) < 2) {
				this.settings.pairs = DEFAULT_SETTINGS.pairs;
				this.settings.rules = DEFAULT_SETTINGS.rules;
			}
			// v3+ keeps relations in one file; drop the old frontmatter-sync options.
			const old = this.settings as unknown as Record<string, unknown>;
			delete old.autoSync;
			delete old.noWriteFolders;
			// v4 briefly used relations.json; v5 is back to a Markdown file.
			if (typeof old.relationsFile === 'string' && old.relationsFile.endsWith('.json')) this.settings.relationsFile = DEFAULT_SETTINGS.relationsFile;
			this.settings.version = DEFAULT_SETTINGS.version;
			await this.saveData(this.settings);
		}
	}

	/** `reindex`: the ontology or display options changed. */
	async saveSettings(reindex = false) {
		await this.saveData(this.settings);
		if (reindex && this.index) this.index.reloadOntology();
	}
}
