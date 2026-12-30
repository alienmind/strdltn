// The integration test in a window without a folder, as somebody has who installed strdltn a minute ago.
import * as vscode from 'vscode';
import { songId } from '../../shared/builtIn';
import { STAGES } from '../../shared/levels';
import type { Ctx } from './context';
import { drafts, savingAs } from './unsavedSong';

const tabCount = () => vscode.window.tabGroups.all.flatMap(({ tabs }) => tabs).length;
const closeAll = async () => {
	for (let left = tabCount(); left > 0; left--) await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
};

async function demoPlays(t: Ctx): Promise<vscode.Uri | undefined> {
	const { api, until, expectTrue } = t;
	expectTrue('NF1', 'the Browser has the songs and the snippets', await until(() => (api.browserCounts().songs ?? 0) > 5 && (api.browserCounts().snippets ?? 0) > 20, 30000));
	await vscode.commands.executeCommand('strdltn.openDemo');
	expectTrue('NF2', 'the demo opens', await until(() => drafts().length === 1, 20000));
	const [demo] = drafts();
	if (!demo) return undefined;
	await until(() => t.has('editor', demo, 'local samples'), 30000);
	await vscode.commands.executeCommand('strdltn.play');
	expectTrue('NF3', 'the demo plays', await until(() => t.started(demo), 30000));
	await until(() => t.has('editor', demo, 'report:'), 30000);
	expectTrue('NF12', 'the Faders show it', await until(() => (api.mixer().song ?? '') !== '', 8000));
	await t.shot('no-folder');
	t.expect('NF4', 'without an error', t.problems('editor', demo).filter((line) => line.includes('] error')), []);
	return demo;
}

async function rendersMidi(t: Ctx): Promise<void> {
	const file = vscode.Uri.joinPath(t.folder, 'demo.mid');
	await vscode.workspace.fs.createDirectory(t.folder);
	await savingAs(file, async () => {
		void vscode.commands.executeCommand('strdltn.renderMidi');
		t.expectTrue('NF5', 'Render .mid asks where and writes it', await t.until(() => t.exists(file), 60000));
	});
}

async function installsFirmware(t: Ctx): Promise<void> {
	const { api, until } = t;
	const id = 'echofield-vibe';
	const installed = () => api.firmware().installed.some((fw) => fw.id === id && fw.from === 'user');
	await api.browserShow({ query: '', chips: [], color: undefined, place: undefined, scope: undefined, builtin: undefined, category: 'fm1' });
	await until(() => api.firmware().available.includes(id), 30000);
	await api.browserMessage({ type: 'insert', id: `firmware:${id}` });
	t.expectTrue('NF6', 'a firmware installs', await until(installed, 60000));
	await api.browserMessage({ type: 'uninstall', id: `firmware:${id}` });
	t.expectTrue('NF7', 'and is taken away', await until(() => !installed(), 10000));
}

export async function runNoFolder(t: Ctx): Promise<void> {
	const { api, until, expectTrue } = t;
	expectTrue('NF0', 'the window has no folder', !vscode.workspace.workspaceFolders?.length);
	if (await demoPlays(t)) await rendersMidi(t);
	await vscode.commands.executeCommand('strdltn.stop');
	await installsFirmware(t);
	await closeAll();
	await vscode.commands.executeCommand('strdltn.newTrack');
	expectTrue('NF8', 'New Track is an unsaved song', await until(() => drafts().length === 1, 15000));
	await closeAll();
	await api.browserMessage({ type: 'open', id: songId('02-acid-techno') });
	expectTrue('NF9', 'an example opens', await until(() => drafts().length === 1 && t.started(drafts()[0]!) === false, 20000));
	// It fails now and then on a runner only: what was open says whether a tab was missing, one too many, or playing.
	t.steps.example = {
		tabs: vscode.window.tabGroups.all.flatMap(({ tabs }) => tabs).map(({ label }) => label),
		drafts: drafts().map((uri) => ({ uri: uri.toString(), started: t.started(uri) })),
		documents: vscode.workspace.textDocuments.map(({ uri, isClosed }) => `${uri.toString()}${isClosed ? ' closed' : ''}`),
	};
	await closeAll();
	const stage = await api.tutorialOpen(STAGES[0]!.id);
	expectTrue('NF10', 'the tutorial opens a stage', stage?.text.includes('Tutorial 1.1') === true && tabCount() === 1);
	await closeAll();
	await vscode.commands.executeCommand('strdltn.tour.start');
	expectTrue('NF11', 'the tour starts with a song', await until(() => tabCount() > 0, 15000));
	await vscode.commands.executeCommand('strdltn.stop');
}
