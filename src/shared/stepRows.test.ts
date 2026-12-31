import assert from 'node:assert/strict';
import test from 'node:test';
import { round, upstreamEvents, upstreamSong } from '../test/upstream.ts';
import { type ClipSource, readClipSource, type TextEdit } from './clip.ts';
import { type Drums, drumEdits, readDrums, setEuclid, setSteps, toggleStep, writeDrumCode, writeDrums } from './steps.ts';
import { isRowSoloed, playedStep, reverseRow, rowBadge, setDir, setLength, setMuted, setRate, setSwing, toggleRowSolo } from './stepRows.ts';
import { must } from './must.ts';

function apply(code: string, edits: TextEdit[]): string {
	return [...edits].sort((a, b) => b.from - a.from).reduce((text, e) => text.slice(0, e.from) + e.insert + text.slice(e.to), code);
}

function source(code: string): ClipSource {
	const s = readClipSource(code, 0);
	assert.ok(s, `no clip in ${code}`);
	return s;
}

function drums(code: string): Drums {
	const d = readDrums(source(code));
	if ('error' in d) throw new Error(d.error);
	return d;
}

/** Writes `next` into `code` and returns the new code. */
function write(code: string, next: Drums): string {
	const result = drumEdits(code, source(code), next);
	if ('refused' in result) throw new Error(result.refused);
	return apply(code, result.edits);
}

/** Where a row's hits start over `cycles` cycles: step g of the row plays at g / rate, its hit `hits[g % length]`. */
function rowOnsets(sound: string, hits: number[], rate: number, cycles: number): string[] {
	const out: string[] = [];
	for (let g = 0; g < rate * cycles; g++) if (must(hits[g % hits.length], 'a step') > 0) out.push(`${round(g / rate)}:${sound}`);
	return out;
}

async function onsets(text: string, cycles: number): Promise<string[]> {
	return (await upstreamEvents(text, cycles)).map((e) => e.replace(/-[\d.]+:/, ':')).sort();
}

const BEAT = '$d: s("bd*4, ~ sd ~ sd, hh*8")';

test('a drag on a row sets its last step: the row becomes a polymeter that reads back', async () => {
	const five = setLength(drums(BEAT), 0, 5);
	assert.deepEqual(five.rows[0], { sound: 'bd', hits: [1, 0, 0, 0, 1], rate: 16 });
	const code = write(BEAT, five);
	assert.equal(code, '$d: s("{bd ~ ~ ~ bd}%16, ~ sd ~ sd, hh*8")');
	assert.deepEqual(drums(code).rows, five.rows);
	// Upstream plays the steps we drew, over the 5 cycles before the polyrhythm comes round.
	assert.deepEqual(await onsets('{bd ~ ~ ~ bd}%16', 5), rowOnsets('bd', [1, 0, 0, 0, 1], 16, 5).sort());
	// Back to the grid's length: a plain row again.
	assert.equal(write(code, setLength(drums(code), 0, 16)), '$d: s("bd bd ~ ~, ~ sd ~ sd, hh*8")');
	// Longer than it was: the new steps come in empty, and a click fills one.
	const seven = toggleStep(setLength(drums(code), 0, 7), 0, 6);
	assert.equal(writeDrums(seven), '{bd ~ ~ ~ bd ~ bd}%16, ~ sd ~ sd, hh*8');
});

test('a row plays at its own rate', async () => {
	const slow = setRate(drums(BEAT), 2, 8);
	assert.equal(writeDrums(slow), 'bd*4, ~ sd ~ sd, {hh ~ hh ~ hh ~ hh ~ hh ~ hh ~ hh ~ hh ~}%8');
	assert.deepEqual(drums(`$d: s("${writeDrums(slow)}")`).rows[2], slow.rows[2]);
	const fast = setRate(setLength(drums('$d: s("hh*4")'), 0, 3), 0, 32);
	assert.equal(writeDrums(fast), '{hh ~ ~}%32');
	assert.deepEqual(await onsets('{hh ~ ~}%32', 3), rowOnsets('hh', [1, 0, 0], 32, 3).sort());
	// Rate 16 and length 16 on 16 steps is the grid again.
	assert.equal(must(setRate(slow, 2, 16).rows[2], 'rows[2]').rate, undefined);
	// A step count of the grid leaves a row with its own meter alone.
	assert.deepEqual(setSteps(slow, 32).rows[2], slow.rows[2]);
});

