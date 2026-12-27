import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readToggles, toggleSetting } from './viewToggles.ts';

test('a switch shows its setting, and its default when the setting is not a boolean', () => {
	assert.deepEqual(readToggles(() => true), { 'visuals.inEditor': true, 'stage.showCode': true });
	assert.deepEqual(readToggles(() => undefined), { 'visuals.inEditor': false, 'stage.showCode': false });
	assert.deepEqual(readToggles(() => 'no'), { 'visuals.inEditor': false, 'stage.showCode': false });
});

test('the view may write only the settings of its switches', () => {
	assert.equal(toggleSetting('visuals.inEditor'), 'visuals.inEditor');
	assert.equal(toggleSetting('stage.showCode'), 'stage.showCode');
	assert.equal(toggleSetting('experimental.engineHost'), undefined);
	assert.equal(toggleSetting(undefined), undefined);
});
