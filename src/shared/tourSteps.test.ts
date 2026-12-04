import assert from 'node:assert/strict';
import test from 'node:test';
import { upstreamSong } from '../test/upstream.ts';
import { codeMet, emptyTour, fixCode, flatSteps, judgeCode, lineOffset, messageMet, passStep, readTour, solveCode, stepBack, unlockedChapters } from './tour.ts';
import { TOUR_SECTIONS, TOUR_SONG } from './tourSteps.ts';
import { CHAPTERS } from './levels.ts';
import { must } from './must.ts';

const STEPS = flatSteps(TOUR_SECTIONS).map((s) => s.step);

/** What the views write on a message step, so the walk sees the code a user would have. */
const VIEW_EDITS: Record<string, (code: string) => string> = {
	sequence: (code) => code.replace('bd*2 sd', 'bd*2 sd sd'),
	cutoff: (code) => code.replace('.lpf(600)', '.lpf(843.5)'),
	fader: (code) => code.replace('slider(0.7, 0, 1)', 'slider(0.55, 0, 1)'),
	mute: (code) => code.replace('$drums:', '_$drums:'),
};

test('tour: six or seven sections of three to five steps, unique ids, plain ASCII', () => {
	assert.ok(TOUR_SECTIONS.length >= 6 && TOUR_SECTIONS.length <= 7);
	for (const section of TOUR_SECTIONS) assert.ok(section.steps.length >= 3 && section.steps.length <= 5, section.id);
	assert.equal(new Set(STEPS.map((s) => s.id)).size, STEPS.length);
	for (const step of STEPS) {
		for (const text of [step.say, step.watch, step.target.where ?? '']) assert.match(text, /^[\x20-\x7e]*$/, `${step.id}: ${text}`);
		if (step.until.kind === 'code') assert.ok(step.fix, `${step.id} has no fix for Skip`);
		if (step.target.view !== 'editor') assert.ok(step.target.where, `${step.id} says nowhere where its target is`);
	}
});

test('tour: every chapter of the game is opened by one section', () => {
	const chapters = TOUR_SECTIONS.flatMap((s) => (s.chapter === undefined ? [] : [s.chapter])).sort();
	assert.deepEqual(chapters, CHAPTERS.map((c) => c.chapter));
});

test('tour: walking the song, every code step fails before and passes after its fix, and the song keeps playing in upstream Strudel', async () => {
	let code = TOUR_SONG;
	assert.equal((await upstreamSong(code, 1)).error, undefined, 'the starting song');
	for (const step of STEPS) {
		if (step.until.kind === 'code') {
			assert.equal(codeMet(step.until, code), false, `${step.id} is met before the user did anything`);
			const fixed = fixCode(step, code);
			assert.ok(fixed, `${step.id}: the fix changes nothing`);
			code = fixed;
			assert.equal(codeMet(step.until, code), true, `${step.id} is not met after its fix:\n${code}`);
			assert.equal(fixCode(step, code), undefined, `${step.id}: a second Skip writes again`);
		} else code = VIEW_EDITS[step.id]?.(code) ?? code;
		assert.equal((await upstreamSong(code, 1)).error, undefined, `after ${step.id}:\n${code}`);
	}
	assert.match(code, /_\$drums: s\("bd\*2 sd sd, rim\(3,8\)"\)/);
	assert.match(code, /\$bass: n\("<0 3> 2 4 6"\)\.scale\("C2:minor"\)\.s\("sawtooth"\)\.lpf\(slider\(843\.5, 200, 4000\)\)\.room\(\.5\)\.gain\(slider\(0\.55, 0, 1\)\)/);
	assert.match(code, /\/\/ @color cyan\n\$hats: s\("hh\*8"\)\.gain\(\.4\)\n$/);
});

test('tour: a message step is met by its view and pattern only', () => {
	const cutoff = STEPS.find((s) => s.id === 'cutoff')!.until;
	assert.equal(messageMet(cutoff, 'devices', { type: 'rackKnob', changes: [{ card: 'lowpass', param: 'frequency', value: 900 }], phase: 'end' }), true);
	assert.equal(messageMet(cutoff, 'devices', { type: 'rackKnob', changes: [], phase: 'move' }), false);
	assert.equal(messageMet(cutoff, 'mixer', { type: 'rackKnob', phase: 'end' }), false);
	const launch = STEPS.find((s) => s.id === 'launch')!.until;
	assert.equal(messageMet(launch, 'editor', { type: 'arrangement', message: { type: 'launchClip', chain: 2, section: 0 } }), true);
	assert.equal(messageMet(launch, 'editor', { type: 'arrangement', message: { type: 'seek', cycle: 0 } }), false);
	const play = must(STEPS[0], 'STEPS[0]').until;
	assert.equal(messageMet(play, 'editor', { type: 'state', state: { started: true, audio: 'running', needsClick: false } }), true);
	assert.equal(messageMet(play, 'editor', { type: 'state', state: { started: false } }), false);
	assert.equal(codeMet(play, TOUR_SONG), false);
});

