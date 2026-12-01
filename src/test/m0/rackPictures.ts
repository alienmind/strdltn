// Steps of the integration test for the second half of the Rack's component library, with real mouse input in
// strdltn::Devices: the Sampler card draws its part's sample and a handle dragged writes .begin(); a synth part says why
// it has no waveform; the pictures of arp, off, swing, fast, struct, delay and room are drawn, and a knob of fast writes.
import * as vscode from 'vscode';
import type { Ctx } from './context';
import { gesture, look, lookUntil, type Gestured } from './gesture';

type Results = Record<string, unknown>;

const SONG = [
	'setcps(0.5)',
	'$vox: s("sos-vocals:1").begin(.1).end(.6).loop(1).loopBegin(.2).loopEnd(.4).gain(0)',
	'$syn: note("c3 e3").s("sawtooth").clip(.5).gain(0)',
	'$chords: note("[c3,e3,g3] [d3,f3,a3]").arp("0 2 1 2").off(1/8, x => x.add(12)).s("piano").gain(0)',
	'$hats: s("hh*8").swingBy(1/3, 4).fast(2).struct("t ~ t [t t]").delay(.5).delaytime(.125).delayfeedback(.6).room(.4).size(3).gain(0)',
	'',
].join('\n');

const width = (g: Gestured) => g.read?.elements[0]?.rect.w ?? 0;
const classes = (g: Gestured) => g.read?.elements[0]?.classes ?? [];

/** RACKD1 to RACKD3: the Sampler of $vox draws its sample with four handles, a drag writes .begin(), $syn says why. */
async function sampler(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { api, lineOf, changes, rackShow, shot, expect, expectTrue, expectMatch } = t;
	await rackShow(file, '$vox');
	const sample = api.rack().rack?.sample;
	out.voxSample = sample;
	expectMatch('RACKD1', 'the host gives the Sampler the file of sos-vocals:1', sample && 'url' in sample ? sample.url : '', /sos-vocals\/01-voices\.mp3$/);
	// The page fetches and decodes the file: wait for it, a look at a time.
	const box = await lookUntil(t, '.sampler-box', (g) => classes(g).includes('drawn'), 10000);
	out.voxBox = classes(box);
	expectTrue('RACKD1', 'the Sampler card draws the waveform', classes(box).includes('drawn') && width(box) > 100);
	const handles = await look(t, '.sampler-box .trim-handle, .sampler-box .loop-handle');
	expect('RACKD1', 'begin, end and the loop have a handle each', handles.read?.count, 4);
	await shot('rackd-sampler');
	out.dragged = await changes(() => lineOf(file, '$vox'), () => gesture(t, '.sampler-box .trim-handle.left', [{ drag: 0, dx: 40 }]), 3000);
	expectTrue('RACKD2', 'a drag of the begin handle writes a later .begin()', /\.begin\(0\.\d+\)/.test(String(out.dragged)) && !/\.begin\(\.1\)/.test(String(out.dragged)));
	await rackShow(file, '$syn');
	const syn = api.rack().rack?.sample;
	out.synSample = syn;
	expectMatch('RACKD3', 'a synth part has no sample, and says so', syn && 'reason' in syn ? syn.reason : '', /synth/);
	expectTrue('RACKD3', 'its Sampler card shows the knobs without a waveform', classes(await lookUntil(t, '.sampler-box', (g) => classes(g).includes('no-sample'), 3000)).includes('no-sample'));
}

/** RACKD4 to RACKD6: the pictures of the pattern and send cards are drawn, and fast's knob writes its factor. */
async function pictures(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { lineOf, changes, rackShow, shot, expectTrue } = t;
	const drawn = async (name: string) => width(await lookUntil(t, `.${name}-box`, (g) => width(g) > 40, 3000)) > 40;
	await rackShow(file, '$chords');
	out.chords = { arp: await drawn('arp'), off: await drawn('off') };
	expectTrue('RACKD4', 'the arp card draws its note order', out.chords && (out.chords as Results).arp === true);
	expectTrue('RACKD4', 'the off card draws its echoes', (out.chords as Results).off === true);
	await shot('rackd-arp-off');
	await rackShow(file, '$hats');
	const hats: Results = {};
	for (const name of ['swing', 'fast', 'struct', 'delay', 'room']) hats[name] = await drawn(name);
	out.hats = hats;
	expectTrue('RACKD5', 'swingBy, fast and struct draw their groove, repeats and mask row', hats.swing === true && hats.fast === true && hats.struct === true);
	expectTrue('RACKD6', 'Delay and Reverb draw their taps and tail', hats.delay === true && hats.room === true);
	await shot('rackd-hats');
	out.fastKnob = await changes(() => lineOf(file, '$hats'), () => gesture(t, '.fast-device .rack-knob', [{ drag: 30 }]), 3000);
	expectTrue('RACKD5', 'a turn of fast\'s knob writes a new factor', /\.fast\(\d+(\.\d+)?\)/.test(String(out.fastKnob)) && !/\.fast\(2\)/.test(String(out.fastKnob)));
}

export async function runRackPictures(t: Ctx): Promise<void> {
	const { steps, folder, openSong, backToDemo } = t;
	const out: Results = {};
	steps.rackPictures = out;
	const file = vscode.Uri.joinPath(folder, 'zz-rackd-test.strudel');
	try {
		await vscode.commands.executeCommand('strdltn.stop');
		await openSong(file, SONG, true);
		await vscode.commands.executeCommand('strdltn.devices.focus').then(undefined, () => undefined);
		// Each part on its own: a broken selector fails its checks, not the other part's.
		await sampler(t, file, out).catch((error: unknown) => (out.samplerError = String(error)));
		await pictures(t, file, out).catch((error: unknown) => (out.picturesError = String(error)));
	} finally {
		await vscode.commands.executeCommand('strdltn.stop');
		const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === file.toString());
		await vscode.window.tabGroups.close(open, true);
		await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
		await backToDemo();
	}
}
