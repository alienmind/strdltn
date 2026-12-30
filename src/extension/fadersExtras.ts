// What the strips of the Faders show on demand: the jacks with their cables (`strdltn.faders.cables`) and the scopes
// (`strdltn.faders.scopes`). View state, never in the song: a setting each, as a Switch the Faders page follows. The
// buttons of the view's title bar and the Settings editor change the same value.
import { actions, type Disposable, settings } from '#host';
import { extraOn, type FadersExtra } from '../shared/fadersView';
import { Switch } from '../shared/switch';

const SECTION = 'strdltn';
const COMMANDS: Record<FadersExtra, string> = { cables: 'Cables', scopes: 'Scopes' };

export const FADERS_EXTRAS = ['cables', 'scopes'] as const;

export type FadersExtras = Record<FadersExtra, Switch>;

const read = (extra: FadersExtra): boolean => extraOn(settings.get(`${SECTION}.faders.${extra}`));
const extraSwitch = (extra: FadersExtra) => new Switch(read(extra), (on) => void settings.set(`${SECTION}.faders.${extra}`, on));

export const fadersExtras = (): FadersExtras => ({ cables: extraSwitch('cables'), scopes: extraSwitch('scopes') });

/** The buttons of the title bar, and a change made in Settings. */
export function registerFadersExtras(extras: FadersExtras): Disposable[] {
	return FADERS_EXTRAS.flatMap((extra) => [
		actions.register(`strdltn.faders.show${COMMANDS[extra]}`, () => extras[extra].set(true)),
		actions.register(`strdltn.faders.hide${COMMANDS[extra]}`, () => extras[extra].set(false)),
		settings.onChange((touches) => {
			if (touches(`${SECTION}.faders.${extra}`)) extras[extra].set(read(extra));
		}),
	]);
}
