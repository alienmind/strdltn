// View state of the Faders, never in the song.

/** What the strips show only when asked, for the room and the drawing it takes: the jacks with their cables on the back, the scopes. */
export type FadersExtra = 'cables' | 'scopes';

/** The setting of the scopes as read: hidden unless it is set to true. */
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
