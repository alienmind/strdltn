import assert from 'node:assert/strict';
import test from 'node:test';
import { autoWriteEdits, curveExpression, curveSegments, MAX_SEGMENTS, parseCurve, readAutoLanes, readAutoMarks, reduceForCode, segmentPoints } from './autoCode.ts';
import { type Point, sliderKeys, valueAt } from './automation.ts';
import { type Edits, readChains } from './chains.ts';
import { replacedSliders } from './marks.ts';
import { must } from './must.ts';

function apply(code: string, result: Edits): string {
	assert.ok('edits' in result, 'refused' in result ? result.refused : '');
	let out = code;
	for (const edit of result.edits) out = out.slice(0, edit.from) + edit.insert + out.slice(edit.to);
	return out;
}

const ramp: Point[] = [
	[0, 0.2],
	[4, 0.8],
];

test('a ramp and a hold to the end of the song', () => {
	const segments = curveSegments(ramp, 16);
	assert.deepEqual(segments, [
		{ cycles: 4, from: 0.2, to: 0.8 },
		{ cycles: 12, from: 0.8, to: 0.8 },
	]);
	assert.equal(curveExpression(segments), 'arrange([4, saw.range(0.2, 0.8).slow(4)], [12, "0.8"])');
});

test('a hold before the first point, a step where two points share a cycle', () => {
	const points: Point[] = [
		[2, 0.5],
		[3, 0.5],
		[3, 1],
		[4, 0],
	];
	assert.equal(curveExpression(curveSegments(points, 8)), 'arrange([3, "0.5"], [1, saw.range(1, 0).slow(1)], [4, "0"])');
});

test('without a song length the curve ends on the whole cycle after its last point', () => {
	assert.deepEqual(curveSegments([[0, 1], [2.5, 0]]), [
		{ cycles: 2.5, from: 1, to: 0 },
		{ cycles: 0.5, from: 0, to: 0 },
	]);
	assert.deepEqual(curveSegments([[0, 0.3]]), [{ cycles: 1, from: 0.3, to: 0.3 }]);
	assert.deepEqual(curveSegments([]), []);
});

test('points past the song are cut at its end', () => {
	assert.deepEqual(curveSegments([[0, 0], [8, 1]], 4), [{ cycles: 4, from: 0, to: 0.5 }]);
});

test('cycles land on a sixteenth', () => {
	assert.deepEqual(curveSegments([[0.03, 0], [1.97, 1]], 2), [{ cycles: 2, from: 0, to: 1 }]);
});

test('the curve reads back as it was written', () => {
	const segments = curveSegments(ramp, 16);
	assert.deepEqual(parseCurve(curveExpression(segments)), segments);
	assert.deepEqual(segmentPoints(segments), [
		[0, 0.2],
		[4, 0.8],
		[16, 0.8],
	]);
	// Written by hand: no slow on a one-cycle ramp, more spaces.
	assert.deepEqual(parseCurve('arrange( [1, saw.range(0, 1)], [ 2 , "0.5" ] )'), [
		{ cycles: 1, from: 0, to: 1 },
		{ cycles: 2, from: 0.5, to: 0.5 },
	]);
	// A bare number has no .fast() for arrange to call, and a single-quoted string is not mini-notation: neither plays.
	assert.equal(parseCurve('arrange([1, 0.25])'), undefined);
	assert.equal(parseCurve("arrange([1, '0.25'])"), undefined);
	// A saw slowed to another length is not one ramp.
	assert.equal(parseCurve('arrange([4, saw.range(0, 1).slow(2)])'), undefined);
	assert.equal(parseCurve('arrange([4, sine.range(0, 1).slow(4)])'), undefined);
});

const song = 'setcps(0.5)\nconst VOL = slider(0.5, 0, 1)\n$drums: s("bd*4").gain(VOL)\n$bass: note("c2").lpf(slider(800, 200, 4000).knob(74))\n';

