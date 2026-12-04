// Steps of the integration test for drum rows with their own length, rate and direction (STEPS1..), in the Rack's
// Sequence by real mouse input and in the step sequencer popup through its page's messages, and for the box of a
// firmware part that has no copy running (FWBOX1..).
import * as vscode from 'vscode';
import { must } from '../../shared/must';
import { setRate, setSwing } from '../../shared/stepRows';
import { type Ctx, EDITOR, sleep } from './context';
import { gesture, lookUntil, maximizePanel, settled } from './gesture';

type Results = Record<string, unknown>;

/** STEPS1 to STEPS5 on a scratch song with a `// @drums` row. */
async function stepRows(t: Ctx, out: Results): Promise<void> {
	const { api, folder, lineOf, textLf, shot, until, changes, steady, has, rackShow, expect, expectTrue, expectMatch } = t;
	const file = vscode.Uri.joinPath(folder, 'zz-steps-rows.strudel');
	await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(['setcpm(120/4)', '// @drums oh', '$beat: s("bd*4, ~ sd ~ sd, hh*8").bank("RolandTR909")', ''].join('\n')));
	await vscode.commands.executeCommand('vscode.openWith', file, EDITOR);
	await until(() => has('editor', file, 'local samples'), 30000);
	await vscode.commands.executeCommand('strdltn.devices.focus');
	await rackShow(file, '$beat');
	// A drag from the kick's first cell to its fifth.
	const cells = await lookUntil(t, '.seq-row:first-child .seq-cell', (g) => (g.read?.count ?? 0) > 4, 5000);
	const rects = (cells.read?.elements ?? []).map((e) => e.rect);
	const drag = () => gesture(t, '.seq-row:first-child .seq-cell', [{ drag: 0, dx: must(rects[4], 'cell 5').x - must(rects[0], 'cell 1').x }]);
	out.drag = rects.length > 4 ? await changes(() => lineOf(file, '$beat'), drag, 3000) : await lineOf(file, '$beat');
	await shot('steps-rows-drag');
	expectMatch('STEPS1', 'a drag across the kick row writes a polymeter of 5 steps', String(out.drag), /s\("\{bd ~ ~ ~ bd\}%16, ~ sd ~ sd, hh\*8"\)/);
	const back = api.rack()?.rack?.drums?.sequence.rows[0];
	expect('STEPS1', 'the Sequence reads it back as 5 steps at 16 a cycle', [back?.hits.length, back?.rate], [5, 16]);
	// The hats' menu: ping-pong. The menu is long; in a low panel its lower items are cut off and cannot be clicked.
	await maximizePanel(t, '.seq-sound');
	// The panel grows on its next frames: the rows are clicked where they end up.
	await steady(async () => (await lookUntil(t, '.seq-sound', (g) => (g.read?.count ?? 0) > 2, 3000)).read, 3000, 300);
	const menu = await gesture(t, '.seq-sound', [{ rightclick: true }], { nth: 2, read: { selector: '.menu .menu-item', all: true }, until: settled((g) => (g.read?.count ?? 0) > 0) });
	const items = (menu.read?.elements ?? []).map((e) => e.text);
	out.menu = items;
	const pong = items.findIndex((text) => text.includes('Ping-pong'));
	expectTrue('STEPS3', 'the row menu offers rate, direction and swing', pong >= 0 && items.some((x) => x.includes('steps a cycle')) && items.some((x) => x === 'Reverse'));
	// In the menu's own page: a menu an earlier step left open in another view has the same selector.
	const pick = () => gesture(t, '.menu .menu-item', [{ click: true }], { nth: pong, ...(menu.target ? { target: menu.target } : {}) });
	out.pong = pong >= 0 ? await changes(() => lineOf(file, '$beat'), pick, 3000) : await lineOf(file, '$beat');
	await vscode.commands.executeCommand('workbench.action.closePanel');
	await vscode.commands.executeCommand('strdltn.devices.focus');
	expectMatch('STEPS3', 'ping-pong splits the hats out as their own string', String(out.pong), /s\(stack\("\{bd ~ ~ ~ bd\}%16, ~ sd ~ sd", "hh\*8"\.palindrome\(\)\)\)/);
	// The popup: the // @drums row, then a rate and a swing as its page sends them.
	await api.clipOpen(file, '$beat');
	await until(() => !!api.clips().find((c) => c.label === '$beat')?.model?.drums, 5000);
	const model = api.clips().find((c) => c.label === '$beat')?.model?.drums;
	out.popupRows = model?.rows.map((r) => r.sound);
	expect('STEPS5', 'the step sequencer shows the empty oh row of // @drums', model?.rows.some((r) => r.sound === 'oh' && !r.hits.some((h) => h > 0)), true);
	await shot('steps-rows-popup');
	if (model) {
		// clipMessage resolves after the write.
		await api.clipMessage('$beat', { type: 'drums', drums: setRate(model, 1, 8) });
		out.rate = await lineOf(file, '$beat');
		expectMatch('STEPS2', 'a rate of 8 writes the snare as {...}%8', String(out.rate), /\{~ ~ ~ ~ sd ~ ~ ~ ~ ~ ~ ~ sd ~ ~ ~\}%8/);
		const now = api.clips().find((c) => c.label === '$beat')?.model?.drums;
		if (now) await api.clipMessage('$beat', { type: 'drums', drums: setSwing(now, 0, 0.2) });
		out.swing = await lineOf(file, '$beat');
		expectMatch('STEPS4', 'swing on the kick writes .swingBy(0.2, 8) after its own string', String(out.swing), /"\{bd ~ ~ ~ bd\}%16"\.swingBy\(0\.2, 8\)/);
	}
	expect('STEPS4', 'the song still reads as drums with no refusal', api.clips().find((c) => c.label === '$beat')?.refused, undefined);
	out.text = await textLf(file);
	api.clipCloseAll();
}

