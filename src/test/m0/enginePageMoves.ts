// Part of the integration step `enginePage`: what changes the playing song without an evaluation reaches the engine
// page (src/shared/engineRelay.ts). Each gesture goes to the song's editor as the host's views send it, and the check
// reads what the page then reports: a seek moves its cycle, a clip launch lands on a bar the page chose, a slider's
// live value, the limiter and a preview reach it.
import * as vscode from 'vscode';
import type { EngineState } from '../../shared/engineControl';
import type { ToWebview } from '../../shared/protocol';
import type { Ctx } from './context';
import { placeOf } from '../../host/vscode/places';

/** The song the moves are tried on: a slider in the code, for its id, and two sections to launch. */
export const MOVES_SONG = ['$k: s("bd*4").gain(slider(0.8, 0, 1))', '$h: s("hh*8")', '$: arrange([2, s("rim")], [2, s("cp")])', ''].join('\n');

/** Upstream's transpiler names a slider by where its first argument starts. */
const SLIDER_ID = `slider_${MOVES_SONG.indexOf('slider(') + 'slider('.length}`;

type Moves = Record<string, { result?: unknown } | number | undefined>;

export async function runPageMoves(t: Ctx, song: vscode.Uri, results: Record<string, unknown>): Promise<void> {
	const { api, until } = t;
	const state = async () => (await api.engineState()) as EngineState | undefined;
	const moves = async () => ((await state())?.moves ?? {}) as Moves;
	const send = (message: ToWebview) => api.engineSongMessage(song.toString(), message);
	const seen = (kind: string) => until(async () => (await moves())[kind] !== undefined, 5000);

	send({ type: 'seek', cycle: 40 });
	results.seekMoved = await until(async () => {
		const cycle = (await state())?.cycle ?? 0;
		return cycle >= 40 && cycle < 44;
	}, 5000);
	send({ type: 'launchClip', chain: 'k', span: { start: 0, length: 1 } });
	results.clipLanded = await until(async () => typeof (await moves()).launchClip === 'object' && typeof ((await moves()).launchClip as { result?: unknown }).result === 'number', 5000);
	results.clipReported = await seen('clipLaunches');
	await api.editorMessage(placeOf(song), { type: 'sliderLive', from: 0, value: 0.3, id: SLIDER_ID });
	results.sliderMoved = await until(async () => ((await moves()).slider as { result?: unknown } | undefined)?.result === true, 5000);
	send({ type: 'limiter', on: true });
	results.limiterReached = await seen('limiter');
	send({ type: 'preview', name: 'bd', index: 0, level: 1 });
	results.previewReached = await seen('preview');
	send({ type: 'launch', section: 1 });
	results.launchReached = await seen('launch');
	const jump = async () => (await moves()).jump as { state?: string } | undefined;
	results.launchLanded = await until(async () => (await jump())?.state === 'landed', 8000);
	send({ type: 'limiter', on: false });
	results.moves = await moves();
}

/** "Visuals in editor" off reaches the song's editor at once, and on again. */
export async function runVisualsToggle(t: Ctx, song: vscode.Uri, results: Record<string, unknown>): Promise<void> {
	const visuals = vscode.workspace.getConfiguration('strdltn.visuals');
	await visuals.update('inEditor', false, vscode.ConfigurationTarget.Global);
	results.visualsOff = await t.until(() => t.has('editor', song, 'visuals=false'), 5000);
	await visuals.update('inEditor', true, vscode.ConfigurationTarget.Global);
	results.visualsOn = await t.until(() => (t.session('editor', song)?.logs ?? []).filter((line) => line.includes('visuals=true')).length > 1, 5000);
}

export function checkPageMoves(t: Ctx, r: Record<string, unknown>): void {
	t.expect('ENGINE', 'a seek moves the page', r.seekMoved, true);
	t.expect('ENGINE', 'a clip launch lands in the page on the bar it chose', r.clipLanded, true);
	t.expect('ENGINE', 'the page reports its clip launches', r.clipReported, true);
	t.expect('ENGINE', "a slider's live value reaches the page", r.sliderMoved, true);
	t.expect('ENGINE', 'the limiter reaches the page', r.limiterReached, true);
	t.expect('ENGINE', 'a preview plays in the page', r.previewReached, true);
	t.expect('ENGINE', 'a scene launch reaches the page', r.launchReached, true);
	t.expect('ENGINE', 'and lands on the section', r.launchLanded, true);
	t.expect('ENGINE', 'Visuals in editor off reaches the song at once', r.visualsOff, true);
	t.expect('ENGINE', 'Visuals in editor on again reaches the song', r.visualsOn, true);
}
