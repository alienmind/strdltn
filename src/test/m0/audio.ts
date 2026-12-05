// Step of the integration test: `strdltn: Measure audio` on the stress loop (src/test/stress/), with the Faders in
// sight, for 8 bars. A functional check only: the report comes back with its fields filled. The numbers depend on the
// machine and on what else runs on it, so no check judges them; they are recorded for a reader.
import * as vscode from 'vscode';
import type { AudioReport } from '../../shared/audioReport';
import { type Ctx, sleep } from './context';

const BARS = Number(process.env.STRDLTN_AUDIO_BARS ?? 8);
const GAUGE_SONG = process.env.STRDLTN_AUDIO_SONG;
const FADERS = process.env.STRDLTN_AUDIO_FADERS !== '0';
/** The strips shown in the Faders: `all`, or `master` for the Master alone (no part metered). */
const STRIPS = process.env.STRDLTN_AUDIO_STRIPS ?? 'all';
/** Every view opened once, then out of sight: what a session leaves behind, for a memory reading. */
const VIEWS_HIDDEN = process.env.STRDLTN_AUDIO_VIEWS === 'hidden';
/**
 * Seconds to wait before the song plays: a fresh test profile downloads the firmware hub's pictures in its first minutes
 * (the Browser posts its whole list after each one), which a measurement would count.
 */
const WAIT_S = Number(process.env.STRDLTN_AUDIO_WAIT ?? 0);

async function openViewsThenHide(t: Ctx): Promise<void> {
	await t.api.browserShow({});
	await vscode.commands.executeCommand('strdltn.openSynthsGallery');
	await t.api.mixerShow([]);
	await vscode.commands.executeCommand('strdltn.devices.focus');
	// The views draw their first page after their ready message; nothing reports that all of them have.
	await sleep(4000);
	await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
	await vscode.commands.executeCommand('workbench.action.closePanel');
	await vscode.commands.executeCommand('workbench.view.explorer');
}

export async function runAudio(t: Ctx): Promise<void> {
	const { api, steps, folder, openSong } = t;
	const results: Record<string, unknown> = {};
	steps.audio = results;
	const extension = vscode.extensions.getExtension('alienmind.strdltn');
	if (!extension) throw new Error('the extension is not installed in the test window');
	const song = vscode.Uri.joinPath(folder, 'zz-audio-stress.strudel');
	await vscode.workspace.fs.writeFile(song, await vscode.workspace.fs.readFile(GAUGE_SONG ? vscode.Uri.file(GAUGE_SONG) : vscode.Uri.joinPath(extension.extensionUri, 'src', 'test', 'stress', 'stress-25-50.strudel')));
	const settings = JSON.parse(process.env.STRDLTN_AUDIO_SETTINGS ?? '{}') as Record<string, unknown>;
	for (const [key, value] of Object.entries(settings)) await vscode.workspace.getConfiguration('strdltn').update(key, value, vscode.ConfigurationTarget.Global);
	try {
		if (VIEWS_HIDDEN) await openViewsThenHide(t);
		// A wait for nothing that reports its end: the downloads of a fresh profile, see WAIT_S.
		if (WAIT_S > 0) await sleep(WAIT_S * 1000);
		await openSong(song, undefined, true);
		if (FADERS) {
			// Every strip, so the numbers compare with runs from before the strips followed the cursor; `master`: none.
			if (STRIPS === 'all') t.allStrips();
			await api.mixerShow([]);
		}
		// A song that starts brings the Faders to the front: without them, the panel is closed again after Play.
		else await vscode.commands.executeCommand('workbench.action.closePanel');
		const report = await vscode.commands.executeCommand<AudioReport | undefined>('strdltn.measureAudio', { bars: BARS });
		record(results, report);
		// The extension host's own memory at the end of the measurement: the part of the extension host that is ours.
		const usage = process.memoryUsage();
		results.audioThreads = api.audioThreads();
		// With strdltn.experimental.engineHost set to browser: the engine page's own state (how often it went in and out of sight).
		if (api.enginePage().active) results.enginePageState = await api.engineState();
		results.extensionHostMB = Object.fromEntries(Object.entries(usage).map(([key, bytes]) => [key, Math.round(bytes / 1048576)]));
		check(t, report);
	} finally {
		await vscode.commands.executeCommand('strdltn.stop');
		await t.closeTabs(song);
		await vscode.workspace.fs.delete(song).then(undefined, () => undefined);
		results.reportFilesRemoved = await removeReports(folder);
	}
}

function record(results: Record<string, unknown>, report: AudioReport | undefined): void {
	if (!report) return;
	const { page, summary, rows, window } = report.measurement;
	results.host = report.host;
	results.page = page;
	results.window = window;
	results.summary = summary;
	results.rows = rows;
	// Which numbers this Electron cannot give: a reader of the result sees it without reading the code.
	results.nullFields = Object.entries(summary)
		.filter(([, value]) => value === null)
		.map(([key]) => key);
}

function check(t: Ctx, report: AudioReport | undefined): void {
	const summary = report?.measurement.summary;
	t.expectTrue('AUDIO', 'Measure audio returns a report', !!report);
	t.expect('AUDIO', 'it measured the bars asked for', summary?.bars, BARS);
	t.expect('AUDIO', 'it has a row per bar', report?.measurement.rows.length, BARS);
	t.expect('AUDIO', 'the measurement ran to its last bar', report?.measurement.page.ended, 'done');
	t.expectTrue('AUDIO', 'it counted the notes that started', (summary?.starts ?? 0) > 0);
	t.expectTrue('AUDIO', 'it has the lead of the notes', typeof summary?.leadMs.p5 === 'number');
	t.expect('AUDIO', 'the bars come from the scheduler', report?.measurement.page.barSource, 'scheduler');
	t.expect('AUDIO', 'it watched the long tasks', report?.measurement.page.sources.longTasks, true);
	t.expectTrue('AUDIO', 'the report names the Faders as in sight', report?.host?.views.includes('Faders') ?? false);
	t.expectTrue('AUDIO', 'the report has the CPU and the Chromium version', (report?.host?.cpus ?? 0) > 0 && !!report?.host?.chrome);
}

/** The report files the command wrote, in the workspace's .strdltn/ folder or beside the song. */
async function removeReports(folder: vscode.Uri): Promise<number> {
	let removed = 0;
	for (const dir of [vscode.Uri.joinPath(folder, '.strdltn'), folder]) {
		const entries = await vscode.workspace.fs.readDirectory(dir).then(
			(list) => list,
			// No .strdltn/ folder: the report went beside the song.
			() => [] as [string, vscode.FileType][],
		);
		for (const [name] of entries.filter(([name]) => /^strdltn-audio-.*\.json$/.test(name))) {
			await vscode.workspace.fs.delete(vscode.Uri.joinPath(dir, name));
			removed++;
		}
	}
	return removed;
}
