import assert from 'node:assert/strict';
import test from 'node:test';
import type { Edits } from '../chains.ts';
import { compareDrums } from '../gmDrums.ts';
import { padInUse, readDrumPart, sequenceEdits } from './drums.ts';
import { readRack } from './read.ts';
import { must } from '../must.ts';

function apply(code: string, result: Edits): string {
	assert.ok('edits' in result, 'refused' in result ? result.refused : '');
	let out = code;
	for (const edit of [...result.edits].sort((a, b) => b.from - a.from)) out = out.slice(0, edit.from) + edit.insert + out.slice(edit.to);
	return out;
}

const part = (code: string, chain = 0, clip?: string) => readDrumPart(code, readRack(code, chain)!, clip);

test('a drum part: the s and bank cards are one Sequence and one Drum Rack', () => {
	const clap = '$clap: s("~ cp").bank("RolandTR909").room(.3)\n';
	const drums = part(clap)!;
	assert.deepEqual(drums.claims, ['source', 'src0']);
	assert.deepEqual(drums.sequence.rows.map((r) => [r.sound, r.hits.filter((h) => h > 0).length]), [['cp', 1]]);
	assert.equal(drums.sequence.text, '~ cp');
	assert.equal(drums.sequence.editable, true);
	assert.deepEqual(drums.drumRack, { bank: 'RolandTR909', sounds: ['cp'] });
	// An Euclid row keeps its ring.
	const x19 = part('$drums: s("bd(3,8), hh*8, ~ sd").bank("RolandTR909")\n')!;
	assert.deepEqual(x19.sequence.rows.map((r) => [r.sound, r.euclid]), [['bd', { k: 3, n: 8, r: 0 }], ['sd', undefined], ['hh', undefined]]);
	// A melody is not a drum part: its s card stays its sound.
	assert.equal(part('$lead: note("c3 e3").s("sawtooth")\n'), undefined);
});

test('the rows have one order, whatever was clicked first', () => {
	const sounds = (code: string) => must(part(code), 'the drums').sequence.rows.map((r) => r.sound);
	const click = (code: string, sound: string, step: number) => apply(code, sequenceEdits(code, 0, undefined, { row: sounds(code).indexOf(sound), step }));
	const pad = (code: string, sound: string) => apply(code, sequenceEdits(code, 0, undefined, { pad: sound }));
	const song = '$kick: s("bd*4")\n';
	const order = ['bd', 'cp', 'oh'];
	for (const added of [['cp', 'oh'], ['oh', 'cp']]) {
		const both = added.reduce(pad, song);
		assert.deepEqual(sounds(both), order, 'pads');
		for (const clicked of [['cp', 'oh'], ['oh', 'cp']]) {
			let code = both;
			for (const sound of clicked) assert.deepEqual(sounds((code = click(code, sound, 4))), order, `the first hit of ${sound}`);
			for (const sound of clicked) assert.deepEqual(sounds((code = click(code, sound, 4))), order, `its last hit gone: ${sound}`);
		}
	}
	assert.deepEqual(['zap', 'oh', 'bd:3', 'blip'].sort(compareDrums), ['bd:3', 'oh', 'blip', 'zap'], 'sounds that are no drums come last, by name');
});

test('a drum part built by code is read-only with the reason', () => {
	const drums = part('$grp: stack(s("bd*4"), s("hh*8"))\n')!;
	assert.equal(drums.sequence.editable, false);
	assert.match(drums.sequence.reason ?? '', /built by code/);
	assert.deepEqual(drums.claims, []);
});

test('a cell or a ring of the Sequence writes the string as the step sequencer does', () => {
	const clap = '$clap: s("~ cp").bank("RolandTR909")\n';
	const grid = part(clap)!.sequence;
	const out = apply(clap, sequenceEdits(clap, 0, undefined, { row: 0, step: 0 }));
	assert.deepEqual(must(part(out)!.sequence.rows[0], 'rows[0]').hits.slice(0, grid.steps).filter((h) => h > 0).length, 2);
	const ring = apply(clap, sequenceEdits(clap, 0, undefined, { row: 0, euclid: { k: 3, n: 8, r: 0 } }));
	assert.equal(ring, '$clap: s("cp(3,8)").bank("RolandTR909")\n');
	assert.ok('refused' in sequenceEdits(clap, 0, undefined, { row: 4, step: 0 }));
});

