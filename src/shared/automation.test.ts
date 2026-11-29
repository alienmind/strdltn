import assert from 'node:assert/strict';
import test from 'node:test';
import {
	addPoint,
	automationPath,
	cleanPoints,
	mergeTake,
	movePoint,
	parseAutomation,
	type Point,
	punchIn,
	removePoint,
	serializeAutomation,
	simplify,
	sliderKeys,
	sliderValue,
	snapCycle,
	songCycle,
	thin,
	valueAt,
} from './automation.ts';
import { readChains } from './chains.ts';

const options = { minGap: 0.01, tolerance: 0.002 };

test('the file sits beside the song', () => {
	assert.equal(automationPath('/music/demo.strudel'), '/music/demo.arrangement.json');
	assert.equal(automationPath('a/b.Strudel'), 'a/b.arrangement.json');
});

test('value at a cycle: linear between points, held outside, a step takes the later point', () => {
	const points: Point[] = [
		[1, 0],
		[2, 1],
		[3, 1],
		[3, 0.2],
		[4, 0.6],
	];
	assert.equal(valueAt([], 1), undefined);
	assert.equal(valueAt(points, 0), 0);
	assert.equal(valueAt(points, 1.5), 0.5);
	assert.equal(valueAt(points, 2), 1);
	assert.equal(valueAt(points, 2.9), 1);
	assert.equal(valueAt(points, 3), 0.2);
	assert.ok(Math.abs(valueAt(points, 3.5)! - 0.4) < 1e-9);
	assert.equal(valueAt(points, 10), 0.6);
});

test('thinning keeps at most one point per gap, and always the first and the last', () => {
	// 60 points a second at 0.5 cps: one every 1/120 cycle. 50 a second is a gap of 0.01 cycle.
	const raw: Point[] = Array.from({ length: 61 }, (_, i) => [i / 120, i / 60]);
	const kept = thin(raw, 0.5 / 50);
	// The 61 points span one second: at most 50 a second, plus the last.
	assert.ok(kept.length <= 51 && kept.length < raw.length, `kept ${kept.length}`);
	assert.deepEqual(kept[0], raw[0]);
	assert.deepEqual(kept.at(-1), raw.at(-1));
	for (let i = 1; i < kept.length; i++) assert.ok(kept[i][0] - kept[i - 1][0] >= 0.01 - 1e-12);
});

test('simplify drops points on straight lines and keeps the corners', () => {
	const ramp: Point[] = Array.from({ length: 11 }, (_, i) => [i / 10, i / 10]);
	assert.deepEqual(simplify(ramp, 0.002), [
		[0, 0],
		[1, 1],
	]);
	const corner: Point[] = [
		[0, 0],
		[0.5, 0.5],
		[1, 1],
		[1.5, 1],
		[2, 1],
	];
	assert.deepEqual(simplify(corner, 0.002), [
		[0, 0],
		[1, 1],
		[2, 1],
	]);
	// A wobble smaller than the tolerance goes too.
	assert.equal(simplify([[0, 0], [0.5, 0.001], [1, 0]], 0.002).length, 2);
});

test('clean points: sorted, rounded, no repeats, a step keeps two points', () => {
	assert.deepEqual(
		cleanPoints([
			[2, 1],
			[1, 0.123456],
			[1, 0.123456],
			[3, 0],
			[3, 0.5],
			[3, 1],
			[Number.NaN, 1],
		]),
		[
			[1, 0.1235],
			[2, 1],
			[3, 0],
			[3, 1],
		],
	);
});

test('punch-in replaces only the recorded range and holds the last value to the stop', () => {
	const existing: Point[] = [
		[0, 0.2],
		[8, 0.2],
	];
	const run = {
		from: 2,
		to: 4,
		points: [
			[2, 0.5],
			[2.5, 0.75],
			[3, 1],
		] as Point[],
	};
	assert.deepEqual(punchIn(existing, run, options), [
		[0, 0.2],
		[2, 0.2],
		[2, 0.5],
		[3, 1],
		[4, 1],
		[4, 0.2],
		[8, 0.2],
	]);
	// Before and after the range the curve is the old one.
	const merged = punchIn(existing, run, options);
	assert.equal(valueAt(merged, 1), 0.2);
	assert.equal(valueAt(merged, 5), 0.2);
	assert.equal(valueAt(merged, 3.5), 1);
});

test('a recording into an empty lane is the take, held to the stop', () => {
	assert.deepEqual(
		punchIn(
			[],
			{
				from: 1,
				to: 3,
				points: [
					[1, 0.1],
					[2, 0.9],
				],
			},
			options,
		),
		[
			[1, 0.1],
			[2, 0.9],
			[3, 0.9],
		],
	);
	assert.deepEqual(punchIn([[0, 0.5]], { from: 1, to: 2, points: [] }, options), [[0, 0.5]]);
});

