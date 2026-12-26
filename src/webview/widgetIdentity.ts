// The inline widgets of a song (`._scope()`, `._pianoroll()`...) told apart by their canvas. Upstream's BlockWidget
// (@strudel/codemirror 1.3.0, widget.mjs) says that every widget equals every other (`eq() { return true }`), so with
// two of them CodeMirror keeps the element of one for the other. A canvas is then in two places of its tree, and the
// lines between them are not drawn: the code of the second part is gone from the editor.
import { getWidgetID } from '@strudel/transpiler';

interface InlineWidget {
	widgetConfig: unknown;
}

/** Makes two widgets equal only when they stand for the same canvas. `widget` is upstream's class. */
export function installWidgetIdentity(widget: { prototype: object }): void {
	(widget.prototype as { eq: unknown }).eq = function (this: InlineWidget, other: InlineWidget): boolean {
		return getWidgetID(this.widgetConfig) === getWidgetID(other.widgetConfig);
	};
}
