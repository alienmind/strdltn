// Steps of the integration test with real mouse input in the Faders view, the Arrangement and the Session: the LFO
// popover, Assign, LIM, the automation display, cells and scenes, and the code popup's Edit notes.
import * as vscode from 'vscode';
import { type Ctx, EDITOR, sleep } from './context';
import { gesture, look } from './gesture';

type Results = Record<string, unknown>;

/** M5-8, F6 and F3 in the Faders view of the demo. */
async function faders(t: Ctx, out: Results): Promise<void> {
	const { api, shot, expect, expectTrue, expectMatch } = t;
	await vscode.commands.executeCommand('strdltn.mixer.focus');
	await api.mixerShow(['bass']);
	await sleep(1000);
	const menu = await gesture(t, '.strip[data-chain] input[data-slider]', [{ rightclick: true }, { wait: 500 }], { read: { selector: '.menu .menu-item', all: true } });
	const items = (menu.read?.elements ?? []).map((e) => e.text);
	out.faderMenu = items;
	const lfo = items.findIndex((text) => /Modulate \(LFO\)/.test(text));
	expectTrue('M5-8', 'a right-click on a fader offers Modulate (LFO)...', lfo >= 0);
	if (lfo >= 0) {
		const pop = await gesture(t, '.menu .menu-item', [{ click: true }, { wait: 800 }], { nth: lfo, read: { selector: '.popover.lfo', all: true } });
		const shapes = await look(t, '.popover.lfo .pill');
		out.lfoPopover = { text: pop.read?.elements[0]?.text, shapes: shapes.read?.count };
		await shot('gesture-lfo-popover');
		expect('M5-8', 'the popover has 7 wave pills', shapes.read?.count, 7);
		expectMatch('M5-8', 'it shows the code of the LFO', pop.read?.elements[0]?.text, /\.slow\(\d+(\.\d+)?\)\.range\(/);
		await gesture(t, '.popover.lfo', [{ key: 'Escape' }, { wait: 400 }]);
	}
	const assign = await look(t, '.tool.map');
	out.assign = assign.read?.elements[0]?.text;
	expect('F6', 'the macro bar button reads Assign', assign.read?.elements[0]?.text, 'Assign');
	const on = await gesture(t, '.strip.master .badge.lim', [{ click: true }, { wait: 600 }]);
	const off = await gesture(t, '.strip.master .badge.lim', [{ click: true }, { wait: 600 }]);
	out.lim = { on: on.read?.elements[0]?.classes, off: off.read?.elements[0]?.classes };
	expectTrue('F3', 'LIM in the Master strip lights on a click', on.read?.elements[0]?.classes.includes('on'));
	expectTrue('F3', 'and goes off on the next', !off.read?.elements[0]?.classes.includes('on'));
}

/** U10: the AUTOMATION buttons of the Arrangement's toolbar: On parts, Hide, Lanes. */
async function automationDisplay(t: Ctx, out: Results): Promise<void> {
	const { api, shot, expectTrue } = t;
	await api.arrangementShow('arrangement');
	await sleep(1000);
	for (const show of ['parts', 'off', 'lanes']) {
		const button = await gesture(t, `.tool[data-show="${show}"]`, [{ click: true }, { wait: 800 }]);
		out[`show-${show}`] = button.read?.elements[0]?.classes;
		await shot(`gesture-automation-${show}`);
		expectTrue('U10', `the ${show} button lights when clicked`, button.read?.elements[0]?.classes.includes('on'));
	}
}

/** W4 and P12: a clip's code popup (as a double click opens it), then Edit notes opens the part's editor. */
async function codePopup(t: Ctx, out: Results): Promise<void> {
	const { api, until, shot, expect, expectTrue } = t;
	const kick = api.mixer().model?.chains.findIndex((c) => c.name === 'kick') ?? -1;
	api.arrangementMessage({ type: 'openClip', chain: kick, bar: 16, clip: 'Main' });
	await sleep(1200);
	const popup = await look(t, '.clip-popup-box');
	out.popup = popup.read?.elements[0]?.text.slice(0, 120);
	await shot('gesture-code-popup');
	expectTrue('W4', 'a double click on a clip opens a popup with the part code', /kick|KICK/.test(popup.read?.elements[0]?.text ?? ''));
	const notes = await look(t, '.clip-popup-head .tool');
	const index = (notes.read?.elements ?? []).findIndex((e) => e.text === 'Edit notes');
	expectTrue('P12', 'the popup has Edit notes', index >= 0);
	if (index < 0) return;
	await gesture(t, '.clip-popup-head .tool', [{ click: true }, { wait: 1500 }], { nth: index });
	const opened = await until(() => api.clips().some((c) => c.label === '$kick' && c.visible), 5000);
	expect('P12', 'Edit notes opens the part editor over the Arrangement', opened, true);
	expect('P12', 'the Devices view shows the part Rack', api.rack().part, 'kick');
	api.clipCloseAll();
}

/** A10, A11 and C14 in the Session of the demo: a cell launches and stops its part; a code cell is read-only. */
async function session(t: Ctx, out: Results): Promise<void> {
	const { api, until, shot, expect, expectTrue } = t;
	await api.arrangementShow('session');
	await sleep(1000);
	const slots = await look(t, '.slot');
	const elements = slots.read?.elements ?? [];
	const clip = elements.findIndex((e) => e.classes.includes('filled') && !e.classes.includes('code'));
	const code = elements.findIndex((e) => e.classes.includes('code'));
	out.slots = { count: slots.read?.count, clip, code };
	expectTrue('C14', 'acid has striped code cells', code >= 0);
	if (clip >= 0) {
		await gesture(t, '.slot', [{ click: true }], { nth: clip });
		const launched = await until(() => api.arrangement().launches.length > 0, 8000);
		await shot('gesture-session-cell');
		expect('A10', 'a click on a cell launches its part', launched, true);
		await gesture(t, '.slot', [{ click: true }], { nth: clip });
		expectTrue('A10', 'a second click stops it at the next bar', await until(() => api.arrangement().launches.some((l) => l.section === undefined), 8000));
		await gesture(t, '.scene', [{ click: true }], { nth: 0 });
		expect('A11', 'a scene button takes every part back to the song', await until(() => api.arrangement().launches.length === 0, 8000), true);
	}
	if (code >= 0) {
		const before = api.arrangement().launches.length;
		await gesture(t, '.slot', [{ click: true }, { wait: 1500 }], { nth: code });
		expect('C14', 'a click on a code cell launches nothing', api.arrangement().launches.length, before);
		await gesture(t, '.slot', [{ dblclick: true }, { wait: 1500 }], { nth: code });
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
	await sleep(2000);
	for (const [name, part] of [['faders', faders], ['automationDisplay', automationDisplay], ['codePopup', codePopup], ['session', session]] as const) {
		// Each part on its own, so one that throws does not hide the others; the error is in the result.
		await part(t, out).catch((error: unknown) => {
			out[`${name}Error`] = String(error);
		});
	}
	await t.api.arrangementShow('arrangement');
	await vscode.commands.executeCommand('strdltn.view.code');
	await t.backToDemo();
}
