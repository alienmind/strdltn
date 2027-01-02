import assert from 'node:assert/strict';
import test from 'node:test';
import type { CatalogItem } from './catalog.ts';
import { bankEdits, drumKit, drumMachinesWith, readGenerator } from './generator.ts';

const apply = (code: string, result: ReturnType<typeof bankEdits>) => {
	assert.ok('edits' in result, 'refused' in result ? result.refused : '');
	let out = code;
	for (const e of [...result.edits].sort((a, b) => b.from - a.from)) out = out.slice(0, e.from) + e.insert + out.slice(e.to);
	return out;
};

test('a melody part reads as its notes', () => {
	const g = readGenerator('$lead: note("c3 e3 g3 b3").s("sawtooth")\n', 0);
	assert.equal(g?.kind, 'melody');
	assert.ok(g?.kind === 'melody' && g.editable);
	assert.deepEqual(g?.kind === 'melody' && g.notes.map((n) => n.pitch), [48, 52, 55, 59]);
});

test('a drum part reads as rows, its bank, and the rows that are Euclid rhythms', () => {
	const g = readGenerator('$drums: s("bd(3,8), hh*8").bank("RolandTR909")\n', 0);
	assert.ok(g?.kind === 'drums');
	assert.equal(g.bank, 'RolandTR909');
	assert.deepEqual(g.rows.map((r) => r.sound), ['bd', 'hh']);
	assert.deepEqual(g.rows[0]?.euclid, { k: 3, n: 8, r: 0 });
	assert.equal(g.rows[1]?.euclid, undefined);
});

test('a part built by code is shown but not editable', () => {
	const g = readGenerator('$lead: note(irand(12).add(48)).s("sine")\n', 0);
	assert.ok(g?.kind === 'melody' && !g.editable);
});

test('the bank is set in place, or added at the end of the part', () => {
	const code = '$drums: s("bd*4").bank("RolandTR909").gain(.8)\n';
	assert.equal(apply(code, bankEdits(code, 0, 'RolandTR808')), '$drums: s("bd*4").bank("RolandTR808").gain(.8)\n');
	const bare = '$drums: s("bd*4")\n';
	assert.equal(apply(bare, bankEdits(bare, 0, 'LinnDrum')), '$drums: s("bd*4").bank("LinnDrum")\n');
	assert.ok('refused' in bankEdits('$d: s("bd").bank(BANK)\n', 0, 'X'));
});

const sound = (bank: string, label: string): CatalogItem => ({ id: `sound:${bank}_${label}`, kind: 'sound', label, bank, category: 'drums', group: bank, place: 'builtin', tags: [], text: label });

test('the drum machines listed are those with every sound of the part', () => {
	const items = [sound('RolandTR909', 'bd'), sound('RolandTR909', 'hh'), sound('RolandTR808', 'bd'), sound('LinnDrum', 'bd'), sound('LinnDrum', 'hh')];
	assert.deepEqual(drumMachinesWith(items, ['bd', 'hh:2']), ['LinnDrum', 'RolandTR909']);
});

test('the kit of a drum machine: its sounds from the sound list in any case, kick first', () => {
	const item = (label: string, bank?: string) => ({ id: `sound:${label}`, kind: 'sound', label, bank }) as unknown as CatalogItem;
	const items = [item('sd', 'rolandtr909'), item('bd', 'rolandtr909'), item('hh', 'rolandtr808'), item('bd'), item('piano')];
	assert.deepEqual(drumKit(items, 'RolandTR909'), ['bd', 'sd']);
	assert.deepEqual(drumKit(items, 'tr909'), ['bd', 'sd'], 'the short name of the same machine');
	assert.deepEqual([drumKit([], undefined).length, drumKit(items, undefined).slice(0, 5)], [16, ['bd', 'rim', 'sd', 'cp', 'hh']], 'with no machine the 16 drums of Strudel');
});

test('a melody that starts with rests is shown from its first bar with a note', () => {
	const late = readGenerator('$pad: note("<~!9 [c3 e3]!7>")\n', 0);
	assert.ok(late?.kind === 'melody');
	assert.equal(late.from, 9);
	assert.equal(late.notes.length, 8);
	const early = readGenerator('$pad: note("<~ c3>")\n', 0);
	assert.ok(early?.kind === 'melody' && early.from === undefined);
});
