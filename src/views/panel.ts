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
	getDisplayText() { return 'Quan hệ'; }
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
			el.createEl('p', { text: 'Mở một note để xem quan hệ.', cls: 'relation-graph-muted' });
			return;
		}
		const head = el.createDiv({ cls: 'relation-graph-panel-head' });
		head.createEl('h4', { text: file.basename });
		const actions = head.createDiv({ cls: 'relation-graph-actions' });
		actions.createEl('button', { text: 'Thêm quan hệ' }).onclick = () => this.plugin.openAddRelation(file);
		actions.createEl('button', { text: 'Graph' }).onclick = () => void this.plugin.openGraph(file.path);

		const g = this.plugin.index.graph;
		const hidden = this.plugin.settings.hiddenFolders;
		const visible = (v: ViewEdge) => !hidden.some((h) => v.other.startsWith(h));
		const direct = g.neighbours(file.path).filter(visible);
		const derived = this.plugin.settings.showDerived ? g.infer(file.path, this.plugin.settings.rules).filter(visible) : [];
		if (!direct.length && !derived.length) {
			el.createEl('p', { text: 'Chưa có quan hệ có loại. Dùng "Thêm quan hệ" hoặc thêm key như employer, father vào frontmatter.', cls: 'relation-graph-muted' });
			return;
		}
		const missing = new Set(g.missing().filter((m) => m.path === file.path || m.target === file.path).map((m) => m.edge.id));
		this.section(el, direct, missing);
		if (derived.length) {
			el.createEl('h5', { text: 'Suy ra', cls: 'relation-graph-derived-title' });
			this.section(el, derived, new Set());
		}
		for (const c of g.conflicts().filter((c) => c.path === file.path)) {
			el.createEl('p', { text: `Xung đột: ${c.key} có ${c.targets.length} giá trị`, cls: 'relation-graph-warning' });
		}
	}

	private section(el: HTMLElement, list: ViewEdge[], missing: Set<string>) {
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
				if (v.derived && v.via) li.createSpan({ text: ` qua ${basename(v.via)}`, cls: 'relation-graph-muted' });
				else if (v.backLabel) li.createSpan({ text: ` · mình là ${v.backLabel.toLowerCase()}`, cls: 'relation-graph-muted' });
				if (missing.has(v.edgeId)) li.createSpan({ text: ' · thiếu chiều ngược', cls: 'relation-graph-warning' });
			}
		}
	}
}

export const basename = (p: string) => p.replace(/^.*\//, '').replace(/\.md$/, '');
