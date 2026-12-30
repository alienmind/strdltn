// A CSS variable that does not exist fails without a word: the browser drops the whole declaration, so a button loses its
// border and nothing reports it. Every `--strdltn-*` a stylesheet or a page uses has to be defined in a stylesheet.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

const SRC = join(import.meta.dirname, '..');
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
	.filter((name) => /\.(css|ts)$/.test(name) && !name.endsWith('.test.ts'))
	.map((name) => ({ name, text: readFileSync(join(SRC, name), 'utf8') }));

test('every --strdltn- variable in use is defined', () => {
	const defined = new Set(files.flatMap(({ text }) => [...text.matchAll(/(--strdltn-[\w-]+)['"]?\s*[:,]/g)].map((m) => m[1])));
	const missing = files.flatMap(({ name, text }) => [...text.matchAll(/var\((--strdltn-[\w-]+)\s*\)/g)].filter((m) => !defined.has(m[1])).map((m) => `${name}: ${m[1]}`));
	assert.deepEqual([...new Set(missing)], []);
});
