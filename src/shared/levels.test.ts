import assert from 'node:assert/strict';
import test from 'node:test';
import { upstreamSong } from '../test/upstream.ts';
import { CHAPTERS, nextStage, STAGES, stageById } from './levels.ts';
import { runChecks, type SongProbe, stageIdOfPath, todoLine, type TutorialStage } from './tutorial.ts';

async function probe(stage: TutorialStage, code: string): Promise<SongProbe> {
	const cycles = stage.cycles ?? 4;
	const song = await upstreamSong(code, cycles);
	return { code, cycles, cps: song.cps, parts: song.parts, ...(song.error ? { error: song.error } : {}) };
}

test('levels: at least four chapters of three to five stages, ids in order', () => {
	assert.ok(CHAPTERS.length >= 4);
	for (const chapter of CHAPTERS) {
		assert.ok(chapter.stages.length >= 3 && chapter.stages.length <= 5, `chapter ${chapter.chapter}`);
		chapter.stages.forEach((stage, i) => assert.equal(stage.id, `${chapter.chapter}-${i + 1}`));
	}
	assert.equal(new Set(STAGES.map((s) => s.id)).size, STAGES.length);
	assert.equal(nextStage('1-5')?.id, '2-1');
	assert.equal(nextStage(STAGES.at(-1)!.id), undefined);
	assert.equal(stageById('3-2')?.title, 'Scales');
});

test('levels: every stage has hints, a par time, a TODO in its starter, plain ASCII text', () => {
	for (const stage of STAGES) {
		assert.ok(stage.hints.length >= 2, stage.id);
		assert.ok(stage.parSeconds >= 20, stage.id);
		assert.ok(stage.checks.length >= 2, stage.id);
		assert.notEqual(todoLine(stage.starterCode), undefined, `${stage.id} has no TODO`);
		assert.match(stage.starterCode, new RegExp(`^// Tutorial ${stage.id.replace('-', '\\.')} - `));
		for (const text of [stage.title, stage.brief, stage.starterCode, stage.solution, ...stage.hints, ...stage.checks.map((c) => c.label + (c.tip ?? ''))]) {
			// Plain ASCII: tab, newline and the printable range.
			// eslint-disable-next-line no-control-regex
			assert.match(text, /^[\x09\x0a\x20-\x7e]*$/, `${stage.id}: ${text}`);
		}
	}
});

test('levels: every solution passes its own checks in upstream Strudel', async () => {
	for (const stage of STAGES) {
		const result = runChecks(stage, await probe(stage, stage.solution));
		assert.ok(result.passed, `${stage.id} ${stage.title}: ${result.failed?.message}`);
	}
});

test('levels: every starter runs and fails at least one check, with a message', async () => {
	for (const stage of STAGES) {
		const p = await probe(stage, stage.starterCode);
		assert.equal(p.error, undefined, `${stage.id} starter does not run: ${p.error}`);
		const result = runChecks(stage, p);
		assert.ok(!result.passed, `${stage.id} starter passes`);
		assert.ok(result.failed?.message && result.failed.message.length > 10, stage.id);
	}
});

test('levels: the solution written under the starter header passes too', async () => {
	// The integration test writes the solution into the file the way a user would: below the header comments.
	for (const stage of STAGES) {
		const header = stage.starterCode.split('\n').filter((line) => line.startsWith('//') && !line.includes('TODO')).join('\n');
		const result = runChecks(stage, await probe(stage, `${header}\n${stage.solution}\n`));
		assert.ok(result.passed, `${stage.id}: ${result.failed?.message}`);
	}
});

test('levels: a stage file path gives its id', () => {
	assert.equal(stageIdOfPath('/w/music/tutorial/1-2.strudel'), '1-2');
	assert.equal(stageIdOfPath('C:\\w\\tutorial\\4-3.strudel'), '4-3');
	assert.equal(stageIdOfPath('/w/music/tutorials/1-2.strudel'), undefined);
	assert.equal(stageIdOfPath('/w/music/tutorial/demo.strudel'), undefined);
});
