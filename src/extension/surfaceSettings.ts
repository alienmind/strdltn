// The settings a Push shows and turns, each kept where it belongs: the launch quantization in the song, the others in the
// settings of the user.
import { type Disposable, settings } from '#host';
import type { DeviceControl, DeviceView } from '../shared/controlSurface/deviceControls';
import { settingAt, type SettingName, type SettingsPage, settingsView, type SurfaceSettings } from '../shared/controlSurface/settingsPage';
import { gridSteps, readGrid, readRecordGrid } from '../shared/noteGrids';
import { songQuantize } from '../shared/quantize';
import { launchSettings, LAUNCH_SECTION } from './launchSettings';
import type { Parts } from './parts';

/** A turn is kept this long after its last step: one change for a gesture. */
const SETTLE_MS = 300;
/** A short press of Quantize leaves the display as it is. */
const SHOW_MS = 200;

const KEYS: Partial<Record<SettingName, string>> = { to: 'strdltn.quantize.to', swing: 'strdltn.quantize.swing', record: 'strdltn.quantize.recording' };

export class SurfaceSettingsPages implements Disposable {
	private open?: { page: SettingsPage; at: number } | undefined;
	/** Turned and not kept yet. */
	private turned: Partial<SurfaceSettings> = {};
	private timer?: ReturnType<typeof setTimeout>;

	constructor(private readonly p: Pick<Parts, 'mixer'>) {}

	get page(): SettingsPage | undefined {
		return this.open?.page;
	}

	show(page: SettingsPage | undefined): void {
		this.keep();
		this.open = page && { page, at: Date.now() };
	}

	get now(): SurfaceSettings {
		const swing = settings.get<unknown>('strdltn.quantize.swing');
		return {
			...launchSettings(),
			quantization: songQuantize(this.p.mixer.front()?.text ?? ''),
			to: readGrid(settings.get('strdltn.quantize.to')),
			swing: typeof swing === 'number' ? swing : 0,
			record: readRecordGrid(settings.get('strdltn.quantize.recording')),
			...this.turned,
		};
	}

	/** Steps of a cycle that what is recorded goes to. */
	get recordGrid(): number {
		return gridSteps(this.now.record);
	}

	/** In place of the device. `screen`: what the display shows. */
	view(screen = false): DeviceView | undefined {
		const { open } = this;
		if (!open || (screen && open.page === 'quantize' && Date.now() - open.at < SHOW_MS)) return undefined;
		return settingsView(open.page, this.now);
	}

	turn({ param }: DeviceControl, at: number): void {
		Object.assign(this.turned, settingAt(param, at));
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.keep(), SETTLE_MS);
	}

	private keep(): void {
		clearTimeout(this.timer);
		const { quantization, ...others } = this.turned;
		this.turned = {};
		if (quantization) this.p.mixer.control({ type: 'quantize', value: quantization });
		for (const [name, value] of Object.entries(others)) void settings.set(KEYS[name as SettingName] ?? `${LAUNCH_SECTION}.${name}`, value);
	}

	dispose(): void {
		clearTimeout(this.timer);
	}
}
