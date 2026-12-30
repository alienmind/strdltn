// What the strips of the Faders show on demand, as a Switch each that the Faders page follows. View state, never in the
// song. The scopes are a setting (`strdltn.faders.scopes`), changed by the button of the view's title bar or in Settings.
// The back of the strips, with the jacks and the cables, is looked at for a moment: it is not kept, the Faders open on
// their front.
import { actions, type Disposable, settings } from '#host';
import { extraOn, type FadersExtra } from '../shared/fadersView';
import { Switch } from '../shared/switch';

const SECTION = 'strdltn';
const SCOPES = `${SECTION}.faders.scopes`;

export const FADERS_EXTRAS = ['cables', 'scopes'] as const;

export type FadersExtras = Record<FadersExtra, Switch>;

const readScopes = (): boolean => extraOn(settings.get(SCOPES));

export const fadersExtras = (): FadersExtras => ({ cables: new Switch(false), scopes: new Switch(readScopes(), (on) => void settings.set(SCOPES, on)) });

/** The commands, and a change made in Settings. */
export function registerFadersExtras({ cables, scopes }: FadersExtras): Disposable[] {
	return [
		actions.register(`${SECTION}.faders.turn`, () => cables.set(!cables.on)),
		actions.register(`${SECTION}.faders.showScopes`, () => scopes.set(true)),
		actions.register(`${SECTION}.faders.hideScopes`, () => scopes.set(false)),
		settings.onChange((touches) => {
			if (touches(SCOPES)) scopes.set(readScopes());
		}),
	];
}
