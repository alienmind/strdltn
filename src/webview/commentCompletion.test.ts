import assert from 'node:assert/strict';
import { test } from 'node:test';
import { StreamLanguage } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { inComment } from './commentCompletion.ts';

/** Enough of a language for the test: a line comment, and everything else. */
const language = StreamLanguage.define({
	token(stream) {
		if (stream.match('//')) {
			stream.skipToEnd();
			return 'lineComment';
		}
		stream.next();
		return null;
	},
});
const at = (doc: string, anchor: number) => inComment(EditorState.create({ doc, selection: { anchor }, extensions: language }));

test('a comment is known at its end, where it is typed', () => {
	assert.equal(at('//@color blue', 13), true);
	assert.equal(at('//@color blue\n$kick: s("bd")', 5), true);
	assert.equal(at('s("bd") // kick', 15), true);
});

test('code is not a comment, also on the line below one', () => {
	assert.equal(at('//@color blue\n$kick', 19), false);
	assert.equal(at('s("bd") // kick', 6), false);
});