test('a card behind the code writes nothing: a clip that is gone, a step past the row, a row that is another sound', () => {
	const song = 'const beat = { A: "bd*4", B: "bd sd" }\n$drums: s("<A@4 B@4>".pickRestart(beat))\n';
	assert.ok('refused' in sequenceEdits(song, 0, 'C', { row: 0, step: 1 }));
	assert.ok('refused' in sequenceEdits(song, 0, 'A', { row: 0, step: 16 }));
	assert.ok('refused' in sequenceEdits(song, 0, 'B', { row: 1, step: 1 }, [{ sound: 'bd' }, { sound: 'hh' }]));
	assert.ok('edits' in sequenceEdits(song, 0, 'B', { row: 1, step: 1 }, [{ sound: 'bd' }, { sound: 'sd' }]));
	assert.ok('refused' in sequenceEdits(song, 0, 'A', { row: 0, euclid: { k: NaN, n: 8, r: 0 } }) || apply(song, sequenceEdits(song, 0, 'A', { row: 0, euclid: { k: NaN, n: 8, r: 0 } })) === song);
});

test('the clips of a part share // @drums: a sound stays listed while a clip has no hit of it', () => {
	const song = 'const beat = { A: "bd*4", B: "bd sd" }\n// @drums cp\n$drums: s("<A@4 B@4>".pickRestart(beat))\n';
	const inA = apply(song, sequenceEdits(song, 0, 'A', { row: 1, step: 4 }));
	assert.match(inA, /\/\/ @drums cp\n/);
	const inBoth = apply(inA, sequenceEdits(inA, 0, 'B', { row: 2, step: 4 }));
	assert.doesNotMatch(inBoth, /@drums/);
	assert.doesNotMatch(apply(inA, sequenceEdits(inA, 0, 'B', { pad: 'cp' })), /@drums/);
});

test('a drum part in clip form shows the clip asked for, with its clips', () => {
	const song = 'const beat = { A: "bd*4", B: "bd sd" }\n$drums: s("<A@4 B@4>".pickRestart(beat)).bank("RolandTR909")\n';
	const a = part(song, 0)!;
	assert.deepEqual([a.sequence.clip, a.sequence.clips], ['A', ['A', 'B']]);
	const b = part(song, 0, 'B')!;
	assert.deepEqual(b.sequence.rows.map((r) => r.sound), ['bd', 'sd']);
});

test('a component card lists the calls it stands for, in code order; the envelope shows its four knobs', () => {
	const rack = readRack('$a: s("saw").gain(.8).attack(.1).lpq(3).lpf(400).room(.2)\n', 0)!;
	assert.deepEqual(rack.cards.find((c) => c.kind === 'adsr')!.resolves, ['gain', 'attack']);
	assert.deepEqual(rack.cards.find((c) => c.kind === 'lpf')!.resolves, ['lpq', 'lpf']);
	assert.deepEqual(rack.cards.find((c) => c.kind === 'adsr')!.params.map((p) => [p.label, p.kind]), [
		['Attack', 'literal'],
		['Decay', 'missing'],
		['Sustain', 'missing'],
		['Release', 'missing'],
		['Gain', 'literal'],
	]);
	// A generic card has no list: its title is the function.
	assert.equal(readRack('$a: s("bd").crush(4)\n', 0)!.cards.find((c) => c.kind === 'crush')!.resolves, undefined);
});

