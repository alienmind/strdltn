// The checks of the messages that the views send: the Rack, the Faders, Music Controls, the Arrangement and the clip
// editors. Checked: those that write into the song. Each host asks here first and drops a message with a problem.
import { type Checks, type Check, isFields, isFlag, isIndex, isNumber, isPositive, isSamples, isText, listOf, messageProblem, oneOf, optional, shape, within } from './messageCheck.ts';
import { isTakeAsk } from './audioTake.ts';
import { LFO_SHAPES } from './lfoShape.ts';

const muteOrSolo = oneOf('mute', 'solo');
/** A number as it is written over a slider's: digits, no code. */
const isNumberText: Check = (value) => isText(value) && /^-?(\d+\.?\d*|\.\d+)(e-?\d+)?$/i.test(value);

/** A share, as a chance or a velocity is. */
const chance = within(0, 1);
const CHANGE: Check = (value) => {
	if (!isFields(value)) return false;
	if ('pad' in value) return isText(value.pad);
	if ('empty' in value) return value.empty === true;
	if ('quantize' in value) return isPositive(value.quantize) && optional(within(0, 1))(value.swing) && optional(isText)(value.only);
	if ('hits' in value) return listOf(shape({ sound: isText, cycle: isNumber, velocity: optional(chance) }))(value.hits) && isPositive(value.grid) && optional(isPositive)(value.fresh);
	if ('sound' in value) return isText(value.sound) && optional(isPositive)(value.fresh) && isFields(value.edit) && !('sound' in value.edit) && CHANGE({ row: 0, ...value.edit });
	if ('grid' in value && !isPositive(value.grid)) return false;
	if ('chance' in value && !isNumber(value.chance)) return false;
	if ('velocity' in value && !isNumber(value.velocity)) return false;
	if ('rhythm' in value && !shape({ hits: listOf(chance), ring: optional(shape({ k: isIndex, n: isPositive, r: isIndex })) })(value.rhythm)) return false;
	if ('also' in value && !listOf(isIndex)(value.also)) return false;
	return isIndex(value.row) && (!('step' in value) || isIndex(value.step)) && (!('euclid' in value) || shape({ k: isIndex, n: isPositive, r: Number.isInteger })(value.euclid));
};

const lfo = shape({ shape: oneOf(...LFO_SHAPES), period: isPositive, min: isNumber, max: isNumber });

/** A part, or below 0 the body of a function (`bodyChain`). */
const place = { chain: optional(Number.isSafeInteger) };
const RACK: Checks = {
	rackKnob: { changes: listOf(shape({ card: isText, param: isText, value: isNumber })), phase: oneOf('move', 'end'), ...place },
	rackPin: { card: isText, param: isText, ...place },
	rackLfo: { card: isText, param: isText, lfo: optional(lfo), ...place },
	rackBypass: { card: isText, remove: optional(isFlag), ...place },
	rackBody: { name: isText, on: isFlag, ...place },
	rackShareForm: { card: optional(isText), ...place },
	rackShare: { request: shape({ first: isIndex, last: isIndex, texts: listOf(isText), name: isText, args: listOf(shape({ call: isIndex, number: isIndex, name: isText })) }), ...place },
	rackPutBack: { card: isText, ...place },
	rackOrder: { order: listOf(isText), ...place },
	rackAdd: { kind: isText, replace: optional(isText), values: optional((value) => isFields(value) && Object.values(value).every(isNumber)), ...place },
	rackSlope: { slope: oneOf('12db', '24db', 'ladder'), ...place },
	rackModMap: { card: isText, control: isText, ...place },
	rackText: { card: isText, param: isText, value: isText, ...place },
	rackCurve: { card: isText, param: isText, value: isText, ...place },
	rackDistType: { card: isText, distType: isText, ...place },
	rackPad: { sound: isText, clip: optional(isText), ...place },
	rackTap: { sound: isText, ...place },
	rackLoadPads: { sounds: listOf(isText), ...place },
	rackCapture: { clip: optional(isText), ...place },
	rackStep: { change: CHANGE, clip: optional(isText), ...place },
	rackClip: { clip: optional(isText), ...place },
	rackMidiOut: { port: optional(isText), channel: optional(within(1, 16)), ...place },
	rackMidiIn: { port: optional(isText), ...place },
	rackToggle: { button: muteOrSolo, ...place },
	rackPadMap: { sound: isText, ...place },
	rackTouch: { card: optional(isText), ...place },
	rackPads: { on: isFlag, ...place },
};

const MIXER: Checks = {
	slider: { index: isIndex, value: isNumberText },
	knob: { index: isIndex, toggle: optional(isFlag) },
	toggle: { chain: isIndex, button: oneOf('mute', 'solo', 'gain', 'scope') },
	member: { member: isIndex, button: muteOrSolo },
	movePart: { chain: isIndex, before: isIndex },
	duck: { from: isIndex, to: isIndex, move: optional(isNumber) },
	unduck: { from: isIndex, orbit: isNumber },
	live: { chain: isIndex },
	arm: { chain: isIndex },
	setColor: { chain: isIndex, color: optional(isText) },
	lfo: { slider: isIndex, chain: optional(isIndex), lfo },
	lfoEdit: { index: isIndex, lfo: optional(lfo) },
	macro: { macro: isIndex, value: isNumber },
	macroMap: { macro: isIndex, slider: isIndex },
	macroEdit: { macro: isIndex, min: optional(isNumber), max: optional(isNumber), name: optional(isText) },
	snapshot: { slot: isIndex, action: oneOf('store', 'recall', 'clear') },
	morph: { slot: isIndex, amount: isNumber },
};

