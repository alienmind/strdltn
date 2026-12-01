// The steps of the guided tour, written by us. Each code step has a fix that Skip writes, and the unit tests walk the
// tour from the song below: every code step fails on the song as the steps before it leave it, and passes after its
// fix (src/shared/tourSteps.test.ts). Sections with a `chapter` open that chapter of the game (levels.ts).
import type { TourSection } from './tour.ts';

/** The song the tour starts from: `tutorial/tour.strudel` of the first workspace folder. */
export const TOUR_SONG = [
	'// The song of the guided tour (strdltn: Start the guided tour).',
	'// Change it as the bubbles ask: the code is the song, and it plays on strudel.cc too.',
	'setcpm(120/4)',
	'',
	'// @color orange',
	'$drums: s("bd")',
	'',
	'// @color purple',
	'$bass: note("c2 eb2 g2 bb2").s("sawtooth").gain(slider(0.7, 0, 1))',
	'',
].join('\n');

/** The file of the tour's song, under the game's folder. Not a stage: `stageIdOfPath` wants `<n>-<n>`. */
export const TOUR_FILE = 'tour.strudel';

const DRUMS = String.raw`\$drums:`;
const BASS = String.raw`\$bass:`;
const SEQUENCE = '[data-card="sequence"]';

export const TOUR_SECTIONS: TourSection[] = [
	{
		id: 'sounds',
		title: 'Sounds',
		chapter: 1,
		steps: [
			{
				id: 'play',
				target: { view: 'editor', line: DRUMS },
				say: 'Press Ctrl+Enter to play the song.',
				watch: 'Each sound lights up in the code as it plays.',
				until: { kind: 'message', view: 'editor', any: [{ type: 'state', state: { started: true } }, { type: 'evaluated' }] },
			},
			{
				id: 'words',
				target: { view: 'editor', line: DRUMS },
				say: 'Add a snare: change s("bd") to s("bd sd").',
				watch: 'The words share the cycle in equal steps: a kick, then a snare.',
				until: { kind: 'code', matches: [String.raw`\$drums:\s*s\("[^"]*\bsd\b`] },
				fix: { find: String.raw`(\$drums:\s*s\(")bd"`, replace: '$1bd sd"' },
			},
			{
				id: 'browser',
				target: { view: 'browser', selector: '.row .label', where: 'a sound in the Browser, in the strdltn side bar' },
				say: 'In the Browser, click a sound (or its play button) to hear it.',
				watch: 's() plays a sound by the name the Browser shows. Enter writes it at the cursor.',
				until: { kind: 'message', view: 'browser', any: [{ type: 'play' }] },
				open: 'browser',
			},
		],
	},
	{
		id: 'rhythm',
		title: 'Rhythm',
		chapter: 2,
		steps: [
			{
				id: 'star',
				target: { view: 'editor', line: DRUMS },
				say: 'Play the kick twice in its step: change bd to bd*2.',
				watch: 'The star repeats a sound inside its step.',
				until: { kind: 'code', matches: [String.raw`\$drums:\s*s\("[^"]*\*\s*\d`] },
				fix: { find: String.raw`(\$drums:\s*s\("[^"]*?)\bbd\b(?!\*)`, replace: '$1bd*2' },
			},
			{
				id: 'sequence',
				target: { view: 'devices', selector: SEQUENCE, where: 'the Sequence card of the drums, in strdltn::Devices' },
				say: 'Click a cell of the Sequence card in strdltn::Devices.',
				watch: 'The string in the code is written again with each click.',
				until: { kind: 'message', view: 'devices', any: [{ type: 'rackStep' }] },
				open: 'devices',
				part: '$drums',
			},
			{
				id: 'euclid',
				target: { view: 'editor', line: DRUMS },
				say: 'Add a rim in a Euclidean rhythm: write , rim(3,8) before the closing quote of the drums.',
				watch: 'Three rims spread over eight steps; the Sequence card draws them on a ring.',
				until: { kind: 'code', checks: [{ kind: 'mini', feature: 'euclid', label: 'A Euclidean rhythm' }] },
				fix: { find: String.raw`(\$drums:\s*s\("[^"]*)"`, replace: '$1, rim(3,8)"' },
			},
		],
	},
	{
		id: 'notes',
		title: 'Notes',
		chapter: 3,
		steps: [
			{
				id: 'scale',
				target: { view: 'editor', line: BASS },
				say: 'Write the bass as steps of a scale: change note("c2 eb2 g2 bb2") to n("0 2 4 6").scale("C2:minor").',
				watch: 'n() counts steps of the scale, so every number plays a note of C minor.',
				until: { kind: 'code', matches: [String.raw`\$bass:[^\n]*\.scale\(`] },
				fix: { find: String.raw`note\("c2 eb2 g2 bb2"\)`, replace: 'n("0 2 4 6").scale("C2:minor")' },
			},
			{
				id: 'roll',
				target: { view: 'devices', selector: '[data-card="notes"]', where: 'the Notes card of the bass, in strdltn::Devices' },
				say: 'Double-click the Notes card of the bass to open its piano roll.',
				watch: 'The piano roll marks the rows of the scale. A note drawn there is written into the code.',
				until: { kind: 'message', view: 'devices', any: [{ type: 'rackExpand' }] },
				open: 'devices',
				part: '$bass',
			},
			{
				id: 'alternate',
				target: { view: 'editor', line: BASS },
				say: 'Make the first note change every cycle: write <0 3> in place of the first 0.',
				watch: '< > plays one of its words each cycle.',
				until: { kind: 'code', matches: [String.raw`\$bass:[^\n]*n\("[^"]*<`] },
				fix: { find: String.raw`(\$bass:[^\n]*n\(")0`, replace: '$1<0 3>' },
			},
		],
	},
	{
		id: 'effects',
		title: 'Effects',
		chapter: 4,
		steps: [
			{
				id: 'lpf',
				target: { view: 'editor', line: BASS },
				say: 'Darken the bass: add .lpf(600) to its line.',
				watch: 'A Filter card with its curve shows in the Rack of the bass.',
				until: { kind: 'code', matches: [String.raw`\$bass:[^\n]*\.lpf\(`] },
				fix: { find: String.raw`(\$bass:[^\n]*?)(\.gain\()`, replace: '$1.lpf(600)$2' },
			},
			{
				id: 'cutoff',
				target: { view: 'devices', selector: '[data-card="filter"]', where: 'the Filter card of the bass, in strdltn::Devices' },
				say: 'Turn the Freq knob of the Filter card, or drag the dot on its curve.',
				watch: 'The number in .lpf() follows your hand.',
				until: { kind: 'message', view: 'devices', any: [{ type: 'rackKnob', phase: 'end' }] },
				open: 'devices',
				part: '$bass',
			},
			{
				id: 'room',
				target: { view: 'editor', line: BASS },
				say: 'Add some reverb to the bass: .room(.5).',
				watch: 'A Reverb card shows under Sends in the Rack.',
				until: { kind: 'code', matches: [String.raw`\$bass:[^\n]*\.room\(`] },
				fix: { find: String.raw`(\$bass:[^\n]*?)(\.gain\()`, replace: '$1.room(.5)$2' },
			},
			{
				id: 'fader',
				target: { view: 'mixer', selector: '.strip[data-chain="1"] .fader', where: 'the fader of the bass, in strdltn::Faders' },
				say: 'Move the fader of the bass in strdltn::Faders.',
				watch: 'The first number of slider(0.7, 0, 1) follows the fader.',
				until: { kind: 'message', view: 'mixer', any: [{ type: 'slider' }] },
				open: 'mixer',
			},
		],
	},
	{
		id: 'parts',
		title: 'Parts and colors',
		steps: [
			{
				id: 'part',
				target: { view: 'editor', line: BASS },
				say: 'Add a third part on a new line: $hats: s("hh*8").gain(.4)',
				watch: 'A line that starts with $name: is a part. It gets its own strip, Rack and track.',
				until: { kind: 'code', matches: [String.raw`^\s*_?S?\$hats\s*:`], flags: 'm' },
				fix: { find: String.raw`\s*$`, replace: '\n\n$hats: s("hh*8").gain(.4)\n' },
			},
			{
				id: 'color',
				target: { view: 'editor', line: String.raw`\$hats` },
				say: 'Color the hats: write // @color cyan on the line above $hats.',
				watch: 'The strip, the Rack and the fold bar take the color. It is a comment, so strudel.cc skips it.',
				until: { kind: 'code', matches: [String.raw`//\s*@color\s+\S+[ \t]*\n\s*_?S?\$hats`] },
				fix: { find: String.raw`(^|\n)([ \t]*_?S?\$hats)`, replace: '$1// @color cyan\n$2' },
			},
			{
				id: 'mute',
				target: { view: 'mixer', selector: '.strip[data-chain="0"] .m', where: 'the M button of the drums, in strdltn::Faders' },
				say: 'Mute the drums: click M on their strip in strdltn::Faders.',
				watch: 'The label turns into _$drums: in the code. Click M again to hear them.',
				until: { kind: 'message', view: 'mixer', any: [{ type: 'toggle', button: 'mute' }] },
				open: 'mixer',
			},
		],
	},
	{
		id: 'song',
		title: 'Clips and the song',
		chapter: 5,
		steps: [
			{
				id: 'arrangement',
				target: { view: 'editor', where: 'the Arrangement button in the title bar of the song tab' },
				say: 'Show the song as an Arrangement: the Arrangement button in the title bar of this tab.',
				watch: 'Each part is a track; its clips are the bars where it plays.',
				until: { kind: 'message', view: 'editor', any: [{ type: 'viewMode', mode: 'arrangement' }] },
			},
			{
				id: 'session',
				target: { view: 'editor', where: 'the Session button in the title bar of the song tab' },
				say: 'Now the Session: the Session button next to it.',
				watch: 'A column per part and a row per section, as in Live.',
				until: { kind: 'message', view: 'editor', any: [{ type: 'viewMode', mode: 'session' }] },
			},
			{
				id: 'launch',
				target: { view: 'editor', selector: '.session .slot.filled', where: 'a filled cell of the Session grid' },
				say: 'Click a filled cell to stop that part at the next bar, and again to launch it.',
				watch: 'A launch waits for the next bar, so the music stays in time.',
				until: { kind: 'message', view: 'editor', any: [{ type: 'arrangement', message: { type: 'launchClip' } }] },
			},
			{
				id: 'code',
				target: { view: 'editor', where: 'the Code button in the title bar of the song tab' },
				say: 'Go back to the code: the Code button in the title bar.',
				watch: 'Everything you did in the views is in the code.',
				until: { kind: 'message', view: 'editor', any: [{ type: 'viewMode', mode: 'strudel' }] },
			},
		],
	},
	{
		id: 'automation',
		title: 'Sliders and macros',
		steps: [
			{
				id: 'slider',
				target: { view: 'editor', line: BASS },
				say: 'Make the cutoff a slider: change .lpf(600) to .lpf(slider(600, 200, 4000)).',
				watch: 'A slider is a knob in the code and a fader in strdltn::Faders.',
				until: { kind: 'code', matches: [String.raw`\.lpf\(\s*slider\(`] },
				fix: { find: String.raw`\.lpf\(([^()]*)\)`, replace: '.lpf(slider($1, 200, 4000))' },
			},
			{
				id: 'macro',
				target: { view: 'mixer', selector: '[data-macro="0"]', where: 'macro knob 1, at the top of strdltn::Faders' },
				say: 'Turn macro knob 1 at the top of strdltn::Faders.',
				watch: 'A macro moves every slider mapped to it at once. Its map button maps them.',
				until: { kind: 'message', view: 'mixer', any: [{ type: 'macro' }] },
				open: 'mixer',
			},
			{
				id: 'snapshot',
				target: { view: 'mixer', selector: '.slots .slot', where: 'snapshot slot 1, at the top of strdltn::Faders' },
				say: 'Click snapshot slot 1 to store where every fader is.',
				watch: 'Click it again later to bring that sound back.',
				until: { kind: 'message', view: 'mixer', any: [{ type: 'snapshot', action: 'store' }] },
				open: 'mixer',
			},
		],
	},
];
