// Step of the integration test: what a song costs when nobody looks or nothing plays. The meters flow only to a Faders
// view in sight; after Stop the engine suspends its audio, and Play starts it again without a click. While a song
// plays with strdltn.engine.highPriority on, its renderer runs at High priority, and goes back after Stop.
import os from 'node:os';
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
	// Off by default: the step turns it on to check that it raises and gives back.
	const engine = vscode.workspace.getConfiguration('strdltn.engine');
	await engine.update('highPriority', true, vscode.ConfigurationTarget.Global);
	await vscode.commands.executeCommand('strdltn.play');
	await until(() => !!session('editor', demo)?.started, 20000);

	// Finding the renderer takes two spins of about 4 s each, up to three tries, on a machine busy with the song.
	const high = os.constants.priority.PRIORITY_HIGH;
	results.raised = await until(() => api.enginePriority().some((e) => e.priority === high), 45000);
	results.priorities = api.enginePriority();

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
	results.loweredOnStop = await until(() => api.enginePriority().length === 0, 5000);
	await engine.update('highPriority', undefined, vscode.ConfigurationTarget.Global);
	results.suspended = await until(() => count('audio suspended while idle') > 0, 10000);
	const clicksBefore = count('a click inside the webview is needed');
	await vscode.commands.executeCommand('strdltn.play');
	results.replayed = await until(() => !!session('editor', demo)?.started, 10000);
	results.resumed = await until(() => count('audio resumed after idle') > 0, 3000);
	results.clickNeeded = count('a click inside the webview is needed') - clicksBefore;
	await vscode.commands.executeCommand('strdltn.stop');
	await until(() => session('editor', demo)?.started === false, 3000);

	const visuals = vscode.workspace.getConfiguration('strdltn.visuals');
	await visuals.update('frameRate', 30, vscode.ConfigurationTarget.Global);
	results.frameRateApplied = await until(() => count('fps=30') > 0, 5000);
	await visuals.update('frameRate', undefined, vscode.ConfigurationTarget.Global);

	t.expect('PERF', 'the engine renderer runs at High while the song plays', results.raised, true);
	t.expect('PERF', 'it goes back on Stop', results.loweredOnStop, true);
	t.expectTrue('PERF', 'the meters flow while the Faders show the song', results.metersShown);
	t.expect('PERF', 'no meter frame while the Faders are hidden', results.metersHidden, 0);
	t.expect('PERF', 'the audio rests some seconds after Stop', results.suspended, true);
	t.expect('PERF', 'Play after the rest starts the song', results.replayed, true);
	t.expect('PERF', 'Play after the rest needs no click', results.clickNeeded, 0);
	t.expect('PERF', 'the page takes the frame rate of the visuals from the setting', results.frameRateApplied, true);
}
