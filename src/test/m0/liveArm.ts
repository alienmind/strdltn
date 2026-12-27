// Steps of the integration test: L (Live) and A (Arm) of a part, drum pads mapped by MIDI note, Expand all and Collapse
// all of a Rack, the CC badges of map mode and the MIDI in latency in Diagnostics. Notes come in through the MIDI
// bridge as a controller would send them (`midiInject`); the clicks are real (`gesture`) where the check is about the
// page, and messages as the page sends them (`rackMessage`, `mixerMessage`) where it is about the edit.
import * as vscode from 'vscode';
import { type Ctx, sleep } from './context';
import { gesture, look, lookUntil } from './gesture';

type Results = Record<string, unknown>;
const PORT = 'strdltn test';
const SONG = ["register('knob', (cc, pat) => pat)", 'setcps(0.5)', '$lead: note("c3 e3 g3 b3").s("sawtooth").lpf(slider(800, 100, 4000).knob(74)).gain(.5)', '$drums: s("bd*4, ~ sd ~ sd")', ''].join('\n');

/** A note on and its note off, as a pad of a controller sends them. */
async function hit(t: Ctx, pitch: number): Promise<void> {
	t.api.midiInject(PORT, [0x90, pitch, 100]);
	// How long the pad is held: the note's length.
	await sleep(100);
	t.api.midiInject(PORT, [0x80, pitch, 0]);
}

/** LIVE1: L writes `.midiin` on REC IN's port and the register line, a second L takes both away; Undo takes L back. */
async function live(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { api, textLf, lineOf, changes, renewed, rackShow, expect, expectMatch, expectTrue } = t;
	const lead = () => lineOf(file, '$lead');
	const drums = () => lineOf(file, '$drums');
	await api.browserMessage({ type: 'recordInput', input: 'all' });
	await rackShow(file, '$lead');
	let clicked: Awaited<ReturnType<typeof gesture>> = {};
	out.liveOn = await changes(lead, async () => (clicked = await gesture(t, '.rack .part-live', [{ click: true }])), 3000);
	out.liveClick = clicked.error;
	expectMatch('LIVE1', 'L writes .midiin on REC IN (all) and keeps the notes in a comment', out.liveOn, /note\("~"\/\*off "c3 e3 g3 b3"\*\/\).*\.midiin\('all'\)$/);
	expectMatch('LIVE1', 'the register line is written once', await textLf(file), /register\('midiin', \(port, pat\) => pat\)/);
	const lit = await lookUntil(t, '.rack .part-live', (g) => !!g.read?.elements[0]?.classes.includes('on'), 3000);
	expectTrue('LIVE1', 'L is lit while the part has .midiin', lit.read?.elements[0]?.classes.includes('on'));
	out.undone = await changes(lead, () => api.browserMessage({ type: 'transport', action: 'undo' }), 3000);
	expect('LIVE1', 'one Undo takes L back whole', out.undone, '$lead: note("c3 e3 g3 b3").s("sawtooth").lpf(slider(800, 100, 4000).knob(74)).gain(.5)');
	// Each L reads the song as the last one left it: the Faders model is read again after the Rack's write.
	await renewed(() => api.mixer().model, () => api.rackMessage({ type: 'rackLive', chain: 0 }));
	out.mixerLive = await changes(drums, () => api.mixerMessage({ type: 'live', chain: 1 }), 3000);
	expectMatch('LIVE1', 'L of the Faders strip writes .midiin on the drums', out.mixerLive, /\.midiin\('all'\)$/);
	// One at a time: each L reads the song as the last one left it.
	await changes(drums, () => api.mixerMessage({ type: 'live', chain: 1 }), 3000);
	// The strip's L shows the drums in the Rack: lead is selected again to send its L.
	await rackShow(file, '$lead');
	await changes(lead, () => api.rackMessage({ type: 'rackLive', chain: 0 }), 3000);
	const back = await textLf(file);
	out.back = back;
	// The register line's comment names .midiin too: only the parts' calls count.
	expectTrue('LIVE1', 'a second L takes .midiin away on both parts', !/\)\.midiin\(/.test(back));
}

