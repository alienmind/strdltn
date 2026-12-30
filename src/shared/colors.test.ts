import assert from 'node:assert/strict';
import test from 'node:test';
import { buildColorEdit, findColorComment, mixColors, nearAmber, nextUnusedColor, parseCssColor, resolveTrackColor, TRACK_PALETTE, colorInLine, fromHsv, toHsv } from './colors.ts';
import { colorEdit, assignMissingColorEdits, readChains } from './chains.ts';
import { must } from './must.ts';

test('resolveTrackColor resolves palette names and hex codes', () => {
	assert.deepEqual(resolveTrackColor('orange'), { name: 'orange', hex: '#f08c2e' });
	assert.deepEqual(resolveTrackColor('SKY'), { name: 'sky', hex: '#3794ff' });
	assert.deepEqual(resolveTrackColor('#f08c2e'), { name: 'orange', hex: '#f08c2e' });
	assert.deepEqual(resolveTrackColor('#123456'), { name: undefined, hex: '#123456' });
	assert.deepEqual(resolveTrackColor('#abc'), { name: undefined, hex: '#aabbcc' });
	assert.equal(resolveTrackColor('notacolor'), undefined);
});

test('findColorComment reads // @color across adjacent comment lines and stops at blank lines', () => {
	const code = [
		'// @color coral',
		'// Kick drum',
		'$kick: s("bd*4")',
		'',
		'// @color green',
		'',
		'$hat: s("hh*8")',
	].join('\n');
	const kickAt = code.indexOf('$kick');
	const hatAt = code.indexOf('$hat');
	assert.equal(findColorComment(code, kickAt)?.name, 'coral');
	assert.equal(findColorComment(code, hatAt), undefined);
});

test('readChains parses explicit // @color and auto-assigns unused palette colors to other chains', () => {
	const code = [
		'// @color orange',
		'$kick: s("bd*4")',
		'$bass: note("c2").s("sawtooth")',
		'$hat: s("hh*8")',
	].join('\n');
	const model = readChains(code);
	assert.ok(!('error' in model));
	assert.equal(must(model.chains[0], 'chains[0]').colorName, 'orange');
	assert.equal(must(model.chains[0], 'chains[0]').color, '#f08c2e');
	assert.equal(must(model.chains[0], 'chains[0]').colorExplicit, true);
	// Auto-assigned chains get unused palette colors without colliding with orange.
	assert.equal(must(model.chains[1], 'chains[1]').colorExplicit, false);
	assert.equal(must(model.chains[1], 'chains[1]').colorName, must(TRACK_PALETTE[0], 'TRACK_PALETTE[0]').name);
	assert.equal(must(model.chains[2], 'chains[2]').colorName, must(TRACK_PALETTE[2], 'TRACK_PALETTE[2]').name);
	assert.notEqual(must(model.chains[1], 'chains[1]').color, must(model.chains[0], 'chains[0]').color);
	assert.notEqual(must(model.chains[2], 'chains[2]').color, must(model.chains[0], 'chains[0]').color);
	assert.notEqual(must(model.chains[2], 'chains[2]').color, must(model.chains[1], 'chains[1]').color);
});

test('colorEdit inserts, updates, and removes // @color in one edit', () => {
	const apply = (src: string, edit: { from: number; to: number; insert: string } | undefined) =>
		edit ? src.slice(0, edit.from) + edit.insert + src.slice(edit.to) : src;

	const start = '$kick: s("bd*4")\n$bass: note("c2").s("sawtooth")\n';
	const added = apply(start, colorEdit(start, 1, 'teal'));
	assert.equal(added, '$kick: s("bd*4")\n// @color teal\n$bass: note("c2").s("sawtooth")\n');

	const updated = apply(added, colorEdit(added, 1, 'purple'));
	assert.equal(updated, '$kick: s("bd*4")\n// @color purple\n$bass: note("c2").s("sawtooth")\n');

	const removed = apply(updated, colorEdit(updated, 1, undefined));
	assert.equal(removed, start);
});

test('assignMissingColorEdits writes // @color only for chains missing an explicit color', () => {
	const code = '// @color sky\n$kick: s("bd*4")\n$bass: note("c2").s("sawtooth")\n';
	const edits = assignMissingColorEdits(code);
	assert.equal(edits.length, 1);
	const out = code.slice(0, must(edits[0], 'edits[0]').from) + must(edits[0], 'edits[0]').insert + code.slice(must(edits[0], 'edits[0]').to);
	assert.equal(out, '// @color sky\n$kick: s("bd*4")\n// @color coral\n$bass: note("c2").s("sawtooth")\n');
	assert.equal(nextUnusedColor(['#ff6b6b']).name, 'orange');
	assert.equal(buildColorEdit(code, code.indexOf('$kick'), 'sky'), undefined);
});

test('a computed CSS color reads in every form the browser gives', () => {
	assert.deepEqual(parseCssColor('#ff8000'), [255, 128, 0, 1]);
	assert.deepEqual(parseCssColor('rgba(10, 20, 30, 0.5)'), [10, 20, 30, 0.5]);
	assert.deepEqual(parseCssColor('color(srgb 1 0 0.5)'), [255, 0, 127.5, 1]);
	assert.deepEqual(parseCssColor('transparent'), [128, 128, 128, 1]);
});

test('a mix lays one color over another', () => {
	assert.equal(mixColors('#ffffff', '#000000', 0.25), 'rgb(64, 64, 64)');
	assert.equal(mixColors('rgb(255, 0, 0)', 'rgb(0, 0, 255)', 1), 'rgb(255, 0, 0)');
});

test('nearAmber picks the track colors that amber marks would not stand out from', () => {
	assert.deepEqual(TRACK_PALETTE.filter((c) => nearAmber(c.hex)).map((c) => c.name), ['orange', 'amber', 'yellow']);
	assert.equal(nearAmber('#808080'), false);
});

test('a color line gives its value and its place, and nothing else does', () => {
	const line = '  // @color #ff8000 ';
	const found = must(colorInLine(line), 'color');
	assert.deepEqual([found.raw, found.hex, line.slice(found.from, found.to)], ['#ff8000', '#ff8000', '#ff8000']);
	assert.equal(colorInLine('//@color coral')?.hex, '#ff6b6b');
	assert.equal(colorInLine('// @color #ff80'), undefined);
	assert.equal(colorInLine('$a: s("bd") // @color coral'), undefined);
});

test('a color goes to hue, saturation and value and back', () => {
	for (const hex of [...TRACK_PALETTE.map((c) => c.hex), '#000000', '#ffffff', '#808080', '#ff0000']) assert.equal(fromHsv(toHsv(hex)), hex);
	assert.deepEqual(toHsv('#00ff00'), { h: 120, s: 1, v: 1 });
	assert.equal(fromHsv({ h: 360, s: 1, v: 1 }), '#ff0000');
});
