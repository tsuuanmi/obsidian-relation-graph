import cytoscape, { Core, ElementDefinition } from 'cytoscape';
import { ItemView, TFile, WorkspaceLeaf } from 'obsidian';
import { GROUP_LABELS } from '../core/defaults';
import { isUnresolved, UNRESOLVED, ViewEdge } from '../core/types';
import type RelationGraphPlugin from '../main';
import { basename } from './panel';

export const GRAPH_VIEW = 'relation-graph-graph';

/** Ego graph: the centre note, its typed edges out to `depth`, labels for both directions. */
export class RelationGraphView extends ItemView {
	private cy: Core | null = null;
	private center: string | null = null;
	private follow = true;
	private expanded = new Set<string>();
	private hiddenGroups = new Set<string>();
	private canvasEl!: HTMLElement;
	private toolbarEl!: HTMLElement;
	private timer = 0;

	constructor(leaf: WorkspaceLeaf, private plugin: RelationGraphPlugin) {
		super(leaf);
	}

	getViewType() { return GRAPH_VIEW; }
	getDisplayText() { return this.center ? `Relations: ${basename(this.center)}` : 'Relation graph'; }
	getIcon() { return 'waypoints'; }

	setCenter(path: string) {
		this.center = path;
		this.expanded.clear();
		this.draw();
	}

	async onOpen() {
		this.contentEl.empty();
		this.contentEl.addClass('relation-graph-view');
		this.toolbarEl = this.contentEl.createDiv({ cls: 'relation-graph-toolbar' });
		this.canvasEl = this.contentEl.createDiv({ cls: 'relation-graph-canvas' });
		this.registerEvent(this.app.workspace.on('file-open', (f: TFile | null) => {
			if (this.follow && f && f.extension === 'md' && f.path !== this.center) this.setCenter(f.path);
		}));
		this.registerEvent(this.plugin.index.on('updated', () => {
			window.clearTimeout(this.timer);
			this.timer = window.setTimeout(() => this.draw(), 400);
		}));
		this.registerEvent(this.app.workspace.on('css-change', () => this.draw()));
		if (!this.center) this.center = this.app.workspace.getActiveFile()?.path ?? null;
		this.draw();
	}

	async onClose() {
		this.cy?.destroy();
		this.cy = null;
	}

	onResize() {
		const cy = this.cy;
		if (!cy || !this.canvasEl.clientWidth || !this.canvasEl.clientHeight) return;
		cy.resize();
		// A view drawn while hidden (zero size) was laid out on a point; redo it now.
		if (this.needsLayout) this.runLayout();
		else cy.fit(undefined, 40);
	}

	private needsLayout = false;

	private runLayout() {
		const cy = this.cy;
		if (!cy) return;
		if (!this.canvasEl.clientWidth || !this.canvasEl.clientHeight) {
			this.needsLayout = true;
			return;
		}
		this.needsLayout = false;
		cy.resize();
		cy.layout(this.layout()).run();
	}

	private toolbar() {
		const t = this.toolbarEl;
		t.empty();
		const s = this.plugin.settings;
		const depth = t.createEl('select');
		for (const d of [1, 2, 3]) depth.createEl('option', { text: `Depth ${d}`, value: String(d) });
		depth.value = String(s.graphDepth);
		depth.onchange = async () => { s.graphDepth = Number(depth.value); await this.plugin.saveSettings(); this.draw(); };

		const layout = t.createEl('select');
		for (const [v, n] of [['concentric', 'Circle'], ['cose', 'Force'], ['breadthfirst', 'Tree']]) layout.createEl('option', { text: n, value: v });
		layout.value = s.layout;
		layout.onchange = async () => { s.layout = layout.value as typeof s.layout; await this.plugin.saveSettings(); this.draw(); };

		this.check(t, 'Inferred', s.showDerived, async (v) => { s.showDerived = v; await this.plugin.saveSettings(); this.draw(); });
		this.check(t, 'Follow active note', this.follow, (v) => { this.follow = v; });

		const groups = new Set(this.plugin.settings.pairs.map((p) => p.group));
		for (const g of groups) {
			const chip = t.createEl('button', { text: GROUP_LABELS[g] ?? g, cls: 'relation-graph-chip' });
			if (this.hiddenGroups.has(g)) chip.addClass('is-off');
			chip.onclick = () => {
				if (this.hiddenGroups.has(g)) this.hiddenGroups.delete(g); else this.hiddenGroups.add(g);
				this.draw();
			};
		}
		t.createEl('button', { text: 'Re-layout' }).onclick = () => this.runLayout();
	}

