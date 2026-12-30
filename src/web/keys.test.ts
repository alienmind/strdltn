import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matches, written } from './keys.ts';

const press = (key: string, code: string, held: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {}) => ({ key, code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...held });

test('a key press matches its binding, with exactly the keys that are held', () => {
	assert.ok(matches('ctrl+enter', press('Enter', 'Enter', { ctrlKey: true })));
	assert.ok(!matches('ctrl+enter', press('Enter', 'Enter', { ctrlKey: true, shiftKey: true })));
	assert.ok(matches('ctrl+.', press('.', 'Period', { ctrlKey: true })));
	assert.ok(matches('ctrl+alt+a', press('æ', 'KeyA', { ctrlKey: true, altKey: true })));
	assert.ok(matches('shift+tab', press('Tab', 'Tab', { shiftKey: true })));
	assert.ok(!matches('tab', press('Tab', 'Tab', { shiftKey: true })));
	assert.equal(written('ctrl+alt+a'), 'Ctrl+Alt+A');
});
