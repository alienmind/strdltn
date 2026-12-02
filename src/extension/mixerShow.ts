// The view options of the Faders view: cables, pump scopes and level meters, each shown or hidden from the eye menu in
// the view's title bar (or its tab's, when floated). View state of this machine in globalState, never in the song. A
// part that is off costs nothing in the page: its canvas or layer is not drawn and its loop is not started.
import * as vscode from 'vscode';
import type { MixerShow } from '../shared/mixer';
import { Setting } from '../shared/switch';

const KEY = 'strdltn.mixer.show';
type Part = 'cables' | 'scopes' | 'meters';
const PARTS: Part[] = ['cables', 'scopes', 'meters'];

/**
 * `STRDLTN_FADERS_PERF`, a comma list, overrides the stored options for a measurement: `nocables`, `noscopes`,
 * `nometers` hide a part, any other word is passed to the page as a switch (`old-meters`...).
 */
function fromEnv(stored: MixerShow): MixerShow {
	const words = (process.env.STRDLTN_FADERS_PERF ?? '').split(',').map((word) => word.trim()).filter(Boolean);
	if (!words.length) return stored;
	const show = { ...stored, perf: words.filter((word) => !PARTS.some((part) => word === `no${part}`)) };
	for (const part of PARTS) if (words.includes(`no${part}`)) show[part] = false;
	return show;
}

export function mixerShow(context: vscode.ExtensionContext): Setting<MixerShow> {
	const stored = context.globalState.get<Partial<MixerShow>>(KEY) ?? {};
	const initial = fromEnv({ cables: stored.cables ?? true, scopes: stored.scopes ?? true, meters: stored.meters ?? true });
	const setting = new Setting<MixerShow>(initial, (show) => void context.globalState.update(KEY, { cables: show.cables, scopes: show.scopes, meters: show.meters }));
	const keys = (show: MixerShow) => {
		for (const part of PARTS) void vscode.commands.executeCommand('setContext', `strdltn.mixer.show.${part}`, show[part]);
	};
	keys(initial);
	setting.onChange(keys);
	return setting;
}

/** The commands of the eye menu: one toggle per part. */
export function registerMixerShow(setting: Setting<MixerShow>): vscode.Disposable[] {
	return PARTS.map((part) =>
		vscode.commands.registerCommand(`strdltn.mixer.toggle.${part}`, () => setting.set({ ...setting.value, [part]: !setting.value[part] })),
	);
}
