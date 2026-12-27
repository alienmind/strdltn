import assert from 'node:assert/strict';
import test from 'node:test';
import { findTagComment, tagCommentEdit } from './tagComment.ts';

test('a tag comment is read across the comment lines above a part and written in its indent', () => {
	const code = '// @drums bd sd\n// a note\n$beat: s("bd")\n\n// @drums hh\n\n$hat: s("hh*8")\n';
	assert.equal(findTagComment(code, code.indexOf('$beat'), 'drums')?.value, 'bd sd');
	// An empty line ends the part's comments.
	assert.equal(findTagComment(code, code.indexOf('$hat'), 'drums'), undefined);
	const at = code.indexOf('$hat');
	assert.deepEqual(tagCommentEdit(code, at, 'drums', 'hh oh'), { from: at, to: at, insert: '// @drums hh oh\n' });
	assert.deepEqual(tagCommentEdit(code, code.indexOf('$beat'), 'drums', undefined), { from: 0, to: 16, insert: '' });
});
