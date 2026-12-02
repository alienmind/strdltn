// Step of the integration test: what a song costs when nobody looks or nothing plays. The meters flow only to a Faders
// view in sight; after Stop the engine suspends its audio, and Play starts it again without a click.
import * as vscode from 'vscode';
import { type Ctx, EDITOR, sleep } from './context';

export async function runIdle(t: Ctx): Promise<void> {
	const { api, steps, demo, session, until, has } = t;
	const results: Record<string, unknown> = {};
	steps.idle = results;
	const logs = () => session('editor', demo)?.logs ?? [];
	const count = (text: string) => logs().filter((line) => line.includes(text)).length;
	await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
	await until(() => has('editor', demo, 'local samples'), 30000);
	await vscode.commands.executeCommand('strdltn.play');
	await until(() => !!session('editor', demo)?.started, 20000);

	await api.mixerShow([]);
	const shownFrom = api.mixer().scopeFrames;
	results.metersShown = (await until(() => api.mixer().scopeFrames > shownFrom + 5, 4000)) && api.mixer().scopeFrames - shownFrom;
	await vscode.commands.executeCommand('workbench.action.closePanel');
	// Frames already on their way when the view went are let through first.
	await sleep(500);
	const hiddenFrom = api.mixer().scopeFrames;
	// A check that nothing comes: 1.5 s is 30 frames at the meters' rate.
	await sleep(1500);
	results.metersHidden = api.mixer().scopeFrames - hiddenFrom;

	await vscode.commands.executeCommand('strdltn.stop');
	results.suspended = await until(() => count('audio suspended while idle') > 0, 10000);
	const clicksBefore = count('a click inside the webview is needed');
	await vscode.commands.executeCommand('strdltn.play');
	results.replayed = await until(() => !!session('editor', demo)?.started, 10000);
	results.resumed = await until(() => count('audio resumed after idle') > 0, 3000);
	results.clickNeeded = count('a click inside the webview is needed') - clicksBefore;
	await vscode.commands.executeCommand('strdltn.stop');
	await until(() => session('editor', demo)?.started === false, 3000);

	t.expectTrue('PERF', 'the meters flow while the Faders show the song', results.metersShown);
	t.expect('PERF', 'no meter frame while the Faders are hidden', results.metersHidden, 0);
	t.expect('PERF', 'the audio rests some seconds after Stop', results.suspended, true);
	t.expect('PERF', 'Play after the rest starts the song', results.replayed, true);
	t.expect('PERF', 'Play after the rest needs no click', results.clickNeeded, 0);
}
