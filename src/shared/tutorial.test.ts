import assert from 'node:assert/strict';
import test from 'node:test';
import {
	applyPass,
	type Attempt,
	BASE_POINTS,
	breakStreak,
	codeStrings,
	emptyProgress,
	FIRST_TRY_BONUS,
	HINT_PENALTY,
	type MiniFeature,
	MIN_POINTS,
	multiplier,
	NO_HINT_BONUS,
	noteName,
	rankOf,
	readProgress,
	runCheck,
	runChecks,
	scorePass,
	type SongProbe,
	starText,
	stripComments,
	todoLine,
	type TutorialCheck,
} from './tutorial.ts';

/** A probe of one part that plays `values` evenly over each of `cycles` cycles. */
function probe(code: string, values: Record<string, unknown>[], options: { cycles?: number; chain?: string; cps?: number; perCycle?: (cycle: number) => Record<string, unknown>[] } = {}): SongProbe {
	const cycles = options.cycles ?? 2;
	const haps = [];
	for (let cycle = 0; cycle < cycles; cycle++) {
		const list = options.perCycle ? options.perCycle(cycle) : values;
		for (let i = 0; i < list.length; i++) haps.push({ begin: cycle + i / list.length, end: cycle + (i + 1) / list.length, value: list[i] });
	}
	return { code, cycles, cps: options.cps ?? 0.5, parts: [{ chain: options.chain ?? '$a', haps }] };
}

const check = (c: TutorialCheck, p: SongProbe) => runCheck(c, p);

test('code: comments are blanked, strings and offsets kept', () => {
	const code = 's("bd") // s("sd")\n/* stack( */ note("c3 // e3")';
	const clean = stripComments(code);
	assert.equal(clean.length, code.length);
	assert.ok(!clean.includes('sd'));
	assert.ok(!clean.includes('stack'));
	assert.ok(clean.includes('"c3 // e3"'), 'a // inside a string is no comment');
	assert.deepEqual(
		codeStrings(code).map((s) => s.text),
		['bd', 'c3 // e3'],
	);
	assert.equal(todoLine('a\n// TODO: x\nb'), 1);
	assert.equal(todoLine('nothing'), undefined);
});

test('code checks: calls and mini-notation features, outside comments only', () => {
	const calls: TutorialCheck = { kind: 'calls', name: 'scale', label: 'scale' };
	assert.ok(check(calls, probe('n("0 2").scale("C:minor")', [])).ok);
	assert.ok(!check(calls, probe('// .scale("C:minor")\nn("0 2")', [])).ok);
	assert.ok(!check(calls, probe('rescale("x")', [])).ok, 'a longer name is not the call');
	assert.ok(!check({ kind: 'calls', name: 'stack', min: 2, label: 'two' }, probe('stack(a)', [])).ok);
	const cases: [MiniFeature, string, string][] = [
		['multiply', 's("bd*4")', 's("bd bd")'],
		['rest', 's("bd ~ sd ~")', 's("bd sd")'],
		['rest', 's("[~ hh]")', 's("hh~")'],
		['group', 's("bd [hh hh]")', 's("bd [hh]")'],
		['alternate', 's("bd <sd cp>")', 's("bd sd")'],
		['euclid', 's("rim(3,8)")', 's("rim*3")'],
		['chord', 'note("[c3,e3,g3]")', 'note("[c3 e3]")'],
	];
	for (const [feature, yes, no] of cases) {
		assert.ok(check({ kind: 'mini', feature, label: feature }, probe(yes, [])).ok, `${feature}: ${yes}`);
		const failed = check({ kind: 'mini', feature, label: feature }, probe(`// TODO: here\n${no}`, []));
		assert.ok(!failed.ok, `${feature}: ${no}`);
		assert.equal(failed.line, 0, 'a code failure points at the TODO line');
	}
});