test('reverse turns the row around in place', async () => {
	const code = '$d: s("bd ~ ~ sd:2 ~ ~ ~ ~")';
	const back = reverseRow(reverseRow(drums(code), 0), 1);
	// Eight steps read on a grid of 16: turned around, the hits land on the other sixteenths.
	assert.equal(writeDrums(back), '~ ~ ~ ~ ~ ~ ~ ~ ~ sd:2 ~ ~ ~ ~ ~ bd');
	assert.deepEqual(await onsets(writeDrums(back), 1), ['0.5625:sd:2', '0.9375:bd']);
	const poly = reverseRow(setLength(drums('$d: s("bd sd ~ ~")'), 0, 3), 0);
	assert.deepEqual(must(poly.rows[0], 'rows[0]').hits, [0, 0, 1]);
	// A ring reversed is plain steps.
	assert.equal(must(reverseRow(setEuclid(drums('$d: s("bd*4")'), 0, 3, 8, 0), 0).rows[0], 'rows[0]').euclid, undefined);
});

test('ping-pong, random and swing split the row out as its own string in a stack', () => {
	const pong = setDir(drums(BEAT), 2, 'pingpong');
	assert.equal(writeDrumCode(pong), 'stack("bd*4, ~ sd ~ sd", "hh*8".palindrome())');
	const code = write(BEAT, pong);
	assert.equal(code, '$d: s(stack("bd*4, ~ sd ~ sd", "hh*8".palindrome()))');
	const back = drums(code);
	assert.deepEqual(back.rows.map((r) => [r.sound, r.dir]), [['bd', undefined], ['sd', undefined], ['hh', 'pingpong']]);
	// The middle row keeps its place: the rows around it are strings of their own.
	const middle = setSwing(drums(BEAT), 1, 0.2);
	assert.equal(writeDrumCode(middle), 'stack("bd*4", "~ sd ~ sd".swingBy(0.2, 8), "hh*8")');
	assert.deepEqual(drums(write(BEAT, middle)).rows.map((r) => r.sound), ['bd', 'sd', 'hh']);
	const random = setDir(setLength(drums(BEAT), 0, 5), 0, 'random');
	assert.equal(writeDrumCode(random), 'stack("{bd ~ ~ ~ bd}%16".shuffle(16), "~ sd ~ sd, hh*8")');
	assert.deepEqual(drums(write(BEAT, random)).rows[0], random.rows[0]);
	// Back to forward and no swing: one string again.
	const again = write(code, setDir(drums(code), 2, undefined));
	assert.equal(again, '$d: s("bd*4, ~ sd ~ sd, hh*8")');
	assert.equal(writeDrumCode(setSwing(middle, 1, 0)), '"bd*4, ~ sd ~ sd, hh*8"');
	// Every row its own way: no plain string left.
	assert.equal(writeDrumCode(setDir(drums('$d: s("hh*8")'), 0, 'pingpong')), '"hh*8".palindrome()');
	assert.equal(must(drums('$d: s("hh*8".palindrome())').rows[0], 'rows[0]').dir, 'pingpong');
});

test('what the stack form plays upstream', async () => {
	const song = await upstreamSong('$d: s(stack("bd*4", "hh*8".swingBy(0.2, 4), "{sd ~ ~}%16".palindrome()))', 2);
	assert.equal(song.error, undefined);
	const hits = (sound: string, from: number, to: number) => must(song.parts[0], 'parts[0]').haps.filter((h) => h.value.s === sound && h.begin >= from && h.begin < to).map((h) => round(h.begin - from)).sort((x, y) => x - y);
	assert.deepEqual(hits('bd', 0, 1), [0, 0.25, 0.5, 0.75]);
	// Swing: the second eighth of each quarter late by 0.2 of an eighth (a half of the slice).
	assert.deepEqual(hits('hh', 0, 1), [0, 0.15, 0.25, 0.4, 0.5, 0.65, 0.75, 0.9]);
	// Ping-pong: every second cycle plays backwards. On a polymeter that is the row's own second cycle turned around,
	// not a mirror of the first: upstream's palindrome reverses cycles, not the row's loop.
	const played = rowOnsets('sd', [1, 0, 0], 16, 2).map((x) => Number(x.split(':')[0]));
	assert.deepEqual(hits('sd', 0, 1), played.filter((t) => t < 1));
	assert.deepEqual(hits('sd', 1, 2), played.filter((t) => t >= 1).map((t) => round(1 - 1 / 16 - (t - 1))).sort((x, y) => x - y));
});

test('rows that cannot be read or written stay read-only', () => {
	assert.ok('error' in readDrums(source('$d: s("hh*8".fast(2))')));
	assert.ok('error' in readDrums(source('$d: s("hh*8".shuffle(4))')));
	assert.ok('error' in readDrums(source('$d: s("{bd [sd sd]}%16")')));
	assert.ok('error' in readDrums(source('$d: s(stack("<bd sd>", "hh*8".palindrome()))')));
	// Swing before `.rev()` is turned around with the hits: a row cannot say that.
	assert.ok('error' in readDrums(source('$d: s("hh*8".swingBy(0.2, 8).rev())')));
	// Notes that are off are kept as one string in a comment.
	const off = '$d: s("~"/*off "bd*4, hh*8"*/)';
	assert.ok('refused' in drumEdits(off, source(off), setDir(drums(off), 1, 'pingpong')));
});

