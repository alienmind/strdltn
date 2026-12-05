import assert from 'node:assert/strict';
import test from 'node:test';
import type { CatalogItem } from './catalog.ts';
import { dropEdit, dropEdits, dropLine, uniqueLabel } from './drop.ts';
import { must } from './must.ts';

function item(over: Partial<CatalogItem>): CatalogItem {
	return {
		id: 'sound:sawtooth',
		kind: 'sound',
		label: 'sawtooth',
		category: 'sounds',
		place: 'builtin',
		group: 'Synths',
		tags: [],
		text: 'sawtooth',
		insert: 'sawtooth',
		sound: 'sawtooth',
		soundType: 'synth',
		...over,
	};
}

test('dropping a synth or firmware develops a full playable line with unique label', () => {
	const synth = dropLine(item({ label: 'supersaw', insert: 'supersaw', sound: 'supersaw' }), '');
	assert.equal(synth.line, '$supersaw: note("c3 eb3 g3 bb3").s("supersaw").lpf(1800).gain(slider(0.7, 0, 1))');

	const fw = dropLine(item({ id: 'firmware:obervave', kind: 'firmware', label: 'OBERVAVE', category: 'fm1' }), '$obervave: note("c2").s("vibefm1:obervave")');
	assert.equal(fw.line, '$obervave2: note("c3 eb3 g3 bb3").s("vibefm1:obervave").gain(slider(0.8, 0, 1))');

	const bass = dropLine(item({ label: 'gm_synth_bass_1', soundType: 'soundfont', tags: ['Sounds/Bass'] }), '');
	assert.equal(bass.line, '$synth_bass_1: note("c2 ~ c2 eb2 g1 ~ bb1 ~").s("gm_synth_bass_1").gain(slider(0.8, 0, 1))');

	const kick = dropLine(item({ label: 'bd', category: 'drums', bank: 'RolandTR909', tags: ['Drums/Kick'] }), '');
	assert.equal(kick.line, '$kick: s("bd*4").bank("RolandTR909").gain(slider(0.9, 0, 1))');
});

test('dropping onto a non-empty line inserts below it; inside a string inserts the bare name', () => {
	const code = 'setcpm(128/4)\n$kick: s("bd*4")\n';
	const fw = item({ id: 'firmware:obervave', kind: 'firmware', label: 'OBERVAVE', category: 'fm1' });

	// Dropped on the $kick line outside a string -> inserted on a new line after $kick.
	const onLine = dropEdit(fw, code, 16);
	assert.equal(onLine.from, 30);
	assert.equal(onLine.insert, '\n$obervave: note("c3 eb3 g3 bb3").s("vibefm1:obervave").gain(slider(0.8, 0, 1))');

	// Dropped on the trailing empty line -> placed directly on that line.
	const onBlank = dropEdit(fw, code, code.length);
	assert.equal(onBlank.from, code.length);
	assert.equal(onBlank.insert, '$obervave: note("c3 eb3 g3 bb3").s("vibefm1:obervave").gain(slider(0.8, 0, 1))');

	// Dropped inside s("bd*4") string -> inserts only bare name.
	const inStr = dropEdit(fw, code, 26);
	assert.deepEqual(inStr, { from: 26, to: 26, insert: 'vibefm1:obervave' });
});

test('uniqueLabel skips labels already taken in muted or soloed forms', () => {
	assert.equal(uniqueLabel('pad', '_pad: s("sawtooth")\n$pad2: s("sine")'), '$pad3');
});

test('dropping an effect function onto an existing chain appends the effect call to its spine', () => {
	const code = '$bass: note("c2 eb2").s("sawtooth")\n';
	const lpf = item({ id: 'fn:lpf', kind: 'function', label: 'lpf', category: 'functions', code: 's("sawtooth").lpf(800)' });
	const edit = dropEdit(lpf, code, 12);
	assert.deepEqual(edit, { from: 35, to: 35, insert: '.lpf(slider(1200, 100, 8000))' });

	// Dropped on an empty line away from any chain -> inserts the example line.
	const blank = dropEdit(lpf, `${code}\n`, code.length + 1);
	assert.equal(blank.insert, 's("sawtooth").lpf(800)');
});

test('dropping fwsc and hardware FM-1 profiles generates fm1: and midi() lines', () => {
	const fwsc = dropLine(item({ id: 'firmware:felucca', kind: 'firmware', label: 'Felucca', category: 'fm1', runtime: 'fwsc' }), '');
	assert.equal(fwsc.line, '$felucca: note("c3 eb3 g3 bb3").s("fm1:felucca").gain(slider(0.8, 0, 1))');

	const hw = dropLine(item({ id: 'firmware:shrub-midi', kind: 'firmware', label: 'SHRUB', category: 'fm1', runtime: 'hardware' }), '', undefined, { midiPort: 'M-VAVE FM-1' });
	assert.equal(hw.line, `$shrub_midi: note("c3 eb3 g3 bb3").midi('M-VAVE FM-1').midimap('shrub-midi')`);
});

test('dropping a banked drum sound inside s("...") inserts short name and adds/updates .bank()', () => {
	const apply = (src: string, drum: CatalogItem, index?: number) => {
		const pos = src.indexOf('|');
		const code = src.replace('|', '');
		const edits = dropEdits(drum, code, pos, index);
		let out = code;
		for (const e of [...edits].sort((a, b) => b.from - a.from)) out = out.slice(0, e.from) + e.insert + out.slice(e.to);
		return out;
	};
	const sd909 = item({
		id: 'sound:RolandTR909_sd',
		label: 'sd',
		category: 'drums',
		bank: 'RolandTR909',
		sound: 'RolandTR909_sd',
		insert: 'RolandTR909_sd',
		soundType: 'sample',
		tags: ['Drums/Snare'],
	});
	assert.equal(apply('$d: s("bd |").gain(0.8)', sd909), '$d: s("bd sd").bank("RolandTR909").gain(0.8)');
	assert.equal(apply('$d: s("bd |").bank("RolandTR808")', sd909, 1), '$d: s("bd sd:1").bank("RolandTR909")');
	assert.equal(apply('$d: s("bd |").bank("RolandTR909")', sd909), '$d: s("bd sd").bank("RolandTR909")');
});

test('a trimmed sample dropped as a line plays only its slice, before the gain', () => {
	const kick = item({ label: 'bd', category: 'drums', bank: 'RolandTR909', tags: ['Drums/Kick'] });
	const [edit] = dropEdits(kick, '', 0, undefined, { trim: '.begin(0.1).end(0.6)' });
	assert.equal(must(edit, 'the edit').insert, '$kick: s("bd*4").bank("RolandTR909").begin(0.1).end(0.6).gain(slider(0.9, 0, 1))');
	// Inside a string only the name goes in: a slice belongs to the chain, not to one step.
	const code = '$hats: s("hh ")';
	assert.equal(dropEdits(kick, code, 13, undefined, { trim: '.begin(0.1)' }).some((e) => e.insert.includes('.begin')), false);
});