/** The tempos the BPM box writes: past them a slip of the keyboard, not a song. */
const MAX_BPM = 2000;
/** `C:minor`, `F#3:harmonic minor`: nothing that ends the string it is written in. */
const isScale: Check = (value) => isText(value) && /^[A-Ga-g][\w#: ]*$/.test(value);
const CONTROLS: Checks = {
	tempo: { bpm: optional((value) => isPositive(value) && (value as number) <= MAX_BPM) },
	songScale: { action: oneOf('set', 'follow'), value: optional(isScale), only: optional(isText) },
	length: { bars: isPositive },
	automation: { action: oneOf('record', 'reenable') },
	midiMap: { on: isFlag },
	midiMapMenu: { action: oneOf('list', 'clear') },
	overdub: { on: isFlag },
	recordInput: { input: isText },
};

const isPoint: Check = (value) => Array.isArray(value) && (value.length === 2 || value.length === 3) && isNumber(value[0]) && isNumber(value[1]) && (value[2] === undefined || isNumber(value[2]));
const ARRANGEMENT: Checks = {
	seek: { cycle: isNumber },
	play: { cycle: isNumber },
	loop: { loop: optional(shape({ start: isIndex, bars: isPositive, on: isFlag })) },
	launch: { section: isIndex },
	release: {},
	launchClip: { chain: isIndex, section: optional(isIndex), clip: optional(isText), row: optional(isIndex) },
	// Its bars are checked against the song's length where they are written (`gestureProblem` of clipEdit.ts).
	clipEdit: { chain: isIndex, part: optional(isText), gesture: shape({ op: isText }), scenes: optional(isFlag) },
	clipBlock: { gestures: listOf(shape({ chain: isIndex, part: optional(isText), gesture: shape({ op: isText }), slot: optional(isText) })), keep: optional(isFlag) },
	partEdit: { op: oneOf('move', 'cut', 'copy', 'paste', 'duplicate', 'delete', 'rename', 'new'), column: isIndex, before: optional(isIndex), part: optional(isText), name: optional(isText), kind: optional(oneOf('drums', 'melody', 'audio')) },
	sceneEdit: { op: oneOf('duplicate', 'delete', 'length', 'insert', 'move', 'rename'), first: isIndex, last: isIndex, bars: optional(isPositive), at: optional(isIndex), label: optional(isText) },
	timeEdit: { op: oneOf('repeat', 'move', 'remove', 'silence'), from: isIndex, to: isIndex, at: optional(isIndex), bars: optional(isPositive) },
	clipLength: { chain: isIndex, part: optional(isText), start: isIndex, bars: isPositive, max: isPositive, scenes: optional(isFlag) },
	dropSamples: { samples: isSamples, chain: optional(isIndex), start: optional(isIndex), bars: optional(isPositive), scenes: optional(isFlag), clip: optional(isText) },
	take: { ask: isTakeAsk },
	clipMidi: { op: oneOf('copy', 'export', 'drag', 'paste', 'import'), chain: isIndex, start: isNumber, bars: optional(isNumber) },
	clipRename: { chain: isIndex, key: isText },
	toggle: { chain: isIndex, button: muteOrSolo },
	openClip: { chain: isIndex, bar: isNumber, clip: optional(isText) },
	devices: { chain: isIndex, quiet: optional(isFlag) },
	automationPoints: { key: isText, points: listOf(isPoint) },
	automationOn: { key: isText, on: isFlag },
};

const note = shape({ start: isNumber, length: isPositive, pitch: isNumber, velocity: isNumber, chance, accidental: optional(isNumber) });
const drumRow = shape({ sound: isText, hits: listOf(chance), velocity: optional(listOf(chance)), euclid: optional(shape({ k: isIndex, n: isPositive, r: Number.isInteger })), rate: optional(isPositive), dir: optional(oneOf('backward', 'pingpong', 'random')), muted: optional(isFlag), swing: optional(shape({ by: isNumber, every: isPositive })) });
const CLIP: Checks = {
	notes: { notes: listOf(note), velocity: isFlag },
	drums: { drums: shape({ steps: isPositive, rows: listOf(drumRow), merged: isFlag }), part: optional(shape({ label: isText, clip: optional(isText) })) },
	samples: { samples: isSamples },
	clip: { clip: isText },
	follow: { on: isFlag },
	length: { cycles: (value) => isPositive(value) && Number.isInteger(value) },
	scaleLock: { scale: optional(isScale), follow: optional(isFlag) },
	record: { on: isFlag, snap: isPositive },
	key: { pitch: within(0, 127), on: isFlag },
	octave: { octave: isNumber },
	tap: { sound: isText },
	loadPads: { sounds: listOf(isText) },
	note: { pitch: within(0, 127), on: isFlag, heard: optional(isFlag) },
	loadKeys: { pitches: listOf(within(0, 127)) },
	capture: { snap: optional(isPositive) },
};

const VIEWS = { rack: RACK, mixer: MIXER, controls: CONTROLS, arrangement: ARRANGEMENT, clip: CLIP } as const;

/** What is wrong with a message of a view's page, or undefined: well formed, or of a type that writes nothing. */
export function viewMessageProblem(view: keyof typeof VIEWS, message: unknown): string | undefined {
	return messageProblem(message, VIEWS[view]);
}
