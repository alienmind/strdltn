import assert from 'node:assert/strict';
import test from 'node:test';
import { Answers } from './answers.ts';
import { must } from './must.ts';

test('an answer resolves the question with its id', async () => {
	const answers = new Answers<number>();
	const ids: number[] = [];
	const first = answers.ask((id) => ids.push(id) > 0, 1000);
	const second = answers.ask((id) => ids.push(id) > 0, 1000);
	answers.answer(must(ids[1], 'the second id'), 20);
	answers.answer(must(ids[0], 'the first id'), 10);
	assert.deepEqual(await Promise.all([first, second]), [10, 20]);
});

test('a question that could not be sent or got no answer resolves undefined', async () => {
	const answers = new Answers<string>();
	assert.equal(await answers.ask(() => false, 1000), undefined);
	let asked = 0;
	const late = answers.ask((id) => (asked = id) > 0, 5);
	assert.equal(await late, undefined);
	answers.answer(asked, 'too late');
});
