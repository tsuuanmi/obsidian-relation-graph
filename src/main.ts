import { Notice, Plugin, TFile, WorkspaceLeaf } from 'obsidian';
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
			const start = () => this.index.rebuild();
			// Wait for the metadata cache on a cold start.
			if (this.app.metadataCache.resolvedLinks && Object.keys(this.app.metadataCache.resolvedLinks).length) start();
			else this.registerEvent(this.app.metadataCache.on('resolved', () => { if (!this.index.ready) start(); }));
			this.registerEvent(this.app.metadataCache.on('changed', (file) => this.index.onChanged(file)));
			this.registerEvent(this.app.vault.on('delete', (f) => this.index.onDeleted(f.path)));
			this.registerEvent(this.app.vault.on('rename', (f, old) => { if (f instanceof TFile) this.index.onRenamed(f, old); }));
		});

		this.addRibbonIcon('waypoints', 'Relation graph', () => void this.openGraph());

		this.addCommand({ id: 'open-graph', name: 'Mở graph quan hệ của note hiện tại', callback: () => void this.openGraph() });
		this.addCommand({ id: 'open-panel', name: 'Mở panel quan hệ', callback: () => void this.openPanel() });
		this.addCommand({
			id: 'add-relation',
			name: 'Thêm quan hệ cho note hiện tại…',
			checkCallback: (checking) => {
				const f = this.app.workspace.getActiveFile();
				if (!f || f.extension !== 'md') return false;
				if (!checking) this.openAddRelation(f);
				return true;
			},
		});
		this.addCommand({
			id: 'check-vault',
			name: 'Kiểm tra toàn vault (xem trước, chưa ghi)',
			callback: () => new CheckModal(this.app, this.index.graph, (p) => this.index.canWrite(p), async () => {
				const r = await this.index.syncAll();
				new Notice(`Relation Graph: đã sửa ${r.changed} note${r.conflicts.length ? `, ${r.conflicts.length} xung đột không ghi đè` : ''}.`);
			}).open(),
		});

		this.addSettingTab(new RelationGraphSettingTab(this.app, this));
	}

	openAddRelation(file: TFile) {
		new KeyModal(this.app, this.index.ontology, (key) => {
			new NoteModal(this.app, file.path, this.index.ontology.labelOf(key), (target) => {
				void this.index.addRelation(file, key, target).then(() =>
					new Notice(`Đã thêm: ${target.basename} là ${this.index.ontology.labelOf(key)} của ${file.basename}`));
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
		this.settings = Object.assign({}, DEFAULT_SETTINGS, (await this.loadData()) as Partial<RelationGraphSettings>);
	}

	/** `reindex`: the ontology or display options changed. */
	async saveSettings(reindex = false) {
		await this.saveData(this.settings);
		if (reindex && this.index) this.index.reloadOntology();
	}
}
