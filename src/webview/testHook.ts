import { EditorView } from '@codemirror/view';
import type { Mode } from '../shared/protocol';
import type { StutterProbe } from './stutterProbe';

interface TestHookDeps {
	editor: () => EditorView;
	mode: () => Mode;
	record: unknown;
	perf: StutterProbe;
}

/**
 * For the integration test, which clicks and types with real input through the DevTools protocol: where a character
 * is on screen, and what the editor holds. Read only, except `perf`, whose start() opens a measuring window.
 */
export function installTestHook({ editor, mode, record, perf }: TestHookDeps): void {
	(window as unknown as { __strdltnTest: unknown }).__strdltnTest = {
		mode,
		perf: { start: () => perf.start(), read: () => perf.read() },
		reveal: (position: number) => editor().dispatch({ effects: EditorView.scrollIntoView(position, { y: 'center' }) }),
		coords: (position: number) => {
			const box = editor().coordsAtPos(position);
			return box && { x: box.left + 1, y: (box.top + box.bottom) / 2 };
		},
		/** Where CodeMirror itself places a point, and what element is under it. */
		posAt: (x: number, y: number) => {
			const under = document.elementFromPoint(x, y) as HTMLElement | null;
			return { pos: editor().posAtCoords({ x, y }), under: under?.className || under?.tagName };
		},
		geometry,
		/** Asks CodeMirror to measure, and resolves two frames later when it has. */
		measure: () =>
			new Promise((done) => {
				editor().requestMeasure();
				requestAnimationFrame(() => requestAnimationFrame(done));
			}),
		text: () => editor().state.doc.toString(),
		/** A paste at the cursor, through CodeMirror's own handler. */
		paste: (text: string) => {
			const clipboardData = new DataTransfer();
			clipboardData.setData('text/plain', text);
			editor().contentDOM.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
		},
		scrollTo: (text: string, ms = 1800) => scrollTo(editor(), text, ms),
		head: () => editor().state.selection.main.head,
		focused: () => editor().hasFocus,
		record,
	};

	/** CodeMirror's stored top of the line of a position, against the line on screen. */
	function geometry(position: number) {
		const view = editor();
		const block = view.lineBlockAt(position);
		const node = view.domAtPos(position).node;
		const line = (node.nodeType === 1 ? (node as HTMLElement) : node.parentElement)?.closest('.cm-line');
		const canvases = [...view.contentDOM.querySelectorAll('canvas')].map((c) => `${c.id}:${Math.round(c.getBoundingClientRect().height)}@${c.parentElement?.className}`);
		return { stored: Math.round(block.top), real: line ? Math.round(line.getBoundingClientRect().top - view.documentTop) : null, canvases };
	}
}

/**
 * The element that scrolls: the editor grows with its text, so it is not CodeMirror's own scroller but the page in VS
 * Code, and an element around the editor in the web editor.
 */
function scrollerOf(view: EditorView): HTMLElement {
	for (let node: HTMLElement | null = view.scrollDOM; node; node = node.parentElement) {
		if (node.scrollHeight > node.clientHeight + 10 && node !== document.scrollingElement && /auto|scroll/.test(getComputedStyle(node).overflowY)) return node;
	}
	return document.scrollingElement as HTMLElement;
}

/**
 * Scrolls so the line that holds `text` sits a third of the way down, gliding over `ms` with an ease in and out, as a
 * hand on the wheel does; a reveal jumps.
 */
function scrollTo(view: EditorView, text: string, ms: number): Promise<boolean> {
	return new Promise<boolean>((done) => {
		const at = view.state.doc.toString().indexOf(text);
		if (at < 0) return done(false);
		const scroller = scrollerOf(view);
		const isPage = scroller === document.scrollingElement;
		const top = isPage ? 0 : scroller.getBoundingClientRect().top;
		const height = isPage ? window.innerHeight : scroller.clientHeight;
		const lineY = view.documentTop + view.lineBlockAt(at).top;
		const from = scroller.scrollTop;
		const to = Math.max(0, from + lineY - (top + height / 3));
		const start = performance.now();
		const step = (now: number) => {
			const t = Math.min(1, (now - start) / ms);
			const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
			scroller.scrollTop = from + (to - from) * eased;
			if (t < 1) requestAnimationFrame(step);
			else done(true);
		};
		requestAnimationFrame(step);
	});
}
