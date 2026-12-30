// Checks of the Rack's picture cards (first half of the component library): each card is drawn with its canvas, the
// Amp Envelope's corner dragged by the mouse writes the code, a knob on a signal shows the signal, a wave button of the
// Oscillator writes its synth, and a drum part shows its machine.
import * as vscode from 'vscode';
import type { Ctx } from './context';
import { gesture, look, lookUntil } from './gesture';

type Results = Record<string, unknown>;

const SONG = `setcps(0.5)
$amp: note("c3 e3 g3 b3").s("sawtooth").attack(.5).decay(.5).sustain(.5).release(.3)
$lfo: note("c2 eb2").s("square").lpf(sine.slow(4).range(300, 3000)).gain(perlin.range(.3, .7))
$dyn: s("bd*4").compressor(-30).compressorRatio(6).shape(.6).crush(4).duck(2).duckdepth(.8)
$kit: s("bd*4, hh*8").bank("RolandTR909")
$box: s("bd*4").bank("RolandTR626")
$harm: chord("<Am7 Dm7 G7 C^7>").voicing().scale("C:minor").s("sawtooth").degradeBy(.3).every(4, x => x.fast(2))
`;

/** The picture of each card the part shows: [id, card selector] by part. */
const CARDS: [string, string, string][] = [
	['RACKC1', '$amp', '.adsr-device'],
	['RACKC3', '$dyn', '.compressor-device'],
	['RACKC3', '$dyn', '.duck-device'],
	['RACKC4', '$dyn', '.shape-device'],
	['RACKC4', '$dyn', '.crush-device'],
	['RACKC5', '$harm', '.chord-device'],
	['RACKC5', '$harm', '.scale-device'],
	['RACKC6', '$harm', '.face-dice'],
	['RACKC6', '$harm', '.face-cycles'],
];

async function pictures(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { shot, expect, rackShow } = t;
	let shown = '';
	for (const [id, part, selector] of CARDS) {
		if (part !== shown) {
			await rackShow(file, part);
			shown = part;
		}
		const found = await lookUntil(t, `${selector} canvas.plot`, (g) => (g.read?.elements[0]?.rect.w ?? 0) > 20, 3000, ['width']);
		out[selector] = found.read?.elements.map((e) => `${e.rect.w}x${e.rect.h}`) ?? found.error;
		expect(id, `${part} draws ${selector} with its picture`, (found.read?.elements[0]?.rect.w ?? 0) > 20, true);
		await shot(`rackc-${selector.slice(1)}`);
	}
}

/** RACKC1: the release-start corner of the Amp Envelope sits at three quarters of the picture: a drag up writes sustain. */
async function ampDrag(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { lineOf, changes, rackShow, expectMatch } = t;
	await rackShow(file, '$amp');
	const look = await lookUntil(t, '.adsr-device .env-box', (g) => (g.read?.count ?? 0) > 0, 3000);
	// The release starts at three quarters of the picture (src/shared/envelope.ts), inside its margin of 8 pixels.
	const fromX = Math.round(((look.read?.elements[0]?.rect.w ?? 176) - 16) / 4);
	out.ampDragged = await changes(() => lineOf(file, '$amp'), () => gesture(t, '.adsr-device .env-box', [{ drag: 20, fromX }]), 3000);
	expectMatch('RACKC1', 'a corner of the envelope dragged up writes a higher sustain', String(out.ampDragged), /\.sustain\(0\.[6-9]\d*\)/);
}

/** RACKC2: a knob on a signal draws the signal and names it. */
async function signals(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { expect, expectTrue, rackShow } = t;
	await rackShow(file, '$lfo');
	const knobs = await lookUntil(t, '.rack-knob.signal', (g) => (g.read?.count ?? 0) >= 2, 3000);
	out.signalKnobs = knobs.read?.elements.map((e) => e.text) ?? knobs.error;
	expect('RACKC2', 'the lpf and gain knobs on signals are drawn as signals', knobs.read?.count ?? 0, 2);
	expectTrue('RACKC2', 'the lpf knob says ~ sine/4', (knobs.read?.elements ?? []).some((e) => e.text.includes('~ sine/4')));
	const dots = await look(t, '.rack-knob.signal .knob-lfo-dot');
	expect('RACKC2', 'each has its dot', dots.read?.count ?? 0, 2);
}

/** RACKC7: the Oscillator draws its wave, and the button of another wave writes its name. */
async function oscillator(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { lineOf, changes, rackShow, shot, expectMatch, expectTrue } = t;
	await rackShow(file, '$lfo');
	const found = await lookUntil(t, '.oscillator-device .oscillator-box canvas', (g) => (g.read?.elements[0]?.rect.w ?? 0) > 100, 3000, ['width']);
	expectTrue('RACKC7', 'the Oscillator draws the wave of $lfo', (found.read?.elements[0]?.rect.w ?? 0) > 100);
	await shot('rackc-oscillator');
	out.wavePicked = await changes(() => lineOf(file, '$lfo'), () => gesture(t, '.wave-button[data-wave="triangle"]', [{ click: true }]), 3000);
	expectMatch('RACKC7', 'its triangle button writes .s("triangle")', String(out.wavePicked), /\.s\("triangle"\)/);
}

/** RACKC8: the Drum Rack shows the machine of its bank: a photo where there is one, else its drawn front. */
async function machines(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { rackShow, shot, expectTrue } = t;
	for (const [part, selector] of [['$kit', '[data-machine="RolandTR909"] div.machine-photo'], ['$box', '[data-machine="RolandTR626"] .machine-front canvas']] as const) {
		await rackShow(file, part);
		const found = await lookUntil(t, selector, (g) => (g.read?.elements[0]?.rect.w ?? 0) > 100, 3000);
		out[part] = found.read?.elements[0]?.rect ?? found.error;
		expectTrue('RACKC8', `${part} shows its drum machine`, (found.read?.elements[0]?.rect.w ?? 0) > 100);
		await shot(`rackc-machine-${part.slice(1)}`);
	}
}

export async function runRackComponents(t: Ctx): Promise<void> {
	const out: Results = {};
	t.steps.rackComponents = out;
	const file = vscode.Uri.joinPath(t.folder, 'zz-rack-components.strudel');
	try {
		await t.openSong(file, SONG, true);
		await vscode.commands.executeCommand('strdltn.devices.focus');
		for (const [name, part] of [['pictures', pictures], ['signals', signals], ['ampDrag', ampDrag], ['oscillator', oscillator], ['machines', machines]] as const) {
			// Each on its own, so one that throws does not hide the others; the error is in the result.
			await part(t, file, out).catch((error: unknown) => (out[`${name}Error`] = String(error)));
		}
	} finally {
		await vscode.commands.executeCommand('strdltn.stop');
		await t.closeTabs(file);
		await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
		await t.backToDemo();
	}
}