test('runs of a take merge in order: a second pass over the same cycles wins', () => {
	const first = { from: 0, to: 2, points: [[0, 0.1] as Point, [1, 0.2] as Point] };
	const second = { from: 1, to: 2, points: [[1, 0.8] as Point] };
	const merged = mergeTake([], [first, second], options);
	assert.ok(Math.abs(valueAt(merged, 0.5)! - 0.15) < 1e-9);
	assert.equal(valueAt(merged, 1.5), 0.8);
});

test('the song cycle takes the loop of arrange() off', () => {
	assert.equal(songCycle(10.5, 8), 2.5);
	assert.equal(songCycle(10.5, undefined), 10.5);
	assert.equal(songCycle(-1, 8), 0);
});

test('slider names: the constant, else part and call, never the offset', () => {
	const song = ['const KICK_VOL = slider(0.8, 0, 1)', '$kick: s("bd*4").gain(KICK_VOL)', '$bass: note("c2").lpf(slider(800, 200, 4000)).gain(slider(.5))', ''].join('\n');
	const model = readChains(song);
	assert.ok(!('error' in model));
	if ('error' in model) return;
	assert.deepEqual(sliderKeys(model), ['KICK_VOL', 'bass.lpf', 'bass.gain']);
	// The same names after a line above them grew.
	const moved = readChains(`// a comment that moves every slider\n${song}`);
	if ('error' in moved) return assert.fail(moved.error);
	assert.deepEqual(sliderKeys(moved), ['KICK_VOL', 'bass.lpf', 'bass.gain']);
	const twice = readChains('$a: s("bd").gain(slider(1)).gain(slider(.5))\n');
	if ('error' in twice) return assert.fail(twice.error);
	assert.deepEqual(sliderKeys(twice), ['a.gain', 'a.gain 2']);
});

test('the file reads back what was written, sorted, and skips bad lanes', () => {
	const file = {
		version: 1 as const,
		lanes: {
			ZED: { points: [[0, 1] as Point], on: false },
			ALPHA: {
				points: [
					[1.5, 0.25],
					[0, 0.5],
				] as Point[],
				on: true,
			},
			EMPTY: { points: [], on: true },
		},
	};
	const text = serializeAutomation(file);
	assert.ok(text.indexOf('"ALPHA"') < text.indexOf('"ZED"'));
	assert.ok(!text.includes('EMPTY'));
	assert.ok(text.includes('\t\t\t\t[0, 0.5],\n\t\t\t\t[1.5, 0.25]\n'), text);
	const back = parseAutomation(text);
	assert.deepEqual(back.problems, []);
	assert.deepEqual(back.file.lanes.ALPHA, {
		points: [
			[0, 0.5],
			[1.5, 0.25],
		],
		on: true,
	});
	assert.equal(back.file.lanes.ZED.on, false);
	// Written again, the same text: the file stays stable.
	assert.equal(serializeAutomation(back.file), text);

	const bad = parseAutomation('{"version":1,"lanes":{"A":{"points":[[0,1],[1,"x"]]},"B":5,"C":{"points":"no"}}}');
	assert.deepEqual(bad.file.lanes.A, { points: [[0, 1]], on: true });
	assert.equal(bad.file.lanes.B, undefined);
	assert.equal(bad.problems.length, 3);
	assert.deepEqual(parseAutomation('not json').file.lanes, {});
	assert.deepEqual(serializeAutomation({ version: 1, lanes: {} }), '{\n\t"version": 1,\n\t"lanes": {}\n}\n');
});

test('edits: add in order, move between neighbours, remove; snap; slider steps', () => {
	const points: Point[] = [
		[0, 0],
		[2, 1],
	];
	const added = addPoint(points, [1, 0.5]);
	assert.equal(added.index, 1);
	assert.deepEqual(added.points[1], [1, 0.5]);
	assert.deepEqual(movePoint(added.points, 1, [5, 0.3])[1], [2, 0.3]);
	assert.deepEqual(movePoint(added.points, 0, [-3, 0.3])[0], [0, 0.3]);
	assert.deepEqual(removePoint(added.points, 1), points);
	assert.equal(snapCycle(1.13, 0.25), 1.25);
	assert.equal(snapCycle(1.13, undefined), 1.13);
	assert.equal(sliderValue(1.7, { min: 0, max: 1 }), 1);
	assert.equal(sliderValue(437, { min: 200, max: 4000, step: 50 }), 450);
	assert.equal(sliderValue(0.123456, { min: 0, max: 1 }), 0.1235);
});
