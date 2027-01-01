// Step of the integration test: a song with `strdltn.experimental.engineHost` set to `browser`. Play opens the engine page in
// VS Code's integrated browser behind the song, the page plays the song (its AudioContext runs, its scheduler's cycle
// advances) while the song's webview stays silent and asks for no click, the template's samples and the song's pack
// load there, and Stop stops it. Closing the page's tab while it plays stops the song, and the next Play opens the page
// again. The song is 12-video (a `github:` pack and a firmware); a short song with the samples folder's `blip` and the
// pack's `sos-vocals` from the first beat takes the page over from it. The firmwares, meters, spectrum and Code on stage
// are in enginePageAudio.ts.
import * as vscode from 'vscode';
import type { AudioReport } from '../../shared/audioReport';
import type { EngineState } from '../../shared/engineControl';
import { type Ctx, EDITOR } from './context';
import { checkPageAudio, runPageAudio } from './enginePageAudio';
import { checkPageMoves, MOVES_SONG, runPageMoves, runVisualsToggle } from './enginePageMoves';
import { checkPageSwitch, runPageSwitch } from './enginePageSwitch';
import { checkPageTakes, runPageTakes } from './enginePageTakes';

/** The pack of a demo and the workspace's samples folder, from the first beat. */
const SAMPLES_SONG = ["samples('github:alienmind/strdltn-demos/main/sea-of-souls/samples')", '$v: s("sos-vocals:1 blip").slow(2)', '$k: s("bd*4")', ''].join('\n');

const pageState = async (t: Ctx) => (await t.api.engineState()) as EngineState | undefined;

/** The song's own tab is the active one of its group: the page opened behind it, not over it. */
function songInFront(song: vscode.Uri): boolean {
	const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
	return input instanceof vscode.TabInputCustom && input.uri.toString() === song.toString();
}

async function closeEngineTabs(): Promise<number> {
	const tabs = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => tab.label === 'strdltn engine' && tab.input === undefined);
	await vscode.window.tabGroups.close(tabs, true).then(undefined, () => undefined);
	return tabs.length;
}

/** Play from the command, then the facts of the page as it plays. */
async function playAndRead(t: Ctx, song: vscode.Uri, results: Record<string, unknown>): Promise<void> {
	const { api, until, session } = t;
	const started = Date.now();
	await vscode.commands.executeCommand('strdltn.play');
	results.webviewStarted = await until(() => !!session('editor', song)?.started, 20000);
	results.pageOpened = await until(() => api.enginePage().tabs > 0, 15000);
	results.pagePlays = await until(async () => (await pageState(t))?.started === true, 45000);
	results.secondsToPlay = (Date.now() - started) / 1000;
	results.songInFront = songInFront(song);
	const first = await pageState(t);
	results.audio = first?.audio;
	results.cycleAdvances = await until(async () => ((await pageState(t))?.cycle ?? 0) > (first?.cycle ?? 0) + 0.5, 6000);
	const pings: (number | undefined)[] = [];
	for (let i = 0; i < 5; i++) pings.push(await api.enginePing());
	results.pingMs = pings.map((ms) => (ms === undefined ? null : Math.round(ms * 10) / 10));
	// The worklet thread starts with the first sound; the helper reads its name.
	const named = async () => (await api.audioWorkletThreads())?.map((thread) => thread.name);
	await until(async () => ((await named()) ?? ['none']).some((name) => name.startsWith('Realtime')), 5000);
	results.workletThreads = (await named()) ?? 'no audio helper';
	results.sounds = api.enginePage().sounds;
	const state = await pageState(t);
	results.pageErrors = { error: state?.error, warnings: state?.warnings, failedFiles: state?.failedFiles };
	results.clickAsked = (session('editor', song)?.logs ?? []).filter((line) => line.includes('a click inside the webview is needed')).length;
}

/** Another song plays: the page takes it over, and its workspace samples load there (the server sends their files). */
async function switchSong(t: Ctx, first: vscode.Uri, other: vscode.Uri, results: Record<string, unknown>): Promise<void> {
	const { api, until, has } = t;
	const before = (await pageState(t))?.evaluations ?? 0;
	results.devicesOfFirst = api.devices().devices.map((device) => device.id);
	await vscode.commands.executeCommand('vscode.openWith', other, EDITOR);
	await until(() => has('editor', other, 'local samples'), 30000);
	await vscode.commands.executeCommand('strdltn.play');
	results.switched = await until(async () => ((await pageState(t))?.evaluations ?? 0) > before, 15000);
	results.firstStopped = await until(() => t.session('editor', first)?.started === false, 5000);
	results.noDevicesOfFirst = await until(() => api.devices().devices.length === 0, 5000);
	results.filesLoaded = await until(() => ((api.enginePage().files as { sent?: number } | undefined)?.sent ?? 0) > 0, 10000);
	results.files = api.enginePage().files;
	const state = await pageState(t);
	results.switchedErrors = { error: state?.error, failedFiles: state?.failedFiles };
	await liveEdits(t, other, results);
}

