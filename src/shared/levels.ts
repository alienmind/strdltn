// The levels of the tutorial game (#6d), written by us. The reading tutorial (music/reference/strudel-tutorial.md, made
// from upstream's AGPL docs by `pnpm tutorial`) stays as it is; no text of it is copied here. Every solution passes its
// own checks and every starter fails one: src/shared/levels.test.ts runs them against upstream Strudel in Node.
import type { TutorialChapter, TutorialStage } from './tutorial.ts';

/** C minor and C major as pitch classes, for the `notes` check. */
const C_MINOR = [0, 2, 3, 5, 7, 8, 10];

/** A starter file: a header that names the stage, the brief as comments, then the code with its TODO comments. */
function starter(id: string, title: string, brief: string, code: string[]): string {
	return [`// Tutorial ${id.replace('-', '.')} - ${title}`, ...wrap(brief).map((line) => `// ${line}`), '// Verify: Ctrl+Alt+V or the Verify button. Play: Ctrl+Enter.', '', ...code, ''].join('\n');
}

// The HUD sits over the right of the editor, so the comments wrap short enough to stay left of it.
function wrap(text: string, width = 60): string[] {
	const lines: string[] = [];
	let line = '';
	for (const word of text.split(/\s+/)) {
		if (line && line.length + word.length + 1 > width) {
			lines.push(line);
			line = word;
		} else line = line ? `${line} ${word}` : word;
	}
	if (line) lines.push(line);
	return lines;
}

type StageSpec = Omit<TutorialStage, 'chapter' | 'index' | 'starterCode' | 'id'> & { code: string[] };

function chapter(chapter: number, title: string, specs: StageSpec[]): TutorialChapter {
	return {
		chapter,
		title,
		stages: specs.map(({ code, ...spec }, i) => {
			const id = `${chapter}-${i + 1}`;
			return { ...spec, id, chapter, index: i + 1, starterCode: starter(id, spec.title, spec.brief, code) };
		}),
	};
}

