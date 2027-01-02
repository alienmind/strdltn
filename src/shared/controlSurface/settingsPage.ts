// The settings on the display of a Push, with an encoder for each: how clips are launched (Setup), and the grids of Quantize while
// that button is held.
import { LAUNCH_MODES, type LaunchSettings, WORKFLOWS } from '../launchSettings.ts';
import { GRID_NAMES, type NoteGrid, RECORD_GRIDS, type RecordGrid } from '../noteGrids.ts';
import { QUANTIZE_VALUES, type Quantize, quantizeLabel } from '../quantize.ts';
import { SWINGS } from '../stepRows.ts';
import type { DeviceControl, DeviceView } from './deviceControls.ts';

export type SettingsPage = 'launch' | 'quantize';

export interface SurfaceSettings extends LaunchSettings {
	/** The grid of the launches, which is in the song. */
	quantization: Quantize;
	/** Quantize: the grid the hits go to, and how much they swing. */
	to: NoteGrid;
	swing: number;
	/** What is recorded goes to this grid at once. */
	record: RecordGrid;
}
export type SettingName = keyof SurfaceSettings;

const CARD = 'settings/';
const TITLES: Record<SettingsPage, string> = { launch: 'Setup: how clips are launched', quantize: 'Quantize' };
const MODE_NAMES = { trigger: 'Trigger', gate: 'Gate', toggle: 'Toggle', repeat: 'Repeat' } as const;
const SWITCH = [false, true] as const;

interface Choice {
	name: SettingName;
	label: string;
	values: readonly unknown[];
	names: readonly string[];
	def: number;
}

const onOff = (name: SettingName, label: string, def: boolean): Choice => ({ name, label, values: SWITCH, names: ['Off', 'On'], def: def ? 1 : 0 });

const PAGES: Record<SettingsPage, Choice[]> = {
	launch: [
		{ name: 'mode', label: 'Launch Mode', values: LAUNCH_MODES, names: LAUNCH_MODES.map((mode) => MODE_NAMES[mode]), def: LAUNCH_MODES.indexOf('toggle') },
		{ name: 'quantization', label: 'Quantization', values: QUANTIZE_VALUES, names: QUANTIZE_VALUES.map(quantizeLabel), def: QUANTIZE_VALUES.indexOf('1bar') },
		onOff('selectOnLaunch', 'Select', true),
		onOff('selectNextScene', 'Next Scene', true),
		onOff('recordOnSceneLaunch', 'Scene Records', false),
		onOff('startWithTapTempo', 'Tap Starts', true),
		{ name: 'workflow', label: 'Workflow', values: WORKFLOWS, names: ['Clip', 'Scene'], def: 0 },
	],
	quantize: [
		{ name: 'to', label: 'Quantize To', values: GRID_NAMES, names: GRID_NAMES, def: GRID_NAMES.indexOf('1/16') },
		{ name: 'swing', label: 'Swing', values: SWINGS, names: SWINGS.map((by) => (by ? `${Math.round(by * 100)}%` : 'As it is')), def: 0 },
		{ name: 'record', label: 'Rec Quantize', values: RECORD_GRIDS, names: RECORD_GRIDS.map((grid) => (grid === 'off' ? 'Off' : grid)), def: RECORD_GRIDS.indexOf('1/16') },
	],
};

export const isSetting = ({ card }: Pick<DeviceControl, 'card'>): boolean => card.startsWith(CARD);

function controlOf(page: SettingsPage, { name, label, values, names, def }: Choice, now: SurfaceSettings): DeviceControl {
	const value = Math.max(0, values.indexOf(now[name]));
	return { card: `${CARD}${page}`, param: name, label, value, def, range: { min: 0, max: values.length - 1, step: 1 }, text: names[value] ?? '', options: names };
}

/** The page in the form of an open device, for the encoders and the display. */
export function settingsView(page: SettingsPage, now: SurfaceSettings): DeviceView {
	return { key: `${CARD}${page}`, part: '', devices: [], picked: 0, page: 0, pages: 1, banks: [''], open: true, step: TITLES[page], controls: PAGES[page].map((choice) => controlOf(page, choice, now)) };
}

/** The value of a setting at place `at` of its control. */
export function settingAt(name: string, at: number): Partial<SurfaceSettings> {
	const choice = Object.values(PAGES).flat().find((one) => one.name === name);
	return choice && at in choice.values ? { [choice.name]: choice.values[at] } : {};
}
