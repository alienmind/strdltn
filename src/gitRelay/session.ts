// Who is signed in, in a cookie that no script can read and the browser cannot open: the tokens of GitHub, and which
// repositories the web editor may use and until when. Nothing of it is kept on the server.
import { isRepoName } from '../shared/git/names.ts';
import type { Seal } from './seal.ts';

/** A repository the user opened for the web editor, on the page of the relay. */
export interface Grant {
	repo: string;
	until: number;
}

export interface Session {
	id: string;
	user: { id: number; login: string; name: string };
	access: string;
	accessEnds: number;
	refresh: string;
	/** The end of the session, whatever is done with it. */
	ends: number;
	grants: Grant[];
}

const COOKIE = '__Host-session';
export const DAY = 86_400_000;
export const SESSION_MS = 30 * DAY;
/** So long one yes lasts. */
export const GRANT_MS = DAY / 2;
/** The cookie has to stay below the 4096 bytes a browser takes. */
export const MAX_GRANTS = 12;
/** A token is renewed a little before it ends, so that none ends on its way. */
const EARLY = 60_000;

export function cookieOf(request: Request, name: string): string | undefined {
	const all = request.headers.get('cookie')?.split(/;\s*/) ?? [];
	return all.find((one) => one.startsWith(`${name}=`))?.slice(name.length + 1);
}

/** `Lax`: GitHub sends the user back from another site. The requests of other pages are refused by their origin. */
export const setCookie = (name: string, value: string, seconds: number): string => `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${seconds}`;

export const openGrants = ({ grants }: Session, now: number): Grant[] => grants.filter(({ until }) => until > now);
export const mayUse = (session: Session, repo: string, now: number): boolean => openGrants(session, now).some((grant) => grant.repo.toLowerCase() === repo.toLowerCase());
export const isStale = ({ accessEnds }: Session, now: number): boolean => accessEnds - EARLY < now;

const isGrant = (value: unknown): value is Grant => typeof value === 'object' && value !== null && isRepoName((value as Grant).repo) && typeof (value as Grant).until === 'number';

export async function readSession(request: Request, seal: Seal, now: number): Promise<Session | undefined> {
	// Only this server can have sealed it, so its form is known.
	const session = (await seal.open('session', cookieOf(request, COOKIE))) as Session | undefined;
	return session && session.ends > now && session.grants.every(isGrant) ? session : undefined;
}

export async function sessionCookie(session: Session, seal: Seal, now: number): Promise<string> {
	return setCookie(COOKIE, await seal.close('session', session), Math.floor((session.ends - now) / 1000));
}

export const noSession = (): string => setCookie(COOKIE, '', 0);
