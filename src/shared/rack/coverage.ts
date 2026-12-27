// Where every function of upstream's reference stands in the Rack: which device shows it, or why none does. The unit
// test walks `dist/functions.json` with it, so a function a Strudel update adds fails the test until it has a place,
// and `doc/DEVICES.md` is written from it (`pnpm devices`).
//
// To change the behavior, add a case to coverage.test.ts first.
import { placeOf, SILENT, SOURCE } from './calls.ts';
import { claimOf } from './components/index.ts';
import { familyOf, PICTURED } from './faces.ts';
import { isModulator, MODULATORS } from './modulators.ts';
import { KNOWN } from './ranges.ts';
import type { Signature } from './types.ts';

export type Standing =
	/** A device of the Rack with controls and a picture of its own. */
	| { as: 'device'; device: string }
	/** A card with the picture of what the call did to the notes. */
	| { as: 'picture'; device: string }
	/** What the part plays, or the sound it plays it with: a card of the Source. */
	| { as: 'source'; device: string }
	/** A signal: a range and a running dot on the knob it moves. */
	| { as: 'signal'; device: string }
	/** Known to SuperDirt only: a card that says so. */
	| { as: 'silent'; device: string }
	/** Not a transformation of a part. `why` says what it is. */
	| { as: 'none'; why: string };

const SIGNALS = new Set(
	('saw saw2 isaw isaw2 sine sine2 cosine cosine2 square square2 tri tri2 itri itri2 time perlin berlin rand rand2 brand brandBy irand randL run binaryN binaryL binaryNL mousex mousey keyDown ' +
		'cyclesPer per perx slider ccin').split(' '),
);
const FACTORIES = new Set(
	('stack slowcat slowcatPrime cat sequence seq sequenceP arrange polymeter stepcat timecat stepalt gap silence pure seqPLoop chooseWith chooseInWith chooseCycles wchoose wchooseCycles into ' +
		'parray note n source').split(' '),
);
/** What the functions of a file, or one function, are when they are no transformation of a part. */
const NOT_A_TRANSFORMATION: readonly (readonly [why: string, names: string])[] = [
	['sets up the whole song', 'setcpm allTransforms each useRNG samples tables setMaxPolyphony setGainCurve aliasBank soundAlias addVoicings defaultmidimap midimaps'],
	['draws the notes; it has its own picture on the stage', 'markcss drawLine pianoroll wordfall pitchwheel spiral fscope scope spectrum label'],
	['goes out by MIDI, OSC or Csound: the MIDI button of the Rack', 'csoundm midi midin midikeys midichan midiport midicmd control ccn ccv nrpnn nrpv progNum sysex sysexid sysexdata midibend miditouch oschost oscport osc'],
	[
		'for writing functions, not for a part',
		'Pattern fmap appWhole appBoth appLeft appRight queryArc splitQueries withQuerySpan withQueryTime withHapSpan withHapTime withHaps withHap setContext withContext stripContext withLoc removeUndefineds onsetsOnly discreteOnly defragmentHaps firstCycle firstCycleValues showFirstCycle sortHapsByPart logValues register getFreq midi2note pickAndRename',
	],
	['decides how a chord is voiced: read by the voicing card', 'dictionary anchor offset mode'],
];
const FILES: Readonly<Record<string, string>> = {
	'motion.mjs': 'reads the motion of a phone: a signal',
	'ola-processor.js': 'inside the audio engine',
	'reverbGen.mjs': 'inside the audio engine',
	'worklets.mjs': 'inside the audio engine',
	'dough.mjs': 'inside the audio engine',
};
const REASONS = new Map(NOT_A_TRANSFORMATION.flatMap(([why, names]) => names.split(' ').map((name) => [name, why] as const)));

/** The standing of a documented function, or undefined for one nothing here knows. */
export function standingOf(signature: Signature): Standing | undefined {
	const { name, file } = signature;
	const why = REASONS.get(name) ?? FILES[file ?? ''];
	if (why) return { as: 'none', why };
	if (SILENT.has(name)) return { as: 'silent', device: name };
	if (isModulator(name)) return { as: 'device', device: MODULATORS[name]?.title ?? name };
	const claim = claimOf(name, signature);
	if (claim) return { as: 'device', device: claim.card.title };
	const placed = placeOf(name);
	if (placed) return { as: 'device', device: placed.kind };
	const family = familyOf(name, signature);
	if (family) return { as: 'picture', device: family.title };
	if (PICTURED.has(name)) return { as: 'device', device: name };
	if (SIGNALS.has(name)) return { as: 'signal', device: name };
	if (SOURCE.has(name) || FACTORIES.has(name) || (signature.synonyms ?? []).some((s) => SOURCE.has(s))) return { as: 'source', device: name };
	return KNOWN[name] ? { as: 'device', device: name } : undefined;
}
