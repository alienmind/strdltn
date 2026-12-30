import assert from 'node:assert/strict';
import test from 'node:test';
import { STRDLTN_EXCLUDE_GLOB } from '../../shared/workspace.ts';
import { globTest } from './glob.ts';

test('the globs of the extension', () => {
	const songs = globTest('**/*.strudel');
	assert.ok(songs('demo.strudel') && songs('a/b/c.strudel') && !songs('a/b.strudel.txt'));
	assert.ok(globTest('**/lib/**/*.strudel')('lib/bass/a.strudel') && globTest('**/lib/**/*.strudel')('x/lib/a.strudel') && !globTest('**/lib/**/*.strudel')('libs/a.strudel'));
	assert.ok(globTest('**/*.{wav,mp3}')('samples/a.mp3') && globTest('**/samples/**')('samples/x/a.wav'));
	const first = globTest('{strdltn.code-profile,*.strudel,*/*.strudel}');
	assert.ok(first('strdltn.code-profile') && first('a/b.strudel') && !first('a/b/c.strudel'));
	const out = globTest(STRDLTN_EXCLUDE_GLOB);
	assert.ok(out('node_modules/x.strudel') && out('.strdltn/cache/x.strudel') && !out('demo.strudel'));
});
