// Which engines read their meters: only the one whose song a Faders view in sight shows. Every other engine reads none
// and sends no `scopes`.
import type { Parts } from './parts';
import type { Session } from './session';

export function metersWanted(p: Parts, session: Session): boolean {
	return !!p.mixerPlace?.visible && p.mixer.front() === session.document;
}

/** The Faders came into sight or went, or show another song: each engine is told whether to send its meters. */
export function followMeters(p: Parts): void {
	for (const session of p.sessions.all) session.wantMeters(metersWanted(p, session));
}
