import assert from 'node:assert/strict';
import test from 'node:test';
import { readClipSource, type TextEdit } from './clip.ts';
import { drumChains, drumGroups, openingClip, playingClip, sceneBar } from './drumScene.ts';
import { type PartClips, partForms } from './partClips.ts';
import { drumEdits, toggleStep } from './steps.ts';
import { must } from './must.ts';

const SONG = [
	'const KICK = { Main: "bd*4", Build: "<~ bd*4>" }',
	'// @color orange',
	'$kick: s("<~@2 Main@4 Build@2>".pickRestart(KICK)).bank("tr909")',
	'const SNARE = { Beat: "~ sd ~ sd" }',
	'$snare: s("<~@4 Beat@4>".pickRestart(SNARE))',
	'$hh: s("hh*8")',
	'$bass: note("c2 e2")',
	'',
].join('\n');

function clipsOf(code: string, chain: number): PartClips {
	const form = partForms(code)[chain];
	assert.equal(form?.form, 'clips');
	return (form as { clips: PartClips }).clips;
}

function apply(code: string, edits: TextEdit[]): string {
	return [...edits].sort((a, b) => b.from - a.from).reduce((text, e) => text.slice(0, e.from) + e.insert + text.slice(e.to), code);
}

test('the clip playing at a cycle follows the runs and loops with the selector', () => {
	const kick = clipsOf(SONG, 0);
	assert.equal(playingClip(kick, 0), undefined);
	assert.equal(playingClip(kick, 2.5), 'Main');
	assert.equal(playingClip(kick, 6), 'Build');
	assert.equal(playingClip(kick, 10), 'Main');
});

test('the clip an editor opens on: asked, then under the cursor, then playing, then the first', () => {
	const kick = clipsOf(SONG, 0);
	assert.equal(openingClip(kick, { asked: 'Build', cursor: SONG.indexOf('bd*4"'), cycle: 3 }), 'Build');
	assert.equal(openingClip(kick, { asked: 'Nope' }), 'Main');
	assert.equal(openingClip(kick, { cursor: SONG.indexOf('<~ bd*4>') + 3 }), 'Build');
	assert.equal(openingClip(kick, { cursor: SONG.indexOf('Build@2') + 2 }), 'Build');
	assert.equal(openingClip(kick, { cursor: SONG.indexOf('$kick') }), 'Main');
	assert.equal(openingClip(kick, { cycle: 6 }), 'Build');
	assert.equal(openingClip(kick, { cycle: 0 }), 'Main');
});

test('the scene of a clip: the hint while the clip plays there, else the bar with most drum parts beside it', () => {
	const forms = partForms(SONG);
	const drums = drumChains(SONG);
	assert.deepEqual(drums, [0, 1, 2]);
	assert.equal(sceneBar(forms, drums, 0, 'Main'), 4);
	assert.equal(sceneBar(forms, drums, 0, 'Main', 3), 3);
	assert.equal(sceneBar(forms, drums, 0, 'Main', 7), 4);
	assert.equal(sceneBar(forms, drums, 0, 'Build'), 7);
	assert.equal(sceneBar(forms, drums, 2, undefined), 4);
});

test('the drum groups of a scene: every drum part with its clip, the selected one highlighted', () => {
	const groups = drumGroups(SONG, { chain: 0, clip: 'Main' }, 4);
	assert.deepEqual(
		groups.map((g) => [g.label, g.clip, g.selected, g.editable, g.drums?.rows.map((r) => r.sound)]),
		[
			['$kick', 'Main', true, true, ['bd']],
			['$snare', 'Beat', false, true, ['sd']],
			['$hh', undefined, false, true, ['hh']],
		],
	);
	assert.equal(must(groups[0], 'groups[0]').bank, 'tr909');
	assert.ok(must(groups[0], 'groups[0]').color);
	const early = drumGroups(SONG, { chain: 2 }, 2);
	assert.equal(must(early[1], 'early[1]').note, 'rests here');
	assert.equal(must(early[1], 'early[1]').drums, undefined);
	assert.equal(must(early[0], 'early[0]').clip, 'Main');
});

test('a clip that changes from cycle to cycle shows the scene cycle, read-only', () => {
	const groups = drumGroups(SONG, { chain: 2 }, 7);
	const kick = must(groups[0], 'groups[0]');
	assert.equal(kick.clip, 'Build');
	assert.equal(kick.editable, false);
	assert.equal(kick.drums && must(kick.drums.rows[0], 'rows[0]').hits.filter((h) => h > 0).length, 4);
	const selected = must(drumGroups(SONG, { chain: 0, clip: 'Build' }, 7)[0], 'the selected group');
	assert.equal(selected.drums && must(selected.drums.rows[0], 'rows[0]').hits.filter((h) => h > 0).length, 4);
	const silent = must(drumGroups(SONG, { chain: 2 }, 6)[0], 'the silent group');
	assert.equal(silent.drums, undefined);
	assert.equal(silent.note, 'rests here');
});

test("a step of another part's group edits only that part's clip string", () => {
	const snare = must(drumGroups(SONG, { chain: 0, clip: 'Main' }, 4)[1], 'the snare group');
	assert.ok(snare.drums);
	const source = readClipSource(SONG, snare.chain, snare.clip);
	assert.ok(source);
	const result = drumEdits(SONG, source, toggleStep(snare.drums, 0, 0));
	assert.ok('edits' in result);
	const next = apply(SONG, result.edits);
	assert.match(next, /const SNARE = \{ Beat: "sd sd ~ sd" \}/);
	assert.equal(next.replace(/const SNARE.*\n/, ''), SONG.replace(/const SNARE.*\n/, ''));
});
