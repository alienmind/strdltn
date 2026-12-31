// Which clip a clip editor opens on, which clip a part plays at a cycle, and the drum parts of a song as the step
// sequencer shows them together: every drum part with the clip it plays in one scene (a bar of the song), so the kick
// is seen beside the snare and the hats. Pure, so the host (src/extension/clips.ts) only reads the document. See
// "Clip editors" in doc/ARCHITECTURE.md.
import { readChains } from './chains.ts';
import { clipKinds, readClipSource } from './clip.ts';
import { events, mod, parseMini } from './mini.ts';
import { type PartClips, type PartForm, partForms, runAt } from './partClips.ts';
import { readPartDrums } from './rack/drums.ts';
import { type Drums, drumsOnGrid } from './steps.ts';

/** One drum part in the step sequencer: its rows in the scene, or why it shows none. */
export interface DrumGroup {
	chain: number;
	label: string;
	name: string;
	color?: string;
	bank?: string;
	/** The clip it plays in the scene, for a part in clip form. */
	clip?: string;
	/** Its rows; undefined when it rests in the scene or cannot be read. */
	drums?: Drums;
	editable: boolean;
	/** Why it shows no rows, or why they are read-only. */
	note?: string;
	/** The part the editor was opened on: its group is highlighted. */
	selected: boolean;
}

/** The clip of part `clips` that plays at song cycle `cycle` (one bar a cycle); undefined in an empty run. */
export function playingClip(clips: PartClips, cycle: number): string | undefined {
	if (clips.total <= 0) return undefined;
	return runAt(clips.runs, mod(Math.floor(cycle), clips.total))?.key;
}

/**
 * The clip an editor opens on: the one asked for (a double click in the Arrangement or the Session), else the one whose
 * string or selector run holds the cursor, else the one playing at `cycle`, else the first.
 */
export function openingClip(clips: PartClips, at: { asked?: string; cursor?: number; cycle?: number }): string | undefined {
	const keys = clips.clips.map((c) => c.key);
	if (at.asked && keys.includes(at.asked)) return at.asked;
	const cursor = at.cursor;
	if (cursor !== undefined) {
		const entry = clipEntryAt(clips, cursor);
		if (entry) return entry;
		const run = runUnder(clips, cursor);
		if (run && keys.includes(run)) return run;
	}
	const playing = at.cycle === undefined ? undefined : playingClip(clips, at.cycle);
	return playing ?? keys[0];
}

/** The clip whose entry in the clips object (its key, its string) holds offset `offset` of the code. */
export function clipEntryAt(clips: PartClips, offset: number): string | undefined {
	return clips.clips.find((c) => c.keyFrom <= offset && offset <= (c.literal ? c.literal.to + 1 : (c.strings?.to ?? c.keyTo)))?.key;
}

/** The key of the selector run (`Build@8`) the cursor is on. */
function runUnder(clips: PartClips, cursor: number): string | undefined {
	const { selector } = clips;
	if (cursor < selector.from || cursor > selector.to) return undefined;
	for (const match of selector.text.matchAll(/[A-Za-z~][A-Za-z0-9]*(?:@\d+)?/g)) {
		const from = selector.from + (match.index ?? 0);
		if (cursor >= from && cursor <= from + match[0].length) return match[0].split('@')[0];
	}
	return undefined;
}

/** The part plays something at song bar `bar`: a plain part always, a part in clip form outside its empty runs. */
function playsAt(form: PartForm | undefined, bar: number): boolean {
	if (form?.form !== 'clips') return true;
	return playingClip(form.clips, bar) !== undefined;
}

/**
 * The bar whose scene the step sequencer shows for clip `clip` of part `chain`: `hint` (the bar a double click or the
 * song's position gave) while the clip plays there, else a bar of the clip where it sounds, beside the most other drum
 * parts, the first of equals. `hint`, or 0, when the clip is in no run.
 */
