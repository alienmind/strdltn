import assert from 'node:assert/strict';
import test from 'node:test';
import { ARRANGED_LENGTH, cycleToBarBeat, isTransportAction, parseArrangement, recordInputOf, sectionNames, tapTempoBpm } from './controls.ts';

test('a recording takes the chosen port, or every input while that port is not plugged in', () => {
	assert.equal(recordInputOf('keys', []), 'keys');
	assert.equal(recordInputOf('all', ['FM1']), 'all');
	assert.equal(recordInputOf('FM1', ['FM1', 'Launchkey']), 'FM1');
	assert.equal(recordInputOf('FM1', ['Launchkey']), 'all');
});

test('a transport action from a page is one of the known ones, nothing else', () => {
	for (const action of ['play', 'stop', 'record', 'render', 'renderMidi', 'undo', 'redo']) assert.ok(isTransportAction(action));
	for (const action of ['openFolder', 'workbench.action.quit', '', undefined, 3]) assert.equal(isTransportAction(action), false);
});

test('cycleToBarBeat converts cycles to 1-based bar and 4/4 beat', () => {
	assert.deepEqual(cycleToBarBeat(0), { bar: 1, beat: 1 });
	assert.deepEqual(cycleToBarBeat(0.25), { bar: 1, beat: 2 });
	assert.deepEqual(cycleToBarBeat(0.5), { bar: 1, beat: 3 });
	assert.deepEqual(cycleToBarBeat(0.99), { bar: 1, beat: 4 });
	assert.deepEqual(cycleToBarBeat(3.5), { bar: 4, beat: 3 });
	assert.deepEqual(cycleToBarBeat(-1), { bar: 1, beat: 1 });
});

test('tapTempoBpm averages 4+ tap intervals and rejects stale gaps', () => {
	assert.equal(tapTempoBpm([0, 500, 1000]), undefined);
	assert.equal(tapTempoBpm([0, 500, 1000, 1500]), 120);
	assert.equal(tapTempoBpm([0, 400, 800, 1200]), 150);
	assert.equal(tapTempoBpm([0, 3000, 3500, 4000]), undefined);
});

test('parseArrangement reads arrange() sections and // @length headers', () => {
	const arranged = [
		'const intro = s("bd*4")',
		'const drop = s("bd*4, hh*8")',
		'$main: arrange(',
		'  [8, intro], // Intro',
		'  [16, drop],',
		'  [4, silence]',
		')',
	].join('\n');
	assert.deepEqual(parseArrangement(arranged), {
		lengthCycles: 28,
		sections: [
			{ label: 'Intro', start: 0, cycles: 8 },
			{ label: 'drop', start: 8, cycles: 16 },
			{ label: 'silence', start: 24, cycles: 4 },
		],
		lengthFixed: ARRANGED_LENGTH,
	});

	const lengthOnly = '// @length 32\n$kick: s("bd*4")\n';
	assert.deepEqual(parseArrangement(lengthOnly), {
		lengthCycles: 32,
		sections: [{ label: '32 bars', start: 0, cycles: 32 }],
	});

	assert.deepEqual(parseArrangement('$kick: s("bd*4")'), { sections: [] });
});

test('parseArrangement names a section only by a comment right after its tuple', () => {
	const oneLine = 'const intro = s("bd")\nconst drop = s("hh")\n$main: arrange([8, intro], [16, drop]) // full song\n';
	assert.deepEqual(parseArrangement(oneLine).sections.map((s) => s.label), ['intro', 'drop']);
	const url = '$main: arrange([4, a], [4, b]); samples("https://example.com/x")\n';
	assert.deepEqual(parseArrangement(url).sections.map((s) => s.label), ['a', 'b']);
});

test('parseArrangement skips an arrange() inside a list of values', () => {
	const code = '// @length 32\nconst CUTOFF = [600, arrange([9, "300"], [4, saw])]\n$pad: s("x").lpf(CUTOFF[1])\n';
	assert.deepEqual(parseArrangement(code), { lengthCycles: 32, sections: [{ label: '32 bars', start: 0, cycles: 32 }] });
});

test('parseArrangement reads bar counts spread into arrange() and names them from a comment', () => {
	const code = [
		'// @length 50',
		'// The sections:',
		'//   0 COUNTDOWN  1 INTRO  2 VERSE',
		'//   3 FINAL DROP  4 END',
		'// END is 4 bars of nothing',
		'const BARS = [10, 16, 16, 4, 4]',
		'const part = (list) => arrange(...BARS.map((bars, i) => [bars, i < list.length ? reify(list[i]) : silence]))',
		'const KICK_IN = [0, 1, 1, 1, 0]',
		'$kick: s("bd*4").mask(part(KICK_IN))',
	].join('\n');
	assert.deepEqual(parseArrangement(code), {
		lengthCycles: 50,
		sections: [
			{ label: 'COUNTDOWN', start: 0, cycles: 10 },
			{ label: 'INTRO', start: 10, cycles: 16 },
			{ label: 'VERSE', start: 26, cycles: 16 },
			{ label: 'FINAL DROP', start: 42, cycles: 4 },
			{ label: 'END', start: 46, cycles: 4 },
		],
		lengthFixed: ARRANGED_LENGTH,
	});
});

