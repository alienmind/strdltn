// Steps of the integration test: two songs playing, Stop and Stop all, and a hidden tab.
import * as vscode from 'vscode';
import { type Ctx, EDITOR, sleep } from './context';

/** Stop for the song in front, then elsewhere, Stop all, and the engine behind a hidden tab. */
export async function runTransport(t: Ctx): Promise<void> {
	const { api, steps, folder, demo, save, session, until, has, problems } = t;
	// 2d. Two songs play. Stop is for the one in front, then for the one that still
	// plays in the other tab. Stop all is for both.
	const second = vscode.Uri.joinPath(folder, 'examples', '01-chords-and-bass.strudel');
	const playing = () => [session('editor', demo)?.started, session('editor', second)?.started];
	// A step before this one may have stopped it.
	if (!session('editor', demo)?.started) {
		await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
		await vscode.commands.executeCommand('strdltn.play');
		await until(() => !!session('editor', demo)?.started, 30000);
	}
	await vscode.commands.executeCommand('vscode.openWith', second, EDITOR);
	await until(() => has('editor', second, 'local samples'), 30000);
	await vscode.commands.executeCommand('strdltn.play');
	await until(() => has('editor', second, 'report:'), 30000);
	await until(() => playing().every(Boolean), 5000);
	steps.twoSongsPlaying = playing();
	steps.statusSecondSong = api.status()?.text;
	await vscode.commands.executeCommand('strdltn.stop');
	await until(() => playing()[1] === false, 3000);
	steps.afterStopInFront = playing();
	const plain = await vscode.workspace.openTextDocument({ content: 'not a song', language: 'plaintext' });
	await vscode.window.showTextDocument(plain);
	await t.steady(() => api.status()?.text, 2000, 200);
	steps.statusInAnotherTab = api.status()?.text;
	await vscode.commands.executeCommand('strdltn.stop');
	await until(() => playing().every((on) => on === false), 3000);
	steps.afterStopElsewhere = playing();
	steps.statusNothingPlays = api.status()?.text ?? 'hidden';
	await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
	await vscode.commands.executeCommand('vscode.openWith', second, EDITOR);
	await vscode.commands.executeCommand('strdltn.play');
	await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
	await vscode.commands.executeCommand('strdltn.play');
	await until(() => playing().every(Boolean), 10000);
	steps.twoSongsPlayingAgain = playing();
	await vscode.commands.executeCommand('strdltn.stopAll');
	await until(() => playing().every((on) => on === false), 3000);
	steps.afterStopAll = playing();
	t.expect('F7', 'two songs play at once', steps.twoSongsPlaying, [true, true]);
	t.expect('F7', 'Stop is for the song in front', steps.afterStopInFront, [true, false]);
	t.expect('F7', 'Stop from another tab stops the song that still plays', steps.afterStopElsewhere, [false, false]);
	t.expect('F7', 'Stop all stops both', steps.afterStopAll, [false, false]);
	await vscode.commands.executeCommand('vscode.openWith', second, EDITOR);
	await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
	await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
	await vscode.commands.executeCommand('strdltn.play');
	await until(() => !!session('editor', demo)?.started, 10000);
	save();

	// 3. Hide the editor tab for a while. The engine should survive.
	const other = await vscode.workspace.openTextDocument({ content: 'hidden tab test', language: 'plaintext' });
	await vscode.window.showTextDocument(other);
	// The point of the case: the engine goes on while its tab is hidden this long.
	await sleep(process.env.STRDLTN_TEST_QUICK === '1' ? 1000 : 6000);
	steps.editorStartedWhileHidden = session('editor', demo)?.started;
	steps.editorSessionAliveWhileHidden = !!session('editor', demo);
	await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
	await vscode.commands.executeCommand('strdltn.stop');
	await until(() => session('editor', demo)?.started === false, 3000);
	steps.editorStartedAfterStop = session('editor', demo)?.started;
	steps.editorProblems = problems('editor', demo);
	save();
}
