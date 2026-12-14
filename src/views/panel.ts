import { ItemView, TFile, WorkspaceLeaf } from 'obsidian';
import { GROUP_COLORS } from '../core/defaults';
import { isUnresolved, UNRESOLVED, ViewEdge } from '../core/types';
import type RelationGraphPlugin from '../main';

export const PANEL_VIEW = 'relation-graph-panel';

/** Sidebar list of every relation of the active note, grouped by label. */
export class RelationPanelView extends ItemView {
	private file: TFile | null = null;

	constructor(leaf: WorkspaceLeaf, private plugin: RelationGraphPlugin) {
		super(leaf);
	}

	getViewType() { return PANEL_VIEW; }
	getDisplayText() { return 'Relations'; }
	getIcon() { return 'git-fork'; }

	async onOpen() {
		this.registerEvent(this.app.workspace.on('active-leaf-change', () => this.refresh()));
		this.registerEvent(this.plugin.index.on('updated', () => this.refresh()));
		this.refresh();
	}

	refresh() {
		const active = this.app.workspace.getActiveFile();
		if (active && active.extension === 'md') this.file = active;
		this.render();
	}

	private render() {
		const el = this.contentEl;
		el.empty();
		el.addClass('relation-graph-panel');
		const file = this.file;
		if (!file) {
			el.createEl('p', { text: 'Open a note to see its relations.', cls: 'relation-graph-muted' });
			return;
		}
		const head = el.createDiv({ cls: 'relation-graph-panel-head' });
		head.createEl('h4', { text: file.basename });
		const actions = head.createDiv({ cls: 'relation-graph-actions' });
		actions.createEl('button', { text: 'Add relation' }).onclick = () => this.plugin.openAddRelation(file);
		actions.createEl('button', { text: 'Graph' }).onclick = () => void this.plugin.openGraph(file.path);
		actions.createEl('button', { text: 'JSON' }).onclick = () => this.plugin.index.openFile();

		const g = this.plugin.index.graph;
		const hidden = this.plugin.settings.hiddenFolders;
		const visible = (v: ViewEdge) => !hidden.some((h) => v.other.startsWith(h));
		const direct = g.neighbours(file.path).filter(visible);
		const derived = this.plugin.settings.showDerived ? g.infer(file.path, this.plugin.settings.rules).filter(visible) : [];
		if (!direct.length && !derived.length) {
			el.createEl('p', { text: 'No typed relations yet. Use "Add relation".', cls: 'relation-graph-muted' });
			return;
		}
		this.section(el, direct);
		if (derived.length) {
			el.createEl('h5', { text: 'Inferred', cls: 'relation-graph-derived-title' });
			this.section(el, derived);
		}
		for (const c of g.conflicts().filter((c) => c.path === file.path)) {
			el.createEl('p', { text: `Conflict: ${this.plugin.index.ontology.labelOf(c.key)} has ${c.targets.length} notes`, cls: 'relation-graph-warning' });
		}
	}

	private section(el: HTMLElement, list: ViewEdge[]) {
		const index = this.plugin.index;
		const byLabel = new Map<string, ViewEdge[]>();
		for (const v of list) byLabel.set(v.label, [...(byLabel.get(v.label) ?? []), v]);
		for (const [label, items] of byLabel) {
			const box = el.createDiv({ cls: 'relation-graph-group' });
			const title = box.createDiv({ cls: 'relation-graph-label' });
			title.style.borderLeftColor = GROUP_COLORS[items[0]!.group] ?? 'var(--text-muted)';
			title.setText(label);
			const ul = box.createEl('ul');
			for (const v of items) {
				const li = ul.createEl('li');
				const name = isUnresolved(v.other) ? v.other.slice(UNRESOLVED.length) : basename(v.other);
				const a = li.createEl('a', { text: name, cls: isUnresolved(v.other) ? 'relation-graph-unresolved' : 'internal-link' });
				a.onclick = (ev) => {
					ev.preventDefault();
					if (!isUnresolved(v.other)) void this.app.workspace.openLinkText(v.other, '', ev.ctrlKey || ev.metaKey);
				};
				if (v.derived && v.via) li.createSpan({ text: ` via ${basename(v.via)}`, cls: 'relation-graph-muted' });
				else if (v.backLabel) li.createSpan({ text: ` · this note is the ${v.backLabel.toLowerCase()}`, cls: 'relation-graph-muted' });
				const edge = v.derived ? undefined : index.graph.edges.get(v.edgeId);
				if (!edge) continue;
				const stored = index.entry(edge);
				const when = [stored?.since, stored?.until].some(Boolean) ? `${stored?.since ?? '…'}–${stored?.until ?? ''}` : '';
				const meta = [when, stored?.comment].filter(Boolean).join(' · ');
				if (meta) li.createDiv({ text: meta, cls: 'relation-graph-muted relation-graph-meta' });
				const tools = li.createSpan({ cls: 'relation-graph-item-tools' });
				const del = tools.createEl('a', { text: '×', cls: 'relation-graph-tool', attr: { 'aria-label': 'Remove this relation' } });
				del.onclick = (ev) => { ev.preventDefault(); void index.removeEdge(edge); };
			}
		}
	}
}

export const basename = (p: string) => p.replace(/^.*\//, '').replace(/\.md$/, '');