test('a recording of a constant goes in place of each use, and the constant stays', () => {
	const out = apply(song, autoWriteEdits(song, 'VOL', ramp, { on: true, length: 16 }));
	assert.match(out, /\.gain\(arrange\(\[4, saw\.range\(0\.2, 0\.8\)\.slow\(4\)\], \[12, "0\.8"\]\)\/\*auto VOL\*\/\)/);
	assert.match(out, /const VOL = slider\(0\.5, 0, 1\)/);
	assert.ok(!('error' in readChains(out)));
	const lanes = readAutoLanes(out);
	assert.equal(lanes.length, 1);
	assert.deepEqual(lanes[0], { key: 'VOL', on: true, points: [[0, 0.2], [4, 0.8]], min: 0, max: 1, chain: 0 });
});

test('the last point of a lane can be taken out: the hold after it is no point of its own', () => {
	const out = apply(song, autoWriteEdits(song, 'VOL', [[0, 0.2], [4, 0.8], [8, 0.5]], { on: true, length: 16 }));
	const lane = must(readAutoLanes(out)[0], 'the lane');
	assert.deepEqual(lane.points, [[0, 0.2], [4, 0.8], [8, 0.5]]);
	const less = apply(out, autoWriteEdits(out, 'VOL', lane.points.slice(0, -1), { on: true, length: 16 }));
	assert.deepEqual(readAutoLanes(less)[0]?.points, [[0, 0.2], [4, 0.8]]);
});

test('two sliders of one call keep their names when the first becomes a curve', () => {
	const two = '$bass: note("c2").lpf(slider(800, 200, 4000)).lpf(slider(900, 200, 4000))\n';
	const names = (code: string) => {
		const model = readChains(code);
		return 'error' in model ? [] : sliderKeys(model, replacedSliders(code));
	};
	assert.deepEqual(names(two), ['bass.lpf', 'bass.lpf 2']);
	const first = apply(two, autoWriteEdits(two, 'bass.lpf', [[0, 200], [2, 400]], { on: true, length: 4 }));
	assert.deepEqual(names(first), ['bass.lpf 2']);
	assert.deepEqual(readAutoLanes(first).map((l) => l.key), ['bass.lpf']);
	const both = apply(first, autoWriteEdits(first, 'bass.lpf 2', [[0, 300], [2, 500]], { on: true, length: 4 }));
	assert.deepEqual(readAutoLanes(both).map((l) => [l.key, l.points[0]?.[1]]), [['bass.lpf', 200], ['bass.lpf 2', 300]]);
	const off = apply(both, autoWriteEdits(both, 'bass.lpf', [[0, 200], [2, 400]], { on: false, length: 4 }));
	assert.deepEqual(readAutoLanes(off).map((l) => [l.key, l.on]), [['bass.lpf', false], ['bass.lpf 2', true]]);
	assert.deepEqual(names(off), ['bass.lpf']);
});

test('an inline slider goes with its knob into the comment, and comes back whole', () => {
	const out = apply(song, autoWriteEdits(song, 'bass.lpf', [[0, 200], [2, 4000]], { on: true, length: 4 }));
	assert.match(out, /\.lpf\(arrange\(\[2, saw\.range\(200, 4000\)\.slow\(2\)\], \[2, "4000"\]\)\/\*auto slider\(800, 200, 4000\)\.knob\(74\)\*\/\)/);
	const lane = must(readAutoLanes(out)[0], 'the lane');
	assert.equal(lane.key, 'bass.lpf');
	assert.equal(lane.min, 200);
	assert.equal(lane.max, 4000);
	// No points: the slider goes back.
	assert.equal(apply(out, autoWriteEdits(out, 'bass.lpf', [], { on: true })), song);
});

