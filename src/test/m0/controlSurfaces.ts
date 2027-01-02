// Step of the integration test: a simulated Launchkey, then a simulated Push, on the playing demo. The bytes are those
// of the devices (src/shared/controlSurface/simulator.ts), and everything after them is the extension as it runs.
import * as vscode from 'vscode';
import { must } from '../../shared/must';
import type { SimulatedSurface } from '../../shared/controlSurface/simulator';
import type { Ctx } from './context';
import { gesture } from './gesture';

/** The cell the pads launch: bass in KICK, the second row. */
const PART = 5;
const SCENE = 1;
/** The bars of each scene of the demo, and of the whole of it. */
const SCENE_BARS = 2;
const SONG_BARS = 8;
/** The part the fader moves: hh. */
const HATS = 2;
/** The launch button of the first scene in the frame. */
const SCENE_LAUNCH = 104;
const SCENE_DOWN = 107;
const PAGE_DOWN = 54;
/** The first button over the display of a Push, its Device and its Mix. */
const FIRST_DEVICE = 102;
const DEVICE_VIEW = 110;
const MIX_VIEW = 112;
/** The first button under the display, and Mute. */
const FIRST_PART = 20;
const MUTE = 60;
const DELETE = 118;
/** The plus, the wheel's press, Undo, Note and Session of a Push 3. */
const [ADD, JOG_PRESS, UNDO, NOTE, SESSION] = [32, 94, 119, 50, 51];
const [NEW_CLIP, DUPLICATE, SCALE] = [87, 88, 58];
/** The fifth button beside the pads: twelve steps of a cycle. */
const TRIPLETS = 39;
const [SETUP, QUANTIZE, RECORD] = [30, 116, 86];

export async function runControlSurfaces(t: Ctx): Promise<void> {
	const { api, steps, demo, save } = t;
	const results: Record<string, unknown> = {};
	steps.controlSurfaces = results;
	const original = await t.text(demo);
	try {
		await t.backToDemo();
		await api.arrangementShow('session');
		await t.until(() => api.arrangement().sampled, 40000);
		results.launchkey = await pads(t);
		results.faders = await faders(t);
		results.push = await pushGrid(t);
		results.devices = await pushDevices(t);
		results.added = await pushAdds(t);
		results.clips = await pushClips(t);
		await virtualPush(t);
	} catch (error) {
		results.error = String(error);
	} finally {
		api.surfaceSimulate(undefined);
		t.expect('CS9', 'a surface taken out leaves no frame', api.surfaceState().rings, []);
		await t.restore(demo, original);
		await api.arrangementShow('arrangement');
		await vscode.commands.executeCommand('strdltn.view.strudel');
	}
	t.expect('CS', 'the step ran to its end', results.error, undefined);
	save();
}

