import assert from 'node:assert/strict';
import test from 'node:test';
import { upstreamSong } from '../test/upstream.ts';
import { codeMet, emptyTour, fixCode, flatSteps, lineOffset, messageMet, passStep, readTour, stepBack, unlockedChapters } from './tour.ts';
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
