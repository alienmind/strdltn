// Steps of the integration test: the global launch quantization (src/shared/quantize.ts). The Quantization menu writes
// `// @quantize`, a scene launch lands on the boundary of 2 Bars and of 1/4, an edit of the playing song waits for
// the next bar at 1 Bar and plays at once with None, and a Mute from a view plays at once at 1 Bar, as Live's does.
import * as vscode from 'vscode';
import type { Quantize } from '../../shared/quantize';
import type { Ctx } from './context';

/** 120 BPM: a bar is two seconds, long enough to see an edit wait for it. */
const SONG = ['// quantize test, written by the integration test and deleted after it', 'setcpm(120/4)', 'const A = s("bd*4")', 'const B = s("hh*8").gain(.4)', '$: arrange([4, A], [4, B])', ''].join('\n');

type Results = Record<string, unknown>;

/** Q1 to Q5; leaves the demo playing. */
export async function runQuantize(t: Ctx): Promise<void> {
	const results: Results = {};
	t.steps.quantize = results;
	const file = vscode.Uri.joinPath(t.folder, 'zz-quantize.strudel');
	try {
		await vscode.commands.executeCommand('strdltn.stop');
		await t.openSong(file, SONG, true);
		await t.until(() => t.api.mixer().song?.endsWith('zz-quantize.strudel') === true && t.api.controls()?.clock !== undefined, 10000);
		results.menu = await pick(t, file, '2bars');
		t.expect('Q1', 'the Quantization menu writes // @quantize after the leading comments', results.menu, '// @quantize 2bars');
		t.expect('Q1', 'Music Controls show the value of the song', t.api.controls()?.quantize, '2bars');
		await t.api.arrangementShow('session');
		results.twoBars = await launch(t, 1);
		quantizeChecks(t, results.twoBars as Results, 2, 'Q2', '2 Bars');
		await t.shot('quantize-session');
		await pick(t, file, '1/4');
		results.quarter = await launch(t, 0);
		quantizeChecks(t, results.quarter as Results, 0.25, 'Q3', '1/4');
		await pick(t, file, '1bar');
		results.edit1bar = await edit(t, file, 'hh*8', 'hh*16');
		const waited = results.edit1bar as Results;
		t.expect('Q4', 'with 1 Bar an edit waits for the next bar line', waited.onBar, true);
		t.expect('Q4', 'and lands on it', waited.landed, true);
		results.mute1bar = await mute(t, file);
		t.expect('Q5', 'with 1 Bar a Mute from the Faders view is written', (results.mute1bar as Results).written, true);
		t.expect('Q5', 'and plays at once, nothing waits', (results.mute1bar as Results).lands, undefined);
		await pick(t, file, 'none');
		results.editNone = await edit(t, file, 'hh*16', 'hh*8');
		t.expect('Q4', 'with None an edit plays at once, nothing waits', (results.editNone as Results).lands, undefined);
	} catch (error) {
		results.error = String(error);
	} finally {
		await vscode.commands.executeCommand('strdltn.stop');
		await t.closeTabs(file);
		await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
		await t.backToDemo();
		await vscode.commands.executeCommand('strdltn.view.strudel');
		t.save();
	}
}

/** A pick of the menu, as its page sends it; the header line the song has after it. */
async function pick(t: Ctx, file: vscode.Uri, value: Quantize): Promise<string | undefined> {
	await t.api.browserMessage({ type: 'quantize', value });
	const line = async () => (await t.textLf(file)).split('\n').find((l) => l.startsWith('// @quantize'));
	await t.until(async () => (await line()) === `// @quantize ${value}` && t.api.controls()?.quantize === value, 5000);
	return line();
}

/** A scene launch: the cycle it waits for, and where the clock was. */
async function launch(t: Ctx, section: number): Promise<Results> {
	const { api, until } = t;
	const known = api.arrangement().jumps.length;
	const clock = api.controls()?.clock;
	const before = clock ? clock.cycle + ((Date.now() - clock.at) / 1000) * clock.cps : undefined;
	api.arrangementMessage({ type: 'launch', section });
	const queued = await until(() => api.arrangement().jumps.slice(known).some((j) => j.state === 'queued' && j.section === section), 5000);
	const jump = api.arrangement().jumps.slice(known).find((j) => j.state === 'queued' && j.section === section);
	const landsShown = api.controls()?.clock?.lands;
	const landed = await until(() => api.arrangement().jumps.slice(known).some((j) => j.state === 'landed' && j.section === section), 10000);
	return { before, queued, at: jump?.at, landsShown, landed };
}

/** Q2, Q3: the launch landed on the grid of `step` bars, on the first point of it after the clock. */
function quantizeChecks(t: Ctx, launched: Results, step: number, id: string, name: string): void {
	const at = launched.at as number | undefined;
	const before = launched.before as number | undefined;
	t.expect(id, `at ${name} a scene launch is queued, then lands`, [launched.queued, launched.landed], [true, true]);
	t.expectTrue(id, `it waits for a ${name} boundary`, at !== undefined && Math.abs(at / step - Math.round(at / step)) < 1e-6);
	// The scheduler queries 0.1 s and a tick ahead of what is heard: at most one step more than the next point.
	t.expectTrue(id, 'the first one after the clock', at !== undefined && before !== undefined && at > before && at - before <= 2 * step + 0.1);
}

/** An edit of the playing song, played: when the new code lands, and whether it did. */
async function edit(t: Ctx, file: vscode.Uri, from: string, to: string): Promise<Results> {
	const { api, until } = t;
	const document = await vscode.workspace.openTextDocument(file);
	const text = document.getText();
	const offset = text.indexOf(from);
	const change = new vscode.WorkspaceEdit();
	change.replace(file, new vscode.Range(document.positionAt(offset), document.positionAt(offset + from.length)), to);
	await vscode.workspace.applyEdit(change);
	const sent = Date.now();
	await vscode.commands.executeCommand('strdltn.play');
	// The clock goes out after the evaluation; with None nothing waits, so this wait runs out: a check that nothing happens.
	await until(() => (api.controls()?.clock?.at ?? 0) > sent && api.controls()?.clock?.lands !== undefined, 3000);
	const clock = api.controls()?.clock;
	const lands = clock?.lands;
	const cycle = clock?.cycle;
	const onBar = lands !== undefined && cycle !== undefined && Number.isInteger(lands) && lands > cycle && lands - cycle <= 1.5;
	if (lands !== undefined) await t.shot('quantize-edit-waits');
	const landed = lands === undefined ? undefined : await until(() => api.controls()?.clock?.lands === undefined && (api.controls()?.clock?.cycle ?? 0) >= lands, 8000);
	return { cycle, lands, onBar, landed };
}

/** Q5: a Mute from the Faders view at 1 Bar, and its undo: written, and nothing waits after it. */
async function mute(t: Ctx, file: vscode.Uri): Promise<Results> {
	const { api, until } = t;
	const muted = async () => (await t.textLf(file)).includes('_$');
	const sent = Date.now();
	await api.mixerToggle(0, 'mute');
	const written = await until(muted, 5000);
	// The clock goes out after the evaluation; at once means it carries no cycle to wait for, so this wait runs out.
	await until(() => (api.controls()?.clock?.at ?? 0) > sent && api.controls()?.clock?.lands !== undefined, 3000);
	const lands = api.controls()?.clock?.lands;
	await api.mixerToggle(0, 'mute');
	await until(async () => !(await muted()), 5000);
	return { written, lands };
}
