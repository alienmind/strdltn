// Step of the integration test for the shared devices: two devices of a part made into one with the form, its devices
// opened and turned, and the call put back into the part. Real clicks; the song plays silent and must not fail.
import * as vscode from 'vscode';
import type { Ctx } from './context';
import { gesture, lookUntil } from './gesture';

type Results = Record<string, unknown>;

const SONG = `setcps(0.5)
$low: note("c2*4").s("sawtooth").lpf(600).lpq(4).gain(0)
$high: note("c4*4").s("triangle").gain(0)
`;

/** SHARE1: the form opens on the button, two taps pick the filter, a ticked number becomes an argument. */
async function make(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { textLf, changes, rackShow, shot, expectTrue, expectMatch } = t;
	await rackShow(file, '$low');
	await gesture(t, '.rack-share', [{ click: true }]);
	const calls = await lookUntil(t, '.share-call', (g) => (g.read?.count ?? 0) > 0, 3000);
	out.calls = calls.read?.elements.map((e) => e.text) ?? calls.error;
	await gesture(t, '.share-call', [{ click: true }], { nth: 1 });
	await gesture(t, '.share-call', [{ click: true }], { nth: 2 });
	await gesture(t, '.share-arg input[type="checkbox"]', [{ click: true }]);
	await shot('shared-form');
	out.made = await changes(() => textLf(file), () => gesture(t, '.share-make', [{ click: true }]), 3000);
	expectMatch('SHARE1', 'the function is over the parts, with its range', String(out.made), /\/\/ @param freq 20\.\.20000 step 1 = 600: Freq of lpf\nregister\('device1', \(freq, pat\) => pat\.lpf\(freq\)\.lpq\(4\)\)\nsetcps/);
	expectMatch('SHARE1', 'the part calls it with the number it had', String(out.made), /\$low: note\("c2\*4"\)\.s\("sawtooth"\)\.device1\(600\)\.gain\(0\)/);
	const gone = await lookUntil(t, '.popover.share', (g) => !g.read?.count, 1500);
	expectTrue('SHARE1', 'the form is gone', !gone.read?.count);
}

/** SHARE2: the devices inside, opened from the card of the call. A knob there writes the function, and the argument has no hand. */
async function inside(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	const { api, textLf, until, shot, session, expect, expectTrue, expectMatch } = t;
	await rackOf(t, file, 'device1');
	await gesture(t, '.card-own', [{ click: true }]);
	await gesture(t, '.menu .menu-item', [{ click: true }]);
	const open = () => api.rack().bodies[0];
	expectTrue('SHARE2', 'the devices inside the function are a Rack of their own', await until(() => open()?.name === 'device1()', 5000));
	const head = await lookUntil(t, '.panel.rack.of-function .where', (g) => (g.read?.count ?? 0) > 0, 3000);
	out.says = head.read?.elements[0]?.text;
	expect('SHARE2', 'it says which parts an edit changes', out.says, 'an edit here changes low');
	await shot('shared-inside');
	const chain = open()?.chain;
	await api.rackMessage({ type: 'rackKnob', changes: [{ card: 'lpf', param: 'lpq', value: 9 }], phase: 'end', chain });
	out.turned = await textLf(file);
	expectMatch('SHARE2', 'a knob there writes the function', String(out.turned), /pat\.lpf\(freq\)\.lpq\(9\)\)\nsetcps/);
	out.argument = await api.rackMessage({ type: 'rackKnob', changes: [{ card: 'lpf', param: 'lpf', value: 900 }], phase: 'end', chain });
	expectTrue('SHARE2', 'an argument is not written over', !!(out.argument as { refused?: string } | undefined)?.refused && (await textLf(file)) === out.turned);
	expect('SHARE2', 'the song plays on without an error', session('editor', file)?.error, undefined);
	await gesture(t, '.panel.rack.of-function .body-close', [{ click: true }]);
	expectTrue('SHARE2', 'the cross closes it', await until(() => !api.rack().bodies.length, 3000));
}

async function rackOf(t: Ctx, file: vscode.Uri, kind: string): Promise<string> {
	await t.rackShow(file, '$low');
	const card = () => t.api.rack().rack?.cards.find((one) => one.kind === kind)?.id ?? '';
	await t.until(() => !!card(), 3000);
	return card();
}

/** SHARE3: the call becomes the calls of the function again, with the number of the part. */
async function putBack(t: Ctx, file: vscode.Uri, out: Results): Promise<void> {
	await t.api.rackMessage({ type: 'rackPutBack', card: await rackOf(t, file, 'device1') });
	out.back = await t.lineOf(file, '$low');
	t.expect('SHARE3', 'the part has its devices again', out.back, '$low: note("c2*4").s("sawtooth").lpf(600).lpq(9).gain(0)');
}

export async function runRackShared(t: Ctx): Promise<void> {
	const { steps, folder, openSong, backToDemo } = t;
	const out: Results = {};
	steps.rackShared = out;
	const file = vscode.Uri.joinPath(folder, 'zz-shared-test.strudel');
	try {
		await vscode.commands.executeCommand('strdltn.stop');
		await openSong(file, SONG, true);
		await vscode.commands.executeCommand('strdltn.devices.focus').then(undefined, () => undefined);
		await t.until(() => (t.api.rackPage()?.cards.length ?? 0) > 0, 20000);
		await make(t, file, out);
		await inside(t, file, out);
		await putBack(t, file, out);
	} finally {
		await vscode.commands.executeCommand('strdltn.stop');
		const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === file.toString());
		await vscode.window.tabGroups.close(open, true);
		await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
		await backToDemo();
	}
}