/** PADN1: map mode, a pad clicked, a note on: `// @pads sd=40`; a second pad; a recording of note 40 lands on sd. */
async function padNotes(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { api, textLf, until, rackShow, expectMatch, expectTrue } = t;
	await rackShow(file, '$drums');
	await api.browserMessage({ type: 'midiMap', on: true });
	await until(() => api.controls()?.midiMap === true, 3000);
	for (const [sound, note] of [['sd', 40], ['bd', 41]] as const) {
		const pads = await lookUntil(t, '.pad[data-sound]', (g) => (g.read?.elements ?? []).some((e) => e.text.startsWith(sound)), 3000);
		const index = (pads.read?.elements ?? []).findIndex((e) => e.text.startsWith(sound));
		// The pad's click goes from the page to the host, which nothing reports: the note that maps it comes after.
		out[`pad-${sound}`] = index < 0 ? `no ${sound} pad` : (await gesture(t, '.pad[data-sound]', [{ click: true }, { wait: 300 }], { nth: index })).error;
		await hit(t, note);
		await until(async () => (await textLf(file)).includes(`${sound}=${note}`), 3000);
	}
	out.pads = (await textLf(file)).split('\n').find((line) => line.startsWith('// @pads'));
	expectMatch('PADN1', 'a pad in map mode plus a note on writes // @pads sd=40', out.pads, /sd=40/);
	expectMatch('PADN1', 'a second pad adds bd=41', out.pads, /bd=41/);
	const labels = await lookUntil(t, '.pad[data-sound]', (g) => (g.read?.elements ?? []).some((e) => e.text.startsWith('sd') && e.text.endsWith('E1')), 3000);
	out.padLabels = labels.read?.elements.map((e) => e.text);
	expectTrue('PADN1', 'the sd pad shows its note E1', (out.padLabels as string[] | undefined)?.some((text) => text.startsWith('sd') && text.endsWith('E1')));
	await api.browserMessage({ type: 'midiMap', on: false });
}

/** KMAP1: map mode, a click on a knob of the Rack, a CC: a plain number is pinned and mapped, a slider in the Filter takes the new CC. */
async function knobMap(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { api, lineOf, until, rackShow, expectMatch } = t;
	await rackShow(file, '$lead');
	await api.browserMessage({ type: 'midiMap', on: true });
	await until(() => api.controls()?.midiMap === true, 3000);
	for (const [param, cc] of [['gain', 21], ['lpf', 75], ['lpf', 74]] as const) {
		const learning = `.rack-knob.learning[data-param="${param}"]`;
		const clicked = await gesture(t, `.rack .rack-knob[data-param="${param}"] .knob-dial`, [{ click: true }], { read: { selector: learning, all: true }, until: (g) => (g.read?.count ?? 0) > 0, ms: 2000 });
		out[`learning-${param}-${cc}`] = clicked.error ?? clicked.read?.count;
		api.midiInject(PORT, [0xb0, cc, 64]);
		await until(async () => (await lineOf(file, '$lead'))?.includes(`.knob(${cc})`) === true, 3000);
		out[`mapped-${param}-${cc}`] = await lineOf(file, '$lead');
	}
	await api.browserMessage({ type: 'midiMap', on: false });
	expectMatch('KMAP1', 'a plain number clicked in map mode is a slider on the CC that moved', out['mapped-gain-21'], /\.gain\(slider\([^()]*\)\.knob\(21\)\)/);
	expectMatch('KMAP1', 'a slider in the Filter takes the new CC', out['mapped-lpf-75'], /\.lpf\(slider\([^()]*\)\.knob\(75\)\)/);
}

/** ARM1: A arms the part with no editor open, counts in, records; a note written; Stop ends and clears Armed. */
async function arm(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { api, until, lineOf, expect, expectTrue, expectMatch, shot } = t;
	const armed = () => api.clips().find((c) => c.label === '$drums');
	await api.browserMessage({ type: 'overdub', on: true });
	api.clipCloseAll();
	await api.rackMessage({ type: 'rackArm' });
	await until(() => ['waiting', 'countIn', 'recording'].includes(String(armed()?.record.phase)), 3000);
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
	// A moment for the note to be heard in the take before Stop.
	await sleep(300);
	await vscode.commands.executeCommand('strdltn.stop');
	out.ended = await until(() => !api.controls()?.armed, 6000);
	await until(async () => (await lineOf(file, '$drums')) !== '$drums: s("bd*4, ~ sd ~ sd")', 4000);
	out.line = await lineOf(file, '$drums');
	expect('ARM1', 'Stop ends the take and Armed goes', out.ended, true);
	expectTrue('ARM1', 'the note heard is written into the part (sd through its pad)', out.line !== '$drums: s("bd*4, ~ sd ~ sd")');
	expect('ARM1', 'no editor stays open after the take', api.clips().filter((c) => c.label === '$drums' && c.visible).length, 0);
}

