// Steps of the integration test: a demo from the Browser plays, is edited and is saved without a file of it before.
import * as vscode from 'vscode';
import { songId } from '../../shared/builtIn';
import { type Ctx, EDITOR, sleep } from './context';

/** One that the test's workspace has no file of: a file of the user hides the built-in song of its name. */
const EXAMPLE = 'on-my-way-to-hell';

/** The unsaved songs that have a tab. */
export const drafts = () => vscode.window.tabGroups.all.flatMap(({ tabs }) => tabs).flatMap(({ input }) => (input instanceof vscode.TabInputCustom || input instanceof vscode.TabInputText ? [input.uri] : [])).filter(({ scheme }) => scheme === 'untitled');
const documentAt = (uri: vscode.Uri) => vscode.workspace.textDocuments.find((one) => one.uri.toString() === uri.toString());

/** Runs `act` with the system's save dialog answered by `file`, and a list by its first row: they cannot be driven from here. */
export async function savingAs(file: vscode.Uri, act: () => Thenable<unknown>): Promise<void> {
	const { window } = vscode;
	const { showSaveDialog, showQuickPick } = window;
	Object.assign(window, { showSaveDialog: async () => file, showQuickPick: async (rows: unknown[]) => rows[0] });
	try {
		await act();
	} finally {
		Object.assign(window, { showSaveDialog, showQuickPick });
	}
}

async function editorsOf(t: Ctx): Promise<void> {
	const { until, tabs, expectTrue } = t;
	const kind = (sort: string) => until(() => drafts().length === 1 && tabs(drafts()[0]!).join() === sort, 10000);
	await vscode.commands.executeCommand('strdltn.toggleMode');
	expectTrue('US1', 'the text editor opens', await kind('text'));
	expectTrue('US2', 'with the edit', !!documentAt(drafts()[0]!)?.getText().startsWith('// changed'));
	const frontTab = () => {
		const tab = vscode.window.tabGroups.activeTabGroup.activeTab;
		const uri = tab?.input instanceof vscode.TabInputCustom || tab?.input instanceof vscode.TabInputText ? tab.input.uri : undefined;
		return { label: tab?.label, kind: tab?.input?.constructor.name, uri: uri?.toString(), language: uri && documentAt(uri)?.languageId };
	};
	const before = frontTab();
	await vscode.commands.executeCommand('strdltn.toggleMode');
	const began = Date.now();
	expectTrue('US3', 'back in the Strudel editor', await kind('custom'));
	t.steps.unsavedSongBack = { ms: Date.now() - began, before, after: frontTab(), drafts: drafts().map((uri) => [uri.toString(), ...tabs(uri)]) };
	// VS Code opens a text tab for a changed document with no tab after 0.8 s: nothing says that it will not.
	await sleep(1500);
	expectTrue('US12', 'with one tab, also a moment later', await kind('custom'));
	expectTrue('US4', 'the edit is still there', !!documentAt(drafts()[0]!)?.getText().startsWith('// changed'));
}

export async function runUnsavedSong(t: Ctx): Promise<void> {
	const { api, steps, session, until, folder, expectTrue } = t;
	const facts: Record<string, unknown> = {};
	steps.unsavedSong = facts;
	const row = { type: 'open', id: songId(EXAMPLE) } as const;
	await api.browserMessage(row);
	expectTrue('US5', 'a row of the Browser opens it', await until(() => drafts().length === 1 && !!session('editor', drafts()[0]!), 20000));
	const uri = drafts()[0];
	if (!uri) return;
	await until(() => t.has('editor', uri, 'local samples'), 30000);
	await vscode.commands.executeCommand('strdltn.play');
	expectTrue('US6', 'it plays', await until(() => t.started(uri), 20000));
	facts.problems = t.problems('editor', uri);
	expectTrue('US11', 'the Faders show it', await until(() => (api.mixer().model?.chains.length ?? 0) > 3, 8000));
	await api.browserMessage(row);
	expectTrue('US7', 'the row shows the open one again', drafts().length === 1);
	const edit = new vscode.WorkspaceEdit();
	edit.insert(uri, new vscode.Position(0, 0), '// changed\n');
	await vscode.workspace.applyEdit(edit);
	await t.shot('unsaved-song');
	await editorsOf(t);
	const [now] = drafts();
	if (!now) return;
	await until(() => t.has('editor', now, 'local samples'), 30000);
	await vscode.commands.executeCommand('strdltn.play');
	await until(() => t.started(now), 20000);
	const file = vscode.Uri.joinPath(folder, 'zz-saved.strudel');
	try {
		await savingAs(file, () => vscode.commands.executeCommand('strdltn.saveSong'));
		expectTrue('US8', 'saving makes the file', (await t.exists(file)) && (await t.text(file)).startsWith('// changed'));
		expectTrue('US9', 'its tab goes on with the file', await until(() => drafts().length === 0 && t.tabs(file).join() === 'custom' && !!session('editor', file), 15000));
		expectTrue('US10', 'the song that played goes on in it', await until(() => t.started(file), 20000));
		await vscode.commands.executeCommand('strdltn.stop');
	} finally {
		await t.closeTabs(file);
		await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
	}
	await vscode.commands.executeCommand('vscode.openWith', t.demo, EDITOR);
}