async function pads(t: Ctx): Promise<unknown> {
	const { api, until, expect, expectTrue, shot } = t;
	const device = must(api.surfaceSimulate('launchkey'), 'the simulated Launchkey');
	const hand = (messages: number[][]) => api.surfaceHand(messages);
	const mine = () => api.arrangement().launches.find((l) => l.chain === api.arrangement().lanes[PART]?.chain);
	expectTrue('CS1', 'the Launchkey connects and is taken over', await until(() => device.taken && api.surfaceState().names.length === 1, 3000));
	expect('CS1', 'its frame is on the first two scenes', api.surfaceState().rings, [{ column: 0, row: 0, columns: 8, rows: 2, name: 'Launchkey MK3', color: 0 }]);
	expectTrue('CS1', 'its pads are lit', await until(() => device.pads().flat().some((light) => light > 0), 3000));

	// A pad stops a cell that plays, also when its scene started it: the scene above stays, so the cells of SCENE wait for a hand.
	const holdAbove = async () => {
		const landed = () => api.arrangement().jumps.filter((jump) => jump.state === 'landed' && jump.section === SCENE - 1).length;
		const before = landed();
		hand(device.button(SCENE_LAUNCH, 1));
		await until(() => landed() > before, 8000);
		// The surface asks the clock which scene plays, and the clock comes after the message. Before it a press on SCENE is a stop.
		await until(() => (api.controls()?.clock?.cycle ?? SCENE_BARS) % SONG_BARS < SCENE_BARS, 5000);
	};
	await holdAbove();
	hand(device.press(PART, SCENE));
	expectTrue('CS2', 'a pad launches its cell', await until(() => mine()?.section === SCENE, 5000));
	// A pad that plays is at full light in the first half of a beat and dimmer in the second.
	const seen = new Set<number>();
	expectTrue('CS2', 'its light pulses once it plays', await until(() => {
		const position = api.controls()?.clock?.cycle ?? 0;
		if (position > (mine()?.at ?? Infinity) + 0.1) seen.add(device.pads()[SCENE]![PART]!);
		return seen.size >= 2;
	}, 8000));
	await shot('surface-ring');
	const page = await api.arrangementShow('session');
	hand(device.press(PART, SCENE));
	const stopped = await until(() => mine() !== undefined && mine()?.section === undefined, 5000);
	expectTrue('CS3', 'the same pad stops the part', stopped);
	hand(device.press(0, SCENE));
	expectTrue('CS2', 'a pad launches a clip of a part in clip form', await until(() => api.arrangement().launches.some((l) => l.clip === 'Main'), 5000));

	hand(device.button(SCENE_LAUNCH, 1));
	expectTrue('CS4', 'a scene button launches the scene and clears the launches', await until(() => api.arrangement().launches.length === 0, 8000));
	hand(device.button(SCENE_DOWN));
	hand(device.button(SCENE_DOWN));
	expect('CS5', 'the frame moves down', api.surfaceState().rings[0]?.row, 2);
	await shot('surface-ring-moved');
	return { screen: device.screen, lights: [...seen], page };
}

