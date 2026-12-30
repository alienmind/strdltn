// The column of line actions in the Strudel editor: M, S, C and clip buttons beside each line of a part. The buttons
// come from src/shared/lineActions.ts.
import { type Extension, Prec, StateEffect } from '@codemirror/state';
import { type EditorView, gutter, GutterMarker, gutters } from '@codemirror/view';
import { isTouch } from '../ui/touch';
import { type LineAction, lineActionMap } from '../shared/lineActions';
import type { FromWebview } from '../shared/protocol';
import { PausedRead } from './pausedRead';

class LineActionsMarker extends GutterMarker {
	readonly chain: number | undefined;
	readonly muted: boolean;
	readonly solo: boolean;
	readonly color: string | undefined;
	readonly sliderFrom: number | undefined;
	readonly cc: number | undefined;
	readonly learning: boolean;
	readonly clip: LineAction['clip'];

	constructor(action: LineAction, learning = false) {
		super();
		this.chain = action.chain;
		this.muted = !!action.muted;
		this.solo = !!action.solo;
		this.color = action.color;
		this.sliderFrom = action.sliderFrom;
		this.cc = action.cc;
		this.learning = learning;
		this.clip = action.clip;
	}

	eq(other: LineActionsMarker): boolean {
		return (
			other.chain === this.chain &&
			other.muted === this.muted &&
			other.solo === this.solo &&
			other.color === this.color &&
			other.sliderFrom === this.sliderFrom &&
			other.cc === this.cc &&
			other.learning === this.learning &&
			other.clip === this.clip
		);
	}

	toDOM(): Node {
		const row = document.createElement('span');
		row.className = 'strdltn-act-row';

		const bar = document.createElement('span');
		bar.className = 'strdltn-act-color';
		if (this.color) bar.style.background = this.color;
		row.appendChild(bar);

		if (this.chain !== undefined) {
			const m = document.createElement('span');
			m.className = `strdltn-act strdltn-act-m${this.muted ? ' on' : ''}`;
			m.textContent = 'M';
			m.dataset.chain = String(this.chain);
			m.title = this.muted ? 'Unmute chain (M)' : 'Mute chain (M)';
			row.appendChild(m);

			const s = document.createElement('span');
			s.className = `strdltn-act strdltn-act-s${this.solo ? ' on' : ''}`;
			s.textContent = 'S';
			s.dataset.chain = String(this.chain);
			s.title = this.solo ? 'Unsolo chain (S)' : 'Solo chain (S)';
			row.appendChild(s);
		} else {
			const gapM = document.createElement('span');
			gapM.className = 'strdltn-act-gap';
			const gapS = document.createElement('span');
			gapS.className = 'strdltn-act-gap';
			row.append(gapM, gapS);
		}

		if (this.sliderFrom !== undefined) {
			const c = document.createElement('span');
			c.className = `strdltn-act strdltn-act-c${this.learning ? ' learning' : this.cc === undefined ? '' : ' on'}`;
			c.textContent = 'C';
			c.dataset.from = String(this.sliderFrom);
			c.title = this.learning
				? 'MIDI Capture (C): listening... turn a knob on your MIDI controller'
				: this.cc === undefined
					? 'MIDI Capture (C): click, then turn a knob on your MIDI controller to map this slider'
					: `MIDI Capture (CC ${this.cc}): mapped - click to unmap`;
			row.appendChild(c);
		} else {
			const gapC = document.createElement('span');
			gapC.className = 'strdltn-act-gap';
			row.appendChild(gapC);
		}

		if (this.clip && this.chain !== undefined) {
			const e = document.createElement('span');
			e.className = `strdltn-act strdltn-act-e`;
			e.dataset.chain = String(this.chain);
			// Drawn, not a letter: the column already has M, S and C, and a note or a pad grid says more than a fourth letter.
			e.innerHTML = this.clip === 'melody' ? CLIP_MELODY_ICON : CLIP_DRUMS_ICON;
			e.title = this.clip === 'melody' ? 'Open the piano roll of this part' : 'Open the step sequencer of this part';
			row.appendChild(e);
		} else {
			const gapE = document.createElement('span');
			gapE.className = 'strdltn-act-gap';
			row.appendChild(gapE);
		}

		return row;
	}
}

/** Three notes at different heights and lengths: a piano roll. */
const CLIP_MELODY_ICON =
	'<svg width="11" height="11" viewBox="0 0 11 11" fill="currentColor"><rect x="0.5" y="7" width="4" height="2" rx="0.6"/><rect x="3.5" y="4" width="3.5" height="2" rx="0.6"/><rect x="6.5" y="1.5" width="4" height="2" rx="0.6"/></svg>';
