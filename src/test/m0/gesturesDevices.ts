// Steps of the integration test with real mouse input in strdltn::Devices: the firmware panel's fold, the Rack folded
// to a row, the Rack's menus and knobs, the Drum Rack's pads and the Sequence's rows.
import * as vscode from 'vscode';
import type { Ctx } from './context';
import { gesture, look, lookUntil, maximizePanel, settled, type Gestured } from './gesture';
import { must } from '../../shared/must';
import { placeOf } from '../../host/vscode/places';

type Results = Record<string, unknown>;
const classes = (g: Gestured | undefined, i = 0) => must(g, 'a panel state').read?.elements[i]?.classes ?? [];
const width = (g: Gestured | undefined, i = 0) => must(g, 'a panel state').read?.elements[i]?.rect.w ?? 0;

/** D1 and X31: the arrow of an OBERVAVE panel goes knobs only, slice, open. */
async function panelFold(t: Ctx, out: Results): Promise<void> {
	const { shot, expect, expectTrue } = t;
	const panel = { read: { selector: '.panel:not(.rack)', styles: ['width'] } };
	const states: Gestured[] = [await gesture(t, '.panel:not(.rack) .fold', [], panel)];
	for (let i = 1; i <= 3; i++) {
		const before = must(states.at(-1), 'the state before');
		states.push(await gesture(t, '.panel:not(.rack) .fold', [{ click: true }], { ...panel, until: settled(before) }));
		await shot(`gesture-panel-fold-${i}`);
	}
	out.panelFold = states.map((s) => ({ error: s.error, classes: classes(s), width: width(s) }));
	expect('D1', 'the panel arrow answers', states.map((s) => s.error), [undefined, undefined, undefined, undefined]);
	expectTrue('D1', 'the first click changes the panel (knobs only)', classes(states[1]).join(' ') !== classes(states[0]).join(' '));
	expectTrue('D1', 'the second click makes it a narrow slice', width(states[2]) > 0 && width(states[2]) < width(states[0]) / 2);
	expect('D1', 'the third click opens it again', [classes(states[3]).join(' '), width(states[3])], [classes(states[0]).join(' '), width(states[0])]);
}

/** X40, X41 and PAD1: a tap on a pad writes nothing until the red arrow; its menu adds its row with `// @drums` and takes it out; every row has the same height. */
async function pads(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { textLf, changes, rackShow, shot, expect, expectTrue, expectMatch } = t;
	await rackShow(file, '$kick');
	const all = await lookUntil(t, '.pad', (g) => (g.read?.count ?? 0) > 0, 5000);
	const index = (all.read?.elements ?? []).findIndex((e) => e.text.startsWith('sd') && !e.classes.includes('on'));
	out.pads = (all.read?.elements ?? []).map((e) => `${e.text}${e.classes.includes('on') ? '*' : ''}`);
	if (index < 0) throw new Error('no dark sd pad on the kick');
	const before = await textLf(file);
	const tapped = await gesture(t, '.pad', [{ click: true }], { nth: index, read: { selector: '.rack.tapped .capture-button' }, until: (g) => (g.read?.count ?? 0) > 0 });
	expect('PAD1', 'a tap on a pad waits for the red arrow', [tapped.read?.count, (await textLf(file)) === before], [1, true]);
	const captured = await changes(() => textLf(file), () => gesture(t, '.capture-button', [{ click: true }]), 3000);
	expectMatch('PAD1', 'the arrow writes the tap into $kick', captured, /\$kick:.*\bsd\b/);
	await t.restore(file, before);
	await lookUntil(t, '.pad', (g) => !(g.read?.elements ?? [])[index]?.classes.includes('on'), 3000);
	const row = async () => {
		await gesture(t, '.pad', [{ rightclick: true }], { nth: index, read: { selector: '.menu .menu-item' }, until: (g) => (g.read?.count ?? 0) > 0 });
		return gesture(t, '.menu .menu-item', [{ click: true }]);
	};
	const added = await changes(() => textLf(file), row, 3000);
	expectMatch('X40', 'the menu of the sd pad writes // @drums sd (its row has no hit yet) above $kick', added, /\/\/ @drums sd\n\$kick:/);
	// The Rack is read again a moment after the write, then drawn.
	const rows = await lookUntil(t, '.seq-row', (g) => (g.read?.count ?? 0) >= 2, 3000);
	const heights = (rows.read?.elements ?? []).map((e) => e.rect.h);
	out.rowHeights = heights;
	expectTrue('X40', 'an sd row comes under bd', heights.length >= 2);
	expect('X41', 'every row of the Sequence has the same height', new Set(heights).size, 1);
	await shot('gesture-pad-added');
	const removed = await changes(() => textLf(file), row, 3000);
	expectTrue('X40', 'the menu again takes sd out, and the list with it', !/\/\/ @drums/.test(removed));
}