/** The number of the slider that holds the gain of the hats. */
const hatLevel = async (t: Ctx) => Number(/HH_VOL=slider\(([\d.]+)/.exec(await t.textLf(t.demo))?.[1]);
const hatLine = async (t: Ctx) => (await t.lineOf(t.demo, '$hh')) ?? '';

async function faders(t: Ctx): Promise<unknown> {
	const { api, until, expect, expectTrue, demo } = t;
	const device = must(api.surfaceSimulate('launchkey'), 'the simulated Launchkey');
	await until(() => device.taken, 3000);
	const hand = (position: number) => api.surfaceHand(device.level(HATS, position));
	const document = await vscode.workspace.openTextDocument(demo);
	const before = await hatLevel(t);
	hand(127);
	await t.changes(() => hatLevel(t), () => undefined, 600);
	expect('CS6', 'a fader away from its level waits for it', await hatLevel(t), before);

	const version = document.version;
	for (let position = 126; position >= 0; position--) hand(position);
	for (let position = 0; position <= 64; position++) hand(position);
	expectTrue('CS6', 'past the level it moves the gain', await until(async () => Math.abs((await hatLevel(t)) - 64 / 127) < 0.002, 4000));
	const edits = document.version - version;
	expectTrue('CS6', 'a whole ride of the fader is at most two edits', edits >= 1 && edits <= 2);

	// A part whose gain is a number: the first move gives it a slider.
	const text = await t.text(demo);
	const at = text.indexOf('.gain(HH_VOL)');
	const edit = new vscode.WorkspaceEdit();
	edit.replace(demo, new vscode.Range(document.positionAt(at), document.positionAt(at + '.gain(HH_VOL)'.length)), '.gain(.5)');
	await vscode.workspace.applyEdit(edit);
	await until(() => api.surfaceState().levels[HATS]?.kind === 'fixed', 3000);
	for (let position = 65; position >= 32; position--) hand(position);
	expectTrue('CS7', 'a part with a plain gain gets a slider that follows the fader', await until(async () => /\.gain\(slider\(0?\.252, 0, 1\)\)/.test(await hatLine(t)), 6000));
	const after = await hatLine(t);
	expect('CS7', 'the song plays without an error', t.healthy(demo).error, undefined);
	return { before, edits, after };
}

async function pushGrid(t: Ctx): Promise<unknown> {
	const { api, until, expect, expectTrue } = t;
	const device = must(api.surfaceSimulate('push'), 'the simulated Push');
	expectTrue('CS8', 'a Push connects in User mode', await until(() => device.taken && api.surfaceState().names.length === 1, 3000));
	expectTrue('CS8', 'its pads are an instrument, not the clips', api.surfaceState().notes);
	api.surfaceHand(device.button(SESSION));
	expectTrue('CS8', 'until Session is pressed', !api.surfaceState().notes);
	api.surfaceHand(device.button(PAGE_DOWN));
	expect('CS8', 'its frame holds the whole song', api.surfaceState().rings.map((r) => [r.column, r.row, r.columns, r.rows]), [[0, 0, 8, 8]]);
	const level = () => {
		const now = api.surfaceState().levels[0];
		return now?.kind === 'slider' ? now.value : undefined;
	};
	const before = level() ?? 0;
	api.surfaceHand(device.level(0, 21));
	expectTrue('CS8', 'an encoder turns the level up by a tenth', await until(() => Math.abs((level() ?? 0) - before - 0.1) < 0.002, 3000));
	await t.shot('surface-push');
	return { lights: device.pads(), before, level: level() };
}

/** A device opened and left, switched off and on, and another part chosen, all from the buttons around the display. */
async function pushOpens(t: Ctx, device: SimulatedSurface): Promise<void> {
	const { api, until, expect, expectTrue, demo } = t;
	const state = () => api.surfaceState();
	const parts = () => {
		const { screen } = state();
		return screen.kind === 'page' ? screen.lower.map((name) => name?.text).join() : undefined;
	};
	const named = parts();
	api.surfaceHand(device.button(FIRST_DEVICE + 1));
	expect('CS13', 'an open device leaves the parts over their buttons', [!!named, parts()], [true, named]);
	api.surfaceHand(device.button(FIRST_DEVICE + 1));

	const before = await t.textLf(demo);
	const { screen } = state();
	const filter = screen.kind === 'page' ? screen.names.findIndex((name) => /low-pass/i.test(name?.text ?? '')) : -1;
	const power = () => api.surfaceHand([...device.hold(MUTE, true), ...device.button(FIRST_DEVICE + filter), ...device.hold(MUTE, false)]);
	power();
	expectTrue('CS14', 'Mute and a device puts its calls in a comment', await until(async () => (await t.textLf(demo)) !== before, 4000));
	await until(() => {
		const now = state().screen;
		return now.kind === 'page' && !!now.names[filter]?.off;
	}, 3000);
	power();
	// The same calls, though a line can break at another place.
	const calls = (text: string) => text.replace(/\s+/g, '');
	expectTrue('CS14', 'and takes them out again', await until(async () => calls(await t.textLf(demo)) === calls(before), 4000));

	api.surfaceHand(device.button(FIRST_PART));
	expectTrue('CS15', 'a button under the display shows the devices of its part', await until(() => state().device?.part === 'kick', 3000));
}

/** A drum part from nothing on a Push: its kit from the menu, a step, and both taken back by Undo. */
async function pushAdds(t: Ctx): Promise<unknown> {
	const { api, until, expect, expectTrue } = t;
	const device = must(api.surfaceSimulate('push'), 'the simulated Push');
	const hand = (messages: number[][]) => api.surfaceHand(messages);
	await until(() => device.taken, 3000);
	const before = await t.text(t.demo);
	const drumParts = (text: string) => text.split(/\$drums\d*: s\(/).length;
	const title = () => {
		const { screen } = api.surfaceState();
		return screen.kind === 'page' ? screen.title : undefined;
	};
	hand(device.button(ADD));
	expect('CS20', 'the plus opens the menu on the screen', title(), 'Add');
	await t.shot('surface-push-add');
	hand(device.button(JOG_PRESS));
	expect('CS20', 'the wheel goes into Drums', title(), 'Add > Drums');
	hand(device.button(JOG_PRESS));
	expectTrue('CS20', 'the kit is a new part of the song', await until(async () => drumParts(await t.text(t.demo)) > drumParts(before), 5000));
	expectTrue('CS20', 'the pads are its sounds', await until(() => !!api.surfaceState().pads?.length, 5000));
	const added = await t.text(t.demo);
	hand([...device.button(NOTE), ...device.press(0, 0)]);
	expectTrue('CS21', 'a pad of the upper half writes a step', await until(async () => (await t.text(t.demo)) !== added, 5000));
	const stepped = await t.text(t.demo);
	hand([...device.hold(DELETE, true), ...device.press(6, 4), ...device.hold(DELETE, false)]);
	expectTrue('CS23', 'Delete and a pad of the loop end the loop of the sound there', await until(async () => (await t.text(t.demo)) !== stepped, 5000));
	const played = await t.text(t.demo);
	hand(device.button(SESSION));
	expectTrue('CS21', 'Session gives the pads back to the clips', await until(() => !api.surfaceState().pads, 3000));
	hand(device.button(UNDO));
	expectTrue('CS21', 'Undo takes the last edit back', await until(async () => (await t.text(t.demo)) !== played, 5000));
	return { lines: played.split('\n').slice(-6) };
}

/** A new clip on a Push that plays at once, steps in it, the same clip once more, and the scale of the song. */
async function pushClips(t: Ctx): Promise<unknown> {
	const { api, until, expectTrue, demo } = t;
	const device = must(api.surfaceSimulate('push'), 'the simulated Push');
	const hand = (messages: number[][]) => api.surfaceHand(messages);
	await until(() => device.taken, 3000);
	const has = (pattern: RegExp) => until(async () => pattern.test(await t.textLf(demo)), 5000);
	const launched = (clip: string) => until(() => api.arrangement().launches.some((launch) => launch.chain === '$kick' && launch.clip === clip), 5000);
	hand([...device.button(DEVICE_VIEW), ...device.button(FIRST_PART)]);
	await until(() => api.surfaceState().device?.part === 'kick', 3000);
	hand(device.button(NEW_CLIP));
	expectTrue('CS24', 'New puts an empty clip in the part', await has(/Main: "bd\*4",\s+B: "~"/));
	expectTrue('CS24', 'and it plays from the next bar', await launched('B'));
	await until(() => api.surfaceState().device?.part === 'kick', 3000);
	hand(device.button(NOTE));
	expectTrue('CS24', 'an empty clip has the sounds of the part on its pads', await until(() => api.surfaceState().pads?.[0] === 'bd', 3000));
	hand([...device.press(0, 7), ...device.press(0, 0)]);
	expectTrue('CS24', 'the steps go into the new clip, the other stays', await has(/Main: "bd\*4",\s+B: "[^"~]*bd/));
	hand(device.button(DUPLICATE));
	expectTrue('CS25', 'Duplicate makes the same clip once more', await has(/B: ("[^"]*bd[^"]*"),\s+C: \1/));
	expectTrue('CS25', 'and plays it', await launched('C'));
	await pushSteps(t, device, hand);
	const lines = (await t.textLf(demo)).split('\n').filter((line) => /KICK|Main|^\s+[B-E]:|\$kick/.test(line));
	hand([...device.button(SESSION), ...device.button(SCALE), ...device.button(JOG_PRESS), ...device.level(0, 10), ...device.button(JOG_PRESS)]);
	expectTrue('CS26', 'Scale writes the key of the song', await has(/^const SCALE = "c#:major"/m));
	return { lines };
}

/** In the clip that was just made: a step under a finger and an encoder, steps of another length, and a pad with Mute. */
async function pushSteps(t: Ctx, device: SimulatedSurface, hand: (messages: number[][]) => void): Promise<void> {
	const { api, until, expectTrue, demo, textLf } = t;
	const has = (pattern: RegExp) => until(async () => pattern.test(await textLf(demo)), 5000);
	const text = await textLf(demo);
	const [down = [], up = []] = device.press(0, 0);
	hand([down, ...device.level(1, 127 - 20)]);
	expectTrue('CS27', 'a finger on a step puts its chance on the encoders', await until(() => api.surfaceState().device?.controls[1]?.label === 'Chance', 3000));
	hand([up]);
	expectTrue('CS27', 'and a turn writes it', await has(/C: "[^"]*bd\?/));
	hand([...device.button(TRIPLETS), ...device.press(1, 0)]);
	expectTrue('CS28', 'the buttons beside the pads set how long a step is', await until(async () => (await textLf(demo)) !== text, 5000));
	hand([...device.hold(MUTE, true), ...device.press(0, 7), ...device.hold(MUTE, false)]);
	expectTrue('CS29', 'Mute and a pad silence its sound', await has(/C: [^\n]*hush/));
	await pushTake(t, device, hand);
}