/** An edit played while the song plays updates the page without a stop; an edit that does not evaluate leaves it be. */
async function liveEdits(t: Ctx, song: vscode.Uri, results: Record<string, unknown>): Promise<void> {
	const { until } = t;
	const replace = async (text: string) => {
		const document = await vscode.workspace.openTextDocument(song);
		const edit = new vscode.WorkspaceEdit();
		edit.replace(song, new vscode.Range(0, 0, document.lineCount, 0), text);
		await vscode.workspace.applyEdit(edit);
		await vscode.commands.executeCommand('strdltn.play');
	};
	const before = (await pageState(t))?.evaluations ?? 0;
	await replace(SAMPLES_SONG.replace('bd*4', 'bd*8'));
	results.liveUpdate = await until(async () => ((await pageState(t))?.evaluations ?? 0) > before, 8000);
	const updated = await pageState(t);
	await replace(`${SAMPLES_SONG}$broken: s("bd"`);
	// A check that nothing comes: the webview's error goes to the host at once, and nothing follows it to the page.
	await t.until(() => t.has('editor', song, 'eval:'), 5000);
	const after = await pageState(t);
	results.errorKeepsPlaying = after?.started === true && after.evaluations === updated?.evaluations;
	const restored = after?.evaluations ?? 0;
	await replace(SAMPLES_SONG);
	// The page's evaluation of it lands first, or the wait below would take it for the one of MOVES_SONG.
	await until(async () => ((await pageState(t))?.evaluations ?? 0) > restored, 8000);
	const moving = (await pageState(t))?.evaluations ?? 0;
	await replace(MOVES_SONG);
	await until(async () => ((await pageState(t))?.evaluations ?? 0) > moving, 8000);
	await runPageMoves(t, song, results);
	await runVisualsToggle(t, song, results);
	await runPageAudio(t, song, replace, results);
	await runPageTakes(t, song, replace, results);
}

/**
 * Measure audio with the song stopped: the command presses Play and the page gets the measurement before its song has
 * started. The probe waits for the start and the first tick after it, so the measurement ends, and the song plays on.
 */
async function measureFromStop(t: Ctx, results: Record<string, unknown>): Promise<void> {
	const report = await vscode.commands.executeCommand<AudioReport | undefined>('strdltn.measureAudio', { bars: 2 });
	results.measureFromStop = report ? { ended: report.measurement.page.ended, bars: report.measurement.summary.bars } : 'no report';
	await t.until(async () => (await pageState(t))?.started === true, 20000);
}

/** The tab closed while the song plays: the song stops; the next Play opens the page again. */
async function closeWhilePlaying(t: Ctx, song: vscode.Uri, results: Record<string, unknown>): Promise<void> {
	const { api, until, session } = t;
	results.tabsClosed = await closeEngineTabs();
	results.songStoppedOnClose = await until(() => session('editor', song)?.started === false, 10000);
	await vscode.commands.executeCommand('strdltn.play');
	results.reopened = await until(() => api.enginePage().tabs > 0, 15000);
	results.playsAgain = await until(async () => (await pageState(t))?.started === true, 30000);
}