/** A 3 x 3 grid of steps, some lit: a step sequencer. */
const CLIP_DRUMS_ICON =
	'<svg width="11" height="11" viewBox="0 0 11 11" fill="currentColor"><rect x="0.5" y="0.5" width="2.6" height="2.6" rx="0.5"/><rect x="4.2" y="0.5" width="2.6" height="2.6" rx="0.5" opacity=".35"/><rect x="7.9" y="0.5" width="2.6" height="2.6" rx="0.5"/><rect x="0.5" y="4.2" width="2.6" height="2.6" rx="0.5" opacity=".35"/><rect x="4.2" y="4.2" width="2.6" height="2.6" rx="0.5"/><rect x="7.9" y="4.2" width="2.6" height="2.6" rx="0.5" opacity=".35"/><rect x="0.5" y="7.9" width="2.6" height="2.6" rx="0.5"/><rect x="4.2" y="7.9" width="2.6" height="2.6" rx="0.5" opacity=".35"/><rect x="7.9" y="7.9" width="2.6" height="2.6" rx="0.5"/></svg>';

/** The gutter's icons are read again this long after the last keystroke, not on every one. */
const PAUSE = 250;

/**
 * Line actions: a column left of the line numbers (`Prec.highest` puts it before upstream's gutters) with aligned M
 * (Mute), S (Solo), C (MIDI Capture) and clip buttons and tooltips. CodeMirror lays the gutter out per line, so inline
 * scopes and widgets leave a gap here too and every button stays beside its line number. While typing goes on the
 * buttons stay as they were, and the song is read again after a pause (`PausedRead`).
 */
export class LineActionsGutter {
	/** The slider waiting for a CC (its C button is red), by where its number starts. The host says. */
	private learningFrom?: number;
	private readonly learningEffect = StateEffect.define<number | undefined>();
	private readonly post: (message: FromWebview) => void;

	constructor(post: (message: FromWebview) => void) {
		this.post = post;
	}

	/** The host says which slider waits for a CC; its C button shows it in `view`. */
	setLearning(from: number | undefined, view: EditorView | undefined): void {
		this.learningFrom = from;
		view?.dispatch({ effects: this.learningEffect.of(from) });
	}

	extension(): Extension {
		const actions = new PausedRead(lineActionMap, PAUSE);
		return [
			actions.extension,
			// On a phone the code scrolls sideways all the time, and the gutters are clear for the visuals behind the code:
			// held in place, the lines would run through the line numbers.
			...(isTouch() ? [gutters({ fixed: false })] : []),
			Prec.highest(
				gutter({
					class: 'strdltn-actions',
					lineMarker: (view, line) => {
						// The last reading, looked up at the line this one was then: a line typed since has no buttons yet.
						const docLine = view.state.doc.lineAt(line.from);
						const read = actions.readLine(view.state, docLine.from);
						const action = read === undefined ? undefined : actions.value(view.state).get(read);
						if (!action) return null;
						const from = this.learningFrom;
						const learning = from !== undefined && action.sliderFrom !== undefined && from >= docLine.from && from <= docLine.to;
						return new LineActionsMarker(action, learning);
					},
					lineMarkerChange: (update) => update.docChanged || actions.isRead(update) || update.transactions.some((t) => t.effects.some((e) => e.is(this.learningEffect))),
					initialSpacer: () => new LineActionsMarker({ chain: 0, sliderFrom: 0, clip: 'melody' }),
					domEventHandlers: { mousedown: (view, line, event) => this.click(view, line.from, event) },
				}),
			),
		];
	}

	/**
	 * A button of the column, pressed: the host does what it says. The part and the slider come from the text as it is
	 * now, not from the button: a button drawn from an older reading may stand for another part or an offset that moved.
	 */
	private click(view: EditorView, lineFrom: number, event: Event): boolean {
		const target = (event.target as HTMLElement | null)?.closest('.strdltn-act') as HTMLElement | null;
		if (!target) return false;
		const doc = view.state.doc;
		const action = lineActionMap(doc.toString()).get(doc.lineAt(lineFrom).number - 1);
		const chain = action?.chain;
		const has = (name: string) => target.classList.contains(name);
		if ((has('strdltn-act-m') || has('strdltn-act-s')) && chain !== undefined) {
			this.post({ type: 'toggleChain', chain, button: has('strdltn-act-m') ? 'mute' : 'solo' });
		} else if (has('strdltn-act-c') && action?.sliderFrom !== undefined) {
			this.post({ type: 'knobLearnAt', from: action.sliderFrom, toggle: true });
		} else if (has('strdltn-act-e') && chain !== undefined) {
			this.post({ type: 'openClip', chain, cursor: view.state.selection.main.head });
		}
		// A press on a button is taken, also one whose line has no such action any more.
		return true;
	}
}
