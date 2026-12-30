// Step of the integration test: what a song costs when nobody looks or nothing plays. The meters flow only to a Faders
// view in sight; after Stop the engine suspends its audio, and Play starts it again without a click. While a song
// plays (strdltn.engine.highPriority, on by default, with the priority helper of dist/native/), its audio thread is
// raised to TimeCritical and its main thread to Highest.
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

	// The first look is 1 s after Play; the page may still be loading its sounds, so a few looks.
	results.raised = process.platform !== 'win32' || (await until(() => ['audio', 'main'].every((kind) => api.audioThreads().some((thread) => thread.kind === kind)), 15000));
	results.threads = api.audioThreads();
	// The performance check's rows without its dialog: a modal would wait for a click.
	const check = await vscode.commands.executeCommand<{ rows: { label: string; state: string; value: string }[] } | undefined>('strdltn.performanceCheck', { show: false });
	const rowOf = (label: string) => check?.rows.find((row) => row.label === label);
	results.check = check?.rows.map((row) => `${row.state} ${row.label}: ${row.value}`);

	await api.mixerShow([]);
	await meteredParts(t, results);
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

	const visuals = vscode.workspace.getConfiguration('strdltn.visuals');
	await visuals.update('frameRate', 30, vscode.ConfigurationTarget.Global);
	results.frameRateApplied = await until(() => count('fps=30') > 0, 5000);
	await visuals.update('frameRate', undefined, vscode.ConfigurationTarget.Global);

	t.expect('PERF', 'the audio and main threads of the playing page are raised (Windows)', results.raised, true);
	if (process.platform === 'win32') {
		t.expect('PERF', 'the performance check marks the audio thread ok after Play (Windows)', rowOf('Audio thread')?.state, 'ok');
		t.expect('PERF', 'the performance check marks the main thread ok after Play (Windows)', rowOf('Main thread')?.state, 'ok');
		t.expectTrue('PERF', 'the performance check has the power plan, read or skipped (Windows)', ['ok', 'warn', 'skip'].includes(rowOf('Power profile')?.state ?? ''));
	}
	t.expectTrue('PERF', 'the performance check reads the output latency of the playing song', /output latency \d+ ms/.test(rowOf('Engine output buffer')?.value ?? ''));
	t.expectTrue('PERF', 'the meters flow while the Faders show the song', results.metersShown);
	t.expect('PERF', 'no meter frame while the Faders are hidden', results.metersHidden, 0);
	t.expect('PERF', 'the audio rests some seconds after Stop', results.suspended, true);
	t.expect('PERF', 'Play after the rest starts the song', results.replayed, true);
	t.expect('PERF', 'Play after the rest needs no click', results.clickNeeded, 0);
	t.expect('PERF', 'the page takes the frame rate of the visuals from the setting', results.frameRateApplied, true);
}

/**
 * FADERS-SIGHT: the engine meters the whole mix and the parts whose strips are shown, no other. With the cursor in one
 * part the frames carry the Master and at most that part; with the whole song selected, every part that plays.
 */
async function meteredParts(t: Ctx, results: Record<string, unknown>): Promise<void> {
	const { api, until, expect, expectTrue } = t;
	const chains = () => api.mixer().lastChains;
	// Without a model there is no part to pick, and the start of the file is in none: every strip would stay.
	const from = () => api.mixer().model?.chains[0]?.from;
	await until(() => from() !== undefined, 5000);
	const first = from() ?? -1;
	results.onePartPicked = { first, sight: api.mixerSelect(first, first), wanted: api.mixer().sight };
	results.onePart = await until(() => chains().length > 0 && chains().filter((chain) => chain !== '@master').length <= 1, 4000);
	results.onePartChains = chains();
	results.onePartSight = api.mixer().sight;
	t.allStrips();
	results.allParts = await until(() => chains().filter((chain) => chain !== '@master').length >= 3, 4000);
	results.allPartsChains = chains();
	expect('FADERS-SIGHT', 'with one part in sight the meter frames carry no other', results.onePart, true);
	expectTrue('FADERS-SIGHT', 'with the whole song selected they carry the parts that play', results.allParts === true);
}