/** The settings on the display, and a pad played while Record is on. */
async function pushTake({ api, until, expectTrue, demo, textLf }: Ctx, device: SimulatedSurface, hand: (messages: number[][]) => void): Promise<void> {
	const first = (label: string) => until(() => api.surfaceState().device?.controls[0]?.label === label, 3000);
	hand(device.button(SETUP));
	expectTrue('CS30', 'Setup shows how clips are launched', await first('Launch Mode'));
	hand(device.button(SETUP));
	hand(device.hold(QUANTIZE, true));
	expectTrue('CS30', 'and Quantize its grid while it is held', await first('Quantize To'));
	// A turn there and back, so letting it go is not a press that quantizes the clip.
	hand([...device.level(0, 21), ...device.level(0, 127 - 20), ...device.hold(QUANTIZE, false)]);
	const before = await textLf(demo);
	hand([...device.button(RECORD), ...device.press(1, 7)]);
	expectTrue('CS31', 'a pad played while Record is on goes into the clip', await until(async () => (await textLf(demo)) !== before, 8000));
	hand(device.button(RECORD));
	// The take writes what is left of it after the button.
	await new Promise((done) => setTimeout(done, 600));
	await pushAlone({ api, until, expectTrue, demo, textLf } as Ctx, device, hand);
}