test('tour: progress passes, goes back, finishes sections and opens their chapters', () => {
	let progress = emptyTour();
	progress = passStep(progress, TOUR_SECTIONS, 'met');
	progress = passStep(progress, TOUR_SECTIONS, 'skip');
	assert.deepEqual(progress.sections, []);
	assert.deepEqual(progress.met, ['play']);
	progress = passStep(progress, TOUR_SECTIONS, 'met');
	assert.deepEqual(progress.sections, ['sounds']);
	assert.deepEqual(unlockedChapters(progress, TOUR_SECTIONS), [1]);
	assert.equal(progress.step, 3);
	assert.equal(passStep(stepBack(progress), TOUR_SECTIONS, 'met').sections.length, 1, 'a section is counted once');
	for (let i = 0; i < 40; i++) progress = passStep(progress, TOUR_SECTIONS, 'skip');
	assert.equal(progress.finished, true);
	assert.equal(progress.step, STEPS.length - 1);
	assert.deepEqual(unlockedChapters(progress, TOUR_SECTIONS), [1, 2, 3, 4, 5]);
});

test('tour: the stored progress is made whole', () => {
	assert.deepEqual(readTour(undefined, 10), emptyTour());
	assert.deepEqual(readTour({ step: 99, sections: ['sounds', 3], met: 'x', finished: true }, 10), { version: 1, step: 9, sections: ['sounds'], met: [], finished: true });
	assert.equal(readTour({ step: -2 }, 10).step, 0);
});

test('tour: the arrow points at the start of the line that matches', () => {
	assert.equal(lineOffset(TOUR_SONG, String.raw`\$bass:`), TOUR_SONG.indexOf('$bass:'));
	assert.equal(lineOffset('a\n  b.lpf(1)', String.raw`\.lpf`), 2);
	assert.equal(lineOffset(TOUR_SONG, 'nothing here'), undefined);
});

/** The song as upstream Strudel plays it, as the engine's probe gives it. */
async function probe(code: string) {
	const song = await upstreamSong(code, 2);
	return { code, cycles: 2, cps: song.cps, parts: song.parts, ...(song.error ? { error: song.error } : {}) };
}

test('tour: walking the song with Skip, Solution writes what the fix writes, and every code step is judged met by upstream', async () => {
	let code = TOUR_SONG;
	for (const step of STEPS) {
		if (step.until.kind !== 'code') continue;
		assert.ok(step.solution, `${step.id} has no Solution`);
		const fixed = must(fixCode(step, code), step.id);
		assert.equal(solveCode(step, code), fixed, `${step.id}: Solution and Skip disagree`);
		code = fixed;
		assert.deepEqual(judgeCode(step.until, await probe(code)), { ok: true }, `${step.id}:\n${code}`);
	}
});

test('tour: Solution writes the whole line over a line that went wrong', () => {
	const euclid = must(STEPS.find((s) => s.id === 'euclid'), 'euclid');
	const wrong = TOUR_SONG.replace('$drums: s("bd")', '$drums: s("bd*2 sd sd", rim(3,8)).gain(2)');
	assert.match(must(solveCode(euclid, wrong), 'solved'), /^\$drums: s\("bd\*2 sd, rim\(3,8\)"\)$/m);
	const color = must(STEPS.find((s) => s.id === 'color'), 'color');
	const hats = `${TOUR_SONG}\n// @colour cyan\n_$hats: s("hh*4")\n`;
	assert.match(must(solveCode(color, hats), 'solved'), /\n\/\/ @color cyan\n\$hats: s\("hh\*8"\)\.gain\(\.4\)\n$/);
});

test('tour: a code step wants the text in code, in the right place, running and sounding', async () => {
	const euclid = must(STEPS.find((s) => s.id === 'euclid'), 'euclid').until;
	const at = (drums: string) => TOUR_SONG.replace('s("bd")', drums);
	assert.equal(codeMet(euclid, at('s("bd*2 sd", rim(3,8))')), false, 'rim() after the string is not mini-notation');
	assert.equal(codeMet(euclid, at('s("bd*2 sd") // "rim(3,8)"')), false, 'a comment is not code');
	assert.deepEqual(judgeCode(euclid, await probe(at('s("bd*2 sd, rim(3,8)")'))), { ok: true });
	assert.match(must(judgeCode(euclid, await probe(at('s("bd*2 sd, hh(3,8)")'))).note, 'note'), /rim/);
	assert.match(must(judgeCode(euclid, await probe(at('s("bd*2 sd, rim(3,8)").gain('))).note, 'note'), /error/);
	const silent = { code: at('s("bd*2 sd, rim(3,8)")'), cycles: 1, parts: [{ chain: '$drums', haps: [] }] };
	assert.match(must(judgeCode(euclid, silent).note, 'note'), /nothing sounds/);
	const scale = must(STEPS.find((s) => s.id === 'scale'), 'scale').until;
	assert.equal(codeMet(scale, TOUR_SONG.replace('.gain(', '/* .scale( */.gain(')), false);
});

