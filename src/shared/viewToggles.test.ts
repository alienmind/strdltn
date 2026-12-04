import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readToggles, toggleSetting } from './viewToggles.ts';

test('a switch shows its setting, and its default when the setting is not a boolean', () => {
	assert.deepEqual(readToggles(() => false), { 'visuals.inEditor': false });
	assert.deepEqual(readToggles(() => undefined), { 'visuals.inEditor': true });
	assert.deepEqual(readToggles(() => 'no'), { 'visuals.inEditor': true });
});

test('the view may write only the settings of its switches', () => {
	assert.equal(toggleSetting('visuals.inEditor'), 'visuals.inEditor');
	assert.equal(toggleSetting('experimental.engineHost'), undefined);
	assert.equal(toggleSetting(undefined), undefined);
});