/** Mute and Delete pressed by themselves: the part in front and its clip. */
async function pushAlone({ api, until, expectTrue, demo, textLf }: Ctx, device: SimulatedSurface, hand: (messages: number[][]) => void): Promise<void> {
	const text = await textLf(demo);
	const is = (same: boolean) => until(async () => ((await textLf(demo)) === text) === same, 5000);
	hand(device.button(MUTE));
	expectTrue('CS32', 'Mute by itself mutes the part in front', await is(false));
	hand(device.button(MUTE));
	expectTrue('CS32', 'and a second press gives it back', await is(true));
	hand(device.button(DELETE));
	const { screen } = api.surfaceState();
	expectTrue('CS33', 'Delete by itself says on the display that the clip is empty', screen.kind === 'page' && /empty/.test(screen.message ?? ''));
	expectTrue('CS33', 'and its hits are gone', await is(false));
}

/** The tab with a Push drawn on it is a device of its own, as long as it is open. */
async function virtualPush({ api, until, expectTrue, shot }: Ctx): Promise<void> {
	const before = api.surfaceState().names.length;
	await vscode.commands.executeCommand('strdltn.virtualSurface');
	expectTrue('CS22', 'the virtual Push is one more device', await until(() => api.surfaceState().names.length === before + 1, 5000));
	// Nothing reports that the page has drawn.
	await new Promise((done) => setTimeout(done, 1500));
	await shot('surface-virtual-push');
	const tab = vscode.window.tabGroups.all.flatMap((group) => group.tabs).find(({ label }) => label === 'strdltn::Virtual Push');
	if (tab) await vscode.window.tabGroups.close(tab);
	expectTrue('CS22', 'and goes with its tab', !!tab && (await until(() => api.surfaceState().names.length === before, 3000)));
}

