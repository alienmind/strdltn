// W17: the buttons package.json puts in the title bar of a song's tab. VS Code shows few of them before it hides the rest,
// so the Strudel editor has its controls in the strip on top of the song, and its title bar only Save.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

interface MenuEntry {
	command?: string;
	submenu?: string;
	when?: string;
	group?: string;
}

const { contributes } = JSON.parse(readFileSync('package.json', 'utf8')) as { contributes: { commands: { command: string }[]; submenus: { id: string }[]; menus: Record<string, MenuEntry[]> } };
const title = contributes.menus['editor/title'] ?? [];
const TEXT_EDITOR = 'editorLangId == strudel && activeCustomEditorId != strdltn.editor';
const OF_A_VIEW = /activeWebviewPanelId == strdltn\.(mixer|devices)Tab/;

test('W17: the Strudel editor has Save in its title bar while the song has no file, and nothing else', () => {
	const inStrudel = title.filter((entry) => !OF_A_VIEW.test(entry.when ?? '') && !entry.when?.startsWith(TEXT_EDITOR));
	assert.deepEqual(inStrudel.map((entry) => entry.command), ['strdltn.saveSong']);
	assert.match(inStrudel[0]?.when ?? '', /resourceScheme == untitled/);
});

test('W17: VS Code\'s text editor has Play or Stop in one place, and the views in a menu', () => {
	const inText = title.filter((entry) => entry.when?.startsWith(TEXT_EDITOR));
	assert.deepEqual(inText.map((entry) => [entry.command ?? entry.submenu, entry.group]), [['strdltn.play', 'navigation@10'], ['strdltn.stop', 'navigation@10'], ['strdltn.views', 'navigation@11']]);
	assert.match(inText[0]?.when ?? '', /!strdltn\.playing$/);
	assert.match(inText[1]?.when ?? '', /&& strdltn\.playing$/);
});

test('W17: the menu of the views is there, and every entry is a command', () => {
	assert.ok(contributes.submenus.some(({ id }) => id === 'strdltn.views'));
	const commands = new Set(contributes.commands.map(({ command }) => command));
	const entries = contributes.menus['strdltn.views'] ?? [];
	assert.ok(entries.length > 0);
	for (const { command } of entries) assert.ok(command && commands.has(command), command);
});
