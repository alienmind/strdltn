// MIDI learn of a knob, shared by both editors, the Mixer and Ctrl+Alt+K, and mute and solo of a part by its line.
import { type Disposable, type Log, notices, Signal, type Song } from '#host';
import { knobEdits, removeKnobEdits, sliderAt, unmapKnobEdits } from '../shared/knob';
import { lineActionMap } from '../shared/lineActions';
import type { MidiBridge } from './midi';

const LEARN_MS = 10_000;

export class KnobLearn implements Disposable {
	private message?: Disposable;
	/** The slider waiting for a CC, as its document and where its number starts. */
	private learning?: { document: Song; from: number };
	private readonly learningChanged = new Signal<{ document: Song; from?: number }>();
	/**
	 * Which slider waits for a CC, and when it stops waiting (`from` undefined): its C badge
	 * turns red meanwhile, in both editors and the Mixer.
	 */
	readonly onLearning = this.learningChanged.on;

	constructor(
		private readonly midi: MidiBridge,
		private readonly output: Log,
		/** Evaluates the song again where it plays, so the new knob works at once. */
		private readonly evaluate: (document: Song) => void,
		/** Toggles mute or solo on a chain label, shared with the Strudel editor. */
		private readonly toggleChain: (document: Song, chain: number, button: 'mute' | 'solo') => Promise<void>,
	) {
	}

	/** Where the number starts of the slider of a song that waits for a CC. */
	waiting(document: Song): number | undefined {
		return this.learning?.document === document ? this.learning.from : undefined;
	}

	/** Toggles mute or solo for the labeled chain starting on `line` (0-based). */
	async toggleChainAtLine(document: Song, line: number, button: 'mute' | 'solo'): Promise<void> {
		const action = lineActionMap(document.text).get(line);
		if (action?.chain === undefined) {
			return this.say('warning', `Line ${line + 1} is not the start of a labeled chain`);
		}
		await this.toggleChain(document, action.chain, button);
	}

	/** The first slider of a line. For the line number menu and the gutter. */
	async learnLine(document: Song, line: number, toggle = false): Promise<void> {
		const action = lineActionMap(document.text).get(line);
		return this.learn(document, action?.sliderFrom, toggle);
	}

	/** The slider whose call holds `offset`. */
	learnAtOffset(document: Song, offset: number): Promise<void> {
		return this.learn(document, sliderAt(document.text, offset));
	}

	/**
	 * Waits for the next CC and writes `.knob(cc)` on the slider whose number starts at `from`
	 * (an offset of the text with `\n` line ends, as the pages and the Mixer count), plus the
	 * snippet the first time. With `toggle` (a click on a C button), a slider that has a
	 * knob loses it instead.
	 */
	async learn(document: Song, from: number | undefined, toggle = false): Promise<void> {
		if (from === undefined) return this.say('warning', 'Put the cursor in a slider(...) call first');
		if (toggle && unmapKnobEdits(document.text, from)) return this.unmap(document, from);
		this.say('loading~spin', 'Move a knob on your MIDI controller (10 s)', LEARN_MS + 1000);
		const learning = { document, from };
		this.setLearning(learning);
		// A newer learn may have started meanwhile: its state stays.
		const cc = await this.midi.captureCC(LEARN_MS).finally(() => this.learning === learning && this.setLearning(undefined));
		if (cc === 'cancelled') return;
		if (cc === 'noMidi') return this.say('warning', 'No MIDI here: knobs need MIDI support, on desktop VS Code');
		if (cc === undefined) return this.say('warning', 'No knob moved: nothing mapped');
		const text = document.text;
		const edits = knobEdits(text, from, cc);
		if (!edits) return this.say('warning', 'The slider is gone from the code');
		if (!(await this.apply(document, edits))) return this.say('warning', 'The code could not be changed');
		this.say('check', `Knob on CC ${cc} mapped to the slider`);
	}

	/** Takes the knob off the slider whose number starts at `from`. Never starts a learn: Remove in the MIDI mappings. */
	async unmap(document: Song, from: number): Promise<void> {
		const text = document.text;
		const edits = unmapKnobEdits(text, from);
		if (!edits) return this.say('warning', 'That slider has no knob any more');
		if (!(await this.apply(document, edits))) return this.say('warning', 'The code could not be changed');
		this.say('check', 'Knob taken off the slider');
	}

	/** Every knob and the snippet out of the song: the right-click of MAPPINGS in Music Controls. */
	async unmapAll(document: Song): Promise<void> {
		const text = document.text;
		const edits = removeKnobEdits(text);
		if (!edits.length) return this.say('check', 'The song has no MIDI knob mappings');
		if (!(await this.apply(document, edits))) return this.say('warning', 'The code could not be changed');
		this.say('check', 'Every MIDI knob mapping taken out of the song');
	}

	/** As one edit, then the song is evaluated again where it plays. */
	private async apply(document: Song, edits: { from: number; to: number; insert: string }[]): Promise<boolean> {
		if (!(await document.edit(edits))) return false;
		this.evaluate(document);
		return true;
	}

	private setLearning(learning: { document: Song; from: number } | undefined): void {
		const document = learning?.document ?? this.learning?.document;
		this.learning = learning;
		if (!document) return;
		this.learningChanged.fire({ document, from: learning?.from });
	}

	private say(icon: string, text: string, ms = 5000): void {
		this.output.line(`[knobs] ${text}`);
		this.message?.dispose();
		this.message = notices.hint(`$(${icon}) strdltn: ${text}`, ms);
	}

	dispose(): void {
		this.message?.dispose();
		this.learningChanged.dispose();
	}
}