/** RACKX1 and MAPB1: Expand all and Collapse all fold every card of the Rack; map mode shows the CC of the mapped knob. */
async function foldsAndBadges(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { api, until, rackShow, expect, expectTrue, shot } = t;
	await rackShow(file, '$lead');
	const none = (g: { read?: { count: number } }) => (g.read?.count ?? 0) === 0;
	const collapsed = await gesture(t, '.rack .rack-collapse', [{ click: true }], { read: { selector: '.rack .rack-row > [data-card]:not(.collapsed)', all: true }, until: none, ms: 3000 });
	const all = await look(t, '.rack [data-card] > .card-head');
	out.collapsedOpen = collapsed.read?.count;
	expect('RACKX1', 'Collapse all leaves no card of the Rack unfolded', collapsed.read?.count, 0);
	const expanded = await gesture(t, '.rack .rack-expand', [{ click: true }], { read: { selector: '.rack .collapsed', all: true }, until: none, ms: 3000 });
	expect('RACKX1', 'Expand all unfolds every card', expanded.read?.count, 0);
	expectTrue('RACKX1', 'the Rack has cards to fold', (all.read?.count ?? 0) > 1);
	await api.browserMessage({ type: 'midiMap', on: true });
	await until(() => api.controls()?.midiMap === true, 3000);
	const rack = await lookUntil(t, '.rack .cc-badge', (g) => !!g.read?.elements.some((e) => e.text === 'CC 74' && e.styles.display !== 'none'), 3000, ['display']);
	await vscode.commands.executeCommand('strdltn.mixer.focus');
	// The lead strip is folded to its gain; the lpf slider and its knob button are inside.
	t.allStrips();
	await api.mixerShow(['lead']);
	const faders = await lookUntil(t, '.strips .fader .knob .cc', (g) => !!g.read?.elements.some((e) => e.text === '74'), 3000);
	await shot('map-badges-faders');
	await vscode.commands.executeCommand('strdltn.devices.focus');
	// For the picture only: the panel switches views on its next frames.
	await sleep(300);
	out.badges = { rack: rack.read?.elements.map((e) => `${e.text} ${e.styles.display}`), faders: faders.read?.elements.map((e) => e.text) };
	expectTrue('MAPB1', 'the lpf knob of the Rack shows CC 74 in map mode', rack.read?.elements.some((e) => e.text === 'CC 74' && e.styles.display !== 'none'));
	expectTrue('MAPB1', 'the fader of the slider shows its CC in map mode', faders.read?.elements.some((e) => e.text === '74'));
	await shot('map-badges');
	await api.browserMessage({ type: 'midiMap', on: false });
}

/**
 * The MIDI in latency line of `file`'s page in a new Diagnostics report. The report has a section per open song, and the
 * songs earlier steps left open say "no note played". From the command's answer and not from the clipboard, which the
 * test shares with whoever uses the computer.
 */
async function latencyReport(file: vscode.Uri): Promise<string | undefined> {
	const report = (await vscode.commands.executeCommand<string>('strdltn.diagnostics')) ?? '';
	const name = file.path.split('/').pop() ?? '';
	let mine = false;
	const lines: string[] = [];
	for (const line of report.split('\n')) {
		if (line.startsWith('* ')) mine = line.startsWith(`* ${name} (`);
		else if (mine && line.includes('MIDI in latency')) lines.push(line);
	}
	return lines.find((line) => !line.includes('no note played')) ?? lines[0];
}

/** LAT1: notes played into a part with `.midiin` are measured, and Diagnostics says how late they were. */
async function latency(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { api, until, session, expectMatch } = t;
	await api.rackSelect(file.toString(), '$lead');
	await api.rackMessage({ type: 'rackLive', chain: 0 });
	await vscode.commands.executeCommand('strdltn.play');
	await until(() => !!session('editor', file)?.started, 20000);
	await until(async () => (await t.lineOf(file, '$lead'))?.includes('.midiin(') === true, 5000);
	out.latencyLine = await t.lineOf(file, '$lead');
	// The part's .midiin takes notes only after the song with it has been evaluated and has played a while, which
	// nothing reports: notes are played until Diagnostics counts them.
	let latency: string | undefined;
	await until(async () => {
		for (const pitch of [60, 64, 67, 72]) {
			await hit(t, pitch);
			// Notes a player's distance apart.
			await sleep(250);
		}
		latency = await latencyReport(file);
		return !latency?.includes('no note played');
	}, 30000);
	expectMatch('LAT1', 'Diagnostics says how late the notes played into the part were', (out.latency = latency), /MIDI in latency over the last \d+ notes: to the sound scheduled median \d+ ms/);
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
		// Each part on its own: a broken selector fails its checks, not the run.
		for (const [name, step] of [['live', live], ['knobMap', knobMap], ['padNotes', padNotes], ['arm', arm], ['foldsAndBadges', foldsAndBadges], ['latency', latency]] as const) {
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
