// Part of the integration step `enginePage`: Record and Render while the song sounds in the engine page.
// Record makes a take of what the page plays and its WAV comes back by the page's binary route; Render plays
// the song once from its first cycle in the page with the speakers off; a recording that is on when another song takes
// the page over ends there and is written next to the song it was made of.
import * as vscode from 'vscode';
import type { EngineState } from '../../shared/engineControl';
import type { MidiRenderResult } from '../../extension/midiExport';
import { readWav } from '../../extension/render';
import { type Ctx, EDITOR } from './context';
import { sleep } from './wait';

/** Two cycles to render, at the default tempo 4 s and the tail. */
const RENDER_SONG = ['// @length 2', '$k: s("bd*4")', '$saw: note("c3 eb3").s("sawtooth").lpf(900).gain(0.3)', ''].join('\n');
/** A render's length: the song (2 cycles at 0.5 a second), the 2 s tail and the 0.25 s before the first note. */
const RENDER_SECONDS = 2 / 0.5 + 2 + 0.25;
/** The length of the takes recorded here. Nothing reports how far a recording is while it runs: the test waits. */
const TAKE_MS = 3000;

type Wav = { name: string; seconds: number; peak: number };

async function wavs(folder: vscode.Uri, stem: string): Promise<string[]> {
	const entries = await vscode.workspace.fs.readDirectory(folder);
	return entries.map(([name]) => name).filter((name) => name.startsWith(stem) && name.endsWith('.wav'));
}

/** A new WAV of `stem` in `folder` that was not in `before`, read: its seconds and loudest sample. */
async function newWav(t: Ctx, folder: vscode.Uri, stem: string, before: string[], ms: number): Promise<Wav | undefined> {
	let name: string | undefined;
	await t.until(async () => !!(name = (await wavs(folder, stem)).find((n) => !before.includes(n))), ms);
	if (!name) return undefined;
	// The WAV is written before its MP3 is encoded: one read after the MP3 is there sees the whole file.
	await t.until(async () => (await vscode.workspace.fs.readDirectory(folder)).some(([n]) => n === name?.replace(/\.wav$/, '.mp3')), 20000);
	const wav = readWav(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(folder, name)));
	const seconds = wav.samples.length / wav.channels / wav.rate;
	const peak = wav.samples.reduce((max, s) => Math.max(max, Math.abs(s)), 0) / 32767;
	return { name, seconds: Math.round(seconds * 100) / 100, peak: Math.round(peak * 1000) / 1000 };
}

async function record(t: Ctx, song: vscode.Uri, stem: string, results: Record<string, unknown>): Promise<void> {
	const folder = vscode.Uri.joinPath(song, '..');
	const before = await wavs(folder, stem);
	await vscode.commands.executeCommand('strdltn.record');
	await sleep(TAKE_MS);
	await vscode.commands.executeCommand('strdltn.record');
	results.recorded = await newWav(t, folder, `${stem}.rec-`, before, 20000);
}

async function render(t: Ctx, song: vscode.Uri, stem: string, results: Record<string, unknown>): Promise<void> {
	const folder = vscode.Uri.joinPath(song, '..');
	const before = await wavs(folder, stem);
	const evaluations = ((await t.api.engineState()) as EngineState | undefined)?.evaluations ?? 0;
	await vscode.commands.executeCommand('strdltn.render');
	results.renderPlaysInPage = await t.until(async () => (((await t.api.engineState()) as EngineState | undefined)?.evaluations ?? 0) > evaluations, 15000);
	const rendered = await newWav(t, folder, `${stem}.wav`, before, 60000);
	results.rendered = rendered;
	results.renderLength = rendered && Math.abs(rendered.seconds - RENDER_SECONDS) < 0.5;
	results.stoppedAfterRender = await t.until(() => t.session('editor', song)?.started === false, 5000);
	results.renderErrors = t.problems('editor', song).filter((line) => /render|record/.test(line));
}

/** Render to .mid needs no audio: the silent webview's own evaluation is queried, as in webview mode. */
async function renderMidi(song: vscode.Uri, results: Record<string, unknown>): Promise<void> {
	const result = await vscode.commands.executeCommand<MidiRenderResult | undefined>('strdltn.renderMidi', { uri: song.toString(), cycles: 2 });
	results.midi = result && { tracks: result.tracks, error: result.error };
}

