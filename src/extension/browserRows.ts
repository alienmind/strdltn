// What a row of the Browser does when it is played, inserted, copied or asked for a firmware action. The Browser's host
// (BrowserView, browser.ts) owns the items and the views; these read them through a RowHost.
import { desk, type Log, notices, type Page, type Place } from '#host';
import type { FromBrowser, ToBrowser } from '../shared/browser';
import { type CatalogItem, soundCode } from '../shared/catalog';
import type { ControlsState } from '../shared/controls';
import { firmwareCode, HARDWARE_FM1_PROFILES } from '../shared/firmware';
import { songSoundUrls, soundFiles } from '../shared/offlineSounds';
import { DEFAULT_PREVIEW_BPM, firstVariation, previewCycleSeconds, previewPlan } from '../shared/preview';
import type { SoundInfo } from '../shared/protocol';
import { parseSnippet } from '../shared/snippet';
import type { BrowserActions } from './browserActions';

export interface RowHost {
	actions: BrowserActions;
	output: Log;
	songText(item: CatalogItem): Promise<string | undefined>;
	extensionUri: Place;
	item(id: string): CatalogItem | undefined;
	page(): Page | undefined;
	sounds(): SoundInfo[];
	controls(): ControlsState | undefined;
	post(message: ToBrowser): void;
	/** Opens a song, a render or a tutorial stage. */
	open(item: CatalogItem): Promise<void>;
}

/** The sounds of the rows, or those the song in front names, kept on the device. */
export async function keepSounds(host: RowHost, { ids, label }: Extract<FromBrowser, { type: 'keepOffline' }>): Promise<void> {
	if (ids) return desk.keepOffline?.(soundFiles(ids.flatMap((id) => host.item(id) ?? [])), label);
	const song = host.actions.song();
	if (!song) return void notices.hint('Open a song first: its sounds are the ones that are kept.', 6000);
	return desk.keepOffline?.(songSoundUrls(song.text, host.sounds()), song.name);
}

const firmwareId = (item: CatalogItem) => item.id.slice('firmware:'.length);
const pluginId = (item: CatalogItem) => item.id.slice('plugin:'.length);

/** Play on a row: the engine of the playing song, the hardware, or a preview in the Browser's own page. */
export async function playRow(host: RowHost, message: Extract<FromBrowser, { type: 'play' }>): Promise<void> {
	const item = host.item(message.id);
	if (!item?.sound) return;
	const index = message.index ?? item.index ?? firstVariation(item.urls);
	const bpm = host.controls()?.tempo?.bpm ?? DEFAULT_PREVIEW_BPM;
	const duration = previewCycleSeconds({ bpm });
	if (item.kind === 'firmware' && item.runtime === 'hardware') return previewHardware(host, item, duration);
	// While a song plays, route previews to its engine so they land on the next beat.
	// Exception: a firmware the playing engine does not hold yet (e.g. Available) plays in the Browser.
	if (host.actions.playing() && (item.kind !== 'firmware' || item.index !== undefined)) return host.actions.preview(item.sound, index);
	if (item.kind === 'firmware') return previewFirmware(host, item, bpm, duration);
	const plan = previewPlan(host.sounds().find((sound) => sound.name === item.sound), index);
	if (plan) return host.post({ type: 'playPreview', plan: { ...plan, duration } });
	host.actions.preview(item.sound, index);
}

/** A note to the FM-1 on the desk, for the length of a preview. */
export async function previewHardware(host: RowHost, item: CatalogItem, duration: number): Promise<void> {
	const profile = HARDWARE_FM1_PROFILES.find((p) => p.id === firmwareId(item));
	const sent = await host.actions.previewMidi(profile?.defaultPort ?? 'FM-1', Math.round(duration * 1000));
	if (sent) host.output.line(`browser: preview ${item.label} -> MIDI ${sent}`);
	else void notices.hint(`strdltn: connect ${profile?.defaultPort ?? 'M-VAVE FM-1'} over MIDI to preview ${item.label}`, 4000);
}

/** A firmware plays in the Browser's page, in the worklet of its runtime. */
async function previewFirmware(host: RowHost, item: CatalogItem, bpm: number, duration: number): Promise<void> {
	const id = firmwareId(item);
	const shown = host.page();
	const file = shown ? await host.actions.firmwareFile(id) : undefined;
	if (!file || !shown) return;
	const worklet = (name: string) => shown.address(host.extensionUri.at('dist', name));
	const url = shown.address(file);
	if (item.runtime === 'fwsc') {
		const emu = await host.actions.emuWasmFile();
		if (!emu) return;
		const emuUrl = shown.address(emu);
		return host.post({ type: 'playPreview', plan: { kind: 'fm1', id, url, emuUrl, workletUrl: worklet('fm1-worklet.js'), bpm, duration } });
	}
	return host.post({ type: 'playPreview', plan: { kind: 'firmware', id, url, workletUrl: worklet('vibe-worklet.js'), bpm, duration } });
}