test('parseArrangement names spread sections S1, S2... without a names comment', () => {
	const code = 'const BARS = [8, 8, 4]\n$a: arrange(...BARS.map((b, i) => [b, s("bd")]))\n';
	assert.deepEqual(parseArrangement(code).sections, [
		{ label: 'S1', start: 0, cycles: 8 },
		{ label: 'S2', start: 8, cycles: 8 },
		{ label: 'S3', start: 16, cycles: 4 },
	]);
	const inline = '$a: arrange(...[4, 2].map((b) => [b, s("bd")]))\n';
	assert.deepEqual(parseArrangement(inline).sections.map((s) => `${s.label}:${s.cycles}`), ['S1:4', 'S2:2']);
});

test('sectionNames takes the numbered list nearest above and skips prose in capitals', () => {
	const code = ['// 0 A  1 B', '', '// 0 INTRO 1 DROP closes  2 OUTRO', '// 909 claps on 2 and 4', 'const BARS = [1, 2]'].join('\n');
	// "1 DROP closes" is prose: that list holds 0 INTRO and 2 OUTRO, not in a row, so the one above is taken.
	assert.deepEqual(sectionNames(code, code.indexOf('const')), ['A', 'B']);
	assert.deepEqual(sectionNames('// 1 ONE  2 TWO\nconst X = [1]', 20), ['ONE', 'TWO']);
	assert.deepEqual(sectionNames('const X = [1]\n// 0 LATER  1 ON', 0), ['LATER', 'ON']);
	assert.deepEqual(sectionNames('// 0 ALONE\nconst X = [1]', 20), []);
});

test('parseArrangement skips an automation curve', () => {
	const code = '$a: s("bd").gain(arrange([1, saw.range(0, 1).slow(1)], [1, "1"], [1, "0"], [1, "1"])/*auto VOL*/)\narrange([8, a], [8, b])';
	assert.deepEqual(parseArrangement(code).sections.map((s) => s.cycles), [8, 8]);
});

test('parseArrangement takes the arrange() a $ statement plays over one nested in a const', () => {
	const code = [
		'const breaks = arrange([4, silence], [2, a], [1, fill], [2, b], [1, fill])',
		'const mix = stack(bass, breaks)',
		'$: arrange([176, mix], [6, silence])',
	].join('\n');
	assert.deepEqual(parseArrangement(code).sections, [
		{ label: 'mix', start: 0, cycles: 176 },
		{ label: 'silence', start: 176, cycles: 6 },
	]);
});

test('parseArrangement leaves the arrange() of one part out of the song form', () => {
	const own = '// @length 182\n$kick: s("bd*4")\n$breaks: arrange([32, silence], [8, a], [16, b], [8, c])\n';
	assert.deepEqual(parseArrangement(own), { lengthCycles: 182, sections: [{ label: '182 bars', start: 0, cycles: 182 }] });
	const viaConst = 'const brk = arrange([2, a], [2, b], [2, c])\n$kick: s("bd*4")\n$breaks: brk\n';
	// Alone, a part's own arrange says how long the song is, not its sections.
	assert.deepEqual(parseArrangement(viaConst).sections, [{ label: '6 bars', start: 0, cycles: 6 }]);
	const viaTwo = 'const a = arrange([2, x], [2, y], [2, z])\nconst b = a.gain(.4)\n$kick: s("bd*4")\n$breaks: b\n';
	assert.equal(parseArrangement(viaTwo).sections.length, 1);
	// A const that two parts use is still read: it is not one part's.
	const shared = 'const form = arrange([2, a], [2, b], [2, c])\n$kick: form\n$breaks: form\n';
	assert.equal(parseArrangement(shared).sections.length, 3);
});

test('parseArrangement keeps the sections of a song whose parts are each arranged, and of a muted or soloed $:', () => {
	const names = (code: string) => parseArrangement(code).sections.map((s) => s.label);
	assert.deepEqual(names('$drums: arrange([8, a], [8, b])\n$bass: arrange([8, c], [8, d])\n'), ['a', 'b']);
	for (const label of ['$', '_$', 'S$']) assert.deepEqual(names(`${label}: arrange([8, x], [8, y])\n$kick: s("bd")\n`), ['x', 'y']);
	// A song without labels plays its last line.
	assert.deepEqual(names('const br = arrange([4, p], [2, a], [1, b])\nconst mix = stack(q, br)\narrange([176, mix], [6, silence])\n'), ['mix', 'silence']);
});

test('parseArrangement reads the sections of a song in clip form from its selectors', () => {
	const code = '//   0 INTRO  1 VERSE  2 DROP\nconst B = { A: "c2", B: "g2" }\n$b: note("<A@4 A@8 B@8>".pickRestart(B))\n$d: s("<~@4 A@16>".pickRestart({ A: "bd*4" }))\n';
	const { lengthCycles, sections } = parseArrangement(code);
	assert.equal(lengthCycles, 20);
	assert.deepEqual(sections, [
		{ label: 'INTRO', start: 0, cycles: 4 },
		{ label: 'VERSE', start: 4, cycles: 8 },
		{ label: 'DROP', start: 12, cycles: 8 },
	]);
});

test('sectionNames reads a list in a file with Windows line endings', () => {
	const code = '// 0 INTRO  1 DROP\r\n\r\n$a: s("<A@4 B@8>".pickRestart(X))\r\n';
	assert.deepEqual(sectionNames(code, code.indexOf('$a')), ['INTRO', 'DROP']);
});