test('runtime check: an error fails it with the message and the line, and pattern checks say they cannot listen', () => {
	const broken: SongProbe = { code: 'a\ns("bd").foo(', cycles: 2, parts: [], error: 'Unexpected token (2:13)', errorFrom: 14 };
	const runs = check({ kind: 'evaluates', label: 'runs' }, broken);
	assert.equal(runs.ok, false);
	assert.match(runs.message!, /Unexpected token/);
	assert.equal(runs.line, 1);
	assert.match(check({ kind: 'sound', sound: 'bd', label: 'bd' }, broken).message!, /cannot hear/);
	assert.ok(check({ kind: 'evaluates', label: 'runs' }, probe('s("bd")', [{ s: 'bd' }])).ok);
});

test('pattern checks: sound, onsets per cycle with a concrete message, and cycles', () => {
	const kicks = probe('s("bd*2")', [{ s: 'bd' }, { s: 'bd' }]);
	assert.ok(check({ kind: 'sound', sound: 'bd', label: 'bd' }, kicks).ok);
	assert.ok(!check({ kind: 'sound', sound: 'sd', label: 'sd' }, kicks).ok);
	const four = check({ kind: 'onsets', sound: 'bd', count: 4, label: 'four', tip: 'Try bd*4.' }, kicks);
	assert.equal(four.message, 'I hear 2 kicks (bd) per cycle, the stage wants 4. Try bd*4.');
	assert.equal(four.line, 0);
	assert.ok(check({ kind: 'onsets', sound: 'bd', count: 2, label: 'two' }, kicks).ok);
	// A sample number is not part of the sound's name.
	assert.ok(check({ kind: 'sound', sound: 'hh', label: 'hh' }, probe('s("hh:3")', [{ s: 'hh:3' }])).ok);
	// Only the named cycles.
	const late = probe('arrange(...)', [], { cycles: 4, perCycle: (c) => (c < 2 ? [{ s: 'bd' }] : [{ s: 'bd' }, { s: 'hh' }]) });
	assert.ok(check({ kind: 'onsets', sound: 'hh', count: 0, cycles: [0, 1], label: 'none' }, late).ok);
	assert.ok(check({ kind: 'onsets', sound: 'hh', count: 1, cycles: [2, 3], label: 'some' }, late).ok);
	assert.match(check({ kind: 'onsets', sound: 'hh', count: 1, label: 'all' }, late).message!, /in cycle 1/);
	// A muted part is not heard.
	assert.ok(!check({ kind: 'sound', sound: 'bd', label: 'bd' }, probe('_$a: s("bd")', [{ s: 'bd' }], { chain: '_$a' })).ok);
});

test('pattern checks: notes, scale, register and chords', () => {
	const melody = probe('note("c3 e3 g3 b3")', [{ note: 'c3' }, { note: 'e3' }, { note: 'g3' }, { note: 'b3' }]);
	assert.ok(check({ kind: 'notes', min: 4, label: 'four' }, melody).ok);
	assert.match(check({ kind: 'notes', min: 5, label: 'five' }, melody).message!, /4 different notes/);
	const minor = [0, 2, 3, 5, 7, 8, 10];
	assert.equal(check({ kind: 'notes', min: 1, pitchClasses: minor, label: 'minor' }, melody).message, 'e3, b3 are outside the scale.');
	assert.ok(check({ kind: 'notes', min: 1, pitchClasses: minor, label: 'minor' }, probe('n', [{ note: 48 }, { note: 51 }])).ok);
	assert.match(check({ kind: 'notes', min: 1, below: 48, label: 'low' }, melody).message!, /highest is b3, the stage wants all below c3/);
	assert.ok(check({ kind: 'notes', min: 1, below: 48, label: 'low' }, probe('x', [{ note: 'c2' }, { note: 'eb2' }])).ok);
	// A frequency counts as a pitch; a plain string value that is a note name too.
	assert.ok(check({ kind: 'notes', min: 2, label: 'two' }, { code: '', cycles: 1, parts: [{ chain: '', haps: [{ begin: 0, end: 1, value: { freq: 440 } }, { begin: 0.5, end: 1, value: 'c3' }] }] }).ok);
	const chord: SongProbe = { code: 'note("[c3,eb3,g3]")', cycles: 1, parts: [{ chain: '$c', haps: ['c3', 'eb3', 'g3'].map((note) => ({ begin: 0, end: 1, value: { note } })) }] };
	assert.ok(check({ kind: 'chord', min: 3, label: 'chord' }, chord).ok);
	assert.match(check({ kind: 'chord', min: 3, label: 'chord' }, melody).message!, /single notes/);
	assert.equal(noteName(48), 'c3');
	assert.equal(noteName(63), 'eb4');
});

