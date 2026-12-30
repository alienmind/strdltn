// The host side of the Browser view's switches that are settings (src/shared/viewToggles.ts): it writes the setting a
// switch asks for, and tells the view whenever one of them changes, from the view or from the Settings UI.
import { type Disposable, settings } from '#host';
import type { ToBrowser } from '../shared/browser';
import { readToggles, toggleSetting, VIEW_TOGGLES } from '../shared/viewToggles';

export class ViewTogglesHost implements Disposable {
	private readonly listener: Disposable;

	constructor(private readonly post: (message: ToBrowser) => void) {
		this.listener = settings.onChange((touches) => {
			if (VIEW_TOGGLES.some((toggle) => touches(`strdltn.${toggle.setting}`))) this.send();
		});
	}

	send(): void {
		this.post({ type: 'toggles', values: readToggles((setting) => settings.get(`strdltn.${setting}`)) });
	}

	/** User settings, as the Settings UI writes them by default: the switch holds in every window and after a reload. */
	async set(setting: unknown, on: unknown): Promise<void> {
		const key = toggleSetting(setting);
		if (key && typeof on === 'boolean') await settings.set(`strdltn.${key}`, on);
	}

	dispose(): void {
		this.listener.dispose();
	}
}
