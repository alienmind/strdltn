// Step of the integration test for the Rack's cards of 0.8: a part for every family of pattern functions and every
// sound device. The song plays silent, the page has to report the notes of each picture, and each part is
// photographed (`devices-<part>.png`): what a card looks like is for a person to judge.
import * as vscode from 'vscode';
import type { Ctx } from './context';
import { gesture, look, lookUntil } from './gesture';

type Results = Record<string, unknown>;

/** The parts: each line plays on strudel.cc, and names the pictures of notes its Rack has to draw. */
const PARTS: readonly (readonly [name: string, code: string, pictures: number])[] = [
	['move', 'note("c3 e3 g3 b3").s("triangle").rev().iter(4).press()', 3],
	['cyc', 'note("c3 e3 g3 b3").s("triangle").when("<0 1>", rev).chunk(4, fast(2)).someCycles(rev)', 3],
	['stereo', 's("hh*4 cp").jux(rev)', 1],
	['copies', 'note("c3 e3").s("triangle").superimpose(x => x.add(note(12))).echo(3, 1/8, .5).ply(2)', 3],
	['chance', 's("hh*8").sometimesBy(.4, x => x.speed(2)).degrade()', 2],
	['ring', 's("bd").euclid(3, 8).euclidRot(5, 8, 2)', 2],
	['numbers', 'n("0 2 4 7").add(n("<0 3>")).segment(8).scale("C:minor").s("triangle")', 2],
	['cut', 's("sos-vocals:1").loopAt(2).chop(8)', 2],
	['harmony', 'note("c3 eb3 g3").transpose("<0 5>").s("triangle")', 1],
	['picked', '"<0 1 2>".pick([note("c3 e3"), note("g3*4"), note("b3 d4 f4")]).s("triangle")', 0],
	['synth', 'note("c2 g2").s("pulse").pw(.3).pwrate(2).pwsweep(.4).vib(5).vibmod(.4).noise(.2)', 0],
	['partial', 'note("c2").s("user").partials([1, 0, .5, 0, .3, 0, .2]).vowel("a e i o")', 0],
	['wavet', 'note("c2").s("wt_digital").wt(.3).wtenv(.5).wtattack(.2).warp(.4).warpmode("fold")', 0],
	['mods', 'note("c2*4").s("sawtooth").lpf(600).lfo({ c: "lpf", rate: 2, dep: .8 }).env({ c: "gain", a: .01, d: .2, dep: .5 })', 0],
	['filt', 'note("c2*4").s("sawtooth").lpf(600).lpq(8).lprate(2).lpdepth(.5).ftype("ladder").drive(.4)', 0],
	['tone', 's("bd sd").distort("2:.4:fold").tremolosync(4).tremolodepth(.6).phaser(2).phaserdepth(.7)', 0],
	['trans', 's("bd sd").transient("<.8 -.5>").stretch(.5)', 0],
	['ops', 'note("c2").s("sine").fmi(2).fmh(1.5).fmi2(4).fmh2(3).fmi31(1).fmh3(7).fmi22(.5)', 0],
	['zap', 'note("c4").s("z_sine").slide(-.6).pitchJump(300).pitchJumpTime(.2).ad(".01:.2")', 0],
	['gate', 's("hh*8").mask("<1 [1 0]>")', 1],
	['again', 's("<[bd hh sd hh] [bd cp sd cp]>").restart("<1 1 [1 1]>")', 1],
	['rhythm', 'note("c3").struct("t ~ t t")', 1],
	['fade', 'xfade(s("bd*4"), "<0 .25 .5 .75 1>", s("hh*8"))', 1],
	['wide', 'note("c3").s("supersaw").unison(5).detune(.3).spread(.8).attack(.1).decay(.2).sustain(.5).release(.4)', 0],
	['sides', 'note("c3").s("sawtooth").pan(sine.slow(2)).lpf(sine.range(300, 3000).slow(4))', 0],
	['routes', 's("bd*4").bus(2).dry(.5).channels("1:2")', 0],
	['old', 's("bd*4").squiz(2).leslie(1)', 0],
];

const MAP = '$map: note("c2").s("sawtooth").lpf(600).lpq(4).pan(.5).gain(0).lfo({ c: "lpf", rate: 2 })';
const SONG = ['setcps(0.5)', ...PARTS.map(([name, code]) => `$${name}: ${code}.gain(0)`), MAP, ''].join('\n');

