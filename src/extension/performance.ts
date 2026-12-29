import type * as vscode from 'vscode';
import { sliderKeys } from '../shared/automation';
import { type Edits, type MixerModel, readChains } from '../shared/chains';
import { macroMapEdits, macroMappingEdits, macroRenameEdits, macroSliderValue, readPerformanceCode, snapshotEdits } from '../shared/macroCode';
import { emptyPerformance, morphValues, sameValues, type SliderRange, type SongPerformance, sliderText } from '../shared/macros';
import { replacedSliders } from '../shared/marks';
import type { ToMixer } from '../shared/mixer';
import { lf } from '../shared/sync';

/** A live value of a slider is trusted over the number in the code this long: the code is written 150 ms after a move. */
const LIVE_FOR = 3000;

export interface PerformanceDeps {
	document(): vscode.TextDocument | undefined;
	/** Moves a slider as a fader does: the sound at once, the number in the code shortly after. */
	moveSlider(index: number, value: string): void;
	/** The last live value of a slider and when it came, newer than the code for a moment. */
	live(index: number): { value: number; at: number } | undefined;
	/** Writes edits made on `text` as one undo step and evaluates the song where it plays. */
	write(document: vscode.TextDocument, text: string, edits: Edits): Promise<void>;
	post(message: ToMixer): void;
}

/**
 * The macro knobs and snapshot slots of the Faders view. Both are kept in the song (src/shared/macroCode.ts): a macro is
 * a slider constant that the sliders it moves read through `.range()`, a snapshot a comment line of values. Turning a
 * macro moves its slider; recall and morph move the sliders of the snapshot. See "Macros and snapshots" under "Mixer" in
 * doc/ARCHITECTURE.md.
 */
export class Performance {
	private current: SongPerformance = emptyPerformance();
	/** Where the morph started and what it wrote last, so a drag of the control stays linear. */
	private morphState?: { slot: number; base: Record<string, number>; wrote: Record<string, number>; amount: number };

	constructor(private readonly deps: PerformanceDeps) {}

	/** The song in front changed: read its macros and snapshots again and show them. */
	refresh(model: MixerModel | undefined, songChanged = false): void {
		const document = this.deps.document();
		if (songChanged) this.morphState = undefined;
		this.current = document ? readPerformanceCode(lf(document.getText()), model) : emptyPerformance();
		const morph = this.morphState && { slot: this.morphState.slot, amount: this.morphState.amount };
		this.deps.post({ type: 'performance', performance: this.current, keys: model && document ? sliderKeys(model, replacedSliders(lf(document.getText()))) : [], morph });
	}

	private read(): { document: vscode.TextDocument; text: string; model: MixerModel } | undefined {
		const document = this.deps.document();
		if (!document) return undefined;
		const text = lf(document.getText());
		const model = readChains(text);
		return 'error' in model ? undefined : { document, text, model };
	}

	private async edit(make: (text: string) => Edits): Promise<void> {
		const now = this.read();
		if (now) await this.deps.write(now.document, now.text, make(now.text));
	}

	/** Every slider of the song as it is now: its name, range and index, read from the text. */
	private sliderRanges(): (SliderRange & { index: number })[] {
		const now = this.read();
		if (!now) return [];
		const keys = sliderKeys(now.model, replacedSliders(now.text));
		return now.model.sliders.map((s, i) => ({ key: keys[i] ?? '', min: s.min, max: s.max, step: s.step, index: s.index }));
	}

	/** The value of every slider by name: a live move of the last moments, else the number in the code. */
	currentValues(): Record<string, number> {
		const now = this.read();
		if (!now) return {};
		const keys = sliderKeys(now.model, replacedSliders(now.text));
		const at = Date.now();
		return Object.fromEntries(
			now.model.sliders.map((s, i) => {
				const live = this.deps.live(s.index);
				return [keys[i], live && at - live.at < LIVE_FOR ? live.value : s.value];
			}),
		);
	}

	/** Moves sliders by name through the path of a fader, so the engine, the inline sliders and automation recording see them. */
	private moveByKey(moves: { key: string; value: string }[]): void {
		const ranges = this.sliderRanges();
		for (const move of moves) {
			const slider = ranges.find((r) => r.key === move.key);
			if (slider) this.deps.moveSlider(slider.index, move.value);
		}
	}

	/** The knob of a macro: its slider moves, and every `.range()` that reads it follows in the engine. */
	turnMacro(macro: number, value: number): void {
		const now = this.read();
		const name = this.current.macros[macro]?.name;
		if (!now || !name || !Number.isFinite(value)) return;
		const target = macroSliderValue(now.model, name, value);
		const slider = target && now.model.sliders[target.index];
		if (target && slider) this.deps.moveSlider(target.index, sliderText(target.value, slider));
	}

	mapMacro(macro: number, slider: number): Promise<void> {
		return this.edit((text) => macroMapEdits(text, macro, slider));
	}

	async editMacro(macro: number, change: { key?: string; min?: number; max?: number; remove?: boolean; name?: string }): Promise<void> {
		if (change.key !== undefined) await this.edit((text) => macroMappingEdits(text, macro, change.key!, change));
		if (change.name !== undefined) await this.edit((text) => macroRenameEdits(text, macro, change.name!));
	}

	async snapshot(slot: number, action: 'store' | 'recall' | 'clear'): Promise<void> {
		this.morphState = undefined;
		if (action === 'store') {
			const values = this.currentValues();
			return this.edit((text) => snapshotEdits(text, slot, values));
		}
		if (action === 'clear') return this.edit((text) => snapshotEdits(text, slot, null));
		const snapshot = this.current.snapshots[slot];
		if (!snapshot) return;
		const ranges = this.sliderRanges();
		this.moveByKey(
			Object.entries(snapshot.values).flatMap(([key, value]) => {
				const range = ranges.find((r) => r.key === key);
				return range ? [{ key, value: sliderText(value, range) }] : [];
			}),
		);
	}

	/**
	 * Morph toward snapshot `slot`. It starts from the sliders as they are, and keeps that start while the control is
	 * dragged; when something else moved a slider since its last step, it starts again from there.
	 */
	morph(slot: number, amount: number): void {
		const snapshot = this.current.snapshots[slot];
		if (!snapshot || !Number.isFinite(amount)) return;
		const now = this.currentValues();
		const state = this.morphState;
		if (!state || state.slot !== slot || !sameValues(now, state.wrote, 1e-4)) this.morphState = { slot, base: now, wrote: now, amount: 0 };
		const morph = this.morphState!;
		const ranges = this.sliderRanges();
		const moves = Object.entries(morphValues(morph.base, snapshot, amount)).flatMap(([key, value]) => {
			const range = ranges.find((r) => r.key === key);
			return range ? [{ key, value: sliderText(value, range) }] : [];
		});
		this.moveByKey(moves);
		morph.wrote = { ...morph.wrote, ...Object.fromEntries(moves.map((m) => [m.key, Number(m.value)])) };
		morph.amount = Math.max(0, Math.min(1, amount));
	}

	/** For the integration test: the song's macros and snapshots, the slider values by name, and the lines that hold them. */
	state(): { macros: SongPerformance['macros']; snapshots: SongPerformance['snapshots']; values: Record<string, number>; keys: string[]; code: string[] } {
		const document = this.deps.document();
		const lines = document ? lf(document.getText()).split('\n') : [];
		return {
			macros: this.current.macros,
			snapshots: this.current.snapshots,
			values: this.currentValues(),
			keys: this.sliderRanges().map((r) => r.key),
			code: lines.filter((line) => /@macro|@snapshot|\/\*macro /.test(line)),
		};
	}
}
