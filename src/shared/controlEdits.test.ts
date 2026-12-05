import assert from 'node:assert/strict';
import test from 'node:test';
import { controlEdits, isSongControl, songControlsView } from './controlEdits.ts';
import { must } from './must.ts';

test('the messages of Music Controls that write the song, and their edits', () => {
	assert.ok(isSongControl({ type: 'length', bars: 8 }));
	assert.ok(isSongControl({ type: 'tempo', bpm: 120 }));
	assert.ok(!isSongControl({ type: 'transport', action: 'play' }));
	assert.deepEqual(controlEdits('$a: s("bd")\n', { type: 'length', bars: 8 }), { edits: [{ from: 0, to: 0, insert: '// @length 8\n' }] });
	const tempo = controlEdits('$a: s("bd")\n', { type: 'tempo', bpm: 130 });
	assert.ok('edits' in tempo && tempo.edits.length === 1 && must(tempo.edits[0], 'edits[0]').insert.includes('130'));
	assert.deepEqual(controlEdits('$a: s("bd")\n', { type: 'tempo' }), { edits: [] });
});

test('the Quantization menu writes the header, and a value that is none of Live\'s writes nothing', () => {
	assert.ok(isSongControl({ type: 'quantize', value: '1/4' }));
	assert.deepEqual(controlEdits('// song\n$a: s("bd")\n', { type: 'quantize', value: '2bars' }), { edits: [{ from: 8, to: 8, insert: '// @quantize 2bars\n' }] });
	assert.ok('refused' in controlEdits('$a: s("bd")\n', { type: 'quantize', value: '3bars' as never }));
	assert.deepEqual(songControlsView('// @quantize none\n$a: s("bd")\n').quantize, 'none');
	assert.deepEqual(songControlsView('$a: s("bd")\n').quantize, '1bar');
});
