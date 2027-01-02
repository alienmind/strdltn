// Which engines read their meters: only the one whose song a Faders view in sight shows, and of that song only the
// whole mix and the parts whose strips are shown. Every other engine reads none and sends no `scopes`.
import type { Parts } from './parts';
import type { Session } from './session';

/** The labels of the parts the Faders show of this engine's song (empty: the Master alone), false when it reads no meters. */
export function metersWanted(p: Parts, session: Session): string[] | false {
	// By address: a song closed and opened again is another document object, and the Faders may still hold the one before.
	if (p.mixer.front()?.key !== session.document.key) return false;
	// The waves beside the virtual Push have a row for every part.
	if (p.controlSurfaces?.drawsPeaks) return p.mixer.labels();
	// A Push has a line with the level under the name of each part on its display.
	const metered = p.controlSurfaces?.metered ?? [];
	if (!p.mixerPlace?.visible) return metered.length ? metered : false;
	return [...new Set([...p.mixer.sightLabels(), ...metered])];
}

/** The Faders came into sight or went, show another song or other strips: each engine is told what to meter. */
export function followMeters(p: Parts): void {
	for (const session of p.sessions.all) session.wantMeters(metersWanted(p, session));
}
