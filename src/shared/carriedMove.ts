// A clip that is moved takes everything along that makes it sound: its notes, its level and its modulation. The code of a
// song can say these for the bars of the song, `.gain("<0@112 0.2@64>")` or `.lpf(sine.slow(7))`, and then a clip at another
// bar would get what is written for that bar, often silence. So before the first move such a part is written as blocks,
// `arrange([32, silence], [64, edge.ribbon(112, 64)])`: 64 bars of the part from its bar 112 on, wherever they play.
import { songBars, songSections } from './arrangement.ts';
import type { AstNode as Node } from './ast.ts';
import type { ClipEditResult, ClipGesture } from './clipEdit.ts';
import { parseArrangement } from './controls.ts';
import { partSpan } from './partLanes.ts';
import { partRuns } from './partRuns.ts';
import { firstCutArrange, type PartSpan, placeInTime, playingRuns } from './runGestures.ts';
import { songParts } from './songParts.ts';
import { splitStack, stackVaries } from './stackSplit.ts';
import { steady } from './steady.ts';

/** The gestures that play a clip at other bars than its own. */
const MOVES: ReadonlySet<ClipGesture['op']> = new Set(['move', 'duplicate', 'place']);

/**
 * The song with the stack of part `index` split into a part per voice, for a gesture that moves a voice. The voices keep
 * their indexes. Undefined when the part can be moved where it is.
 */
export function voiceOnItsOwn(code: string, index: number, gesture: ClipGesture): { code: string } | { refused: string } | undefined {
	const part = songParts(code)[index];
	if (!part || part.member === undefined || !MOVES.has(gesture.op)) return undefined;
	const split = splitStack(code, part.chain);
	// Nothing is left behind: the voice is moved inside the stack.
	return 'refused' in split && !stackVaries(code, part.chain) ? undefined : split;
}

/** The last `.mask(...)` of a chain, as `partRuns` finds it. */
function maskCall(expression: Node): Node | undefined {
	for (let node = expression; node?.type === 'CallExpression' && node.callee.type === 'MemberExpression'; node = node.callee.object) if (node.callee.property?.name === 'mask') return node;
	return undefined;
}

/** Part `index` without the mask that says when it plays, and the clips that mask let through. Undefined for a part with no mask. */
function unmasked(code: string, index: number): { code: string; span: PartSpan; total: number } | { refused: string } | undefined {
	const part = songParts(code)[index];
	const span = part && partSpan(code, part);
	const form = span && partRuns(code, span.expression);
	const mask = form?.kind === 'mask' ? maskCall(span!.expression) : undefined;
	if (!form || !mask) return undefined;
	const open = code.slice(0, mask.callee.object.end) + code.slice(mask.end);
	const openPart = songParts(open)[index];
	const openSpan = openPart && partSpan(open, openPart);
	if (!openSpan) return undefined;
	const total = songBars(songSections(parseArrangement(code).sections));
	const shown = playingRuns(form, total);
	if (shown.some((run) => !Number.isInteger(run.start) || !Number.isInteger(run.bars) || run.start + run.bars > total)) return { refused: 'its mask does not fit the bars of the song: edit it in the code' };
	return { code: open, span: { ...openSpan, shown }, total };
}

/**
 * The move of a clip of a part whose mask says when it plays, when the part also changes from bar to bar: a mask moved
 * alone leaves the modulation where it was. The part's runs become blocks, and the mask goes. Undefined for another part.
 */
export function moveMasked(code: string, index: number, gesture: ClipGesture): ClipEditResult | undefined {
	const open = MOVES.has(gesture.op) ? unmasked(code, index) : undefined;
	if (!open || 'refused' in open) return open;
	return steady(open.span.expression) ? undefined : firstCutArrange(open.code, open.span, gesture, open.total);
}

/** The song with a masked part `index` in blocks: a mask holds only 1 and 0, so its clips have no place for a name. */
export function maskInBlocks(code: string, index: number): { code: string } | { refused: string } | undefined {
	const open = unmasked(code, index);
	return !open || 'refused' in open ? open : { code: placeInTime(open.code, open.span, open.total) };
}