/** X20, X22 and P21: a Sequence cell writes the string, a card folds and unfolds, Expand opens the editor and Escape closes it. */
async function cards(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { api, lineOf, until, changes, expect, expectTrue } = t;
	const before = await lineOf(file, '$kick');
	// The Rack drawn again after the pads' writes, before a cell of it is clicked.
	await lookUntil(t, '.seq-cell:not(.on)', (g) => (g.read?.count ?? 0) > 0, 3000);
	out.cell = await changes(() => lineOf(file, '$kick'), () => gesture(t, '.seq-cell:not(.on)', [{ click: true }]), 3000);
	expectTrue('X20', 'a cell of the Sequence writes the string', out.cell !== before);
	const collapsed = { read: { selector: '.collapsed', all: true } };
	const folded = await gesture(t, '.card-fold', [{ click: true }], { ...collapsed, until: (g) => (g.read?.count ?? 0) > 0 });
	expectTrue('X22', 'the arrow folds the card to a slice', (folded.read?.count ?? 0) > 0);
	const open = await gesture(t, '.collapsed .card-fold', [{ click: true }], { ...collapsed, until: (g) => (g.read?.count ?? 0) < (folded.read?.count ?? 0) });
	expect('X22', 'the arrow unfolds it', open.read?.count ?? 0, (folded.read?.count ?? 1) - 1);
	await gesture(t, '.card-expand', [{ click: true }]);
	const opened = await until(() => api.clips().some((c) => c.visible), 5000);
	expect('X20', 'Expand opens the step sequencer over the song', opened, true);
	// A click near the top edge of the popup, left of Close, puts the focus in the song tab's page without editing.
	const box = await look(t, '.clip-window-box');
	const top = -((box.read?.elements[0]?.rect.h ?? 40) / 2) + 6;
	await gesture(t, '.clip-window-box', [{ click: true, dy: top, dx: -100 }, { key: 'Escape' }]);
	await until(() => !api.clips().some((c) => c.visible), 3000);
	expect('P21', 'Escape closes the clip window', api.clips().some((c) => c.visible), false);
	// The popup is over the song tab, which the maximized panel covers: the panel goes while Close is clicked.
	await vscode.commands.executeCommand('workbench.action.closePanel');
	await api.clipOpen(placeOf(file), '$kick');
	await lookUntil(t, '.clip-window-close', (g) => (g.read?.count ?? 0) > 0, 3000);
	await gesture(t, '.clip-window-close', [{ click: true }]);
	await until(() => !api.clips().some((c) => c.visible), 3000);
	expect('P21', 'Close closes it', api.clips().some((c) => c.visible), false);
	await vscode.commands.executeCommand('strdltn.devices.focus');
	expect('P21', 'the song keeps playing', t.session('editor', file)?.started, true);
}

/** X38 and X24: the Rack head's MIDI and + buttons open their menus, same size as each other. */
async function headMenus(t: Ctx, out: Results): Promise<void> {
	const { shot, expect, expectTrue } = t;
	const head = await look(t, '.rack-midi, .rack-add');
	out.headButtons = (head.read?.elements ?? []).map((e) => `${e.classes.join('.')} ${e.rect.w}x${e.rect.h}`);
	const sizes = (head.read?.elements ?? []).map((e) => `${e.rect.w}x${e.rect.h}`);
	expect('X38', 'MIDI and + are the same size', new Set(sizes).size, 1);
	const items = { read: { selector: '.menu .menu-item', all: true } };
	const midi = await gesture(t, '.rack-midi', [{ click: true }], { ...items, until: settled((g) => (g.read?.count ?? 0) > 0) });
	out.midiMenu = (midi.read?.elements ?? []).map((e) => e.text);
	await shot('gesture-rack-midi-menu');
	expectTrue('X24', 'MIDI opens a menu with MIDI out and MIDI in', (midi.read?.count ?? 0) > 0);
	await gesture(t, '.menu', [{ key: 'Escape' }], { read: { selector: '.menu', all: true }, until: (g) => (g.read?.count ?? 0) === 0 });
	const add = await gesture(t, '.rack-add', [{ click: true }], { ...items, until: settled((g) => (g.read?.count ?? 0) > 3) });
	out.addMenu = (add.read?.elements ?? []).map((e) => e.text).slice(0, 20);
	expectTrue('X38', '+ opens the effect menu', (add.read?.count ?? 0) > 3);
	// A key goes to the page that has the focus: a click on the menu's heading gives it to the Rack's page first.
	const closed = await gesture(t, '.menu .menu-head', [{ click: true }, { key: 'Escape' }], { read: { selector: '.menu', all: true }, until: (g) => (g.read?.count ?? 0) === 0 });
	expect('X15', 'Escape closes the menu', closed.read?.count ?? 0, 0);
}