	private check(el: HTMLElement, label: string, value: boolean, onChange: (v: boolean) => void | Promise<void>) {
		const l = el.createEl('label', { cls: 'relation-graph-check' });
		const c = l.createEl('input', { type: 'checkbox' });
		c.checked = value;
		c.onchange = () => void onChange(c.checked);
		l.appendText(label);
	}

	private elements(): ElementDefinition[] {
		const center = this.center!;
		const s = this.plugin.settings;
		const g = this.plugin.index.graph;
		const hidden = (p: string) => s.hiddenFolders.some((h) => p.startsWith(h));
		const nodes = new Map<string, ElementDefinition>();
		const edges = new Map<string, ElementDefinition>();
		const depthOf = new Map<string, number>([[center, 0]]);
		const addNode = (id: string, extra: Record<string, unknown> = {}) => {
			if (nodes.has(id)) return;
			const unresolved = isUnresolved(id);
			nodes.set(id, {
				data: { id, label: unresolved ? id.slice(UNRESOLVED.length) : basename(id), kind: id === center ? 'center' : unresolved ? 'unresolved' : 'note', ...extra },
			});
		};
		addNode(center);
		let frontier = [center];
		for (let d = 1; d <= s.graphDepth; d++) {
			const next: string[] = [];
			for (const n of frontier) {
				const views = g.neighbours(n).filter((v) => !this.hiddenGroups.has(v.group) && !hidden(v.other));
				const byKey = new Map<string, ViewEdge[]>();
				for (const v of views) byKey.set(v.key, [...(byKey.get(v.key) ?? []), v]);
				for (const [key, list] of byKey) {
					const fresh = list.filter((v) => !edges.has(v.edgeId));
					const clusterId = `cluster|${n}|${key}`;
					if (fresh.length > s.collapseAbove && !this.expanded.has(clusterId)) {
						addNode(clusterId, { label: `+${fresh.length} ${list[0]!.label}`, kind: 'cluster' });
						edges.set(clusterId, { data: { id: `e|${clusterId}`, source: n, target: clusterId, group: list[0]!.group, label: '' } });
						continue;
					}
					for (const v of fresh) {
						addNode(v.other);
						// One edge per direction: n -> other says what other is to n, and back.
						edges.set(v.edgeId, { data: { id: `${v.edgeId}|fwd`, source: n, target: v.other, group: v.group, label: v.label } });
						edges.set(`${v.edgeId}|back`, { data: { id: `${v.edgeId}|back`, source: v.other, target: n, group: v.group, label: v.backLabel } });
						if (!depthOf.has(v.other) && !isUnresolved(v.other)) {
							depthOf.set(v.other, d);
							next.push(v.other);
						}
					}
				}
			}
			frontier = next;
		}
		if (s.showDerived) {
			for (const v of g.infer(center, s.rules)) {
				if (this.hiddenGroups.has(v.group) || hidden(v.other)) continue;
				addNode(v.other);
				edges.set(v.edgeId, { data: { id: v.edgeId, source: center, target: v.other, group: v.group, label: v.label, derived: 1 } });
			}
		}
		return [...nodes.values(), ...edges.values()];
	}

