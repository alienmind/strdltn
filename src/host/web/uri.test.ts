import assert from 'node:assert/strict';
import test from 'node:test';
import { PageUri, Uri } from './uri.ts';

test('a file goes to text and back', () => {
	const uri = Uri.file('/strdltn/New Track #2.strudel');
	assert.equal(uri.toString(), 'file:///strdltn/New%20Track%20%232.strudel');
	assert.equal(Uri.parse(uri.toString()).path, uri.path);
	assert.equal(Uri.joinPath(uri, '..', 'lib', 'a.strudel').path, '/strdltn/lib/a.strudel');
});

test('a web address keeps its query, a blob its address', () => {
	assert.equal(Uri.parse('https://strdltn.com/a/b?x=1#y').toString(), 'https://strdltn.com/a/b?x=1#y');
	assert.equal(new PageUri('blob:https://x.y/1-2').toString(), 'blob:https://x.y/1-2');
});