/** FWBOX1 and FWBOX2: example 11 with its pad muted, then unmuted. */
async function firmwareBox(t: Ctx, out: Results): Promise<void> {
	const { api, folder, textLf, shot, until, has, rackShow, expect, expectTrue } = t;
	const example = vscode.Uri.joinPath(folder, 'examples', '11-fm1-synths.strudel');
	const file = vscode.Uri.joinPath(folder, 'zz-fwbox.strudel');
	const song = (await textLf(example)).replace(/^S?\$pad:/m, '_$pad:').replace(/^S\$/gm, '$');
	await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(song));
	await vscode.commands.executeCommand('vscode.openWith', file, EDITOR);
	await until(() => has('editor', file, 'local samples'), 30000);
	await vscode.commands.executeCommand('strdltn.play');
	await until(() => api.devices().devices.length > 0, 30000);
	await vscode.commands.executeCommand('strdltn.devices.focus');
	await rackShow(file, 'pad');
	const box = await lookUntil(t, '.panel.idle', (g) => (g.read?.elements ?? []).some((e) => /OBERVAVE/.test(e.text)), 8000);
	await until(() => api.devices().state?.idle?.some((i) => i.part === 'pad') === true, 3000);
	out.box = (box.read?.elements ?? []).map((e) => e.text);
	out.idle = api.devices().state?.idle;
	await shot('fwbox-muted');
	expectTrue('FWBOX1', 'the muted pad shows a box with OBERVAVE and "not active"', (box.read?.elements ?? []).some((e) => /OBERVAVE/.test(e.text) && /not active/.test(e.text)));
	expect('FWBOX1', 'the box is in the pad\'s Rack, and no copy runs for it', [api.devices().state?.idle?.some((i) => i.part === 'pad' && i.where === 'rack'), api.devices().devices.some((d) => d.chainName === 'pad')], [true, false]);
	const doc = await vscode.workspace.openTextDocument(file);
	const at = doc.getText().indexOf('_$pad:');
	const edit = new vscode.WorkspaceEdit();
	edit.delete(file, new vscode.Range(doc.positionAt(at), doc.positionAt(at + 1)));
	await vscode.workspace.applyEdit(edit);
	// The editor's page gets the text a moment after the document, and reports nothing: a play before it plays the old text.
	await sleep(500);
	await vscode.commands.executeCommand('strdltn.play');
	const started = await until(() => api.devices().devices.some((d) => d.chainName === 'pad'), 20000);
	await until(() => !(api.devices().state?.idle?.some((i) => i.part === 'pad') ?? false), 5000);
	out.after = api.devices().state?.idle;
	await shot('fwbox-unmuted');
	expect('FWBOX2', 'unmuted, the pad gets its copy', started, true);
	expect('FWBOX2', 'and the box is gone', api.devices().state?.idle?.some((i) => i.part === 'pad') ?? false, false);
	await vscode.commands.executeCommand('strdltn.stop');
	// Its firmware copies and its Rack would stay in the Devices view and push the screens of later steps out of sight,
	// where they get no frames: the song is closed, which ends its engine.
	await vscode.commands.executeCommand('vscode.openWith', file, EDITOR);
	await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
	await until(() => !api.devices().state?.panels.some((panel) => panel.where.includes('zz-fwbox')), 10000);
}

export async function runStepsRows(t: Ctx): Promise<void> {
	const out: Results = {};
	t.steps.stepsRows = out;
	for (const [name, part] of [['rows', stepRows], ['firmwareBox', firmwareBox]] as const) {
		try {
			await part(t, out);
		} catch (error) {
			out[`${name}Error`] = String((error as Error)?.stack ?? error);
		}
	}
}
