// Steps of the integration test: Music Controls in the side bar.
import * as vscode from 'vscode';
import { type Ctx, EDITOR, sleep } from './context';

/** The arrangement, a seek by the Arrangement's ruler and MIDI map mode while demo.strudel plays. */
export async function runControlsWhilePlaying(t: Ctx): Promise<void> {
	const { api, steps, until, expect, expectTrue } = t;
	const controls = () => api.controls();
	await until(() => (controls()?.clock?.cycle ?? 0) > 6, 20000);
	const before = controls()?.clock?.cycle;
	// A2: a click on a bar number of the ruler sends `seek`; the song plays from there and the readout follows.
	api.arrangementMessage({ type: 'seek', cycle: 2 });
	const landed = (cycle?: number) => cycle !== undefined && cycle >= 2 && cycle < 4.5;
	await until(() => landed(controls()?.clock?.cycle), 5000);
	const after = controls()?.clock?.cycle;
	await api.browserMessage({ type: 'midiMap', on: true });
	await until(() => controls()?.midiMap === true, 3000);
	const midiMapOn = controls()?.midiMap;
	await api.browserMessage({ type: 'midiMap', on: false });
	await until(() => controls()?.midiMap === false, 3000);
	const seek = { before, after, landed: before !== undefined && landed(after) };
	steps.controlsWhilePlaying = {
		lengthCycles: controls()?.lengthCycles,
		seek,
		midiMapOn,
		midiMapOff: controls()?.midiMap,
	};
	expectTrue('A2', 'a seek to bar 3 plays from there and the clock follows', seek.landed);
	expect('F4', 'MAP on lights map mode', midiMapOn, true);
	expect('F4', 'MAP again ends map mode', controls()?.midiMap, false);
}

/** A12: the Bars field on a copy of demo.strudel, Undo, and the gray field of a song whose arrange() sets the length. */
async function lengthField(t: Ctx, results: Record<string, unknown>): Promise<void> {
	const { api, folder, demo, until, text, openSong, healthy, expect, expectTrue, expectMatch } = t;
	const copy = vscode.Uri.joinPath(folder, 'zz-length.strudel');
	await openSong(copy, await text(demo), true);
	await until(() => api.controls()?.lengthCycles !== undefined, 8000);
	const bars = () => api.controls()?.lengthCycles;
	results.start = bars();
	await api.browserMessage({ type: 'length', bars: 112 });
	await until(() => bars() === 112, 5000);
	results.at112 = { bars: bars(), healthy: healthy(copy) };
	expect('A12', 'Bars 112 makes the song 112 bars long', bars(), 112);
	await api.browserMessage({ type: 'length', bars: 96 });
	await until(() => bars() === 96, 5000);
	results.at96 = { bars: bars(), sections: api.arrangement().sections };
	expect('A12', 'Bars 96 makes the song 96 bars long', bars(), 96);
	await api.browserMessage({ type: 'transport', action: 'undo' });
	await until(() => bars() === 112, 5000);
	expect('A12', 'one Undo brings back 112', bars(), 112);
	expectTrue('A12', 'the song plays on after the length changes', healthy(copy).started && !healthy(copy).error);
	await vscode.commands.executeCommand('strdltn.stop');
	await t.closeTabs(copy);
	await vscode.workspace.fs.delete(copy).then(undefined, () => undefined);
	// A song whose sections are an arrange() of its own: Bars cannot change it. 12-video takes its sections from
	// clip selectors now, so it is not the case any more.
	const arranged = vscode.Uri.joinPath(folder, 'zz-arranged.strudel');
	await openSong(arranged, 'setcps(0.5)\n$a: arrange([8, s("bd*4")], [8, s("hh*8")])\n', false);
	await until(() => api.controls()?.lengthFixed !== undefined, 5000);
	results.arrangedFixed = api.controls()?.lengthFixed;
	expectMatch('A12', 'a song with its own arrange() has the Bars field fixed', api.controls()?.lengthFixed, /arrange/);
	await t.closeTabs(arranged);
	await vscode.workspace.fs.delete(arranged).then(undefined, () => undefined);
}

