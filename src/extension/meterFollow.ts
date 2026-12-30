// Which engines read their meters: only the one whose song a Faders view in sight shows, and of that song only the
// whole mix and the parts whose strips are shown. Every other engine reads none and sends no `scopes`.
import type { Parts } from './parts';
import type { Session } from './session';

/** The labels of the parts the Faders show of this engine's song (empty: the Master alone), false when it reads no meters. */
export function metersWanted(p: Parts, session: Session): string[] | false {
	// By address: a song closed and opened again is another document object, and the Faders may still hold the one before.
	if (!p.mixerPlace?.visible || p.mixer.front()?.uri.toString() !== session.document.uri.toString()) return false;
	return p.mixer.sightLabels();
}

/** The Faders came into sight or went, show another song or other strips: each engine is told what to meter. */
export function followMeters(p: Parts): void {
	for (const session of p.sessions.all) session.wantMeters(metersWanted(p, session));
}
