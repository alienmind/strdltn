// Steps of the integration test: L (Live) and A (Arm) of a part, drum pads mapped by MIDI note, Expand all and Collapse
// all of a Rack, the CC badges of map mode and the MIDI in latency in Diagnostics. Notes come in through the MIDI
// bridge as a controller would send them (`midiInject`); the clicks are real (`gesture`) where the check is about the
// page, and messages as the page sends them (`rackMessage`, `mixerMessage`) where it is about the edit.
import * as vscode from 'vscode';
import { type Ctx, sleep } from './context';
import { gesture, look } from './gesture';

type Results = Record<string, unknown>;
const PORT = 'strdltn test';
const SONG = ["register('knob', (cc, pat) => pat)", 'setcps(0.5)', '$lead: note("c3 e3 g3 b3").s("sawtooth").lpf(slider(800, 100, 4000).knob(74)).gain(.5)', '$drums: s("bd*4, ~ sd ~ sd")', ''].join('\n');

/** A note on and its note off, as a pad of a controller sends them. */
async function hit(t: Ctx, pitch: number): Promise<void> {
	t.api.midiInject(PORT, [0x90, pitch, 100]);
	await sleep(100);
	t.api.midiInject(PORT, [0x80, pitch, 0]);
}

/** LIVE1: L writes `.midiin` on REC IN's port and the register line, a second L takes both away; Undo takes L back. */
async function live(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { api, textLf, lineOf, expect, expectMatch, expectTrue } = t;
	await api.browserMessage({ type: 'recordInput', input: 'all' });
	await api.rackSelect(file.toString(), '$lead');
	await sleep(800);
	const clicked = await gesture(t, '.rack .part-live', [{ click: true }, { wait: 1200 }]);
	out.liveClick = clicked.error;
	out.liveOn = await lineOf(file, '$lead');
	expectMatch('LIVE1', 'L writes .midiin on REC IN (all) and keeps the notes in a comment', out.liveOn, /note\("~"\/\*off "c3 e3 g3 b3"\*\/\).*\.midiin\('all'\)$/);
	expectMatch('LIVE1', 'the register line is written once', await textLf(file), /register\('midiin', \(port, pat\) => pat\)/);
	const lit = await look(t, '.rack .part-live');
	expectTrue('LIVE1', 'L is lit while the part has .midiin', lit.read?.elements[0]?.classes.includes('on'));
	await api.browserMessage({ type: 'transport', action: 'undo' });
	await sleep(1000);
	out.undone = await lineOf(file, '$lead');
	expect('LIVE1', 'one Undo takes L back whole', out.undone, '$lead: note("c3 e3 g3 b3").s("sawtooth").lpf(slider(800, 100, 4000).knob(74)).gain(.5)');
	await api.rackMessage({ type: 'rackLive', chain: 0 });
	await sleep(800);
	await api.mixerMessage({ type: 'live', chain: 1 });
	await sleep(1200);
	out.mixerLive = await lineOf(file, '$drums');
	expectMatch('LIVE1', 'L of the Faders strip writes .midiin on the drums', out.mixerLive, /\.midiin\('all'\)$/);
	// One at a time: each L reads the song as the last one left it.
	await api.mixerMessage({ type: 'live', chain: 1 });
	await sleep(1200);
	// The strip's L shows the drums in the Rack: lead is selected again to send its L.
	await api.rackSelect(file.toString(), '$lead');
	await sleep(800);
	await api.rackMessage({ type: 'rackLive', chain: 0 });
	await sleep(1200);
	const back = await textLf(file);
	out.back = back;
	// The register line's comment names .midiin too: only the parts' calls count.
	expectTrue('LIVE1', 'a second L takes .midiin away on both parts', !/\)\.midiin\(/.test(back));
}

