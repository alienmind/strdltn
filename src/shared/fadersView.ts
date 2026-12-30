// View state of the Faders that lives in the settings, not in the song.

/** A part of the strips that takes room and drawing, so it is hidden until it is turned on: a setting under `strdltn.faders.`. */
export type FadersExtra = 'cables' | 'scopes';

/** A setting of FadersExtra as read: hidden unless it is set to true. */
export function extraOn(value: unknown): boolean {
	return value === true;
}

/** The tooltip of a strip's jack: what a drag from it does. */
export function jackHint(incoming: string | undefined): string {
	return incoming ? `Ducked by ${incoming}. Drag to pull that cable off; Alt+drag for a new cable` : 'Drag onto another strip to duck it';
}

/** What a strip says of its duck cables on its mark: shown also while the jacks are hidden. Undefined without any. */
export function duckHint(ducks: readonly number[], duckedBy: readonly string[]): string | undefined {
	const said = [ducks.length ? `Ducks orbit ${ducks.join(', ')}` : '', duckedBy.length ? `Ducked by ${duckedBy.join(', ')}` : ''].filter(Boolean);
	return said.length ? said.join('.\n') : undefined;
}
