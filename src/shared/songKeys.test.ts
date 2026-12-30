import assert from 'node:assert/strict';
import { test } from 'node:test';
import { songKeyOf } from './songKeys.ts';

const press = (keys: string) => {
	const parts = keys.split('+');
	const has = (name: string) => parts.slice(0, -1).includes(name);
	return songKeyOf({ key: parts.at(-1) === 'Space' ? ' ' : parts.at(-1)!, ctrlKey: has('Ctrl'), metaKey: false, altKey: has('Alt'), shiftKey: has('Shift') });
};

test("Live's keys for the whole song", () => {
	assert.deepEqual(press('Space'), { do: 'play' });
	assert.deepEqual(press('Shift+Space'), { do: 'play', on: true });
	assert.deepEqual(press('Ctrl+Space'), { do: 'play' });
	assert.deepEqual([press('Tab'), press('Shift+Tab'), press('F12'), press('Ctrl+Alt+3')], [{ do: 'view' }, { do: 'clip' }, { do: 'clip' }, { do: 'clip' }]);
	assert.deepEqual(press('F10'), { do: 'release' });
	assert.deepEqual([press('F1'), press('F8')], [{ do: 'toggle', button: 'mute', part: 0 }, { do: 'toggle', button: 'mute', part: 7 }]);
	assert.deepEqual([press('s'), press('Shift+S')], [{ do: 'toggle', button: 'solo' }, { do: 'toggle', button: 'solo' }]);
	assert.deepEqual(['6', '7', '8', '9', '0'].map((n) => press(`Ctrl+${n}`)), ['1/16', '1/8', '1/4', '1bar', 'none'].map((value) => ({ do: 'quantize', value })));
	assert.deepEqual([press('Ctrl+Alt+b'), press('Ctrl+Alt+m'), press('Ctrl+Alt+4')], ['browser', 'faders', 'devices'].map((view) => ({ do: 'open', view })));
});

test('keys that belong to the view or to the browser are left alone', () => {
	for (const keys of ['F9', 'F11', 'Ctrl+s', 'Alt+Tab', 'Ctrl+1', 'Ctrl+Shift+Space', 'Alt+Space', 'a', '0', 'Shift+F1']) assert.equal(press(keys), undefined, keys);
});
