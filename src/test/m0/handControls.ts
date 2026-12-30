// Step of the integration test: controls worked by the real mouse. A gain fader of the Faders dragged up and down, an
// inline slider dragged while the song's text is selected, a value typed under a fader, and the song scale's offer to the parts with their own scale.
import * as vscode from 'vscode';
import type { Ctx } from './context';
import { gesture, look, lookUntil } from './gesture';

type Results = Record<string, unknown>;

const SONG = `setcpm(120/4)
const SCALE = "a:minor"
$beat: s("bd*4").gain(slider(0.8, 0, 1))
$soft: s("hh*8").gain(slider(0, 0, 1))
$lead: n("0 2 4").scale("c:minor").s("sawtooth").lpf(slider(1000, 0, 2000))
$bass: n("0 0 2").scale("C3:minor").s("triangle")
$bus: stack(s("cp*2"), s("rim")).gain(.3).room(.2)
`;

const sliderIn = (line: string | undefined) => Number(/slider\((-?[\d.]+)/.exec(line ?? '')?.[1] ?? NaN);
const between = (value: number, low: number, high: number) => value > low && value < high;

/** HC1: the middle of the lane is half the level; a drag from there goes up or down by what the hand moved. */
async function faders(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { lineOf, changes, expectTrue, shot } = t;
	await vscode.commands.executeCommand('strdltn.mixer.focus');
	t.allStrips();
	for (const [part, chain, drag, low, high] of [['$beat', 0, 15, 0.5, 0.95], ['$soft', 1, 15, 0.5, 0.95], ['$beat', 0, -15, 0.05, 0.5]] as const) {
		const lane = `.strip[data-chain="${chain}"] .meter-well input[data-slider]`;
		const seen = await lookUntil(t, lane, (g) => (g.read?.elements[0]?.rect.h ?? 0) > 40, 5000);
		const line = await changes(() => lineOf(file, part), () => gesture(t, lane, [{ drag }]), 5000);
		out[`${part}${drag}`] = { line, lane: seen.read?.elements[0]?.rect };
		expectTrue('HC1', `${part}: a gain fader dragged ${drag > 0 ? 'up' : 'down'} ${Math.abs(drag)} px from its middle writes a level that far`, between(sliderIn(line), low, high));
	}
	await shot('hand-faders');
}

/** HC4: a value typed under a fader; a gain with no slider shows its number and becomes a fader; the bus of a stack in full. */
async function faderValues(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { lineOf, changes, expect, expectTrue, shot } = t;
	await vscode.commands.executeCommand('strdltn.mixer.focus');
	t.allStrips();
	const value = '.strip[data-chain="0"] output.value';
	await lookUntil(t, value, (g) => (g.read?.count ?? 0) > 0);
	const typed = await changes(() => lineOf(file, '$beat'), () => gesture(t, value, [{ click: true }, { type: '.4' }, { key: 'Enter' }]), 5000);
	out.typed = typed;
	expect('HC4', 'a value typed under the fader is in the code', sliderIn(typed), 0.4);
	await gesture(t, value, [{ click: true }, { type: '9' }, { key: 'Escape' }]);
	expect('HC4', 'Escape leaves the value as it was', (await look(t, value)).read?.elements[0]?.text, '0.4');
	const written = '.strip[data-chain="4"] .add-gain';
	expect('HC4', 'a gain without a slider shows its number', (await look(t, written)).read?.elements[0]?.text, '.3');
	const bus = await gesture(t, '.strip[data-chain="4"] .bus', [{ click: true }], { read: { selector: '.popover .bus-call', all: true }, until: (g) => (g.read?.count ?? 0) > 0 });
	expect('HC4', 'the bus lists its calls whole', bus.read?.elements.map((e) => e.text), ['gain(.3)', 'room(.2)']);
	await shot('hand-fader-bus');
	const line = await changes(() => lineOf(file, '$bus'), () => gesture(t, written, [{ click: true }]), 5000);
	out.gainFader = line;
	expectTrue('HC4', 'a click on it puts a slider there', /\.gain\(slider\(\.?0?\.3,/.test(String(line)));
}

/** HC2: with the whole song selected a drag on an inline slider moves the slider, not the text. */
async function selectedSlider(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { lineOf, changes, expectTrue, input, textLf } = t;
	await vscode.commands.executeCommand('vscode.openWith', file, 'strdltn.editor');
	// The sliders are drawn by the play.
	await lookUntil(t, '.cm-slider input', (g) => (g.read?.count ?? 0) > 0, 10000);
	await input('$lead', [{ click: 0 }, { key: 'a', ctrl: true }]);
	const before = (await textLf(file)).length;
	// Held before it moves: Chromium takes a quick move for a selection and starts no drag of the text.
	const line = await changes(() => lineOf(file, '$lead'), () => gesture(t, '.cm-slider input', [{ drag: 0, dx: 15, hold: 400 }], { nth: 2 }), 5000);
	out.selectedSlider = line;
	expectTrue('HC2', 'an inline slider inside selected text is dragged to the right', between(sliderIn(line), 1000, 2000.1));
	expectTrue('HC2', 'and the text stays where it was', Math.abs((await textLf(file)).length - before) < 8);
}

/** HC3: the button beside the song scale says how many parts follow it, and makes the others follow. */
async function songScale(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { lineOf, expect, until, shot } = t;
	const openMenu = () => gesture(t, '.strip-more', [{ click: true }], { read: { selector: '.strip-menu' }, until: (g) => (g.read?.count ?? 0) > 0 });
	await openMenu();
	const button = await lookUntil(t, '.scale-more', (g) => g.read?.elements[0]?.text === '0 of 2', 5000);
	expect('HC3', 'two parts have a scale of their own', button.read?.elements[0]?.text, '0 of 2');
	const menu = await gesture(t, '.scale-more', [{ click: true }], { read: { selector: '.menu .menu-item', all: true }, until: (g) => (g.read?.count ?? 0) > 0 });
	out.scaleMenu = menu.read?.elements.map((e) => e.text);
	await shot('hand-song-scale');
	await gesture(t, '.menu .menu-item', [{ click: true }], menu.target ? { target: menu.target } : {});
	await until(async () => /scale\(SCALE\)/.test(String(await lineOf(file, '$bass'))), 5000);
	expect('HC3', 'a click makes both follow', [await lineOf(file, '$lead'), await lineOf(file, '$bass')].map((line) => /\.scale\(SCALE\)/.test(String(line))), [true, true]);
	// The menu of the scale took the place of the strip's.
	await openMenu();
	await lookUntil(t, '.scale-more', (g) => g.read?.elements[0]?.text === '2 of 2', 5000);
	expect('HC3', 'and the button says so', (await look(t, '.scale-more')).read?.elements[0]?.text, '2 of 2');
}

export async function runHandControls(t: Ctx): Promise<void> {
	const out: Results = {};
	t.steps.handControls = out;
	const file = vscode.Uri.joinPath(t.folder, 'zz-hand-controls.strudel');
	try {
		// Another song's page behind this one shows the same elements to the runner.
		await t.closeTabs(t.demo);
		await t.openSong(file, SONG, true);
		for (const [name, part] of [['songScale', songScale], ['faders', faders], ['faderValues', faderValues], ['selectedSlider', selectedSlider]] as const) {
			// Each on its own, so one that throws does not hide the others; the error is in the result.
			await part(t, file, out).catch((error: unknown) => {
				out[`${name}Error`] = String(error);
				t.expect('HC', `${name} ran`, String(error), 'no error');
			});
		}
	} finally {
		await (await vscode.workspace.openTextDocument(file)).save();
		await t.closeTabs(file);
		await vscode.workspace.fs.delete(file);
	}
	await t.backToDemo();
}
