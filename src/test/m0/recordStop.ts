// Checks of render to .mid and of recording into a clip, and Stop during a recording (R10).
import type * as vscode from 'vscode';
import { type Ctx, sleep } from './context';
import { placeOf } from '../../host/vscode/places';

type Results = Record<string, unknown>;
type Clip = ReturnType<Ctx['api']['clips']>[number];

/** R1, R4 and R6 to R9 from what runMidiClips recorded. */
export function midiClipChecks(t: Ctx, results: Results): void {
	const { expect, expectTrue, expectMatch } = t;
	const tracks = (key: string) => ((results[key] as { tracks?: { name?: string; noteOns?: number }[] } | undefined)?.tracks ?? []).map((tr) => `${tr.name ?? ''}:${tr.noteOns ?? 0}`);
	expect('R1', 'the song renders to a .mid with a tempo track, lead (16 notes) and drums (24 hits)', tracks('songFile').slice(1), ['lead:16', 'drums:24']);
	expect('R1', 'three tracks', tracks('songFile').length, 3);
	expect('R4', 'Render part .mid holds one track besides the tempo: lead, 8 notes', tracks('partFile').slice(1), ['lead:8']);
	const lead = results.lead as Results | undefined;
	const drums = results.drums as Results | undefined;
	expectTrue('R6', 'Rec arms the clip, then records', lead?.armed !== undefined && lead?.recording === true);
	expectMatch('R7', 'the notes played replace the string at the end of the bar', lead?.line, /note\("d4 f4 a4 c5"\)/);
	expect('R7', 'the recording ends by itself', lead?.ended, true);
	expect('R8', 'overdub on drums ends and writes', [drums?.recording, drums?.ended], [true, true]);
	expectMatch('R8', 'the old hits stay and the new ones are added', drums?.line, /bd/);
	// The take is cleared from the view once it is written, so the count is read from its result.
	expectTrue('R9', 'the drum recording heard the hits', Number(/(\d+) hits? written/.exec(String(drums?.result ?? ''))?.[1] ?? 0) >= 2);
}

/** R10: Stop during the count-in writes nothing; Stop during the recording writes what was played and stops the song. */
export async function stopDuringRecord(t: Ctx, file: vscode.Uri, clip: (label: string) => Clip | undefined): Promise<Results> {
	const { api, until, session, lineOf, expect } = t;
	const out: Results = {};
	await api.browserMessage({ type: 'overdub', on: false });
	// The editor of $lead may have been closed by an earlier step: a take needs its editor open.
	await api.clipOpen(placeOf(file), '$lead');
	await until(() => clip('$lead')?.visible === true, 5000);
	const before = await lineOf(file, '$lead');
	await api.clipMessage('$lead', { type: 'record', on: true, snap: 4 });
	await until(() => clip('$lead')?.record.phase === 'countIn', 15000);
	out.countIn = clip('$lead')?.record.phase;
	await api.browserMessage({ type: 'transport', action: 'stop' });
	await until(() => clip('$lead')?.record.phase === 'off', 5000);
	await until(() => api.controls()?.armed === undefined, 3000);
	// Nothing to wait for: the check is that no write comes.
	await sleep(300);
	out.afterCountInStop = { line: await lineOf(file, '$lead'), result: clip('$lead')?.record.result, armed: api.controls()?.armed };
	expect('R10', 'Stop during the count-in writes nothing', await lineOf(file, '$lead'), before);
	expect('R10', 'the clip is no longer armed in Music Controls', api.controls()?.armed, undefined);
	await api.clipMessage('$lead', { type: 'record', on: true, snap: 4 });
	await until(() => clip('$lead')?.record.phase === 'recording', 15000);
	// Timing of the take, as a player would: a moment into the recording, the key held 120 ms, Stop a moment after.
	await sleep(100);
	api.midiInject('strdltn test', [0x90, 67, 100]);
	await sleep(120);
	api.midiInject('strdltn test', [0x80, 67, 0]);
	await sleep(300);
	await api.browserMessage({ type: 'transport', action: 'stop' });
	await until(() => clip('$lead')?.record.phase === 'off', 5000);
	await until(async () => /g4/.test((await lineOf(file, '$lead')) ?? '') && api.controls()?.armed === undefined, 4000);
	const stopped = await until(() => session('editor', file)?.started === false, 3000);
	// A check that nothing happens: the take written after Stop must not start the song again.
	await sleep(1500);
	const stayed = session('editor', file)?.started === false;
	out.afterRecordStop = { line: await lineOf(file, '$lead'), result: clip('$lead')?.record.result, armed: api.controls()?.armed, stopped, stayed };
	expect('R10', 'Stop during the recording writes what was played (g4)', /g4/.test((await lineOf(file, '$lead')) ?? ''), true);
	expect('R10', 'and stops the song', stopped, true);
	expect('R10', 'and the song stays stopped after the take is written', stayed, true);
	expect('R10', 'Armed goes from Music Controls', api.controls()?.armed, undefined);
	return out;
}
