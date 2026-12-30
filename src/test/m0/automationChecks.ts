// Checks of Record Automation, and a number of the curve changed by hand (U9).
import type * as vscode from 'vscode';
import type { Ctx } from './context';
import { placeOf } from '../../host/vscode/places';

type Results = Record<string, unknown>;
const at = (value: unknown, key: string): unknown => (value && typeof value === 'object' ? (value as Results)[key] : undefined);

/** U1, U2, U5 and U7 from what runAutomation recorded. */
export function automationChecks(t: Ctx, results: Results): void {
	const { expect, expectTrue } = t;
	expect('U1', 'Record Automation lights and stays armed', at(results.armed, 'armed'), true);
	const recorded = results.recorded as Results | undefined;
	expect('U2', 'the take is written as a curve in place of VOL', recorded?.ok, true);
	const code = ((recorded?.code as string[] | undefined) ?? []).join('\n');
	expectTrue('U2', '.gain(VOL) became .gain(arrange([...])/*auto VOL*/)', /\.gain\(arrange\(\[.*\]\)\/\*auto VOL\*\/\)/.test(code));
	const segments = (/arrange\((.*)\)\/\*auto VOL/.exec(code)?.[1]?.match(/\[/g) ?? []).length;
	expectTrue('U2', 'at most 16 segments', segments > 0 && segments <= 16);
	expect('U2', 'no .arrangement.json file appears', recorded?.sideFile, false);
	const lanes = (recorded?.lanes as { key: string; points: number }[] | undefined) ?? [];
	expectTrue('U5', 'the Arrangement gets a lane VOL with points', lanes.some((l) => l.key === 'VOL' && l.points > 1));
	expect('U5', 'the curve plays without an error', at(results.playback, 'error'), undefined);
	expect('U7', 'a move by hand turns the lane off', at(results.override, 'laneOn'), false);
	expectTrue('U7', 'the line becomes .gain(VOL/*auto off arrange(...)*/)', /\.gain\(VOL\/\*auto off arrange\(/.test(((at(results.override, 'code') as string[] | undefined) ?? []).join('\n')));
	expect('U7', 'Re-enable in Music Controls lights', at(at(results.override, 'controls'), 'overridden'), true);
	expect('U7', 'Re-enable writes the curve back', at(results.reenabled, 'laneOn'), true);
	expectTrue('U7', 'the curve is back in place of VOL', /\.gain\(arrange\(/.test(((at(results.reenabled, 'code') as string[] | undefined) ?? []).join('\n')));
}

/** U9: a number of the arrange(...) changed by hand; the lane redraws with the new value. */
export async function handEdit(t: Ctx, file: vscode.Uri): Promise<Results> {
	const { api, text, restore, until, expect, expectTrue } = t;
	const before = await text(file);
	const curve = /arrange\(\[([\d.]+), "([\d.]+)"\]/.exec(before);
	if (!curve) {
		// The take starts with a ramp: change its first value instead.
		const ramp = /saw(?:\.pow\([\d.]+\))?\.range\(([\d.]+),/.exec(before);
		if (!ramp) return { error: 'no number to change in the curve' };
		await restore(file, before.replace(ramp[0], ramp[0].replace(`range(${ramp[1]},`, 'range(0.05,')));
	} else {
		await restore(file, before.replace(curve[0], `arrange([${curve[1]}, "0.05"]`));
	}
	const vol = async () => (await api.automation(placeOf(file))).view.lanes.find((l) => l.key === 'VOL');
	const changed = (value?: number) => value !== undefined && Math.abs(value - 0.05) < 1e-6;
	await until(async () => changed((await vol())?.points[0]?.[1]), 3000);
	const lane = await vol();
	const first = lane?.points[0];
	expectTrue('U9', 'the lane redraws with the new value', !!first && Math.abs(first[1] - 0.05) < 1e-6);
	expect('U9', 'the lane is still on', lane?.on, true);
	return { first };
}