test('pattern checks: effects with aliases and ranges, banks, parts, varies, tempo', () => {
	const bass = probe('.lpf(3000)', [{ note: 'c2', cutoff: 3000, s: 'sawtooth' }]);
	assert.ok(check({ kind: 'effect', name: 'lpf', label: 'lpf' }, bass).ok);
	assert.equal(check({ kind: 'effect', name: 'lpf', max: 2000, label: 'lpf' }, bass).message, '.lpf() is 3000, the stage wants at most 2000.');
	assert.ok(!check({ kind: 'effect', name: 'room', label: 'room' }, bass).ok);
	assert.ok(!check({ kind: 'effect', name: 'lpf', sound: 'hh', label: 'on hats' }, bass).ok);
	const banked = probe('s("bd").bank("RolandTR909")', [{ s: 'bd', bank: 'RolandTR909' }]);
	assert.ok(check({ kind: 'bank', bank: 'rolandtr909', label: '909' }, banked).ok);
	assert.match(check({ kind: 'bank', bank: 'RolandTR808', label: '808' }, banked).message!, /RolandTR909, the stage wants RolandTR808/);
	assert.ok(!check({ kind: 'bank', label: 'any' }, probe('s("bd")', [{ s: 'bd' }])).ok);
	const two: SongProbe = { code: '', cycles: 1, parts: [{ chain: '$kick', haps: [{ begin: 0, end: 1, value: { s: 'bd' } }] }, { chain: '$hats', haps: [{ begin: 0, end: 1, value: { s: 'hh' } }] }, { chain: '$#0', haps: [{ begin: 0, end: 1, value: { s: 'cp' } }] }] };
	assert.ok(check({ kind: 'parts', min: 2, label: 'two' }, two).ok);
	assert.match(check({ kind: 'parts', min: 3, label: 'three' }, two).message!, /2 named parts/);
	assert.ok(!check({ kind: 'varies', label: 'v' }, probe('s("bd sd")', [{ s: 'bd' }, { s: 'sd' }])).ok);
	assert.ok(check({ kind: 'varies', label: 'v' }, probe('s("bd <sd cp>")', [], { perCycle: (c) => [{ s: 'bd' }, { s: c % 2 ? 'cp' : 'sd' }] })).ok);
	assert.ok(check({ kind: 'tempo', bpm: 130, label: '130' }, probe('setcpm(130/4)', [], { cps: 130 / 240 })).ok);
	assert.equal(check({ kind: 'tempo', bpm: 130, label: '130' }, probe('setcpm(100/4)', [], { cps: 100 / 240 })).message, 'The song runs at 100 BPM, the stage wants 130.');
});

test('runChecks: every result, and the first failure', () => {
	const stage = { checks: [{ kind: 'evaluates', label: 'runs' }, { kind: 'sound', sound: 'sd', label: 'snare' }, { kind: 'sound', sound: 'cp', label: 'clap' }] as TutorialCheck[] };
	const result = runChecks(stage, probe('s("bd")', [{ s: 'bd' }]));
	assert.equal(result.passed, false);
	assert.deepEqual(
		result.results.map((r) => r.ok),
		[true, false, false],
	);
	assert.equal(result.failed?.label, 'snare');
	assert.ok(runChecks(stage, probe('s("sd cp")', [{ s: 'sd' }, { s: 'cp' }])).passed);
});

