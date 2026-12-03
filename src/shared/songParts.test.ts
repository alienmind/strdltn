import assert from 'node:assert/strict';
import test from 'node:test';
import { memberComment, songParts, stackBuses } from './songParts.ts';

const BARE = `setcpm(124/4)
stack(
  // kick
  s("bd*4"),
  note("c2 eb2").s("sawtooth"), // bass
  s("hh*8").bank("RolandTR909"),
).room(.3).cpm(124.5/4)
`;

test('each member of a top-level stack is a part, named by its comment, keyed by its place', () => {
	const parts = songParts(BARE);
	assert.deepEqual(
		parts.map((p) => [p.key, p.name, p.chain, p.place]),
		[
			['/0', 'kick', 0, 0],
			['/1', 'bass', 0, 1],
			['/2', 'hh', 0, 2],
		],
	);
	assert.equal(BARE.slice(parts[1]!.from, parts[1]!.to), 'note("c2 eb2").s("sawtooth")');
});

test('labeled parts stay one part each; a stack part splits into its members with the label in the key', () => {
	const song = `$kick: s("bd*4")\n$: stack(s("hh*8"), s("~ cp"))\n$lead: note("c4")\n`;
	assert.deepEqual(
		songParts(song).map((p) => p.key),
		['$kick', '$#0/0', '$#0/1', '$lead'],
	);
});

test('a trailing comment names a member only when the member starts its line', () => {
	assert.equal(memberComment('stack(s("bd"), s("hh")) // drums', 6), undefined);
	assert.equal(memberComment('stack(\n  s("bd"), // kick\n)', 9), 'kick');
});

test('the calls after a stack are its bus, by chain', () => {
	assert.deepEqual(stackBuses(BARE), { 0: [{ name: 'room', args: '.3' }, { name: 'cpm', args: '124.5/4' }] });
	assert.deepEqual(stackBuses('$a: s("bd").room(.2)\n$b: stack(s("hh"), s("cp"))\n'), {});
});