/** The Drum Rack of the part in front opened from a Push: a row turned, and back. */
async function pushDrumRack(t: Ctx, device: SimulatedSurface): Promise<void> {
	const { api, until, expectTrue, demo } = t;
	const page = () => {
		const { screen } = api.surfaceState();
		return screen.kind === 'page' ? screen : undefined;
	};
	api.surfaceHand(device.button(FIRST_DEVICE + 1));
	await until(() => !!page()?.names[1]?.on, 3000);
	api.surfaceHand(device.button(FIRST_DEVICE));
	expectTrue('CS16', 'the Drum Rack is picked and the pads are its sounds', await until(() => !!page()?.names[0]?.on && !!api.surfaceState().pads?.includes('hh'), 3000));
	expectTrue('CS16', 'the row of a sound is on the encoders', await until(() => !!page()?.names[0]?.text.startsWith('Drum Rack: ') && page()?.cells[0]?.name === 'Length', 3000));
	await t.shot('surface-drum-rack');
	const before = await t.textLf(demo);
	api.surfaceHand(device.level(3, 21));
	expectTrue('CS16', 'an encoder gives the row a swing in the code', await until(async () => (await t.textLf(demo)) !== before && (await t.textLf(demo)).includes('.swingBy('), 4000));
	expectTrue('CS16', 'the pads stay its sounds', !!api.surfaceState().pads);
	// Turned all the way back: the row plays straight again.
	api.surfaceHand(device.level(3, 64));
	expectTrue('CS16', 'turned back the swing is gone', await until(async () => !(await t.textLf(demo)).includes('.swingBy('), 4000));
}

/** The encoders on the devices of a part, and the pads on a Drum Rack. */
async function pushDevices(t: Ctx): Promise<unknown> {
	const { api, until, expect, expectTrue, demo } = t;
	const device = must(api.surfaceSimulate('push'), 'the simulated Push');
	await until(() => device.taken, 3000);
	const state = () => api.surfaceState();
	await vscode.commands.executeCommand('strdltn.devices.focus');
	expectTrue('CS10', 'the Rack of the growl is there', await t.rackShow(demo, '$growl'));
	// With the clips on the pads, the title of a Drum Rack lends them to its sounds.
	api.surfaceHand([...device.button(SESSION), ...device.button(DEVICE_VIEW)]);
	expectTrue('CS10', 'the encoders are on its first device', await until(() => state().device?.part === 'growl' && (state().device?.controls.length ?? 0) > 0, 4000));
	const before = state().device;
	api.surfaceHand(device.button(FIRST_DEVICE + 1));
	expectTrue('CS10', 'a button over the display picks the next device', await until(() => state().device?.title !== before?.title, 2000));
	expect('CS11', 'the screen has the names of the devices', state().screen.kind, 'page');
	await t.shot('surface-devices');
	await pushOpens(t, device);

	expectTrue('CS12', 'the Rack of the hats is there', await t.rackShow(demo, '$hh'));
	const title = '.rack-card.drum-rack > .card-head > .title';
	const clicked = await gesture(t, title, [{ click: true }]);
	expect('CS12', 'the title of the Drum Rack is clicked', clicked.error, undefined);
	expectTrue('CS12', 'the pads are its sounds', await until(() => !!state().pads?.includes('hh'), 3000));
	const pads = state().pads;
	await t.shot('surface-drum-pads');
	await gesture(t, title, [{ click: true }]);
	expectTrue('CS12', 'a second click gives the pads back to the Session', await until(() => !state().pads, 3000));
	await pushDrumRack(t, device);
	api.surfaceHand(device.button(MIX_VIEW));
	expectTrue('CS10', 'Mix gives the encoders back to the levels', await until(() => !state().device, 3000));
	return { before, pads };
}