/** PADN1: map mode, a pad clicked, a note on: `// @pads sd=40`; a second pad; a recording of note 40 lands on sd. */
async function padNotes(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { api, textLf, expectMatch, expectTrue } = t;
	await api.rackSelect(file.toString(), '$drums');
	await sleep(800);
	await api.browserMessage({ type: 'midiMap', on: true });
	await sleep(500);
	for (const [sound, note] of [['sd', 40], ['bd', 41]] as const) {
		const pads = await look(t, '.pad[data-sound]');
		const index = (pads.read?.elements ?? []).findIndex((e) => e.text.startsWith(sound));
		out[`pad-${sound}`] = index < 0 ? `no ${sound} pad` : (await gesture(t, '.pad[data-sound]', [{ click: true }, { wait: 700 }], { nth: index })).error;
		await hit(t, note);
		await sleep(1200);
	}
	out.pads = (await textLf(file)).split('\n').find((line) => line.startsWith('// @pads'));
	expectMatch('PADN1', 'a pad in map mode plus a note on writes // @pads sd=40', out.pads, /sd=40/);
	expectMatch('PADN1', 'a second pad adds bd=41', out.pads, /bd=41/);
	const labels = await look(t, '.pad[data-sound]');
	out.padLabels = labels.read?.elements.map((e) => e.text);
	expectTrue('PADN1', 'the sd pad shows its note E1', (out.padLabels as string[] | undefined)?.some((text) => text.startsWith('sd') && text.endsWith('E1')));
	await api.browserMessage({ type: 'midiMap', on: false });
}

/** ARM1: A arms the part with no editor open, counts in, records; a note written; Stop ends and clears Armed. */
async function arm(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { api, until, lineOf, expect, expectTrue, expectMatch, shot } = t;
	const armed = () => api.clips().find((c) => c.label === '$drums');
	await api.browserMessage({ type: 'overdub', on: true });
	api.clipCloseAll();
	await api.rackMessage({ type: 'rackArm' });
	await sleep(300);
	out.armedPhase = armed()?.record.phase;
	out.armedLabel = api.controls()?.armed;
	expectTrue('ARM1', 'A arms $drums with no editor open', ['waiting', 'countIn', 'recording'].includes(String(out.armedPhase)));
	expectMatch('ARM1', 'Music Controls say Armed $drums', out.armedLabel, /\$drums/);
	const lit = await look(t, '.rack .part-arm');
	expectTrue('ARM1', 'A is lit while armed', lit.read?.elements[0]?.classes.includes('on'));
	out.countIn = await until(() => armed()?.record.phase === 'countIn', 8000);
	await shot('arm-count-in');
	out.recording = await until(() => armed()?.record.phase === 'recording', 8000);
	expectTrue('ARM1', 'the take counts in, then records', out.recording);
	// Note 40 is the sd pad (PADN1): a snare in the middle of the bar, added to the drums (overdub).
	const r = armed()?.record;
	await until(() => (armed()?.record.now ?? 0) >= (r?.start ?? 0) + 0.5, 4000);
	await hit(t, 40);
	await sleep(300);
	await vscode.commands.executeCommand('strdltn.stop');
	out.ended = await until(() => !api.controls()?.armed, 6000);
	await sleep(1200);
	out.line = await lineOf(file, '$drums');
	expect('ARM1', 'Stop ends the take and Armed goes', out.ended, true);
	expectTrue('ARM1', 'the note heard is written into the part (sd through its pad)', out.line !== '$drums: s("bd*4, ~ sd ~ sd")');
	expect('ARM1', 'no editor stays open after the take', api.clips().filter((c) => c.label === '$drums' && c.visible).length, 0);
}

