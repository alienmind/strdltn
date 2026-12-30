// Step of the integration test: one song plays in one engine (CE1). Play in VS Code's text editor (the stage in
// strdltn::Visuals), switch the tab to the Strudel editor, play there, Stop; then the stage again and close the song's
// tabs. After each move it records which engines play the song: the sessions that say they started, and the page in
// strdltn::Visuals when no stage owns it and it still runs (an engine nothing can stop).
import * as vscode from 'vscode';
import { type Ctx, EDITOR } from './context';

/** How recent a clock of the Visuals page must be to count as playing: a playing page posts one every 400 ms. */
const CLOCK_FRESH_MS = 1500;

export async function runOneEngine(t: Ctx): Promise<void> {
	const { api, steps, demo, session, has, until, tabs, expect } = t;
	const playing = (): string[] => {
		const engines = api.sessions().filter((s) => s.uri === demo.toString() && s.started).map((s) => s.mode);
		const page = api.visualsPage();
		const runs = page.started || (page.clockAgeMs ?? Infinity) < CLOCK_FRESH_MS;
		if (!page.owned && runs) engines.push('unowned visuals page');
		return engines;
	};
	const seen: Record<string, string[]> = {};
	const pages: Record<string, unknown> = {};
	const record = (name: string) => {
		seen[name] = playing();
		pages[name] = { visuals: api.visualsPage(), sessions: api.sessions().map((s) => `${s.mode}:${s.started}`) };
	};

	// The song in VS Code's text editor, played: the stage plays it.
	await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
	await until(() => has('editor', demo, 'local samples'), 30000);
	await vscode.commands.executeCommand('strdltn.toggleMode');
	await until(() => tabs(demo).join() === 'text' && vscode.window.activeTextEditor?.document.uri.toString() === demo.toString(), 5000);
	await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
	await vscode.commands.executeCommand('strdltn.play');
	await until(() => !!session('stage', demo)?.started, 40000);
	record('textModePlay');

	// The tab to the Strudel editor: the stage stops.
	await vscode.commands.executeCommand('strdltn.toggleMode');
	await until(() => has('editor', demo, 'local samples'), 30000);
	await until(() => playing().length === 0, 3000);
	record('afterSwitchToStrudel');

	// Ctrl+Enter in the Strudel editor: one engine plays.
	await vscode.commands.executeCommand('strdltn.play');
	await until(() => !!session('editor', demo)?.started, 15000);
	await until(() => playing().length === 1, 3000);
	record('strudelModePlay');

	await vscode.commands.executeCommand('strdltn.stop');
	await until(() => playing().length === 0, 5000);
	record('afterStop');

	// The stage again, then every tab of the song closed: its engine stops.
	await vscode.commands.executeCommand('strdltn.toggleMode');
	await until(() => tabs(demo).join() === 'text' && vscode.window.activeTextEditor?.document.uri.toString() === demo.toString(), 5000);
	await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
	await vscode.commands.executeCommand('strdltn.play');
	await until(() => !!session('stage', demo)?.started, 40000);
	record('textModePlayAgain');
	// The buttons of the Strudel editor's margin, as a CodeLens per part in VS Code's text editor.
	// The demo has drums and synths of its own functions, whose notes are in no string a piano roll edits: a song with a
	// written melody is asked too.
	const melody = vscode.Uri.joinPath(demo, '../examples/12-video.strudel');
	await vscode.workspace.openTextDocument(melody);
	const lensesOf = async (uri: vscode.Uri) => (await vscode.commands.executeCommand<vscode.CodeLens[]>('vscode.executeCodeLensProvider', uri)) ?? [];
	const titles = [...new Set([...(await lensesOf(demo)), ...(await lensesOf(melody))].map((lens) => lens.command?.title))];
	steps.textModeLenses = titles;
	expect('OE5', 'Text mode has Mute, Solo, Piano roll and Step sequencer as CodeLens', ['Mute', 'Solo', 'Piano roll', 'Step sequencer'].every((title) => titles.includes(title)), true);
	steps.oneEngineSecondStage = { tabs: tabs(demo), stage: !!session('stage', demo), active: vscode.window.activeTextEditor?.document.uri.toString() === demo.toString() };
	for (const group of vscode.window.tabGroups.all) {
		for (const tab of group.tabs) if ((tab.input as { uri?: vscode.Uri })?.uri?.toString() === demo.toString()) await vscode.window.tabGroups.close(tab, true);
	}
	await until(() => playing().length === 0, 5000);
	record('afterClosingTheSong');
	steps.oneEngine = seen;
	steps.oneEnginePages = pages;

	expect('CE1', 'Text mode: the stage plays the song', seen.textModePlay, ['stage']);
	expect('CE1', 'after the switch to the Strudel editor, nothing plays the song', seen.afterSwitchToStrudel, []);
	expect('CE1', 'Strudel mode play: one engine plays the song', seen.strudelModePlay, ['editor']);
	expect('CE1', 'Stop: no engine plays the song', seen.afterStop, []);
	expect('CE1', 'Text mode again: the stage plays the song', seen.textModePlayAgain, ['stage']);
	expect('CE1', 'closing the last tab of the song stops its stage', seen.afterClosingTheSong, []);

	// The next steps expect the song open in the Strudel editor.
	await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
	await until(() => has('editor', demo, 'local samples'), 30000);
}