test('a row whose last hit is clicked off stays in the grid through // @drums', () => {
	const code = '$beat: s("bd*4, ~ sd").bank("RolandTR909")\n';
	const off = apply(code, sequenceEdits(code, 0, undefined, { row: 1, step: 8 }));
	assert.equal(off, '// @drums sd\n$beat: s("bd*4").bank("RolandTR909")\n');
	assert.deepEqual(part(off)!.sequence.rows.map((r) => [r.sound, r.hits.filter((h) => h > 0).length]), [['bd', 4], ['sd', 0]]);
	// Its first hit again: the row is in the string and the list goes.
	const on = apply(off, sequenceEdits(off, 0, undefined, { row: 1, step: 8 }));
	assert.doesNotMatch(on, /@drums/);
	assert.deepEqual(part(on)!.sequence.rows.map((r) => [r.sound, r.hits.filter((h) => h > 0).length]), [['bd', 4], ['sd', 1]]);
	// A string that changes from cycle to cycle stays read-only: no list is written either.
	const turns = '$beat: s("<bd sd>").bank("RolandTR909")\n';
	assert.ok('refused' in sequenceEdits(turns, 0, undefined, { row: 0, step: 0 }));
	assert.ok('refused' in sequenceEdits(turns, 0, undefined, { pad: 'hh' }));
	// A click that empties no row leaves the code without a list.
	assert.doesNotMatch(apply(code, sequenceEdits(code, 0, undefined, { row: 0, step: 0 })), /@drums/);
});

test('a pad adds its row through // @drums, before any hit, and takes it out with its hits', () => {
	const code = '$beat: s("bd*4").bank("RolandTR909")\n';
	const added = apply(code, sequenceEdits(code, 0, undefined, { pad: 'sd' }));
	assert.equal(added, '// @drums sd\n$beat: s("bd*4").bank("RolandTR909")\n');
	const rows = part(added)!.sequence.rows;
	assert.deepEqual(rows.map((r) => [r.sound, r.hits.filter((h) => h > 0).length]), [['bd', 4], ['sd', 0]]);
	// A click on the empty row's cell writes the string; the row index is the one the page shows.
	const hit = apply(added, sequenceEdits(added, 0, undefined, { row: 1, step: 4 }));
	assert.match(hit, /s\("bd\*4, ~ sd ~ ~"\)/);
	// The pad again: the row and its hits go. The list holds only rows without a hit, so none is written.
	const removed = apply(hit, sequenceEdits(hit, 0, undefined, { pad: 'sd' }));
	assert.equal(removed, '$beat: s("bd*4").bank("RolandTR909")\n');
	assert.equal(apply(removed, sequenceEdits(removed, 0, undefined, { pad: 'bd' })), '$beat: s("~").bank("RolandTR909")\n');
});

test('a pad is the row of its sound written with :n or in another case', () => {
	const code = '$beat: s("bd:3*4, hh:2*8").bank("RolandTR909")\n';
	assert.equal(apply(code, sequenceEdits(code, 0, undefined, { pad: 'bd' })), '$beat: s("hh:2*8").bank("RolandTR909")\n');
	const upper = '$beat: s("BD*4, Sd").bank("RolandTR909")\n';
	const out = apply(upper, sequenceEdits(upper, 0, undefined, { pad: 'bd' }));
	assert.doesNotMatch(out, /@drums/);
	assert.doesNotMatch(out, /BD/);
	// A list that names the plain sound adds no second row beside the one the string plays.
	const listed = '// @drums bd\n$beat: s("bd:3*4").bank("RolandTR909")\n';
	assert.deepEqual(part(listed)!.sequence.rows.map((r) => r.sound), ['bd:3']);
	// The pad's lit state uses the same match.
	assert.equal(padInUse(['bd:3', 'hh:2'], 'bd'), true);
	assert.equal(padInUse(['BD', 'Sd'], 'sd'), true);
	assert.equal(padInUse(['bd:3'], 'sd'), false);
});