/** Insert (Enter, a double click): the row's code at the cursor, or the song, render or stage opened. */
export async function insertRow(host: RowHost, message: Extract<FromBrowser, { type: 'insert' }>): Promise<void> {
	const item = host.item(message.id);
	if (!item) return;
	if (item.kind === 'song' || item.kind === 'render' || item.kind === 'tutorial') return host.open(item);
	if (item.kind === 'plugin') return item.available ? host.actions.installPlugin(pluginId(item)) : host.actions.usePlugin(pluginId(item));
	// An Available firmware is installed first: Enter and a double click do that.
	if (item.kind === 'firmware' && item.available) return host.actions.install(firmwareId(item));
	if (item.kind === 'firmware' && item.runtime === 'hardware') return host.actions.insertHardware(firmwareId(item));
	if (item.kind === 'firmware') {
		const code = firmwareCode(firmwareId(item), item.runtime);
		return host.actions.insertFirmware(code.code, code.name, item.runtime === 'fwsc' ? undefined : item.url);
	}
	if (item.kind === 'sound') {
		const sound = soundCode(item, message.index);
		if (sound) return host.actions.insert(sound.code, sound.short ?? sound.name, undefined, sound.bank);
		return;
	}
	// A device's name alone when the cursor is in a string: `.midi('|')`.
	if (item.kind === 'midi' && item.insert) return host.actions.insert(item.insert, item.label, item.argument);
	if (item.insert) return host.actions.insert(item.insert);
}

/** A song's code at the cursor, without its header (`// @title`, `// @by`...), as for a snippet. */
export async function insertSong(host: RowHost, id: string): Promise<void> {
	const item = host.item(id);
	const text = item?.kind === 'song' ? await host.songText(item) : undefined;
	if (!item || text === undefined) return;
	const code = parseSnippet(item.label, text).code;
	if (code.trim()) return host.actions.insert(code);
}

/** What Copy puts in the clipboard: the name a song would use for the row. */
export function copyText(item: CatalogItem, index?: number): string | undefined {
	if (item.kind === 'sound') return soundCode(item, index)?.name;
	if (item.kind === 'firmware') {
		if (item.runtime !== 'hardware') return firmwareCode(firmwareId(item), item.runtime).name;
		return HARDWARE_FM1_PROFILES.find((p) => p.id === firmwareId(item))?.defaultPort ?? 'M-VAVE FM-1';
	}
	if (item.kind === 'song' || item.kind === 'render') return item.path ?? item.label;
	if (item.kind === 'midi' || item.kind === 'plugin') return item.label;
	return item.insert;
}

/** The buttons of a firmware row: install, its screen, its editor, fm1-live, the flasher. */
export async function firmwareRow(host: RowHost, type: 'install' | 'screen' | 'openEditor' | 'runNative' | 'flashHardware', id: string): Promise<void> {
	const item = host.item(id);
	if (item?.kind === 'plugin' && type === 'install') return host.actions.installPlugin(pluginId(item));
	if (item?.kind !== 'firmware') return;
	const firmware = firmwareId(item);
	if (type === 'install') return item.available ? host.actions.install(firmware) : undefined;
	if (type === 'screen') return host.actions.showScreen(firmware);
	if (type === 'openEditor') return host.actions.openEditor(firmware);
	if (type === 'runNative') return host.actions.runNative(firmware);
	return host.actions.flashHardware(firmware);
}

export async function uninstallRow(host: RowHost, id: string): Promise<void> {
	const item = host.item(id);
	if (item?.kind === 'plugin') await host.actions.uninstallPlugin(pluginId(item));
	if (item?.kind === 'firmware') await host.actions.uninstallFirmware(firmwareId(item));
}

/** Copy of a row: the code or the path it stands for, on the clipboard. */
export async function copyRow(rows: RowHost, id: string, index?: number): Promise<void> {
	const item = rows.item(id);
	const text = item && copyText(item, index);
	if (text) await desk.copy(text);
}

export async function openRow(rows: RowHost, id: string): Promise<void> {
	const item = rows.item(id);
	if (item) await rows.open(item);
}