test('a clip of a part holds rows that play their own way', async () => {
	const clips = '$d: s("<X@8>".pickRestart({ X: "bd*4, hh*8" }))';
	const s = readClipSource(clips, 0)!;
	const d = readDrums(s);
	assert.ok(!('error' in d));
	const short = drumEdits(clips, s, setLength(d, 1, 3));
	assert.ok('edits' in short);
	assert.equal(apply(clips, short.edits), '$d: s("<X@8>".pickRestart({ X: "bd*4, {hh ~ hh}%16" }))');
	const split = drumEdits(clips, s, setMuted(setDir(d, 1, 'backward'), 0, true));
	assert.ok('edits' in split);
	const code = apply(clips, split.edits);
	assert.equal(code, '$d: s("<X@8>".pickRestart({ X: stack("bd*4".hush(), "[hh ~]*8".rev()) }))');
	const back = drums(code);
	assert.deepEqual(back.rows.map((r) => [r.sound, r.dir, r.muted]), [['bd', undefined, true], ['hh', 'backward', undefined]]);
	assert.deepEqual(back.rows[1]?.hits, d.rows[1]?.hits);
	// Upstream plays it: no kick, and the hats one sixteenth later than forward.
	const song = await upstreamSong(code, 1);
	assert.equal(song.error, undefined);
	assert.deepEqual(must(song.parts[0], 'parts[0]').haps.map((h) => `${h.value.s} ${round(h.begin * 16)}`).sort(), ['hh 1', 'hh 11', 'hh 13', 'hh 15', 'hh 3', 'hh 5', 'hh 7', 'hh 9']);
	// Every row forward and heard: one string again.
	const again = drumEdits(code, source(code), setMuted(setDir(back, 1, undefined), 0, false));
	assert.ok('edits' in again);
	assert.equal(apply(code, again.edits), clips);
});

test('a stack of strings is a drum part, without a bank too', () => {
	const s = source('$d: s(stack("bd*4", "hh*8".swingBy(0.2, 8))).gain(0.8)');
	assert.equal(s.kind, 'drums');
	assert.equal(s.literal, undefined);
	assert.deepEqual(s.drumStrings?.strings.map((x) => [x.literal.text, x.calls.map((c) => c.name)]), [['bd*4', []], ['hh*8', ['swingBy']]]);
	assert.deepEqual(must(drums('$d: s(stack("bd*4", "hh*8".swingBy(0.2, 8)))').rows[1], 'rows[1]').swing, { by: 0.2, every: 8 });
});

test('a row says its own meter and way of playing in a badge', () => {
	const d = setSwing(setDir(setRate(setLength(drums(BEAT), 0, 5), 0, 32), 0, 'pingpong'), 0, 0.2);
	assert.equal(rowBadge(must(d.rows[0], 'rows[0]'), d.steps), '5/32 ⇄ sw');
	assert.equal(rowBadge(must(d.rows[1], 'rows[1]'), d.steps), '');
});

test('a backward row reads and writes as upstream plays it, and the playhead follows', async () => {
	for (const text of ['"hh*8"', '"hh(3,8)"', '"hh ~ ~ hh"', '"{hh ~ ~ ~ hh}%16"']) {
		const code = `$d: s(${text}.rev())`;
		const row = must(drums(code).rows[0], 'rows[0]');
		const written = write(code, drums(code));
		const starts = async (song: string) => must((await upstreamSong(song, 3)).parts[0], 'parts[0]').haps.map((h) => round(h.begin * 16)).sort((a, b) => a - b);
		const heard = await starts(code);
		assert.deepEqual(await starts(written), heard, text);
		const drawn = Array.from({ length: 48 }, (_, at) => at).filter((at) => (row.hits[must(playedStep(row, 16, at / 16), 'a step')] ?? 0) > 0);
		assert.deepEqual(drawn, heard, text);
	}
});

test('solo of a row mutes the others, and a second press brings them back', () => {
	const solo = toggleRowSolo(setMuted(drums(BEAT), 1, true), 1);
	assert.deepEqual(solo.rows.map((r) => !!r.muted), [true, false, true]);
	assert.equal(isRowSoloed(solo, 1), true);
	const code = write(BEAT, solo);
	assert.equal(code, '$d: s(stack("bd*4".hush(), "~ sd ~ sd", "hh*8".hush()))');
	assert.equal(isRowSoloed(drums(code), 1), true);
	assert.equal(write(code, toggleRowSolo(drums(code), 1)), '$d: s("bd*4, ~ sd ~ sd, hh*8")');
});
