import assert from 'node:assert/strict';
import test from 'node:test';
import { upstreamEvents } from '../test/upstream.ts';
import { fitSelector, overwriteRuns, parseSelector, repeatRuns, type SelectorRun, selectorBars, writeSelector } from './runSelector.ts';

const runs = (text: string) => parseSelector(text)?.runs.map((r) => `${r.key ?? '~'}:${r.bars}${r.style === 'bare' ? '' : r.style}`).join(' ');

test('selectors as other people write them read as runs in bars', () => {
	assert.equal(runs('<~@8 0@4 1@4 ~@8>'), '~:8@ 0:4@ 1:4@ ~:8@');
	assert.equal(runs('<0@6 1@6>/4'), '0:24@ 1:24@');
	assert.equal(runs('<0!3 1 0!12>'), '0:3! 1:1 0:12!');
	assert.equal(runs('<0@4 [0,1]@12 [0,1,2]@4>'), '0:4@ [0,1]:12@ [0,1,2]:4@');
	assert.equal(runs('<a a b b>'), 'a:1 a:1 b:1 b:1');
	assert.equal(runs('<0 1>*2'), '0:0.5 1:0.5');
	assert.equal(runs('<0@1.5 1@2.5>'), '0:1.5@ 1:2.5@');
	assert.equal(runs('<intro@2 verse@4 - -@2>'), 'intro:2@ verse:4@ ~:1 ~:2@');
});

test('what is not one alternation of plain steps is not read', () => {
	for (const text of ['0 1', '<0 <1 2>>', '<0 1>/<2 4>', '<0(3,8)>', '<0?>', '<>', '<0|1>', '<0 1> 2']) assert.equal(parseSelector(text), undefined, text);
});

/** The runs of a selector as upstream plays them: each step's value, held from its onset to its end. */
async function upstreamRuns(text: string, cycles: number): Promise<string> {
	const events = await upstreamEvents(text, cycles);
	return events
		.map((e) => /^([\d.]+)-([\d.]+):(.*)$/.exec(e)!)
		.sort((a, b) => Number(a[1]) - Number(b[1]))
		.map(([, from, to, value]) => `${value}:${Number(to) - Number(from)}`)
		.join(' ');
}

test('the runs are what upstream plays', async () => {
	for (const text of ['<a@6 b@6>/4', '<a!3 b a!2>', '<a@2 b c@3>', '<a b>*2']) {
		const selector = parseSelector(text)!;
		const ours = selector.runs.flatMap((r) => (r.style === '!' ? Array.from({ length: r.bars / selector.scale }, () => `${r.key}:${selector.scale}`) : [`${r.key}:${r.bars}`])).join(' ');
		assert.equal(await upstreamRuns(text, selectorBars(selector)), ours, text);
	}
});

test('a selector is written back as it was: gaps, rest, /N and each run its @ or !', () => {
	for (const text of ['<~@8 0@4 1@4 ~@8>', '<0@6 1@6>/4', '<0!3 1 0!12>', '< a@2\n  b@4 >', '<intro@2 - verse@4>']) {
		const selector = parseSelector(text)!;
		assert.equal(writeSelector(selector, selector.runs), text, text);
	}
});

test('an overwrite keeps the style of what it cuts and writes the new run in the style asked', () => {
	const s = parseSelector('<0@6 1@6>/4')!;
	const total = selectorBars(s);
	assert.equal(writeSelector(s, overwriteRuns(s.runs, 8, 8, undefined, total, '@')), '<0@2 ~@2 0@2 1@6>/4');
	const mask = parseSelector('<0!3 1 0!12>')!;
	assert.equal(writeSelector(mask, overwriteRuns(mask.runs, 4, 4, '1', 16, '!')), '<0!3 1 1!4 0!8>');
	const plain = parseSelector('<A@4 B@4>')!;
	assert.equal(writeSelector(plain, overwriteRuns(plain.runs, 2, 4, undefined, 8, '@')), '<A@2 ~@4 B@2>');
});

test('a short selector is repeated to the song before an edit, so it plays the same', () => {
	const short: SelectorRun[] = [{ key: 'a', bars: 2, style: '@' }, { key: 'b', bars: 1, style: 'bare' }];
	assert.deepEqual(
		repeatRuns(short, 7).map((r) => `${r.key}:${r.bars}`),
		['a:2', 'b:1', 'a:2', 'b:1', 'a:1'],
	);
	assert.deepEqual(fitSelector(short, 5).map((r) => `${r.key ?? '~'}:${r.bars}`), ['a:2', 'b:1', '~:2']);
});