test('scoring: base, first-try and no-hint bonuses, hint penalty, combo multiplier, Hardcore speed', () => {
	const attempt = (a: Partial<Attempt> = {}): Attempt => ({ stage: '1-1', startedAt: 0, fails: 0, hints: 0, passed: false, ...a });
	assert.deepEqual([0, 1, 2, 3, 4, 6, 10].map(multiplier), [1, 1, 2, 2, 3, 4, 4]);
	const perfect = scorePass(attempt(), 0, 30000);
	assert.equal(perfect.points, BASE_POINTS + FIRST_TRY_BONUS + NO_HINT_BONUS);
	assert.equal(perfect.stars, 3);
	assert.equal(perfect.seconds, 30);
	const failedOnce = scorePass(attempt({ fails: 1 }), 0, 1000);
	assert.equal(failedOnce.points, BASE_POINTS + NO_HINT_BONUS);
	assert.equal(failedOnce.stars, 2);
	const hinted = scorePass(attempt({ fails: 2, hints: 2 }), 0, 1000);
	assert.equal(hinted.points, BASE_POINTS - 2 * HINT_PENALTY);
	assert.equal(hinted.stars, 1);
	assert.equal(scorePass(attempt({ fails: 1, hints: 9 }), 0, 1000).points, MIN_POINTS);
	assert.equal(scorePass(attempt(), 4, 1000).points, 3 * (BASE_POINTS + FIRST_TRY_BONUS + NO_HINT_BONUS));
	// Hardcore: half the time left is half the base as a bonus.
	const fast = scorePass(attempt({ deadline: 60000, parSeconds: 60 }), 0, 30000);
	assert.equal(fast.speedBonus, BASE_POINTS / 2);
	assert.equal(fast.points, BASE_POINTS + FIRST_TRY_BONUS + NO_HINT_BONUS + BASE_POINTS / 2);
	assert.equal(scorePass(attempt({ deadline: 60000, parSeconds: 60 }), 0, 90000).speedBonus, 0);
});

test('progress: a pass adds score and streak and keeps the best of a stage; a timeout breaks the streaks', () => {
	let p = emptyProgress();
	p = applyPass(p, '1-1', scorePass({ stage: '1-1', startedAt: 0, fails: 0, hints: 0, passed: false }, p.streak, 20000), false);
	assert.equal(p.score, 200);
	assert.equal(p.streak, 1);
	assert.deepEqual(p.stages['1-1'], { stars: 3, best: 200, bestSeconds: 20, passes: 1 });
	p = applyPass(p, '1-1', scorePass({ stage: '1-1', startedAt: 0, fails: 1, hints: 1, passed: false }, p.streak, 40000), true);
	assert.equal(p.score, 200 + 75);
	assert.deepEqual(p.stages['1-1'], { stars: 3, best: 200, bestSeconds: 20, hardcore: true, passes: 2 });
	assert.equal(p.streak, 2);
	assert.equal(p.bestStreak, 2);
	assert.equal(p.hardcoreStreak, 1);
	p = breakStreak(p, true);
	assert.equal(p.streak, 0);
	assert.equal(p.hardcoreStreak, 0);
	assert.equal(p.bestStreak, 2);
	assert.equal(breakStreak({ ...p, hardcoreStreak: 3 }, false).hardcoreStreak, 3);
});

test('progress: the stored shape is read back whole, and broken data gives a fresh start', () => {
	assert.deepEqual(readProgress(undefined), emptyProgress());
	assert.deepEqual(readProgress('junk'), emptyProgress());
	const stored = { version: 1, score: 325, streak: 2, bestStreak: 4, hardcoreStreak: 1, hardcore: true, sfx: false, stages: { '1-1': { stars: 3, best: 200, bestSeconds: 20, hardcore: true, passes: 2 } } };
	assert.deepEqual(readProgress(JSON.parse(JSON.stringify(stored))), stored);
	const odd = readProgress({ score: -5, streak: 'x', sfx: 0, stages: { '1-1': { stars: 9 }, '1-2': null }, extra: 1 });
	assert.equal(odd.score, 0);
	assert.equal(odd.streak, 0);
	assert.equal(odd.sfx, true);
	assert.deepEqual(odd.stages, { '1-1': { stars: 3, best: 0, passes: 1 } });
	assert.ok(!('extra' in odd));
});

test('ranks and stars', () => {
	assert.equal(rankOf(0), 'Listener');
	assert.equal(rankOf(499), 'Listener');
	assert.equal(rankOf(500), 'Beat maker');
	assert.equal(rankOf(10000), 'Live coder');
	assert.equal(starText(undefined), '');
	assert.equal(starText(2), '**-');
	assert.equal(starText(3), '***');
});
