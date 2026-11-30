import assert from 'node:assert/strict';
import test from 'node:test';
import type { Edits } from './chains.ts';
import { midiDevices, midiRouteEdits, quotePort, readMidiRoutes, retuneEdits, unmidiEdits } from './midiRoutes.ts';

/** Applies edits that are sorted from the end, as the host does in one WorkspaceEdit. */
function apply(code: string, result: Edits): string {
	assert.ok('edits' in result, 'refused' in result ? result.refused : '');
	let out = code;
	for (const edit of result.edits) out = out.slice(0, edit.from) + edit.insert + out.slice(edit.to);
	return out;
}

const song = ['$lead: note("c3 e3").s("sawtooth")', '$synth: note("c2").midi("strdltn test").midichan(2)', '$fm: n("0 2").midi(\'FM-1\', { midichannel: 3 })', '$first: note("c4").midi()', ''].join('\n');

test('routes are read from .midi() and its channel', () => {
	assert.deepEqual(readMidiRoutes(song), [
		{ chain: 1, port: 'strdltn test', channel: 2 },
		{ chain: 2, port: 'FM-1', channel: 3 },
		{ chain: 3, port: '', channel: 1 },
	]);
	assert.deepEqual(readMidiRoutes('$a: note("c").midi({ port: "X", midichannel: 5 })'), [{ chain: 0, port: 'X', channel: 5 }]);
	assert.deepEqual(readMidiRoutes('const P = "x"\n$a: note("c").midi(P).midichan(CH)'), [{ chain: 0, port: undefined, channel: undefined }]);
	assert.equal(readMidiRoutes('$a: note('), undefined);
	// A .midi() inside a function is not the part's own.
	assert.deepEqual(readMidiRoutes('$a: note("c").layer(x => x.midi("X"))'), []);
});

test('one strip per port and channel, with the ones added in the session after', () => {
	const devices = midiDevices(readMidiRoutes(song)!, [
		{ port: 'FM-1', channel: 3 },
		{ port: 'FM-1', channel: 4 },
	]);
	assert.deepEqual(
		devices.map((d) => [d.key, d.chains, d.inCode]),
		[
			['strdltn test#2', [1], true],
			['FM-1#3', [2], true],
			['#1', [3], true],
			['FM-1#4', [], false],
		],
	);
});

test('a cable on a part without MIDI adds .midi and .midichan at its end', () => {
	const out = apply(song, midiRouteEdits(song, 0, 'strdltn test', 2));
	assert.equal(out.split('\n')[0], `$lead: note("c3 e3").s("sawtooth").midi('strdltn test').midichan(2)`);
});

test('a cable onto another strip changes the port and the channel in place', () => {
	const out = apply(song, midiRouteEdits(song, 1, 'FM-1', 5));
	assert.equal(out.split('\n')[1], `$synth: note("c2").midi('FM-1').midichan(5)`);
	const options = apply(song, midiRouteEdits(song, 2, 'FM-1', 7));
	assert.equal(options.split('\n')[2], `$fm: n("0 2").midi('FM-1', { midichannel: 7 })`);
	const bare = apply(song, midiRouteEdits(song, 3, 'X', 1));
	assert.equal(bare.split('\n')[3], `$first: note("c4").midi('X').midichan(1)`);
	// The same port and channel: nothing to write.
	assert.deepEqual(midiRouteEdits(song, 1, 'strdltn test', 2), { edits: [] });
});

test('a port or channel that is not a literal is refused', () => {
	assert.ok('refused' in midiRouteEdits('$a: note("c").midi(P)', 0, 'X', 1));
	assert.ok('refused' in midiRouteEdits('$a: note("c").midi("X").midichan(CH)', 0, 'X', 2));
	assert.ok('refused' in midiRouteEdits(song, 9, 'X', 1));
	assert.ok('refused' in midiRouteEdits(song, 0, 'X', 17));
});

test('pulling the cable off takes .midi and .midichan out', () => {
	const out = apply(song, unmidiEdits(song, 1));
	assert.equal(out.split('\n')[1], '$synth: note("c2")');
	const fm = apply(song, unmidiEdits(song, 2));
	assert.equal(fm.split('\n')[2], '$fm: n("0 2")');
	assert.deepEqual(unmidiEdits(song, 0), { edits: [] });
});

test('a new channel on a strip moves every part routed to it', () => {
	const two = '$a: note("c").midi("X").midichan(2)\n$b: note("e").midi("X").midichan(2)\n$c: note("g").midi("X").midichan(3)\n';
	const out = apply(two, retuneEdits(two, 'X', 2, 9));
	assert.equal(out, '$a: note("c").midi("X").midichan(9)\n$b: note("e").midi("X").midichan(9)\n$c: note("g").midi("X").midichan(3)\n');
});

test('a port name is quoted for the code', () => {
	assert.equal(quotePort("it's"), "'it\\'s'");
});
