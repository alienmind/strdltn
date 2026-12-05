// Cases for the MIDI mappings rows (mappings.ts). Run with `pnpm test:unit`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KNOB_SNIPPET, unmapKnobEdits } from './knob.ts';
import { mappingFrom, mappingRows } from './mappings.ts';

const song = `${KNOB_SNIPPET}$a: s("saw").lpf(slider(800, 200, 4000).knob(74))\n$b: s("bd").gain(slider(.5).knob(1))\n$c: s("hh").room(slider(.2).knob(7))\n`;

test('the rows of a song: CC, line and code of each slider a knob moves', () => {
	assert.deepEqual(
		mappingRows(song).map(({ cc, line }) => [cc, line]),
		[
			[74, 3],
			[1, 4],
			[7, 5],
		],
	);
	assert.deepEqual(mappingRows('$: s("bd").gain(slider(.5))'), []);
});

test('a row still names its slider after another row was removed', () => {
	const first = unmapKnobEdits(song, mappingFrom(song, 74, 3)!)!;
	const after = [...first].sort((a, b) => b.from - a.from).reduce((text, e) => text.slice(0, e.from) + e.insert + text.slice(e.to), song);
	const from = mappingFrom(after, 1, 4);
	assert.equal(from, after.indexOf('.5'));
	assert.equal(mappingFrom(after, 74, 3), undefined);
});
