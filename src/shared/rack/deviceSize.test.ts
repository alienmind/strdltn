import assert from 'node:assert/strict';
import test from 'node:test';
import { DEVICE_WIDTHS, deviceSize } from './deviceSize.ts';

test('a device gets the smallest size that holds it', () => {
	assert.equal(deviceSize(80), 's');
	assert.equal(deviceSize(DEVICE_WIDTHS.s), 's');
	assert.equal(deviceSize(DEVICE_WIDTHS.s + 1), 'm');
	assert.equal(deviceSize(300), 'l');
	assert.equal(deviceSize(900), undefined);
});