	private draw() {
		if (!this.canvasEl) return;
		this.toolbar();
		this.cy?.destroy();
		this.cy = null;
		this.canvasEl.empty();
		if (!this.center) {
			this.canvasEl.createEl('p', { text: 'Open a note to see its relation graph.', cls: 'relation-graph-muted' });
			return;
		}
		(this.leaf as unknown as { updateHeader?: () => void }).updateHeader?.();
		// CSS variables can hold other var() references; let the browser resolve them to rgb().
		const probe = document.body.createDiv();
		const v = (n: string, f: string) => {
			probe.style.color = f;
			probe.style.color = `var(${n})`;
			return getComputedStyle(probe).color || f;
		};
		const text = v('--text-normal', '#222');
		const muted = v('--text-muted', '#888');
		const bg = v('--background-primary', '#fff');
		const bg2 = v('--background-secondary', '#f4f4f4');
		const accent = v('--interactive-accent', '#7c3aed');
		const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
		probe.remove();
		const line = v('--text-faint', '#aaa');

		const cy = cytoscape({
			container: this.canvasEl,
			elements: this.elements(),
			wheelSensitivity: 0.3,
			style: [
				{ selector: 'node', style: {
					'label': 'data(label)', 'color': text, 'font-family': font, 'font-size': 12,
					'text-valign': 'center', 'text-halign': 'center', 'text-wrap': 'wrap', 'text-max-width': '110px',
					'shape': 'round-rectangle', 'width': 'label', 'height': 'label', 'padding': '10px',
					'background-color': bg2, 'border-width': 1, 'border-color': muted,
				} },
				{ selector: 'node[kind = "center"]', style: { 'border-width': 2, 'border-color': accent, 'font-weight': 'bold' } },
				{ selector: 'node[kind = "unresolved"]', style: { 'border-style': 'dashed', 'color': muted } },
				{ selector: 'node[kind = "cluster"]', style: { 'shape': 'ellipse', 'border-style': 'dotted', 'color': muted } },
				{ selector: 'edge', style: {
					'curve-style': 'bezier', 'control-point-step-size': 46, 'width': 1.2, 'line-color': line,
					'label': 'data(label)', 'font-size': 10, 'font-family': font, 'color': muted,
					'text-background-color': bg, 'text-background-opacity': 0.9, 'text-background-padding': '2px',
					'text-rotation': 'autorotate',
					'target-arrow-shape': 'triangle', 'target-arrow-color': line, 'arrow-scale': 1,
				} },
				{ selector: 'edge[derived]', style: { 'line-style': 'dashed', 'line-dash-pattern': [4, 4] } },
				{ selector: 'node:selected, node.is-hover', style: { 'border-color': accent } },
				{ selector: 'edge.is-near', style: { 'line-color': accent, 'target-arrow-color': accent, 'color': text, 'width': 1.6 } },
			],
			layout: this.layout(),
		});
		cy.on('tap', 'node', (ev) => {
			const node = ev.target as cytoscape.NodeSingular;
			const id = node.id();
			const kind = String(node.data('kind'));
			if (kind === 'cluster') { this.expanded.add(id); this.draw(); return; }
			if (kind === 'unresolved') return;
			const oe = ev.originalEvent as MouseEvent | undefined;
			if (oe && (oe.ctrlKey || oe.metaKey)) { void this.app.workspace.openLinkText(id, '', true); return; }
			if (id !== this.center) this.setCenter(id);
		});
		cy.on('mouseover', 'node', (ev) => {
			const node = ev.target as cytoscape.NodeSingular;
			node.addClass('is-hover');
			node.connectedEdges().addClass('is-near');
		});
		cy.on('mouseout', 'node', (ev) => {
			const node = ev.target as cytoscape.NodeSingular;
			node.removeClass('is-hover');
			node.connectedEdges().removeClass('is-near');
		});
		cy.on('dbltap', 'node', (ev) => {
			const node = ev.target as cytoscape.NodeSingular;
			const kind = String(node.data('kind'));
			if (kind === 'note' || kind === 'center') void this.app.workspace.openLinkText(node.id(), '', false);
		});
		this.cy = cy;
		// The container may get its size only after this frame; lay out again once it has.
		window.requestAnimationFrame(() => {
			if (this.cy === cy) this.runLayout();
		});
	}

	private layout(): cytoscape.LayoutOptions {
		const l = this.plugin.settings.layout;
		if (l === 'breadthfirst') return { name: 'breadthfirst', fit: true, padding: 40, roots: [this.center!], directed: false, spacingFactor: 1.4, animate: false };
		if (l === 'concentric') {
			return { name: 'concentric', animate: false, minNodeSpacing: 90, fit: true, padding: 40, concentric: (n) => (n.data('kind') === 'center' ? 10 : 1), levelWidth: () => 1 };
		}
		return { name: 'cose', animate: false, fit: true, idealEdgeLength: () => 260, nodeRepulsion: () => 400000, nodeOverlap: 40, gravity: 0.2, numIter: 2500, padding: 40 };
	}
}
