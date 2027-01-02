import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAUNCH_DEFAULTS, type LaunchMode, readLaunchSettings } from '../launchSettings.ts';
import type { SurfaceHost } from './controller.ts';
import { PadLaunches } from './padLaunches.ts';
import type { SurfaceSession } from './sessionPads.ts';
import { settingAt, settingsView } from './settingsPage.ts';

const PAD = { column: 0, row: 0 };

/** One part with two clips, of which `playing` was launched. */
function session(playing?: string, at = 0): SurfaceSession {
	return {
		key: 'song', playing: playing !== undefined, position: 4.5, parts: [{ name: 'drums', muted: false }], rows: [{ label: 'A', section: 0 }, { label: 'B', section: 1 }],
		cells: [[{ kind: 'clip', key: 'A' }, { kind: 'clip', key: 'B' }]], scene: -1,
		launches: new Map(playing === undefined ? [] : [[0, { chain: 'drums', at, clip: playing }]]), launchRows: new Map(),
	};
}

function launches(mode: LaunchMode) {
	const calls: string[] = [];
	const host = {
		launch: { ...LAUNCH_DEFAULTS, mode },
		launchPart: (_column: number, press: unknown) => void calls.push(typeof press === 'object' ? 'play' : 'stop'),
		launchScene: () => void calls.push('scene'),
		selectPart: () => void calls.push('select'),
		say: () => {},
	} as unknown as SurfaceHost;
	return { calls, pads: new PadLaunches(host, true) };
}

test('a press on the clip that plays stops it in Toggle and starts it again in Trigger', () => {
	const toggle = launches('toggle');
	toggle.pads.press(session('A'), PAD, PAD);
	toggle.pads.press(session('A'), PAD, { column: 0, row: 1 });
	assert.deepEqual(toggle.calls, ['stop', 'play', 'select']);
	const trigger = launches('trigger');
	trigger.pads.press(session('A'), PAD, PAD);
	trigger.pads.release(PAD);
	assert.deepEqual(trigger.calls, ['play', 'select']);
});

test('Gate stops with the finger, Repeat launches again once the clip has started', () => {
	const gate = launches('gate');
	gate.pads.press(session(), PAD, PAD);
	gate.pads.release(PAD);
	assert.deepEqual(gate.calls, ['play', 'select', 'stop']);
	const { calls, pads } = launches('repeat');
	pads.press(session(), PAD, PAD);
	pads.repeat(session('A', 5));
	assert.equal(calls.length, 2, 'it waits for its bar');
	pads.repeat(session('A', 4));
	assert.deepEqual(calls.slice(2), ['play']);
	pads.release(PAD);
	pads.repeat(session('A', 4));
	assert.equal(calls.length, 3);
});

test('a scene that plays stops in Toggle alone', () => {
	const toggle = launches('toggle');
	toggle.pads.scene(session('A'), 0);
	toggle.pads.scene(session('A'), 1);
	assert.deepEqual(toggle.calls, ['stop', 'scene']);
	const trigger = launches('trigger');
	trigger.pads.scene(session('A'), 0);
	assert.deepEqual(trigger.calls, ['scene']);
});

test('a setting that is none of its values is the default, and the page turns to each of them', () => {
	assert.deepEqual(readLaunchSettings((name) => (name === 'mode' ? 'loud' : undefined)), LAUNCH_DEFAULTS);
	const view = settingsView('launch', { ...LAUNCH_DEFAULTS, quantization: '1/4', to: '1/16', swing: 0, record: 'off' });
	assert.deepEqual(view.controls.map(({ text }) => text), ['Toggle', '1/4', 'On', 'On', 'Off', 'On']);
	assert.deepEqual(settingAt('mode', 0), { mode: 'trigger' });
	assert.deepEqual(settingAt('selectOnLaunch', 0), { selectOnLaunch: false });
	assert.deepEqual(settingAt('mode', 9), {});
});
