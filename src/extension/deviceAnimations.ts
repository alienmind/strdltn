// What moves by itself in the Devices view (the line of the song, the live spectrum and wave, the lights of the pads) on or
// off: the setting `strdltn.devices.animations`, view state that is never in the song. The two buttons in the view's title
// bar and the Settings editor change the same value.
import { actions, type Disposable, settings } from '#host';
import { Switch } from '../shared/switch';

const SECTION = 'strdltn';
const KEY = 'devices.animations';

const read = (): boolean => settings.get(`${SECTION}.${KEY}`) !== false;

export function registerDeviceAnimations(): { on: Switch; disposables: Disposable[] } {
	const on = new Switch(read(), (value) => void settings.set(`${SECTION}.${KEY}`, value));
	return {
		on,
		disposables: [
			actions.register('strdltn.devices.animate', () => on.set(true)),
			actions.register('strdltn.devices.still', () => on.set(false)),
			settings.onChange((touches) => {
				if (touches(`${SECTION}.${KEY}`)) on.set(read());
			}),
		],
	};
}
