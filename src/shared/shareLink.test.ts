import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateSync, inflateSync } from 'node:zlib';
import { MAX_SONG_BYTES, songFromLink, songLink, STRUDEL_CC } from './shareLink.ts';

const SONG = '// @title Ñandú 🎹\n$drums: s("bd*4, [~ hh]*4").gain(.8)\n$bass: note("c2 eb2").s("sawtooth")\n';

test('a song survives the way through a link, any character included', () => {
	assert.equal(songFromLink(songLink(SONG, 'https://example.com/')), SONG);
	const long = Array.from({ length: 20000 }, (_, i) => `// ${i * 7919}`).join('\n');
	assert.equal(songFromLink(songLink(long, STRUDEL_CC)), long);
	assert.equal(songFromLink(songLink('', STRUDEL_CC)), '');
});

test('the link is zlib in base64url behind #~, as strudel.cc writes it', () => {
	const link = songLink(SONG, 'https://strudel.cc/#old');
	assert.match(link, /^https:\/\/strudel\.cc\/#~[\w-]+$/);
	assert.equal(inflateSync(Buffer.from(link.split('#~')[1]!, 'base64url')).toString('utf8'), SONG);
});

test('the older form of strudel.cc is read: url-encoded base64', () => {
	const hash = encodeURIComponent(Buffer.from(SONG).toString('base64'));
	assert.equal(songFromLink(`https://strudel.cc/#${hash}`), SONG);
	assert.equal(songFromLink(`#${hash}`), SONG);
});

test('an address without a song gives none', () => {
	assert.equal(songFromLink('https://strudel.cc/'), undefined);
	assert.equal(songFromLink('https://strudel.cc/?abc123'), undefined);
	assert.equal(songFromLink('#'), undefined);
});

test('a damaged link is an error, not half a song', () => {
	const link = songLink(SONG.repeat(50), STRUDEL_CC);
	assert.throws(() => songFromLink(link.slice(0, -40)));
	assert.throws(() => songFromLink('#~%%%'), /no song/);
	assert.throws(() => songFromLink('#not base64!'), /no song/);
	assert.throws(() => songFromLink(`#${Buffer.from([0xff, 0xfe, 0xfd]).toString('base64')}`), /no song/);
});

test('a small link that unpacks to a huge text is refused', () => {
	const bomb = deflateSync(Buffer.alloc(MAX_SONG_BYTES * 20)).toString('base64url');
	assert.throws(() => songFromLink(`#~${bomb}`), /too long/);
});
