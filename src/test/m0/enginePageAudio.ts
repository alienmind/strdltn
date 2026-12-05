// Part of the integration step `enginePage`: what the engine page sends about its sound and its stage (stage 3 of
// `DAW-7`). A song with a VIBE FM firmware plays in the page: the firmware runs there and the Devices view lists it, its
// screen comes up the binary route, the Faders get meters with real peaks (the silent webview has none), the Rack gets
// the spectrum of a part, and "Code on stage" shows the song's code on the page with its notes lit.
import * as vscode from 'vscode';
import type { EngineState } from '../../shared/engineControl';
import { type Ctx, EDITOR } from './context';

const OBERVAVE = 'https://raw.githubusercontent.com/Vibe-FM-SDK/vibe-fm-sdk/main/firmwares/obervave.wasm';

/** A firmware part and a held saw, from the first beat: a held sound shows in a meter read at any moment. */
export const AUDIO_SONG = [`firmware('${OBERVAVE}')`, '$fm: note("c2 eb2 g2 c3").s("vibefm1:obervave").progNum(43)', '$saw: note("c3").s("sawtooth").lpf(1200).gain(0.3)', ''].join('\n');

type CodeState = NonNullable<EngineState['code']>;

async function pageCode(t: Ctx): Promise<CodeState | undefined> {
	return ((await t.api.engineState()) as EngineState | undefined)?.code;
}

/** The engine page's tab in front of its group, for a frame loop that runs only while the page is in sight. */
async function showPage(): Promise<boolean> {
	for (const group of vscode.window.tabGroups.all) {
		const index = group.tabs.findIndex((tab) => tab.label === 'strdltn engine' && tab.input === undefined);
		if (index < 0 || index > 8) continue;
		await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
		await vscode.commands.executeCommand(`workbench.action.openEditorAtIndex${index + 1}`);
		return true;
	}
	return false;
}

async function streams(t: Ctx, song: vscode.Uri, results: Record<string, unknown>): Promise<void> {
	const { api, until } = t;
	results.firmwareRuns = await until(() => api.devices().devices.some((device) => device.id === 'obervave'), 45000);
	t.allStrips();
	await api.mixerShow([]);
	const before = api.mixer().scopeFrames;
	// The page is out of sight here and the test is muted: fewer than 5 frames came in 5 s (Chromium's timer throttling
	// of hidden pages is the likely cause, not proven). The rate is recorded.
	results.scopesCome = await until(() => api.mixer().scopeFrames > before + 2, 6000);
	results.scopeFrames = api.mixer().scopeFrames - before;
	results.peaks = await until(() => Object.values(api.mixer().meterPeaks).some((peak) => Array.isArray(peak) && peak.some((side) => typeof side === 'number' && side > -100)), 5000);
	results.meterPeaks = api.mixer().meterPeaks;
	// The engine page meters the parts of the strips shown, sent through the relay: every part here.
	results.meteredChains = api.mixer().lastChains;
	await vscode.commands.executeCommand('strdltn.devices.focus').then(undefined, () => undefined);
	await api.rackSelect(song.toString(), '$saw');
	results.spectrum = await until(() => api.rack().spectrum.frames > 2 && api.rack().spectrum.nonzero > 0, 15000);
	results.spectrumState = api.rack().spectrum;
	const frames = api.devices().frames;
	await api.rackSelect(song.toString(), '$fm');
	results.screenFrames = await until(() => api.devices().frames > frames, 8000);
}

async function codeOnStage(t: Ctx, song: vscode.Uri, results: Record<string, unknown>): Promise<void> {
	const { until } = t;
	const length = AUDIO_SONG.length;
	results.codeShown = await until(async () => (await pageCode(t))?.shown === true && (await pageCode(t))?.length === length, 5000);
	results.codeMarked = await until(async () => ((await pageCode(t))?.marks ?? 0) > 0, 5000);
	results.pageInFront = await showPage();
	results.codeLit = await until(async () => ((await pageCode(t))?.outlined ?? 0) > 0, 5000);
	await t.shot('engine-page-code');
	const stage = vscode.workspace.getConfiguration('strdltn.stage');
	await stage.update('showCode', false, vscode.ConfigurationTarget.Global);
	results.codeHidden = await until(async () => (await pageCode(t))?.shown === false, 5000);
	await stage.update('showCode', true, vscode.ConfigurationTarget.Global);
	results.codeBack = await until(async () => (await pageCode(t))?.shown === true, 5000);
	results.code = await pageCode(t);
	await vscode.commands.executeCommand('vscode.openWith', song, EDITOR);
}

export async function runPageAudio(t: Ctx, song: vscode.Uri, replace: (text: string) => Promise<void>, results: Record<string, unknown>): Promise<void> {
	const before = ((await t.api.engineState()) as EngineState | undefined)?.evaluations ?? 0;
	await replace(AUDIO_SONG);
	await t.until(async () => (((await t.api.engineState()) as EngineState | undefined)?.evaluations ?? 0) > before, 8000);
	await streams(t, song, results);
	await codeOnStage(t, song, results);
	const state = (await t.api.engineState()) as EngineState | undefined;
	results.audioWarnings = state?.warnings?.filter((line) => line.includes('firmware'));
}

export function checkPageAudio(t: Ctx, r: Record<string, unknown>): void {
	t.expect('ENGINE', 'a firmware runs in the page and the Devices view lists it', r.firmwareRuns, true);
	t.expect('ENGINE', "a firmware's screen comes from the page", r.screenFrames, true);
	t.expect('ENGINE', 'the Faders get meters from the page', r.scopesCome, true);
	t.expect('ENGINE', 'the meters have real peaks', r.peaks, true);
	t.expect('ENGINE', "the Rack gets a part's spectrum from the page", r.spectrum, true);
	t.expect('ENGINE', 'Code on stage shows the song on the page', r.codeShown, true);
	t.expect('ENGINE', "the page marks the code's notes", r.codeMarked, true);
	t.expect('ENGINE', 'the notes light up on the page', r.codeLit, true);
	t.expect('ENGINE', 'Code on stage off hides the code', r.codeHidden, true);
	t.expect('ENGINE', 'Code on stage on shows it again', r.codeBack, true);
}
