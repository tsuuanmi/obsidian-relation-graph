import { RangeSetBuilder } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate } from '@codemirror/view';
import { editorInfoField } from 'obsidian';
import { parseRelations } from './core/relfile';
import type { RelationIndex } from './index';

/** Marks lines of the Relations file that the plugin cannot read, while you type. */
export function relationLint(index: RelationIndex) {
	return ViewPlugin.fromClass(
		class {
			decorations: DecorationSet;
			constructor(view: EditorView) {
				this.decorations = this.build(view);
			}
			update(u: ViewUpdate) {
				if (u.docChanged || u.viewportChanged) this.decorations = this.build(u.view);
			}
			build(view: EditorView): DecorationSet {
				const b = new RangeSetBuilder<Decoration>();
				const file = view.state.field(editorInfoField, false)?.file;
				if (!file || file.path !== index.path) return b.finish();
				const doc = view.state.doc;
				const { problems } = parseRelations(doc.toString(), (k) => index.ontology.isRelationKey(k));
				const byLine = new Map<number, string[]>();
				for (const p of problems) byLine.set(p.line, [...(byLine.get(p.line) ?? []), p.message]);
				for (const [line, msgs] of [...byLine].sort((a, c) => a[0] - c[0])) {
					if (line + 1 > doc.lines) continue;
					const l = doc.line(line + 1);
					b.add(l.from, l.from, Decoration.line({ class: 'relation-graph-bad-line', attributes: { title: msgs.join('\n'), 'data-rg-problem': msgs[0]! } }));
				}
				return b.finish();
			}
		},
		{ decorations: (v) => v.decorations },
	);
}