export function sceneBar(forms: readonly PartForm[], drumChains: readonly number[], chain: number, clip: string | undefined, hint?: number): number {
	const own = forms[chain];
	const covers = (bar: number) => own?.form !== 'clips' || !clip || playingClip(own.clips, bar) === clip;
	if (hint !== undefined && covers(hint)) return hint;
	const total = Math.max(1, ...forms.map((f) => (f.form === 'clips' ? f.clips.total : 0)));
	let best = -1;
	let bestScore = -1;
	for (let bar = 0; bar < total; bar++) {
		if (!covers(bar)) continue;
		// A bar where the clip itself sounds comes first: the cycles of `<~!7 [bd]*4>` before its last are empty.
		const score = (soundsAt(own, bar) ? drumChains.length : 0) + drumChains.filter((c) => c !== chain && playsAt(forms[c], bar)).length;
		if (score > bestScore) [best, bestScore] = [bar, score];
	}
	return best < 0 ? (hint ?? 0) : best;
}

/** The clip of a part in clip form has events at song bar `bar` (its run's cycle), as our reader reads its string. */
function soundsAt(form: PartForm | undefined, bar: number): boolean {
	if (form?.form !== 'clips') return true;
	const at = mod(bar, Math.max(1, form.clips.total));
	const run = runAt(form.clips.runs, at);
	const text = form.clips.clips.find((c) => c.key === run?.key)?.literal?.text;
	const node = text === undefined ? undefined : parseMini(text);
	if (!run || !node || 'error' in node) return true;
	return events(node, at - run.start).length > 0;
}

/** The chains of the song's drum parts, in order. */
export function drumChains(code: string): number[] {
	return clipKinds(code).flatMap((kind, chain) => (kind === 'drums' ? [chain] : []));
}

/**
 * Every drum part of the song with the rows of the clip it plays at song bar `bar`. The selected part shows clip
 * `selected.clip` whatever the bar holds, as its editor does.
 */
export function drumGroups(code: string, selected: { chain: number; clip?: string }, bar: number): DrumGroup[] {
	const model = readChains(code);
	if ('error' in model) return [];
	const forms = partForms(code);
	return drumChains(code).map((chain) => {
		const form = forms[chain];
		const info = model.chains[chain];
		const isSelected = chain === selected.chain;
		const base: DrumGroup = { chain, label: info?.label ?? '', name: info?.name ?? '', ...(info?.color ? { color: info.color } : {}), editable: false, selected: isSelected };
		if (form?.form !== 'clips') return groupRows(code, base, undefined, bar);
		const clips = form.clips;
		const run = runAt(clips.runs, mod(bar, Math.max(1, clips.total)));
		const key = isSelected && selected.clip ? selected.clip : run?.key;
		if (!key) return { ...base, note: 'rests here' };
		// `pickRestart` starts a clip again at every run: the scene's cycle of the clip counts from the run's first bar.
		return groupRows(code, { ...base, clip: key }, key, run?.key === key ? mod(bar, clips.total) - run.start : 0);
	});
}

/** The rows of a group's string; a string that changes from cycle to cycle shows cycle `cycle`, read-only. */
function groupRows(code: string, base: DrumGroup, clip: string | undefined, cycle: number): DrumGroup {
	const source = readClipSource(code, base.chain, clip);
	if (!source) return { ...base, note: 'not a drum part' };
	const group: DrumGroup = { ...base, ...(source.bank ? { bank: source.bank } : {}) };
	const read = readPartDrums(code, source);
	if (!('error' in read)) return { ...group, drums: read, editable: true };
	const node = source.literal ? parseMini(source.literal.text) : undefined;
	if (!node || 'error' in node) return { ...group, note: read.error };
	const grid = drumsOnGrid(events(node, cycle));
	if ('error' in grid) return { ...group, note: read.error };
	if (!grid.rows.length) return { ...group, note: 'rests here' };
	return { ...group, drums: { ...grid, merged: false }, note: `${read.error}: open it alone to edit it in the code` };
}