/** F7: Stop in Music Controls stops the song heard in another tab while the Faders view shows a stopped song. */
async function stopElsewhere(t: Ctx, results: Record<string, unknown>): Promise<void> {
	const { api, folder, demo, until, session, closeTabs, expect } = t;
	await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
	await vscode.commands.executeCommand('strdltn.play');
	await until(() => !!session('editor', demo)?.started, 20000);
	await api.browserMessage({ type: 'transport', action: 'stop' });
	results.stopInFront = await until(() => session('editor', demo)?.started === false, 5000);
	expect('F7', 'Stop in Music Controls stops the song in front', results.stopInFront, true);
	await vscode.commands.executeCommand('strdltn.play');
	await until(() => !!session('editor', demo)?.started, 20000);
	const quiet = vscode.Uri.joinPath(folder, 'zz-stopped.strudel');
	await vscode.workspace.fs.writeFile(quiet, new TextEncoder().encode('$hats: s("hh*8").gain(.2)\n'));
	await vscode.commands.executeCommand('vscode.openWith', quiet, EDITOR);
	await until(() => api.mixer().song?.endsWith('zz-stopped.strudel') === true, 8000);
	results.facesStopped = api.mixer().song?.split('/').pop();
	await api.browserMessage({ type: 'transport', action: 'stop' });
	results.stopElsewhere = await until(() => session('editor', demo)?.started === false, 5000);
	expect('F7', 'Stop with a stopped song in the Faders view stops the song in the other tab', results.stopElsewhere, true);
	await closeTabs(quiet);
	await vscode.workspace.fs.delete(quiet).then(undefined, () => undefined);
}

/** F5: "Remove every MIDI knob mapping" of the MAPPINGS menu takes every .knob(cc) out in one edit. */
async function mappingsClear(t: Ctx, results: Record<string, unknown>): Promise<void> {
	const { api, folder, textLf, until, openSong, closeTabs, shot, expect, expectMatch } = t;
	const file = vscode.Uri.joinPath(folder, 'zz-mappings.strudel');
	const song = 'const VOL = slider(0.5, 0, 1).knob(7)\nconst CUT = slider(800, 200, 4000).knob(74)\n$drums: s("bd*4").gain(VOL)\n$lead: note("c3 e3").s("sawtooth").lpf(CUT)\n';
	try {
		await openSong(file, song, false);
		await until(() => api.mixer().song?.endsWith('zz-mappings.strudel') === true, 8000);
		await api.browserMessage({ type: 'midiMapMenu', action: 'list' });
		// For the picture only: the popup opens in Music Controls' page, which reports nothing about it.
		await sleep(600);
		await shot('mappings-popup');
		await api.browserMessage({ type: 'midiMapMenu', action: 'clear' });
		await until(() => !/\.knob\(/.test(lfSync(t, file)), 5000);
		const after = await textLf(file);
		results.mappingsCleared = after.split('\n').slice(0, 2);
		expect('F5', 'the menu entry takes every .knob(cc) out', (after.match(/\.knob\(/g) ?? []).length, 0);
		expectMatch('F5', 'the sliders stay', after, /const VOL = slider\(0\.5, 0, 1\)\nconst CUT = slider\(800, 200, 4000\)\n/);
	} finally {
		await (await vscode.workspace.openTextDocument(file)).save();
		await closeTabs(file);
		await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
	}
}

/** The text of an open document now, for a test inside `until`. */
function lfSync(t: Ctx, uri: vscode.Uri): string {
	return t.lf(vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString())?.getText() ?? '');
}

/** A12, F7 and F5 through the messages Music Controls sends; leaves the demo playing. */
export async function runControlsEdits(t: Ctx): Promise<void> {
	const results: Record<string, unknown> = {};
	t.steps.controlsEdits = results;
	try {
		await vscode.commands.executeCommand('strdltn.stop');
		await lengthField(t, results);
		await stopElsewhere(t, results);
		await mappingsClear(t, results);
	} finally {
		await t.backToDemo();
	}
}
