// Cases for devicesOf: which running firmwares the Devices view lists for the code that plays.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type DeviceInfo, devicesOf } from './devices.ts';

const device = (id: string): DeviceInfo => ({ key: `${id}@1`, id, orbit: 1, params: [] });
const running = [device('obervave'), device('sloop')];
const listed = (code: string) => devicesOf(code, running).map(({ id }) => id);

test('a song with no firmware lists none of the song before it', () => {
	assert.deepEqual(listed('$a: s("bd*4")'), []);
});

test('a song that names its firmwares lists those', () => {
	assert.deepEqual(listed('$a: note("c2").s("vibefm1:Sloop")'), ['sloop']);
});

test('a firmware picked by position, by a pattern or by code may be any of them', () => {
	assert.deepEqual(listed('$a: s("vibefm1")'), ['obervave', 'sloop']);
	assert.deepEqual(listed('$a: s("vibefm1:1")'), ['obervave', 'sloop']);
	assert.deepEqual(listed('$a: s("vibefm1:<obervave sloop>")'), ['obervave', 'sloop']);
	assert.deepEqual(listed('$a: s(`vibefm1:${name}`)'), ['obervave', 'sloop']);
});