/** RACKX1 and MAPB1: Expand all and Collapse all fold every card of the Rack; map mode shows the CC of the mapped knob. */
async function foldsAndBadges(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { api, expect, expectTrue, shot } = t;
	await api.rackSelect(file.toString(), '$lead');
	await sleep(800);
	const collapsed = await gesture(t, '.rack .rack-collapse', [{ click: true }, { wait: 600 }], { read: { selector: '.rack .rack-row > [data-card]:not(.collapsed)', all: true } });
	const all = await look(t, '.rack [data-card] > .card-head');
	out.collapsedOpen = collapsed.read?.count;
	expect('RACKX1', 'Collapse all leaves no card of the Rack unfolded', collapsed.read?.count, 0);
	const expanded = await gesture(t, '.rack .rack-expand', [{ click: true }, { wait: 600 }], { read: { selector: '.rack .collapsed', all: true } });
	expect('RACKX1', 'Expand all unfolds every card', expanded.read?.count, 0);
	expectTrue('RACKX1', 'the Rack has cards to fold', (all.read?.count ?? 0) > 1);
	await api.browserMessage({ type: 'midiMap', on: true });
	await sleep(600);
	const rack = await look(t, '.rack .cc-badge', ['display']);
	await vscode.commands.executeCommand('strdltn.mixer.focus');
	// The lead strip is folded to its gain; the lpf slider and its knob button are inside.
	await api.mixerShow(['lead']);
	await sleep(800);
	const faders = await look(t, '.strips .fader .knob .cc');
	await shot('map-badges-faders');
	await vscode.commands.executeCommand('strdltn.devices.focus');
	await sleep(800);
	out.badges = { rack: rack.read?.elements.map((e) => `${e.text} ${e.styles.display}`), faders: faders.read?.elements.map((e) => e.text) };
	expectTrue('MAPB1', 'the lpf knob of the Rack shows CC 74 in map mode', rack.read?.elements.some((e) => e.text === 'CC 74' && e.styles.display !== 'none'));
	expectTrue('MAPB1', 'the fader of the slider shows its CC in map mode', faders.read?.elements.some((e) => e.text === '74'));
	await shot('map-badges');
	await api.browserMessage({ type: 'midiMap', on: false });
}

/** LAT1: notes played into a part with `.midiin` are measured, and Diagnostics says how late they were. */
async function latency(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { api, until, session, expectMatch } = t;
	await api.rackSelect(file.toString(), '$lead');
	await api.rackMessage({ type: 'rackLive', chain: 0 });
	await vscode.commands.executeCommand('strdltn.play');
	await until(() => !!session('editor', file)?.started, 20000);
	await sleep(2500);
	for (const pitch of [60, 64, 67, 72]) {
		await hit(t, pitch);
		await sleep(250);
	}
	out.latencyLine = await t.lineOf(file, '$lead');
	await vscode.commands.executeCommand('strdltn.diagnostics');
	await sleep(1800);
	const report = await vscode.env.clipboard.readText();
	out.latency = report.split('\n').find((line) => line.includes('MIDI in latency'));
	expectMatch('LAT1', 'Diagnostics says how late the notes played into the part were', out.latency, /MIDI in latency over the last \d+ notes: to the sound scheduled median \d+ ms/);
	await api.rackMessage({ type: 'rackLive', chain: 0 });
}

export async function runLiveArm(t: Ctx): Promise<void> {
	const { steps, folder, save, openSong, closeTabs, backToDemo } = t;
	const out: Results = {};
	steps.liveArm = out;
	const file = vscode.Uri.joinPath(folder, 'zz-live-arm.strudel');
	try {
		await vscode.commands.executeCommand('strdltn.stop');
		await openSong(file, SONG, false);
		await vscode.commands.executeCommand('strdltn.devices.focus').then(undefined, () => undefined);
		await sleep(1000);
		// Each part on its own: a broken selector fails its checks, not the run.
		for (const [name, step] of [['live', live], ['padNotes', padNotes], ['arm', arm], ['foldsAndBadges', foldsAndBadges], ['latency', latency]] as const) {
			await step(t, file, out).catch((error: unknown) => (out[`${name}Error`] = String(error)));
			save();
		}
	} finally {
		await vscode.commands.executeCommand('strdltn.stop');
		await t.api.browserMessage({ type: 'midiMap', on: false });
		await closeTabs(file);
		await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
		await backToDemo();
		save();
	}
}