test('a pad that takes a row out lists only the rows left without a hit', () => {
	const code = '$beat: s("bd*4, hh*8").bank("RolandTR909")\n';
	assert.equal(apply(code, sequenceEdits(code, 0, undefined, { pad: 'hh' })), '$beat: s("bd*4").bank("RolandTR909")\n');
	// The last empty row taken out: the list goes.
	const listed = '// @drums cp sd\n$beat: s("bd*4").bank("RolandTR909")\n';
	const one = apply(listed, sequenceEdits(listed, 0, undefined, { pad: 'cp' }));
	assert.equal(one, '// @drums sd\n$beat: s("bd*4").bank("RolandTR909")\n');
	assert.equal(apply(one, sequenceEdits(one, 0, undefined, { pad: 'sd' })), '$beat: s("bd*4").bank("RolandTR909")\n');
	// An old list that names a row with hits is cleaned on the next pad click.
	const old = '// @drums bd\n$beat: s("bd*4").bank("RolandTR909")\n';
	assert.equal(apply(old, sequenceEdits(old, 0, undefined, { pad: 'sd' })), '// @drums sd\n$beat: s("bd*4").bank("RolandTR909")\n');
});

test('a row of the Sequence gets its own length, rate, direction and swing', () => {
	const code = '$beat: s("bd*4, hh*8").bank("RolandTR909")\n';
	const five = apply(code, sequenceEdits(code, 0, undefined, { row: 0, length: 5 }));
	assert.equal(five, '$beat: s("{bd ~ ~ ~ bd}%16, hh*8").bank("RolandTR909")\n');
	const row = must(part(five)!.sequence.rows[0], 'rows[0]');
	assert.deepEqual([row.hits.length, row.rate], [5, 16]);
	assert.equal(apply(five, sequenceEdits(five, 0, undefined, { row: 0, rate: 8 })), '$beat: s("{bd ~ ~ ~ bd}%8, hh*8").bank("RolandTR909")\n');
	assert.equal(apply(code, sequenceEdits(code, 0, undefined, { row: 1, reverse: true })), '$beat: s("bd*4, [~ hh]*8").bank("RolandTR909")\n');
	const pong = apply(code, sequenceEdits(code, 0, undefined, { row: 1, dir: 'pingpong' }));
	assert.equal(pong, '$beat: s(stack("bd*4", "hh*8".palindrome())).bank("RolandTR909")\n');
	assert.equal(must(part(pong)!.sequence.rows[1], 'rows[1]').dir, 'pingpong');
	assert.equal(part(pong)!.sequence.text, 'stack("bd*4", "hh*8".palindrome())');
	assert.equal(apply(pong, sequenceEdits(pong, 0, undefined, { row: 1, dir: 'forward' })), code);
	assert.equal(apply(code, sequenceEdits(code, 0, undefined, { row: 1, swing: 0.2 })), '$beat: s(stack("bd*4", "hh*8".swingBy(0.2, 8))).bank("RolandTR909")\n');
	// What the page sends is checked: not a change of a row.
	assert.ok('refused' in sequenceEdits(code, 0, undefined, { row: 0, length: 0 }));
	assert.ok('refused' in sequenceEdits(code, 0, undefined, JSON.parse('{"row":0,"dir":"sideways"}')));
});

test('a velocity of several steps is one change of the row', () => {
	const song = '$drums: s("bd*4")\n';
	const out = apply(song, sequenceEdits(song, 0, undefined, { row: 0, step: 0, also: [8], velocity: 0.5 }));
	assert.match(out, /\.velocity\("0?\.5 1 0?\.5 1"\)/);
	assert.ok('refused' in sequenceEdits(song, 0, undefined, { row: 0, step: 0, also: [99], velocity: 0.5 }));
});

test('a made rhythm is an Euclid call while it is even, and steps when it is not', () => {
	const song = '$drums: s("bd*4, hh*8")\n';
	const make = (rhythm: { hits: number[]; ring?: { k: number; n: number; r: number } }) => apply(song, sequenceEdits(song, 0, undefined, { sound: 'bd', edit: { rhythm } }));
	assert.match(make({ hits: [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0], ring: { k: 5, n: 16, r: 0 } }), /bd\(5,16\)/);
	assert.match(make({ hits: [1, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0] }), /bd bd ~ bd/);
});
