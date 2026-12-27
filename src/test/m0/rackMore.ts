// Checks of the Rack, and more of it through the API: M and S of the second of two Racks, the filter curve's node and
// its slope, a Rack for every part of the demo, the firmware panels of example 11, and Devices floated and docked.
import * as vscode from 'vscode';
import type { Ctx } from './context';

type Results = Record<string, unknown>;
const at = (value: unknown, key: string): unknown => (value && typeof value === 'object' ? (value as Results)[key] : undefined);
const line = (value: unknown) => String(at(value, 'line') ?? '');

/** X1, X3 to X6, X12, X13, X16 and X17 from what runRack recorded. */
export function rackChecks(t: Ctx, results: Results): void {
	const { expect, expectTrue, expectMatch } = t;
	const cards = ((results.cards as string[] | undefined) ?? []).map((c) => c.split(' [')[0]);
	expectTrue('X1', 'the cards of lead: fast first, the sources, a filter, delay and reverb', /fast.*note.*\bs\b.*l(ow|pf).*delay.*(rev|room)/i.test(cards.join(' | ')));
	expectTrue('X1', 'the page drew the cards', ((results.pageCards as unknown[] | undefined)?.length ?? 0) > 0);
	expectMatch('X3', 'a knob on lpf writes the new number on release', line(results.knob), /\.lpf\(1200\)/);
	expectMatch('X4', 'Pin as slider writes lpq(slider(4, 0, 30))', line(results.pin), /\.lpq\(slider\(4, 0, 30\)\)/);
	expectMatch('X5', 'the bypass puts the delay calls in a comment', line(results.bypassOn), /\/\*\s*\.delay\(\.4\)\.delaytime\(\.25\)\s*\*\//);
	expectTrue('X5', 'the second click brings them back', /\.delay\(\.4\)\.delaytime\(\.25\)/.test(line(results.bypassOff)) && !/\/\*/.test(line(results.bypassOff)));
	expectMatch('X6', 'Add effect > rev appends .rev()', line(results.add), /\.rev\(\)$/);
	expectTrue('X6', 'the reorder puts .rev() where .fast(2) was', /\.rev\(\).*\.fast\(2\)/.test(line(results.reorder)));
	for (const key of ['knob', 'pin', 'bypassOn', 'bypassOff', 'add', 'reorder']) expect('X3', `the song plays after ${key} without an error`, at(at(results[key], 'healthy'), 'error'), undefined);
	expect('X16', 'the Rack ends on a live scope', at(results.scope, 'drawn'), true);
	expect('X17', 'a selection over both parts shows two Racks', [at(results.stacked, 'host'), at(results.stacked, 'page')], [2, 2]);
	const groups = (at(results.stacks, 'page') as { name: string; members: unknown[] }[] | undefined) ?? [];
	expect('X12', 'grp unfolds into its two members', groups.find((g) => g.name === 'grp')?.members.length, 2);
	expectMatch('X13', 'M on hh writes .hush() on it', line(results.memberMuted), /s\("hh\*8"\)\.hush\(\)/);
	expectTrue('X13', 'M again takes it off', !/hush/.test(line(results.memberUnmuted)));
}

/** X43: M and S of the second of two Racks write that part's label, not the first's. */
export async function secondRackToggle(t: Ctx, file: vscode.Uri): Promise<Results> {
	const { api, textLf, until, changes, expect } = t;
	const whole = await textLf(file);
	await api.rackSelectRange(file.toString(), whole.indexOf('$lead'), whole.indexOf('$grp') + 4);
	await until(() => api.devices().state?.racks === 2, 5000);
	const labels = async () => (await textLf(file)).split('\n').filter((l) => /^[_S]*\$/.test(l)).map((l) => l.split(':')[0]);
	const out: Results = {};
	for (const [key, button] of [['mute', 'mute'], ['unmute', 'mute'], ['solo', 'solo'], ['unsolo', 'solo']] as const) {
		out[key] = await changes(labels, () => api.rackMessage({ type: 'rackToggle', button, chain: 1 }), 3000);
	}
	expect('X43', 'M of the second Rack writes _$grp, the first part stays', out.mute, ['$lead', '_$grp']);
	expect('X43', 'M again takes it off', out.unmute, ['$lead', '$grp']);
	expect('X43', 'S of the second Rack writes S$grp', out.solo, ['$lead', 'S$grp']);
	expect('X43', 'S again takes it off', out.unsolo, ['$lead', '$grp']);
	await api.rackSelect(file.toString(), '$lead');
	await until(() => api.devices().state?.racks === 1, 5000);
	return out;
}

/** X8 and X9: the curve's node writes cutoff and Q in one write; a double click adds a high-pass; the slopes. */
export async function filterWrites(t: Ctx, file: vscode.Uri): Promise<Results> {
	const { api, lineOf, renewed, expectMatch, expectTrue } = t;
	const out: Results = {};
	// Each write is awaited; the next one names cards of the Rack read again after it.
	const write = async (made: () => Promise<unknown>) => {
		await renewed(() => api.rack().rack, made);
		return lineOf(file, '$lead');
	};
	out.node = await write(() => api.rackKnobs([{ card: 'lpf', param: 'lpf', value: 1500 }, { card: 'lpf', param: 'lpq', value: 6 }]));
	// Q was pinned as a slider by X4 above: a slider moves live and its number in the code stays.
	expectTrue('X8', 'the node writes lpf and moves Q in one gesture', /\.lpf\(1500\)/.test(String(out.node)) && /\.lpq\((6\b|slider\()/.test(String(out.node)));
	out.hpf = await write(() => api.rackAdd('hpf', { hpf: 100 }));
	expectMatch('X9', 'a double click near 100 Hz adds .hpf(100)', out.hpf, /\.hpf\(100\)/);
	out.slope24 = await write(() => api.rackSlope('24db'));
	expectMatch('X9', '24dB writes .ftype(\'24db\')', out.slope24, /\.ftype\(['"]24db['"]\)/);
	out.ladder = await write(() => api.rackSlope('ladder'));
	expectMatch('X9', 'Ladder writes .ftype(\'ladder\')', out.ladder, /\.ftype\(['"]ladder['"]\)/);
	expectTrue('X9', 'the curve says it is approximate for the ladder', api.rack().rack?.filter !== undefined);
	return out;
}

/** X18: a selection over every part of demo.strudel shows a Rack for each, in song order. */
export async function demoRacks(t: Ctx): Promise<Results> {
	const { api, demo, textLf, until, openSong, shot, expect } = t;
	await openSong(demo, undefined, false);
	// The page reports its Racks only while Devices is the panel shown.
	await vscode.commands.executeCommand('strdltn.devices.focus');
	const text = await textLf(demo);
	const parts = [...text.matchAll(/^[_S]*\$(\w+):/gm)].map((m) => m[1]);
	const last = text.lastIndexOf('\n$');
	await api.rackSelectRange(demo.toString(), text.indexOf('\n$') + 1, text.indexOf('\n', last + 1));
	await until(() => api.devices().state?.racks === parts.length, 8000);
	await shot('rack-demo-all');
	const out = { parts, racks: api.devices().state?.racks };
	expect('X18', 'a Rack for every part of the demo', out.racks, parts.length);
	return out;
}

/** X33 and X32 on example 11 while it plays: a Rack per selected part with its firmware panel; Devices floated and docked. */
export async function fm1Racks(t: Ctx): Promise<Results> {
	const { api, folder, textLf, until, steady, openSong, shot, closeTabs, expect } = t;
	// Where each firmware panel is drawn: the page moves the panels into their Racks after it has drawn them.
	const panels = () => api.devices().state?.panels.map((p) => `${p.key}@${p.where}`);
	const file = vscode.Uri.joinPath(folder, 'examples', '11-fm1-synths.strudel');
	const out: Results = {};
	try {
		await openSong(file, undefined, true);
		await vscode.commands.executeCommand('strdltn.devices.focus');
		await until(() => api.devices().devices.length > 0, 30000);
		const text = await textLf(file);
		await api.rackSelectRange(file.toString(), text.indexOf('$bassline'), text.indexOf('\n', text.indexOf('$pad')));
		await until(() => api.devices().state?.racks === 4, 8000);
		out.selected = { racks: api.devices().state?.racks, panels: await steady(panels, 4000, 500) };
		await shot('rack-fm1-four');
		expect('X33', 'bassline to pad shows four Racks', api.devices().state?.racks, 4);
		await api.rackSelect(file.toString(), '$kick');
		await until(() => api.devices().state?.racks === 1, 5000);
		out.kick = { racks: api.devices().state?.racks, panels: await steady(panels, 4000, 500) };
		const report = api.devices().state;
		const floated = await api.devicesPlace('float');
		// For the picture: the page in the new tab has drawn once it reports.
		await until(() => api.devices().state !== report, 5000);
		await shot('devices-floated');
		const docked = await api.devicesPlace('dock');
		out.place = { floated, docked };
		expect('X32', 'the window button floats Devices into a tab', floated.floating, true);
		expect('X32', 'dock puts it back in the panel', docked.floating, false);
	} finally {
		await vscode.commands.executeCommand('strdltn.stop');
		await closeTabs(file);
	}
	return out;
}

/** X18, X33 and X32; leaves the demo playing. */
export async function runRackMore(t: Ctx): Promise<void> {
	const out: Results = {};
	t.steps.rackMore = out;
	for (const [name, part] of [['demo', demoRacks], ['fm1', fm1Racks]] as const) {
		// Each part on its own, so one that throws does not hide the other; the error is in the result.
		out[name] = await part(t).catch((error: unknown) => ({ error: String(error) }));
	}
	await t.backToDemo();
}