test('off keeps the curve in the comment and the slider plays; on again writes the curve back', () => {
	const on = apply(song, autoWriteEdits(song, 'VOL', ramp, { on: true, length: 16 }));
	const lane = must(readAutoLanes(on)[0], 'the lane');
	const off = apply(on, autoWriteEdits(on, 'VOL', lane.points, { on: false, length: 16 }));
	assert.match(off, /\.gain\(VOL\/\*auto off arrange\(\[4, saw\.range\(0\.2, 0\.8\)\.slow\(4\)\], \[12, "0\.8"\]\)\*\/\)/);
	assert.deepEqual(must(readAutoLanes(off)[0], 'readAutoLanes[0]').on, false);
	assert.equal(must(readAutoMarks(off)[0], 'readAutoMarks[0]').source, 'VOL');
	// The slider reads as a slider again, used by the drums.
	const model = readChains(off);
	assert.ok(!('error' in model) && must(model.sliders[0], 'sliders[0]').constant === 'VOL' && !must(model.sliders[0], 'sliders[0]').unused);
	assert.equal(apply(off, autoWriteEdits(off, 'VOL', lane.points, { on: true, length: 16 })), on);
	// An inline slider off: its value moved by hand stays in the text.
	const inline = apply(song, autoWriteEdits(song, 'bass.lpf', [[0, 200], [2, 4000]], { on: false, length: 4 }));
	assert.match(inline, /\.lpf\(slider\(800, 200, 4000\)\.knob\(74\)\/\*auto off arrange\(/);
	assert.equal(must(readAutoLanes(inline)[0], 'readAutoLanes[0]').key, 'bass.lpf');
});

test('a mark inside a string is not a lane, and an unknown slider is refused', () => {
	assert.deepEqual(readAutoLanes('$a: s("arrange([1, \\"1\\"])/*auto X*/")'), []);
	assert.ok('refused' in autoWriteEdits(song, 'NOPE', ramp, { on: true }));
});

test('a recording is reduced to at most MAX_SEGMENTS segments', () => {
	const wobble: Point[] = Array.from({ length: 400 }, (_, i) => [i / 25, 0.5 + 0.4 * Math.sin(i / 3)]);
	const out = reduceForCode(wobble, 1, 16);
	assert.ok(curveSegments(out, 16).length <= MAX_SEGMENTS);
	// A straight drag stays two points.
	const line: Point[] = Array.from({ length: 50 }, (_, i) => [i / 10, i / 50]);
	assert.equal(reduceForCode(line, 1).length, 2);
});

test('a hand drag up and down, a little uneven, is written as a few ramps', () => {
	const up: Point[] = Array.from({ length: 21 }, (_, i) => [1 + i / 20 + (i % 3) * 0.004, Math.round((0.1 + (0.8 * i) / 20) * 100) / 100]);
	const down: Point[] = Array.from({ length: 10 }, (_, i) => [2.05 + i / 20, Math.round((0.9 - (0.6 * (i + 1)) / 10) * 100) / 100]);
	const segments = curveSegments(reduceForCode([...up, ...down], 1, 8), 8);
	assert.ok(segments.length <= 5, curveExpression(segments));
});

test('a bent ramp is written as saw.pow(k) and read back with its bend', () => {
	const points: Point[] = [[0, 0, 2.5], [4, 1], [8, 1]];
	const segments = curveSegments(points, 8);
	assert.deepEqual(segments, [{ cycles: 4, from: 0, to: 1, bend: 2.5 }, { cycles: 4, from: 1, to: 1 }]);
	const code = curveExpression(segments);
	assert.equal(code, 'arrange([4, saw.pow(2.5).range(0, 1).slow(4)], [4, "1"])');
	assert.deepEqual(parseCurve(code), segments);
	assert.deepEqual(segmentPoints(segments), [[0, 0, 2.5], [4, 1], [8, 1]]);
	// The value at the middle of the bent ramp: 0.5^2.5.
	assert.ok(Math.abs((valueAt(segmentPoints(segments), 2) ?? 0) - 0.5 ** 2.5) < 1e-9);
});

test('a bend on a segment after a hold or after a ramp is read back', () => {
	const afterHold = 'arrange([4, "0.2"], [4, saw.pow(2).range(0.2, 0.8).slow(4)], [8, "0.8"])';
	assert.deepEqual(segmentPoints(parseCurve(afterHold)!), [[0, 0.2], [4, 0.2, 2], [8, 0.8], [16, 0.8]]);
	assert.equal(curveExpression(curveSegments(segmentPoints(parseCurve(afterHold)!), 16)), afterHold);
	const afterRamp = 'arrange([4, saw.range(0, 0.5).slow(4)], [4, saw.pow(0.5).range(0.5, 1).slow(4)], [8, "1"])';
	assert.equal(curveExpression(curveSegments(segmentPoints(parseCurve(afterRamp)!), 16)), afterRamp);
});
