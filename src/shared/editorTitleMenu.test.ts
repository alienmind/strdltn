// W17: the song tab's title bar, as package.json contributes it. Only the entries of a song tab: the Faders and
// Devices tab entries in the same menu are another view's.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

interface MenuEntry {
	command: string;
	when?: string;
	group?: string;
}

const manifest = JSON.parse(readFileSync('package.json', 'utf8')) as { contributes: { menus: Record<string, MenuEntry[]> } };
const SONG_TAB = '(activeCustomEditorId == strdltn.editor || resourceExtname == .strudel)';
const songEntries = (manifest.contributes.menus['editor/title'] ?? []).filter((entry) => entry.when?.startsWith(SONG_TAB));

/** `navigation@12` -> 12. */
const order = (entry: MenuEntry) => Number(/@(\d+)$/.exec(entry.group ?? '')?.[1]);

test('W17: the song tab shows Arrangement, Session, Code, Sections, Collapse all, Expand all, Settings, in that order', () => {
	const sorted = [...songEntries].sort((a, b) => order(a) - order(b));
	assert.deepEqual(
		sorted.map((entry) => entry.command),
		['strdltn.view.arrangement', 'strdltn.view.arrangementOn', 'strdltn.view.session', 'strdltn.view.sessionOn', 'strdltn.view.code', 'strdltn.view.codeOn', 'strdltn.view.sections', 'strdltn.parts.collapse', 'strdltn.parts.expand', 'strdltn.openSettings'],
	);
	assert.deepEqual(
		sorted.map(order),
		[10, 10, 11, 11, 12, 12, 13, 14, 15, 20],
	);
});

test('W17: every entry of the song tab is a button (navigation), none in the "..." menu', () => {
	for (const entry of songEntries) assert.match(entry.group ?? '', /^navigation@\d+$/, entry.command);
});

test('W17: each mode button and its lit twin are never shown together', () => {
	const pairs: [string, string, RegExp, RegExp][] = [
		['strdltn.view.arrangement', 'strdltn.view.arrangementOn', /strdltn\.viewMode != arrangement/, /strdltn\.viewMode == arrangement/],
		['strdltn.view.session', 'strdltn.view.sessionOn', /strdltn\.viewMode != session/, /strdltn\.viewMode == session/],
		['strdltn.view.code', 'strdltn.view.codeOn', /strdltn\.viewMode =~ \/\^\(arrangement\|session\)\$\//, /strdltn\.viewMode != arrangement && strdltn\.viewMode != session/],
	];
	for (const [off, on, offWhen, onWhen] of pairs) {
		assert.match(songEntries.find((e) => e.command === off)?.when ?? '', offWhen, off);
		assert.match(songEntries.find((e) => e.command === on)?.when ?? '', onWhen, on);
	}
});

test('W17: the song tab has no Back, Forward, Strudel, Text, Play or Stop button', () => {
	const gone = /^strdltn\.(view\.(back|forward|strudel|strudelOn|text|textOn)|play|stop|stopAll)$/;
	assert.deepEqual(songEntries.filter((entry) => gone.test(entry.command)).map((e) => e.command), []);
	const anywhere = (manifest.contributes.menus['editor/title'] ?? []).filter((entry) => gone.test(entry.command));
	assert.deepEqual(anywhere.map((e) => e.command), []);
});

test('W17: Collapse all and Expand all show only on the code', () => {
	for (const command of ['strdltn.parts.collapse', 'strdltn.parts.expand']) {
		assert.match(songEntries.find((e) => e.command === command)?.when ?? '', /strdltn\.viewMode != arrangement && strdltn\.viewMode != session/, command);
	}
});