/** Recording, then another song plays: the take ends and lands next to the song it was made of. */
async function switchWhileRecording(t: Ctx, song: vscode.Uri, stem: string, results: Record<string, unknown>): Promise<void> {
	const folder = vscode.Uri.joinPath(song, '..');
	const before = await wavs(folder, stem);
	await vscode.commands.executeCommand('strdltn.play');
	await t.until(async () => ((await t.api.engineState()) as EngineState | undefined)?.started === true, 15000);
	await vscode.commands.executeCommand('strdltn.record');
	await sleep(TAKE_MS);
	const first = vscode.Uri.joinPath(t.folder, 'examples', '12-video.strudel');
	await vscode.commands.executeCommand('vscode.openWith', first, EDITOR);
	await vscode.commands.executeCommand('strdltn.play');
	results.recordedOnSwitch = await newWav(t, folder, `${stem}.rec-`, before, 30000);
	await vscode.commands.executeCommand('strdltn.stop');
	await vscode.commands.executeCommand('vscode.openWith', song, EDITOR);
}

/** A render, then another song plays: the render ends without a file, and only the other song plays on. */
async function switchWhileRendering(t: Ctx, song: vscode.Uri, stem: string, results: Record<string, unknown>): Promise<void> {
	const folder = vscode.Uri.joinPath(song, '..');
	const before = await wavs(folder, stem);
	const evaluations = ((await t.api.engineState()) as EngineState | undefined)?.evaluations ?? 0;
	await vscode.commands.executeCommand('strdltn.render');
	await t.until(async () => (((await t.api.engineState()) as EngineState | undefined)?.evaluations ?? 0) > evaluations, 15000);
	const first = vscode.Uri.joinPath(t.folder, 'examples', '12-video.strudel');
	await vscode.commands.executeCommand('vscode.openWith', first, EDITOR);
	await vscode.commands.executeCommand('strdltn.play');
	results.renderCutStops = await t.until(() => t.session('editor', song)?.started === false && t.session('editor', first)?.started === true, 10000);
	// A check that no file comes: a render that went on would have written it by its own length.
	await sleep(RENDER_SECONDS * 1000 + 1500);
	results.renderCutFiles = (await wavs(folder, stem)).length - before.length;
	results.renderCutPlaysOn = t.session('editor', first)?.started === true;
	await vscode.commands.executeCommand('strdltn.stop');
	await vscode.commands.executeCommand('vscode.openWith', song, EDITOR);
}

export async function runPageTakes(t: Ctx, song: vscode.Uri, replace: (text: string) => Promise<void>, results: Record<string, unknown>): Promise<void> {
	const folder = vscode.Uri.joinPath(song, '..');
	const stem = (song.path.split('/').pop() ?? '').replace(/\.strudel$/, '');
	const made = async () => (await vscode.workspace.fs.readDirectory(folder)).map(([name]) => name).filter((name) => name.startsWith(`${stem}.`) && /\.(wav|mp3|mid)$/.test(name));
	const existing = await made();
	try {
		await replace(RENDER_SONG);
		await record(t, song, stem, results);
		await render(t, song, stem, results);
		await renderMidi(song, results);
		await switchWhileRecording(t, song, stem, results);
		await switchWhileRendering(t, song, stem, results);
	} finally {
		for (const name of await made()) if (!existing.includes(name)) await vscode.workspace.fs.delete(vscode.Uri.joinPath(folder, name)).then(undefined, () => undefined);
	}
}

export function checkPageTakes(t: Ctx, r: Record<string, unknown>): void {
	const recorded = r.recorded as Wav | undefined;
	t.expectTrue('ENGINE', 'Record in browser mode writes a take of about its length', !!recorded && recorded.seconds > TAKE_MS / 1000 - 1.5 && recorded.seconds < TAKE_MS / 1000 + 3);
	t.expect('ENGINE', 'Render plays the song in the page', r.renderPlaysInPage, true);
	t.expect('ENGINE', 'Render in browser mode writes the song, its tail and the pre-roll', r.renderLength, true);
	t.expect('ENGINE', 'the song stops after a render', r.stoppedAfterRender, true);
	const midi = r.midi as { tracks?: unknown[]; error?: string } | undefined;
	t.expectTrue('ENGINE', 'Render .mid works in browser mode', !midi?.error && (midi?.tracks?.length ?? 0) > 0);
	t.expect('ENGINE', 'a render ends without a file when another song plays, and that song plays on', [r.renderCutStops, r.renderCutFiles, r.renderCutPlaysOn].join(), 'true,0,true');
	t.expectTrue('ENGINE', 'a recording ends when another song takes the page over, next to its own song', !!r.recordedOnSwitch);
}