export const CHAPTERS: TutorialChapter[] = [
	chapter(1, 'Sounds', [
		{
			title: 'First sound',
			brief: 's("...") plays a sound by its name. bd is a bass drum, the kick of most songs.',
			code: ['// TODO: write s("bd") on the next line', ''],
			hints: ['A sound is a function call with the name in quotes.', 'Write s("bd") on an empty line and Verify.'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'sound', sound: 'bd', label: 'A kick plays', tip: 'Try s("bd").' },
			],
			solution: 's("bd")',
			parSeconds: 45,
		},
		{
			title: 'Four on the floor',
			brief: 'One cycle is one bar. A star repeats a sound inside its step: bd*4 plays four kicks in one bar.',
			code: ['// TODO: make the kick play four times a cycle', 's("bd")'],
			hints: ['The star goes inside the quotes, right after the name.', 'Change "bd" to "bd*4".'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'mini', feature: 'multiply', label: 'Uses *' },
				{ kind: 'onsets', sound: 'bd', count: 4, label: 'Four kicks per cycle', tip: 'Try bd*4.' },
			],
			solution: 's("bd*4")',
			parSeconds: 45,
		},
		{
			title: 'Rests',
			brief: 'Words in a string share the cycle in equal steps. A ~ is a step with no sound: a rest.',
			code: ['// TODO: keep one sd and turn the other two into rests (~)', 's("bd sd sd sd")'],
			hints: ['Four steps stay four steps: only two words change.', 'Replace two of the three sd with ~.', 'Write s("bd ~ sd ~").'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'mini', feature: 'rest', label: 'Uses a rest ~' },
				{ kind: 'onsets', sound: 'sd', count: 1, label: 'One snare per cycle', tip: 'Replace two sd with ~.' },
				{ kind: 'onsets', sound: 'bd', count: 1, label: 'One kick per cycle' },
			],
			solution: 's("bd ~ sd ~")',
			parSeconds: 60,
		},
		{
			title: 'Groups',
			brief: 'Square brackets squeeze several sounds into one step. [hh hh] plays two hats in the time of one.',
			code: ['// TODO: turn each hh into [hh hh]', 's("bd hh sd hh")'],
			hints: ['The brackets go inside the string, around the two hats.', 'Write s("bd [hh hh] sd [hh hh]").'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'mini', feature: 'group', label: 'Uses a group [ ]' },
				{ kind: 'onsets', sound: 'hh', count: 4, label: 'Four hats per cycle', tip: 'Try [hh hh] in both places.' },
				{ kind: 'onsets', sound: 'bd', count: 1, label: 'One kick per cycle' },
			],
			solution: 's("bd [hh hh] sd [hh hh]")',
			parSeconds: 60,
		},
		{
			title: 'One per cycle',
			brief: 'Angle brackets play one of their sounds per cycle, in turn. <sd cp> is a snare in one bar and a clap in the next.',
			code: ['// TODO: make the second step alternate between sd and cp', 's("bd sd")'],
			hints: ['The angle brackets replace the sd step.', 'Write s("bd <sd cp>").'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'mini', feature: 'alternate', label: 'Uses < >' },
				{ kind: 'sound', sound: 'cp', label: 'A clap plays', tip: 'Put cp inside the < >.' },
				{ kind: 'varies', label: 'The cycles change' },
			],
			solution: 's("bd <sd cp>")',
			parSeconds: 60,
		},
	]),
	chapter(2, 'Drums', [
		{
			title: 'Parts',
			brief: 'A line that starts with $name: is a part. Parts play together, and each gets a strip in the Faders view.',
			code: ['$kick: s("bd*4")', '// TODO: add a second part, $hats, that plays hh eight times a cycle'],
			hints: ['A new line, its own label, its own s("...").', 'Write $hats: s("hh*8").'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'parts', min: 2, label: 'Two named parts' },
				{ kind: 'onsets', sound: 'hh', count: 8, label: 'Eight hats per cycle', tip: 'Try hh*8.' },
			],
			solution: '$kick: s("bd*4")\n$hats: s("hh*8")',
			parSeconds: 60,
		},
		{
			title: 'Drum machines',
			brief: '.bank("...") plays the same names from a drum machine. RolandTR909 is a classic of house and techno.',
			code: ['// TODO: add .bank("RolandTR909") to the kick', '$kick: s("bd*4")', '$snare: s("~ sd ~ sd")'],
			hints: ['A function after a pattern starts with a dot.', 'Write $kick: s("bd*4").bank("RolandTR909").'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'bank', bank: 'RolandTR909', label: 'A TR-909 plays', tip: 'Add .bank("RolandTR909").' },
				{ kind: 'onsets', sound: 'bd', count: 4, label: 'Still four kicks' },
			],
			solution: '$kick: s("bd*4").bank("RolandTR909")\n$snare: s("~ sd ~ sd")',
			parSeconds: 60,
		},
		{
			title: 'Euclid',
			brief: 'rim(3,8) spreads three hits as evenly as it can over eight steps. Many rhythms of the world are made this way.',
			code: ['$kick: s("bd*4")', '// TODO: play rim three times over eight steps, with (3,8)', '$perc: s("rim*8")'],
			hints: ['The two numbers go in round brackets after the name, inside the string.', 'Write $perc: s("rim(3,8)").'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'mini', feature: 'euclid', label: 'Uses (3,8)' },
				{ kind: 'onsets', sound: 'rim', count: 3, label: 'Three rims per cycle', tip: 'Try rim(3,8).' },
			],
			solution: '$kick: s("bd*4")\n$perc: s("rim(3,8)")',
			parSeconds: 75,
		},
		{
			title: 'Tempo',
			brief: 'setcpm sets the cycles per minute. A cycle has four beats, so setcpm(120/4) is 120 BPM.',
			code: ['// TODO: make the song run at 130 BPM', 'setcpm(100/4)', '$kick: s("bd*4")', '$hats: s("hh*8")'],
			hints: ['Only the first number changes.', 'Write setcpm(130/4).'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'tempo', bpm: 130, label: '130 BPM', tip: 'Try setcpm(130/4).' },
				{ kind: 'onsets', sound: 'bd', count: 4, label: 'Four kicks per cycle' },
			],
			solution: 'setcpm(130/4)\n$kick: s("bd*4")\n$hats: s("hh*8")',
			parSeconds: 45,
		},
	]),
	chapter(3, 'Notes', [
		{
			title: 'Melody',
			brief: 'note("...") plays pitches by name: c3, e3, g3. .s("piano") picks the instrument.',
			code: ['// TODO: play four notes in one cycle: c3 e3 g3 b3', '$keys: note("c3").s("piano")'],
			hints: ['Notes go in the string like sounds do, with spaces between them.', 'Write note("c3 e3 g3 b3").'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'notes', min: 4, label: 'Four different notes' },
				{ kind: 'onsets', count: 4, label: 'Four notes per cycle' },
			],
			solution: '$keys: note("c3 e3 g3 b3").s("piano")',
			parSeconds: 60,
		},
		{
			title: 'Scales',
			brief: 'n("0 2 4") counts steps of a scale. .scale("C:minor") turns the numbers into notes of C minor.',
			code: ['// TODO: add .scale("C:minor") so the numbers become notes', '$keys: n("0 2 4 6").s("piano")'],
			hints: ['Without a scale, n alone gives no pitch to a piano.', 'Write $keys: n("0 2 4 6").scale("C:minor").s("piano").'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'calls', name: 'scale', label: 'Uses .scale()' },
				{ kind: 'notes', min: 4, pitchClasses: C_MINOR, label: 'Four notes of C minor', tip: 'Try .scale("C:minor").' },
			],
			solution: '$keys: n("0 2 4 6").scale("C:minor").s("piano")',
			parSeconds: 60,
		},
		{
			title: 'Chords',
			brief: 'A comma plays notes at the same time. [c3,eb3,g3] is a C minor chord.',
			code: ['// TODO: turn each note into a chord of three: [c3,eb3,g3] and [ab2,c3,eb3]', '$chords: note("<c3 ab2>").s("piano")'],
			hints: ['The chord replaces the note inside the < >.', 'Write note("<[c3,eb3,g3] [ab2,c3,eb3]>").'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'mini', feature: 'chord', label: 'Uses [a,b,c]' },
				{ kind: 'chord', min: 3, label: 'Three notes together', tip: 'Try [c3,eb3,g3].' },
				{ kind: 'varies', label: 'The chords change' },
			],
			solution: '$chords: note("<[c3,eb3,g3] [ab2,c3,eb3]>").s("piano")',
			parSeconds: 75,
		},
		{
			title: 'Bass line',
			brief: 'The number after a note name is its octave. A bass sits low: octave 2 and below.',
			code: ['// TODO: move the bass down two octaves (c4 becomes c2)', '$bass: note("c4 ~ c4 eb4").s("sawtooth")'],
			hints: ['Change the 4 of each note to a 2.', 'Write note("c2 ~ c2 eb2").'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'notes', min: 2, below: 48, label: 'Every note below c3', tip: 'Try c2 and eb2.' },
				{ kind: 'onsets', count: 3, label: 'Three notes per cycle' },
			],
			solution: '$bass: note("c2 ~ c2 eb2").s("sawtooth")',
			parSeconds: 60,
		},
	]),
	chapter(4, 'Effects', [
		{
			title: 'Filter',
			brief: '.lpf(800) is a low-pass filter: it cuts what is above 800 Hz, and the bass sounds darker.',
			code: ['// TODO: add .lpf(800) to the bass', '$bass: note("c2 c2 eb2 g1").s("sawtooth")'],
			hints: ['Effects are functions after the sound, with a dot.', 'Write .s("sawtooth").lpf(800).'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'effect', name: 'lpf', max: 2000, label: 'A low-pass at 2000 Hz or lower', tip: 'Try .lpf(800).' },
			],
			solution: '$bass: note("c2 c2 eb2 g1").s("sawtooth").lpf(800)',
			parSeconds: 45,
		},
		{
			title: 'Space',
			brief: '.room(.5) adds reverb and .delay(.25) adds echoes. Values go from 0 (dry) to 1.',
			code: ['$kick: s("bd*4")', '// TODO: give the snare some reverb and an echo', '$snare: s("~ sd ~ sd")'],
			hints: ['Two effects, one after the other: .room(...).delay(...).', 'Write $snare: s("~ sd ~ sd").room(.5).delay(.25).'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'effect', name: 'room', min: 0.2, sound: 'sd', label: 'Reverb on the snare', tip: 'Try .room(.5).' },
				{ kind: 'effect', name: 'delay', min: 0.1, sound: 'sd', label: 'Echo on the snare', tip: 'Try .delay(.25).' },
			],
			solution: '$kick: s("bd*4")\n$snare: s("~ sd ~ sd").room(.5).delay(.25)',
			parSeconds: 60,
		},
		{
			title: 'Volume',
			brief: '.gain(.4) plays a part softer. Hats that sit lower than the kick make a mix breathe.',
			code: ['$kick: s("bd*4")', '// TODO: make the hats softer, with a gain of .5 or less', '$hats: s("hh*8")'],
			hints: ['gain(1) is as loud as it is now.', 'Write $hats: s("hh*8").gain(.4).'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'effect', name: 'gain', max: 0.5, sound: 'hh', label: 'Hats at gain .5 or less', tip: 'Try .gain(.4).' },
				{ kind: 'onsets', sound: 'hh', count: 8, label: 'Still eight hats' },
			],
			solution: '$kick: s("bd*4")\n$hats: s("hh*8").gain(.4)',
			parSeconds: 45,
		},
		{
			title: 'Slider',
			brief: 'slider(800, 200, 4000) puts a slider in the code: drag it while the song plays and the number follows.',
			code: ['// TODO: replace 800 with slider(800, 200, 4000), then play and drag it', '$bass: note("c2 c2 eb2 g1").s("sawtooth").lpf(800)'],
			hints: ['The slider goes where the number was.', 'Write .lpf(slider(800, 200, 4000)).'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'calls', name: 'slider', label: 'Uses slider()' },
				{ kind: 'effect', name: 'lpf', min: 200, max: 4000, label: 'The filter follows it' },
			],
			solution: '$bass: note("c2 c2 eb2 g1").s("sawtooth").lpf(slider(800, 200, 4000))',
			parSeconds: 60,
		},
	]),
	chapter(5, 'Arrange', [
		{
			title: 'Stack',
			brief: 'stack(a, b) plays patterns at the same time, without labels. It is the oldest way to layer.',
			code: ['// TODO: play the hats with the kick: stack(s("bd*4"), s("hh*8"))', 's("bd*4")'],
			hints: ['stack takes patterns separated by commas.', 'Write stack(s("bd*4"), s("hh*8")).'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'calls', name: 'stack', label: 'Uses stack()' },
				{ kind: 'onsets', sound: 'bd', count: 4, label: 'Four kicks per cycle' },
				{ kind: 'onsets', sound: 'hh', count: 8, label: 'Eight hats per cycle' },
			],
			solution: 'stack(s("bd*4"), s("hh*8"))',
			parSeconds: 60,
		},
		{
			title: 'A small song',
			brief: 'A song is a few parts: drums, a bass and something on top. Three named parts make a groove.',
			code: ['setcpm(124/4)', '$kick: s("bd*4").bank("RolandTR909")', '$hats: s("~ hh ~ hh").gain(.5)', '// TODO: add a $bass part that plays at least two notes, for example note("c2 ~ eb2 g1").s("sawtooth").lpf(600)'],
			hints: ['The bass is a part of its own, with a label.', 'Write $bass: note("c2 ~ eb2 g1").s("sawtooth").lpf(600).'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'parts', min: 3, label: 'Three named parts' },
				{ kind: 'notes', min: 2, label: 'A bass with two notes or more' },
				{ kind: 'sound', sound: 'bd', label: 'The kick still plays' },
			],
			solution: 'setcpm(124/4)\n$kick: s("bd*4").bank("RolandTR909")\n$hats: s("~ hh ~ hh").gain(.5)\n$bass: note("c2 ~ eb2 g1").s("sawtooth").lpf(600)',
			parSeconds: 90,
		},
		{
			title: 'Arrangement',
			brief: 'arrange([2, a], [2, b]) plays a for two cycles, then b for two. The Arrangement view draws it as sections.',
			code: ['// TODO: play the kick alone for 2 cycles, then kick and hats for 2:', '// arrange([2, s("bd*4")], [2, stack(s("bd*4"), s("hh*8"))])', 'stack(s("bd*4"), s("hh*8"))'],
			hints: ['Each section is [cycles, pattern].', 'Copy the line from the comment, without the //.'],
			checks: [
				{ kind: 'evaluates', label: 'The code runs' },
				{ kind: 'calls', name: 'arrange', label: 'Uses arrange()' },
				{ kind: 'onsets', sound: 'hh', count: 0, cycles: [0, 1], label: 'No hats in cycles 1 and 2' },
				{ kind: 'onsets', sound: 'hh', count: 8, cycles: [2, 3], label: 'Hats in cycles 3 and 4' },
				{ kind: 'onsets', sound: 'bd', count: 4, label: 'The kick all the way' },
			],
			solution: 'arrange([2, s("bd*4")], [2, stack(s("bd*4"), s("hh*8"))])',
			parSeconds: 90,
		},
	]),
];

/** Every stage in play order. */
export const STAGES: TutorialStage[] = CHAPTERS.flatMap((c) => c.stages);

export function stageById(id: string): TutorialStage | undefined {
	return STAGES.find((s) => s.id === id);
}

/** The stage after `id`, across chapters. */
export function nextStage(id: string): TutorialStage | undefined {
	const at = STAGES.findIndex((s) => s.id === id);
	return at < 0 ? undefined : STAGES[at + 1];
}

export function chapterOf(stage: TutorialStage): TutorialChapter {
	return CHAPTERS.find((c) => c.chapter === stage.chapter)!;
}