/** RACKE1: every part's Rack draws its cards, and the notes of each picture came from the engine. */
async function cards(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { api, rackShow, shot, until, expectTrue } = t;
	for (const [name, , pictures] of PARTS) {
		const shown = await rackShow(file, `$${name}`);
		const drawn = () => Object.values(api.rackPage()?.lens ?? {}).filter((notes) => notes > 0).length;
		const all = await until(() => drawn() >= pictures, 6000);
		out[name] = { cards: api.rackPage()?.cards.map((card) => card.id), lens: api.rackPage()?.lens };
		expectTrue('RACKE1', `$${name} draws its cards and its ${pictures} pictures of notes`, shown && all);
		await shot(`devices-${name}`);
	}
}

/** RACKE2: a choice cell opens its menu, and the pick is written as the call's text. */
async function choice(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { lineOf, changes, rackShow, expectTrue } = t;
	await rackShow(file, '$wavet');
	const cells = await look(t, '.rack-knob.choice');
	out.choiceCells = cells.read?.elements.map((e) => e.text);
	await gesture(t, '.rack-knob.choice[data-param="warpmode"] button', [{ click: true }]);
	const menu = await lookUntil(t, '.menu .menu-item', (g) => (g.read?.count ?? 0) > 0, 3000);
	out.choiceMenu = menu.read?.count;
	out.chosen = await changes(() => lineOf(file, '$wavet'), () => gesture(t, '.menu .menu-item', [{ click: true }], { nth: 2 }), 3000);
	expectTrue('RACKE2', 'the menu of a choice writes the name picked', /\.warpmode\("\w+"\)/.test(String(out.chosen)) && !/warpmode\("fold"\)/.test(String(out.chosen)));
}

/** RACKE3: Map lights what a modulator can move; a knob clicked, or a device, is written as its control. */
async function mapping(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { lineOf, changes, rackShow, shot, expectTrue, expectMatch } = t;
	await rackShow(file, '$map');
	await gesture(t, '.mod-map', [{ click: true }]);
	const lit = await lookUntil(t, '.rack-knob.map-target', (g) => (g.read?.count ?? 0) > 0, 3000);
	out.mapTargets = lit.read?.elements.map((e) => e.text) ?? lit.error;
	expectTrue('RACKE3', 'Map lights the knobs a modulator can move', (lit.read?.count ?? 0) >= 3);
	await shot('devices-map');
	out.mappedKnob = await changes(() => lineOf(file, '$map'), () => gesture(t, '.rack-knob.map-target[data-param="lpq"]', [{ click: true }]), 3000);
	expectMatch('RACKE3', 'a click on a knob maps the LFO to it', String(out.mappedKnob), /\.lfo\(\{ c: "lpq"/);
	await rackShow(file, '$map');
	await gesture(t, '.mod-map', [{ click: true }]);
	out.mappedDevice = await changes(() => lineOf(file, '$map'), () => gesture(t, '.pan-device .card-head .title', [{ click: true }]), 3000);
	expectMatch('RACKE3', 'a click on a device maps it to its first knob', String(out.mappedDevice), /\.lfo\(\{ c: "pan"/);
}

export async function runRackDevices(t: Ctx): Promise<void> {
	const { steps, folder, openSong, backToDemo } = t;
	const out: Results = {};
	steps.rackDevices = out;
	const file = vscode.Uri.joinPath(folder, 'zz-racke-test.strudel');
	try {
		await vscode.commands.executeCommand('strdltn.stop');
		await openSong(file, SONG, true);
		await vscode.commands.executeCommand('strdltn.devices.focus').then(undefined, () => undefined);
		// The page's first drawing, right after the view opens, takes longer than the ones after it.
		await t.until(() => (t.api.rackPage()?.cards.length ?? 0) > 0, 20000);
		await cards(t, file, out).catch((error: unknown) => (out.cardsError = String(error)));
		await choice(t, file, out).catch((error: unknown) => (out.choiceError = String(error)));
		await mapping(t, file, out).catch((error: unknown) => (out.mapError = String(error)));
	} finally {
		await vscode.commands.executeCommand('strdltn.stop');
		const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === file.toString());
		await vscode.window.tabGroups.close(open, true);
		await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
		await backToDemo();
	}
}
