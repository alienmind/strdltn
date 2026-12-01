// Steps of the integration test: the Strudel editor opens, plays from a command, shows errors, follows the settings.
import * as vscode from 'vscode';
import { type Ctx, EDITOR, sleep } from './context';

/** Open, play, errors in the code, theme and font size. */
export async function runEditor(t: Ctx): Promise<void> {
	const { api, steps, demo, save, session, until, has, started, text, last, shot, restore } = t;
	// 1. The Strudel editor opens and loads the document and the local samples.
	await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
	steps.editorLoaded = await until(() => has('editor', demo, 'local samples'), 30000);
	steps.environment = session('editor', demo)?.logs.slice(0, 5);
	save();

	// 2. Play from a command, with no click inside the webview.
	await vscode.commands.executeCommand('strdltn.play');
	steps.editorPlayed = await until(() => has('editor', demo, 'report:'), 30000);
	steps.editorReport = last('editor', demo, 'report:');
	steps.editorNeedsClick = has('editor', demo, 'click inside the webview');
	steps.editorStarted = await until(() => started(demo) && !!api.status(), 10000);
	steps.statusPlaying = api.status()?.text;
	save();

	// 2a. An error in the code: a problem of the file, and the status bar says so.
	// The old pattern keeps playing, as on strudel.cc.
	const clean = await text(demo);
	const problemList = () =>
		vscode.languages.getDiagnostics(demo).map((d) => `${d.range.start.line}:${d.range.start.character}-${d.range.end.character} ${d.source}: ${d.message}`);
	const breakWith = async (line: string) => {
		const edit = new vscode.WorkspaceEdit();
		edit.insert(demo, new vscode.Position(0, 0), `${line}\n`);
		await vscode.workspace.applyEdit(edit);
		// The editor's page gets the text a moment after the document, and reports nothing: a play before it plays the old text.
		await sleep(500);
		await vscode.commands.executeCommand('strdltn.play');
		await until(() => vscode.languages.getDiagnostics(demo).length > 0, 10000);
		const seen = problemList();
		const status = api.status();
		await restore(demo, clean);
		return { seen, status, goneAfterEdit: vscode.languages.getDiagnostics(demo).length === 0 };
	};
	steps.errorUnknownFunction = await breakWith('$: s("bd").lfpx(200)');
	steps.errorSyntax = await breakWith('$: s("bd"))');
	steps.errorMini = await breakWith('$: s("bd [sd")');
	await vscode.commands.executeCommand('strdltn.play');
	steps.errorGoneAfterGoodPlay = await until(() => session('editor', demo)?.error === undefined, 10000);
	steps.statusAfterFix = api.status()?.text;
	save();

	// 2a2. Theme and font size from the settings, without a reload.
	const configuration = vscode.workspace.getConfiguration('strdltn');
	const settingsLine = () => last('editor', demo, 'settings:') ?? '';
	steps.settingsAtStart = settingsLine();
	await configuration.update('editor.theme', 'githubLight', vscode.ConfigurationTarget.Global);
	await configuration.update('editor.fontSize', 22, vscode.ConfigurationTarget.Global);
	steps.settingsApplied = await until(() => settingsLine().includes('theme=githubLight') && settingsLine().includes('size=22'), 5000);
	steps.settingsAfter = settingsLine();
	// For the picture only: the page repaints in the new theme on its next frames.
	await sleep(300);
	await shot('theme');
	await configuration.update('editor.theme', undefined, vscode.ConfigurationTarget.Global);
	await configuration.update('editor.fontSize', undefined, vscode.ConfigurationTarget.Global);
	steps.settingsBack = await until(() => settingsLine() === steps.settingsAtStart, 5000);
	save();
}
