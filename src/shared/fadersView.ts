// View state of the Faders that lives in the settings, not in the song.

/** `strdltn.faders.cables` as read from the settings: on unless it is set to false. */
export function cablesOn(value: unknown): boolean {
	return value !== false;
}

/** The tooltip of a strip's jack: what a drag from it does, or why there is none while the cables are hidden. */
export function jackHint(shown: boolean, incoming: string | undefined): string {
	if (!shown) return 'Cables are hidden: show them with the eye in the title bar of the Faders to plug or pull one';
	return incoming ? `Ducked by ${incoming}. Drag to pull that cable off; Alt+drag for a new cable` : 'Drag onto another strip to duck it';
}
