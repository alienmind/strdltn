// One gesture on part `index` of the song, or several on several parts as one new text. A part in our clip form goes to
// clipEdit.ts, any other to runGestures.ts.
import { songBars, songSections } from './arrangement.ts';
import type { ArrangementStyle } from './arrangeCut.ts';
import { type ClipEditResult, clipGesture, type ClipGesture, type CopiedClip, copyClip } from './clipEdit.ts';
import { keepScenes, parseArrangement } from './controls.ts';
import { partForms } from './partClips.ts';
import { partSpan } from './partLanes.ts';
import { partRunGesture } from './runGestures.ts';
import type { BlockGesture } from './sessionBlock.ts';
import { songParts } from './songParts.ts';

export function partGesture(code: string, index: number, gesture: ClipGesture, style: ArrangementStyle, clipboard?: CopiedClip): ClipEditResult {
	const part = songParts(code)[index];
	if (!part) return { refused: 'the code does not parse right now' };
	const total = songBars(songSections(parseArrangement(code).sections));
	const form = part.member === undefined ? partForms(code)[part.chain]?.form : undefined;
	// A paste into a part of one plain string makes that string its first clip, and what is pasted the second.
	if (form === 'clips' || (gesture.op === 'paste' && form === 'plain')) return clipGesture(code, part.chain, gesture, total, clipboard);
	const span = partSpan(code, part);
	return span ? partRunGesture(code, span, gesture, total, style) : { refused: 'the code does not parse right now' };
}

/** The clip a copy on part `index` takes. */
export function partCopy(code: string, index: number, gesture: Extract<ClipGesture, { op: 'copy' }>): CopiedClip | { refused: string } {
	const part = songParts(code)[index];
	if (!part || part.member !== undefined) return { refused: 'a member of a stack is copied in the code' };
	return copyClip(code, part.chain, gesture.start, gesture.bars, gesture.key);
}

export interface BlockResult {
	code: string;
	/** The clips copied, by slot. */
	board: Map<string, CopiedClip>;
	/** Why some cells were left as they were, each reason once. */
	refused: string[];
}

/** The song after the gestures of a block, one after the other. A part that cannot be edited is left, the others are done. */
export function blockGestures(code: string, gestures: readonly BlockGesture[], style: ArrangementStyle, clipboard: ReadonlyMap<string, CopiedClip>): BlockResult {
	const board = new Map<string, CopiedClip>();
	const refused = new Set<string>();
	let after = code;
	for (const { chain, gesture, slot = '' } of gestures) {
		if (gesture.op === 'copy') {
			const clip = partCopy(after, chain, gesture);
			if ('refused' in clip) refused.add(clip.refused);
			else board.set(slot, clip);
			continue;
		}
		const clip = gesture.op === 'paste' ? (board.get(slot) ?? clipboard.get(slot)) : undefined;
		// Its copy was refused, which has been said.
		if (gesture.op === 'paste' && !clip) continue;
		const result = partGesture(after, chain, gesture, style, clip);
		if ('refused' in result) refused.add(result.refused);
		else after = keepScenes(after, result.code);
	}
	return { code: after, board, refused: [...refused] };
}