export async function runEnginePage(t: Ctx): Promise<void> {
	const { api, steps, folder, until, has, session } = t;
	const results: Record<string, unknown> = {};
	steps.enginePage = results;
	const song = vscode.Uri.joinPath(folder, 'examples', '12-video.strudel');
	const other = vscode.Uri.joinPath(folder, 'zz-engine-page.strudel');
	await vscode.workspace.fs.writeFile(other, new TextEncoder().encode(SAMPLES_SONG));
	const config = vscode.workspace.getConfiguration('strdltn');
	// The test window runs with --mute-audio: a hidden page then counts as silent, Chromium runs its timers once a
	// second and its scheduler drops most slots. The governor would take
	// those for a busy machine and slow the meters to a frame every 600 ms; here it counts underruns only.
	const query = process.env.STRDLTN_ENGINE_QUERY;
	process.env.STRDLTN_ENGINE_QUERY = query ?? 'drops=0';
	await config.update('experimental.engineHost', 'browser', vscode.ConfigurationTarget.Global);
	try {
		results.active = await until(() => api.enginePage().active, 3000);
		await vscode.commands.executeCommand('vscode.openWith', song, EDITOR);
		await until(() => has('editor', song, 'local samples'), 30000);
		// The page hears of the cache on Play. On a new machine the pack is still on its way.
		results.packCached = await until(() => has('editor', song, 'github:alienmind/strdltn-demos/main/sea-of-souls/samples (cached): registered'), 60000);
		await playAndRead(t, song, results);
		await t.shot('engine-page-playing');
		await switchSong(t, song, other, results);
		await vscode.commands.executeCommand('strdltn.stop');
		results.pageStopped = await until(async () => (await pageState(t))?.started === false, 5000);
		await measureFromStop(t, results);
		await closeWhilePlaying(t, other, results);
		await runPageSwitch(t, other, results);
	} finally {
		if (query === undefined) delete process.env.STRDLTN_ENGINE_QUERY;
		await vscode.commands.executeCommand('strdltn.stop');
		await config.update('experimental.engineHost', undefined, vscode.ConfigurationTarget.Global);
		results.webviewAfter = !api.enginePage().active;
		results.pageStoppedAfter = await until(async () => (await pageState(t))?.started !== true, 5000);
		await closeEngineTabs();
		await t.closeTabs(song);
		await t.closeTabs(other);
		await vscode.workspace.fs.delete(other).then(undefined, () => undefined);
		results.finalState = session('editor', song)?.started ?? 'closed';
	}
	check(t, results);
}

function check(t: Ctx, r: Record<string, unknown>): void {
	const audio = r.audio as { state?: string } | undefined;
	const threads = Array.isArray(r.workletThreads) ? (r.workletThreads as string[]) : [];
	t.expect('ENGINE', 'browser host is active with the setting', r.active, true);
	t.expect('ENGINE', 'Play opens the engine page in the integrated browser', r.pageOpened, true);
	t.expect('ENGINE', 'the page plays the song', r.pagePlays, true);
	t.expect('ENGINE', 'the song tab stays in front of the page', r.songInFront, true);
	t.expect('ENGINE', "the page's AudioContext runs", audio?.state, 'running');
	t.expect('ENGINE', "the page's scheduler advances", r.cycleAdvances, true);
	t.expect('ENGINE', 'the silent webview asks for no click', r.clickAsked, 0);
	const sounds = r.sounds as { samples?: string[]; packs?: { cached?: string }[] } | undefined;
	const files = r.files as { unmapped?: string[] } | undefined;
	t.expectTrue('ENGINE', 'the samples folder goes to the page', sounds?.samples?.includes('sos-vocals'));
	t.expectTrue('ENGINE', "the song's pack plays from the cache through the server", sounds?.packs?.some((pack) => pack.cached?.startsWith('http://127.0.0.1:')));
	t.expect('ENGINE', 'every workspace file the page gets is below a workspace folder', files?.unmapped?.length, 0);
	t.expect('ENGINE', 'the page loads workspace sample files', r.filesLoaded, true);
	t.expectTrue('ENGINE', "the page's audio thread is the real-time one (Windows, with the helper)", process.platform !== 'win32' || r.workletThreads === 'no audio helper' || threads.some((name) => name.startsWith('Realtime')));
	t.expect('ENGINE', 'another song takes the page over', r.switched, true);
	t.expect('ENGINE', 'the song that lost the page stops', r.firstStopped, true);
	t.expect('ENGINE', 'the firmwares of the song that lost the page are not listed', r.noDevicesOfFirst, true);
	t.expect('ENGINE', 'a live edit updates the page', r.liveUpdate, true);
	t.expect('ENGINE', 'an evaluation error leaves the page playing the last good code', r.errorKeepsPlaying, true);
	t.expect('ENGINE', 'Stop stops the page', r.pageStopped, true);
	t.expect('ENGINE', 'Measure audio from a stopped song plays it and ends its bars', (r.measureFromStop as { ended?: string } | undefined)?.ended, 'done');
	t.expect('ENGINE', 'closing the page tab stops the song', r.songStoppedOnClose, true);
	t.expect('ENGINE', 'the next Play opens the page again and plays', r.playsAgain, true);
	t.expect('ENGINE', 'back to webview: the page stops', r.pageStoppedAfter, true);
	checkPageMoves(t, r);
	checkPageAudio(t, r);
	checkPageTakes(t, r);
	checkPageSwitch(t, r);
}
