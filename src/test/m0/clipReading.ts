// Checks of the clip editors: what the clip steps recorded, and the clip editor on parts it cannot write, on the drum
// groups of demo.strudel and from the command at the cursor.
import * as vscode from 'vscode';
import { toggleStep } from '../../shared/steps';
import { type Ctx, sleep } from './context';
import { placeOf } from '../../host/vscode/places';

type Results = Record<string, unknown>;
const at = (value: unknown, key: string): unknown => (value && typeof value === 'object' ? (value as Results)[key] : undefined);

/** P2, P9 to P11, S2, S4 and S7 from what runClipEditors recorded. */
export function clipEditorChecks(t: Ctx, results: Results): void {
	const { expect, expectTrue, expectMatch } = t;
	expect('P2', 'the piano roll of $lead opens with its four notes', [at(results.lead, 'visible'), at(results.lead, 'notes')], [true, 4]);
	expectTrue('P2', 'it shows the notes the engine plays', ((at(results.lead, 'played') as number) ?? 0) > 0);
	expectMatch('P3', 'an edit through the roll rewrites the note string', results.leadLine, /note\("c3@2 e3@2 g3@2 b3 d4"\)/);
	expect('P3', 'the song plays the change without an error', at(results.leadHealthy, 'error'), undefined);
	expectMatch('S7', 'scale lock with the song scale writes .scale(SCALE)', results.scaleLine, /\.scale\(SCALE\)/);
	expectMatch('S2', 'the locked part is written as degrees', results.scaleLine, /\$lead: n\("/);
	expectMatch('S4', 'Scale off brings the note names back', results.unscaleLine, /\$lead: note\("c3@2 e3@2 g3@2 b3 d4"\)/);
	expect('P9', 'the step sequencer of $drums has rows bd and sd, 16 steps', [at(results.drums, 'rows'), at(results.drums, 'steps')], [['bd', 'sd'], 16]);
	expectTrue('P10', 'a step click rewrites the string', typeof results.drumsToggled === 'string' && results.drumsToggled !== '$drums: s("bd*4, ~ sd ~ sd")');
	expectMatch('P11', 'the Euclid ring writes bd(3,8,2)', results.drumsEuclid, /bd\(3,8,2\)/);
	expect('P11', 'the song plays the Euclid row without an error', at(results.drumsHealthy, 'error'), undefined);
}

/** C1, C3, C8 and C9 from what runPartClips recorded. */
export function partClipChecks(t: Ctx, results: Results): void {
	const { expectTrue, expect } = t;
	const lines = (key: string) => ((results[key] as string[] | undefined) ?? []).join('\n');
	const bass = 'const bass = note("c2 eb2 g2 bb2").s("sawtooth").lpf(800).gain(.5)';
	expect('C1', 'Delete on a plain part moves it into a const and puts an arrange in its place', lines('converted'), `${bass}\n$bass: arrange([4, bass], [4, silence])`);
	expectTrue('C1', 'the part is not turned into an object of clips', !/const BASS/.test(lines('converted') + lines('moved') + lines('added')));
	expect('C3', "a drag rewrites only the arrange's entries, in whole bars", lines('moved'), `${bass}\n$bass: arrange([2, silence], [4, bass], [2, silence])`);
	expectTrue('C10', 'a new clip on a plain part is refused: the lines stay', lines('added') === lines('moved'));
	expect('C8', 'the Session shows', at(results.session, 'mode'), 'session');
	expect('C9', 'a clip cell launches the clip', results.launched, true);
	expect('C9', 'the song plays the launch without an error', at(results.afterLaunch, 'error'), undefined);
}

/** P8: a part built by code is read-only and says why; after a play it shows the notes the engine plays. */
async function builtByCode(t: Ctx, out: Results): Promise<void> {
	const { api, folder, until, openSong, closeTabs, expect, expectTrue } = t;
	const file = vscode.Uri.joinPath(folder, 'zz-generated.strudel');
	try {
		await openSong(file, 'setcps(0.5)\n$gen: note(irand(12).add(48).segment(4)).s("sawtooth").gain(.3)\n', false);
		await api.clipOpen(placeOf(file), '$gen');
		const model = () => api.clips().find((c) => c.label === '$gen')?.model;
		out.stopped = { editable: model()?.editable, reason: model()?.reason };
		expect('P8', 'a part built by code opens read-only', model()?.editable, false);
		// The page adds "Play the song to see its notes." under the reason while nothing has played (src/clip/editor.ts).
		expectTrue('P8', 'stopped: a reason and no notes played yet', !!model()?.reason && !(model()?.played?.length ?? 0));
		await vscode.commands.executeCommand('strdltn.play');
		const played = await until(() => (model()?.played?.length ?? 0) > 0, 10000);
		out.playing = { played: model()?.played?.length, editable: model()?.editable };
		expectTrue('P8', 'after a play it shows the notes the engine plays', played);
		expect('P8', 'it stays read-only', model()?.editable, false);
	} finally {
		api.clipCloseAll();
		await vscode.commands.executeCommand('strdltn.stop');
		await closeTabs(file);
		await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
	}
}

/** P14 and P22: the step sequencer of $kick in demo.strudel, stopped, and a step on the snare's group. */
async function demoGroups(t: Ctx, out: Results): Promise<void> {
	const { api, demo, text, restore, until, openSong, shot, expect } = t;
	const original = await text(demo);
	try {
		await openSong(demo, undefined, false);
		await vscode.commands.executeCommand('strdltn.stop');
		await api.clipOpen(placeOf(demo), '$kick');
		const model = () => api.clips().find((c) => c.label === '$kick')?.model;
		await until(() => (model()?.groups?.length ?? 0) > 0, 8000);
		const groups = model()?.groups ?? [];
		out.groups = groups.map((g) => `${g.label}:${g.clip ?? ''}${g.selected ? '*' : ''}`);
		expect('P14', 'a group per drum part of the demo', groups.map((g) => g.label), ['$kick', '$snare', '$hh', '$oh']);
		expect('P14', '$kick is the selected group', groups.find((g) => g.selected)?.label, '$kick');
		await shot('clip-demo-groups');
		const snare = groups.find((g) => g.label === '$snare');
		if (!snare?.drums) throw new Error('the snare group has no rows');
		await api.clipMessage('$kick', { type: 'drums', drums: toggleStep(snare.drums, 0, 0), part: { label: '$snare', clip: snare.clip } });
		await until(() => api.rack().part === 'snare', 5000);
		out.rackPart = api.rack().part;
		expect('P22', 'a step on the snare group makes snare the Rack part', api.rack().part, 'snare');
	} finally {
		api.clipCloseAll();
		await restore(demo, original);
	}
}

/** P20: the pad of example 07 (a chord) stopped, then playing. */
async function chordPad(t: Ctx, out: Results): Promise<void> {
	const { api, folder, until, openSong, closeTabs, expect, expectTrue } = t;
	const file = vscode.Uri.joinPath(folder, 'examples', '07-vibefm1-obervave.strudel');
	try {
		await openSong(file, undefined, false);
		await api.clipOpen(placeOf(file), '$pad');
		const model = () => api.clips().find((c) => c.label === '$pad')?.model;
		out.padStopped = { editable: model()?.editable, reason: model()?.reason };
		expectTrue('P20', 'stopped: read-only with a reason and no notes played yet', model()?.editable === false && !!model()?.reason && !(model()?.played?.length ?? 0));
		expect('P20', 'stopped: no line about .voicing() .slow()', /voicing|\.slow/.test(String(model()?.reason ?? '')), false);
		await vscode.commands.executeCommand('strdltn.play');
		expectTrue('P20', 'playing: the chord notes show', await until(() => (model()?.played?.length ?? 0) > 0, 15000));
		out.padPlayed = model()?.played?.length;
	} finally {
		api.clipCloseAll();
		await vscode.commands.executeCommand('strdltn.stop');
		await closeTabs(file);
	}
}

/** P13: "Edit notes of the part at the cursor" opens that part's editor over the song. */
async function atCursor(t: Ctx, out: Results): Promise<void> {
	const { api, folder, openSong, closeTabs, until, expect } = t;
	const file = vscode.Uri.joinPath(folder, 'zz-clip-cursor.strudel');
	try {
		await openSong(file, '$lead: note("c3 e3 g3 b3").s("sawtooth")\n$drums: s("bd*4, ~ sd ~ sd")\n', false);
		await api.revealText('bd*4');
		// The page moves its cursor and tells the host on its next frames; the command reads the host's copy.
		await sleep(400);
		await vscode.commands.executeCommand('strdltn.clip.open');
		const opened = await until(() => api.clips().some((c) => c.label === '$drums' && c.visible), 8000);
		out.cursor = api.clips().map((c) => `${c.label}${c.visible ? ' visible' : ''}`);
		expect('P13', 'the command opens the editor of the part at the cursor', opened, true);
	} finally {
		api.clipCloseAll();
		await closeTabs(file);
		await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
	}
}

/** P8, P13, P14, P20 and P22; leaves the demo playing. */
export async function runClipReading(t: Ctx): Promise<void> {
	const out: Results = {};
	t.steps.clipReading = out;
	for (const [name, part] of [['builtByCode', builtByCode], ['demoGroups', demoGroups], ['chordPad', chordPad], ['atCursor', atCursor]] as const) {
		// Each part on its own, so one that throws does not hide the others; the error is in the result.
		await part(t, out).catch((error: unknown) => {
			out[`${name}Error`] = String(error);
		});
	}
	await t.backToDemo();
}
