import assert from 'node:assert/strict';
import test from 'node:test';
import type { FunctionDoc } from '../catalog.ts';
import { readDrumPart, withDrumHelp } from './drums.ts';
import { cardHelp } from './help.ts';
import { readRack } from './read.ts';

const DOCS: FunctionDoc[] = [
	{ name: 'crush', description: 'bit crusher', params: [{ name: 'depth', type: 'number', description: 'between 1 and 16' }], example: 's("bd").crush(4)' },
	{ name: 'attack', synonyms: ['att'], description: 'attack time' },
	{ name: 'gain', description: 'volume' },
	{ name: 's', synonyms: ['sound'], description: 'the sound' },
	{ name: 'bank', description: 'the drum machine' },
	{ name: 'note', description: 'notes' },
];

const help = (code: string, title: string) => {
	const card = readRack(code, 0, DOCS)!.cards.find((c) => c.title === title)!;
	return cardHelp(code, card, DOCS)!;
};

test('a card of one call has that function help', () => {
	const crush = help('$a: s("bd").crush(4)\n', 'crush');
	assert.equal(crush.summary, undefined);
	assert.deepEqual(crush.docs.map((d) => [d.doc.name, d.asked]), [['crush', 'crush']]);
	assert.deepEqual(crush.unknown, []);
	// The root of the chain: the function it starts from.
	assert.deepEqual(help('$a: note("c3").crush(4)\n', 'note').docs.map((d) => d.doc.name), ['note']);
});

test('a card of several calls: a line on the device and each call help once, in code order', () => {
	const amp = help('$a: s("bd").gain(.5).att(.1).attack(.2)\n', 'Amp Envelope');
	assert.match(amp.summary ?? '', /^Amp Envelope:/);
	assert.deepEqual(amp.docs.map((d) => [d.doc.name, d.asked]), [['gain', 'gain'], ['attack', 'att']]);
});

test('a call the reference does not know says so, with its arguments', () => {
	assert.deepEqual(help('$a: s("bd").myfx(3, "up")\n', 'myfx').unknown, ['myfx(3, "up")']);
});

test('the Sequence and the Drum Rack have their own help', () => {
	const code = '$clap: s("~ cp").bank("RolandTR909")\n';
	const drums = withDrumHelp(readDrumPart(code, readRack(code, 0)!)!, DOCS);
	assert.match(drums.sequence.help?.summary ?? '', /^Sequence:/);
	assert.deepEqual(drums.sequence.help?.docs.map((d) => d.doc.name), ['s']);
	assert.deepEqual(drums.drumRack.help?.docs.map((d) => d.doc.name), ['bank']);
});
