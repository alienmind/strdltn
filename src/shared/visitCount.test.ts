import assert from 'node:assert/strict';
import { test } from 'node:test';
import { songCode, visitAddress } from './visitCount.ts';

const SONG = '$bass: note("c2*4").s("sawtooth")\n';

test('a visit counts on our own addresses only', async () => {
	assert.equal(await visitAddress('livecode.strdltn.com', undefined), 'https://strdltn.goatcounter.com/count?p=%2Flivecode');
	assert.equal(await visitAddress('play.strdltn.com', undefined), 'https://strdltn.goatcounter.com/count?p=%2Fplay');
	assert.equal(await visitAddress('localhost', SONG), undefined);
	assert.equal(await visitAddress('strudel.example.org', SONG), undefined);
});

test('a song counts by a short code, the same for the same song, and its text is not sent', async () => {
	const code = await songCode(SONG);
	assert.match(code, /^[0-9a-f]{10}$/);
	assert.equal(await songCode(`${SONG}\n`), code);
	assert.notEqual(await songCode(SONG.replace('c2', 'c3')), code);
	const address = await visitAddress('play.strdltn.com', SONG);
	assert.equal(address, `https://strdltn.goatcounter.com/count?p=%2Fplay%2Fsong%2F${code}`);
	assert.ok(!address?.includes('sawtooth'));
});