/** X3 and X15: a Rack knob dragged, wheeled and double-clicked by the mouse writes the part. */
async function knobs(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { lineOf, changes, expectTrue } = t;
	const before = await lineOf(file, '$lead');
	// Each turn writes on release; the next knob is turned on the Rack drawn after it.
	const turn = (selector: string, actions: Parameters<typeof gesture>[2]) => changes(() => lineOf(file, '$lead'), () => gesture(t, selector, actions), 3000);
	out.dragged = await turn('.rack-knob[data-param="lpf"] .knob-dial', [{ drag: 50 }]);
	expectTrue('X3', 'a drag on Freq writes a new lpf on release', out.dragged !== before && /\.lpf\(\d/.test(String(out.dragged)));
	out.wheeled = await turn('.rack-knob[data-param="lpq"] .knob-dial', [{ wheel: -100 }, { wheel: -100 }]);
	expectTrue('X15', 'the wheel on Q writes a new lpq', out.wheeled !== out.dragged);
	out.defaulted = await turn('.rack-knob[data-param="lpf"] .knob-dial', [{ dblclick: true }]);
	expectTrue('X15', 'a double click puts Freq back to its default', out.defaulted !== out.wheeled);
}

/** X39: a folded Rack is one row of its code; a click on a piece opens it and marks the card. */
async function foldedRow(t: Ctx, out: Results): Promise<void> {
	const { api, demo, textLf, until, steady, shot, expect, expectTrue } = t;
	const text = await textLf(demo);
	await api.rackSelectRange(demo.toString(), text.indexOf('\n$kick') + 1, text.indexOf('\n$bass') + 4);
	await until(() => (api.devices().state?.racks ?? 0) > 1, 8000);
	await steady(() => api.devices().state?.racks, 3000, 400);
	const folded = await gesture(t, '.panel.rack:not(.folded) .fold', [{ click: true }], { read: { selector: '.panel.rack.folded', all: true }, until: settled((g) => (g.read?.count ?? 0) > 0) });
	out.foldedRacks = (folded.read?.elements ?? []).map((e) => `${e.rect.h} ${e.text.slice(0, 60)}`);
	expect('X39', 'the arrow folds a Rack', folded.read?.count, 1);
	expectTrue('X39', 'the folded Rack is one row with the code', (folded.read?.elements[0]?.rect.h ?? 999) < 60 && /\(/.test(folded.read?.elements[0]?.text ?? ''));
	await shot('gesture-rack-row');
	const picked = await gesture(t, '.panel.rack.folded .chain-piece', [{ click: true }], { nth: 1, read: { selector: '.found', all: true }, until: settled((g) => (g.read?.count ?? 0) > 0) });
	out.picked = picked.read?.elements.map((e) => e.classes.join('.'));
	expect('X39', 'a click on a piece marks its card', picked.read?.count, 1);
	const after = await look(t, '.panel.rack.folded');
	expectTrue('X39', 'and unfolds the Rack', !!after.error || (after.read?.count ?? 0) === 0);
}

const RACK_SONG = 'setcps(0.5)\n$lead: note("c3 e3 g3 b3").s("sawtooth").lpf(800).lpq(4).room(.3)\n$kick: s("bd*4").bank("RolandTR909")\n';

/** Every part in its own try, so one that fails does not hide the others. */
async function each(out: Results, parts: [string, () => Promise<void>][]): Promise<void> {
	for (const [name, part] of parts) {
		await part().catch((error: unknown) => {
			out[`${name}Error`] = String(error);
		});
	}
}

/** D1, X3, X15, X20, X22, X24, X38 to X41 and P21 with the mouse; leaves the demo playing. */
export async function runGesturesDevices(t: Ctx): Promise<void> {
	const { folder, openSong, closeTabs } = t;
	const out: Results = {};
	t.steps.gesturesDevices = out;
	const example = vscode.Uri.joinPath(folder, 'examples', '11-fm1-synths.strudel');
	const file = vscode.Uri.joinPath(folder, 'zz-gesture-rack.strudel');
	try {
		await openSong(example, undefined, true);
		await vscode.commands.executeCommand('strdltn.devices.focus');
		await t.rackShow(example, '$acid');
		await maximizePanel(t, '.rack-card');
		// The firmware panel comes when its engine has loaded, and takes its size on the frames after.
		await lookUntil(t, '.panel:not(.rack) .fold', (g) => (g.read?.count ?? 0) > 0, 15000);
		await t.steady(async () => (await look(t, '.panel:not(.rack)', ['width'])).read, 3000, 400);
		await each(out, [['panelFold', () => panelFold(t, out)]]);
		await vscode.commands.executeCommand('strdltn.stop');
		await closeTabs(example);
		await openSong(file, RACK_SONG, true);
		await vscode.commands.executeCommand('strdltn.devices.focus');
		await t.rackShow(file, '$lead');
		await each(out, [
			['headMenus', () => headMenus(t, out)],
			['knobs', () => knobs(t, file, out)],
			['pads', () => pads(t, file, out)],
			['cards', () => cards(t, file, out)],
			['foldedRow', () => foldedRow(t, out)],
		]);
	} finally {
		// Closed, not toggled: a step in between may have closed and reopened the panel, and a toggle would then
		// leave it maximized for every step after this one.
		await vscode.commands.executeCommand('workbench.action.closePanel');
		await vscode.commands.executeCommand('strdltn.stop');
		await (await vscode.workspace.openTextDocument(file)).save();
		await closeTabs(file);
		await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
		await t.backToDemo();
	}
}
