// Steps of the integration test with real mouse input in the Faders view, the Arrangement and the Session: the LFO
// popover, Assign, LIM, the automation display, cells and scenes, and a clip opened by hand.
import * as vscode from 'vscode';
import { type Ctx, EDITOR, sleep } from './context';
import { gesture, look, lookUntil, settled } from './gesture';

/** How long a click that should do nothing is given to show that it did: the page answers a click within a frame or two. */
const NOTHING_MS = 500;

type Results = Record<string, unknown>;

/** M5-8, F6 and F3 in the Faders view of the demo. */
async function faders(t: Ctx, out: Results): Promise<void> {
	const { api, shot, expect, expectTrue, expectMatch } = t;
	await vscode.commands.executeCommand('strdltn.mixer.focus');
	t.allStrips();
	await api.mixerShow(['growl']);
	const menu = await gesture(t, '.strip[data-chain] input[data-slider]', [{ rightclick: true }], { read: { selector: '.menu .menu-item', all: true }, until: settled((g) => (g.read?.count ?? 0) > 0) });
	const items = (menu.read?.elements ?? []).map((e) => e.text);
	out.faderMenu = items;
	const lfo = items.findIndex((text) => /Modulate \(LFO\)/.test(text));
	expectTrue('M5-8', 'a right-click on a fader offers Modulate (LFO)...', lfo >= 0);
	if (lfo >= 0) {
		// In the menu's own page: a menu an earlier step left open in another view has the same selector.
		const pop = await gesture(t, '.menu .menu-item', [{ click: true }], { nth: lfo, ...(menu.target ? { target: menu.target } : {}), read: { selector: '.popover.lfo', all: true }, until: settled((g) => (g.read?.count ?? 0) > 0) });
		const shapes = await look(t, '.popover.lfo .pill');
		out.lfoPopover = { text: pop.read?.elements[0]?.text, shapes: shapes.read?.count };
		await shot('gesture-lfo-popover');
		expect('M5-8', 'the popover has 7 wave pills', shapes.read?.count, 7);
		expectMatch('M5-8', 'it shows the code of the LFO', pop.read?.elements[0]?.text, /\.slow\(\d+(\.\d+)?\)\.range\(/);
		await gesture(t, '.popover.lfo', [{ key: 'Escape' }], { read: { selector: '.popover.lfo', all: true }, until: (g) => (g.read?.count ?? 0) === 0 });
	}
	const assign = await look(t, '.tool.map');
	out.assign = assign.read?.elements[0]?.text;
	expect('F6', 'the macro bar button reads Assign', assign.read?.elements[0]?.text, 'Assign');
	const lit = (g: { read?: { elements: { classes: string[] }[] } }) => !!g.read?.elements[0]?.classes.includes('on');
	const on = await gesture(t, '.strip.master .head-btn.lim', [{ click: true }], { until: lit, ms: 3000 });
	const off = await gesture(t, '.strip.master .head-btn.lim', [{ click: true }], { until: (g) => !lit(g), ms: 3000 });
	out.lim = { on: on.read?.elements[0]?.classes, off: off.read?.elements[0]?.classes };
	expectTrue('F3', 'LIM in the Master strip lights on a click', on.read?.elements[0]?.classes.includes('on'));
	expectTrue('F3', 'and goes off on the next', !off.read?.elements[0]?.classes.includes('on'));
}

/** U10: the AUTOMATION buttons of the Arrangement's toolbar: On parts, Hide, Lanes. */
async function automationDisplay(t: Ctx, out: Results): Promise<void> {
	const { api, shot, expectTrue } = t;
	await api.arrangementShow('arrangement');
	for (const show of ['parts', 'off', 'lanes']) {
		const button = await gesture(t, `.tool[data-show="${show}"]`, [{ click: true }], { until: (g) => !!g.read?.elements[0]?.classes.includes('on'), ms: 3000 });
		out[`show-${show}`] = button.read?.elements[0]?.classes;
		await shot(`gesture-automation-${show}`);
		expectTrue('U10', `the ${show} button lights when clicked`, button.read?.elements[0]?.classes.includes('on'));
	}
}

/** W4 and P12: a clip opened as a double click does it opens the part's editor. */
async function codePopup(t: Ctx, out: Results): Promise<void> {
	const { api, until, shot, expect } = t;
	const kick = api.mixer().model?.chains.findIndex((c) => c.name === 'kick') ?? -1;
	// The message the clip window sends. The window itself is drawn by the song tab's page on a double click
	// on the canvas, which the test cannot aim at a clip: its look is a manual check (AR6).
	api.arrangementMessage({ type: 'openClip', chain: kick, bar: 2, clip: 'Main' });
	const opened = await until(() => api.clips().some((c) => c.label === '$kick' && c.visible), 5000);
	await shot('gesture-code-popup');
	out.opened = opened;
	expect('P12', 'A clip opens the part editor over the Arrangement', opened, true);
	expect('P12', 'the Devices view shows the part Rack', api.rack().part, 'kick');
	api.clipCloseAll();
}

/** A10, A11 and C14 in the Session of the demo: a cell launches and stops its part; no part has read-only code cells. */
async function session(t: Ctx, out: Results): Promise<void> {
	const { api, until, shot, expect, expectTrue } = t;
	await api.arrangementShow('session');
	const slots = await lookUntil(t, '.slot', (g) => (g.read?.count ?? 0) > 0, 5000);
	const elements = slots.read?.elements ?? [];
	const clip = elements.findIndex((e) => e.classes.includes('filled') && !e.classes.includes('playing') && !e.classes.includes('code'));
	const code = elements.findIndex((e) => e.classes.includes('code'));
	out.slots = { count: slots.read?.count, clip, code };
	// No read-only mode: a part made by code, growl, has cells like any other part.
	expect('C14', 'growl has no read-only code cells', code, -1);
	if (clip >= 0) {
		await gesture(t, '.slot', [{ click: true }], { nth: clip });
		const launched = await until(() => api.arrangement().launches.length > 0, 8000);
		await shot('gesture-session-cell');
		expect('A10', 'a click on a cell launches its part', launched, true);
		await gesture(t, '.slot', [{ click: true }], { nth: clip });
		expectTrue('A10', 'a second click stops it at the next bar', await until(() => api.arrangement().launches.some((l) => l.section === undefined), 8000));
		await gesture(t, '.scene', [{ click: true }], { nth: 0 });
		expect('A11', 'a scene button takes every part back to the song', await until(() => api.arrangement().launches.length === 0, 8000), true);
		// The next parts want the song to run on.
		api.arrangementMessage({ type: 'release' });
	}
	if (code >= 0) {
		const before = api.arrangement().launches.length;
		await gesture(t, '.slot', [{ click: true }], { nth: code });
		await sleep(NOTHING_MS);
		expect('C14', 'a click on a code cell launches nothing', api.arrangement().launches.length, before);
		await gesture(t, '.slot', [{ dblclick: true }], { nth: code });
		await sleep(NOTHING_MS);
		out.afterCodeDouble = { mode: api.arrangement().state?.mode, clips: api.clips().filter((c) => c.visible).map((c) => c.label) };
		expect('C14', 'the double click opens no piano roll', api.clips().some((c) => c.visible), false);
	}
}

/** M5-8, F3, F6, U10, W4, P12, A10, A11 and C14 with the mouse, on the demo; leaves the demo playing. */
export async function runGesturesViews(t: Ctx): Promise<void> {
	const { demo } = t;
	const out: Results = {};
	t.steps.gesturesViews = out;
	await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
	await vscode.commands.executeCommand('strdltn.play');
	await t.until(() => t.started(demo), 20000);
	for (const [name, part] of [['faders', faders], ['automationDisplay', automationDisplay], ['codePopup', codePopup], ['session', session]] as const) {
		// The song tab's own parts need its height: earlier steps make the panel tall (the Mixer's fit) and leave it so.
		if (name !== 'faders') await vscode.commands.executeCommand('workbench.action.closePanel');
		// A clip editor left open by an earlier step covers the song tab and takes the clicks.
		t.api.clipCloseAll();
		// The song tab takes the room of the panel on its next frames; nothing reports the new size.
		await sleep(400);
		// Each part on its own, so one that throws does not hide the others; the error is in the result.
		await part(t, out).catch((error: unknown) => {
			out[`${name}Error`] = String(error);
		});
	}
	await t.api.arrangementShow('arrangement');
	await vscode.commands.executeCommand('strdltn.view.code');
	await t.backToDemo();
}
