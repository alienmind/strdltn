// The settings as package.json contributes them: what is off until the user turns it on, and that the Settings page the
// gear opens shows every setting once, in a named group.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

interface Group {
	title: string;
	properties: Record<string, { default?: unknown; description?: string; markdownDescription?: string }>;
}

const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as { contributes: { configuration: Group[] } };
const groups = manifest.contributes.configuration;
const settings = groups.flatMap((group) => Object.entries(group.properties));
const defaults = Object.fromEntries(settings.map(([id, setting]) => [id, setting.default]));

test('what costs a slow PC its sound, and every experiment, is off by default', () => {
	assert.equal(defaults['strdltn.visuals.inEditor'], false);
	assert.equal(defaults['strdltn.stage.showCode'], false);
	assert.equal(defaults['strdltn.experimental.engineHost'], 'webview');
	assert.equal(defaults['strdltn.experimental.samplePrefetch'], false);
});

test('every setting is in one group, is ours and is described', () => {
	const ids = settings.map(([id]) => id);
	assert.equal(new Set(ids).size, ids.length);
	assert.deepEqual(groups.map((group) => group.title), ['Performance', 'Editor', 'Launching and recording', 'Views', 'Sounds and Samples', 'Render', 'Devices and Firmware', 'MIDI']);
	for (const [id, setting] of settings) {
		assert.match(id, /^strdltn\./);
		assert.ok(setting.description || setting.markdownDescription, `${id} has no description`);
	}
});
