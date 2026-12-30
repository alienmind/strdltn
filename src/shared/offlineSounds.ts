// The sounds the web editor keeps on the device: which addresses are sounds, and which ones a song needs.
import type { SoundInfo } from './protocol.ts';

/** The browser's storage they are in. It outlives the versions of the editor. */
export const SOUND_CACHE = 'strdltn-sounds';

const KEPT_AT = 'x-kept-at';
/** After this a kept sound is fetched again behind the one that plays: its owner may have put a new file at the address. */
const FRESH_MS = 24 * 60 * 60 * 1000;

/** An answer as it goes into the storage, with the time. */
export function stamped(answer: Response, now = Date.now()): Response {
	const headers = new Headers(answer.headers);
	headers.set(KEPT_AT, String(now));
	return new Response(answer.body, { status: answer.status, headers });
}

export const isOld = (kept: Response, now = Date.now()): boolean => now - Number(kept.headers.get(KEPT_AT)) > FRESH_MS;

const AUDIO = /\.(wav|mp3|ogg|flac|aiff?|m4a)$/i;
/** The soundfonts are scripts of one address. */
const FONT = /\/webaudiofontdata\/.*\.js$/i;

/**
 * `sound`: a file that hardly ever changes at its address, so the kept one plays. `list`: a map of a pack, which may have new
 * sounds, so the kept one is for a start without a network. Undefined for anything else.
 */
export function keptAs(address: string): 'sound' | 'list' | undefined {
	const { protocol, pathname, search } = new URL(address);
	if (!/^https?:$/.test(protocol) || search) return undefined;
	if (AUDIO.test(pathname) || FONT.test(pathname)) return 'sound';
	return pathname.endsWith('.json') ? 'list' : undefined;
}

/** The words of the song's strings, small letters: `"bd:3 [~ hh]*4"` has `bd` and `hh`. */
function wordsOf(code: string): Set<string> {
	const strings = [...code.matchAll(/"([^"]*)"|'([^']*)'|`([^`]*)`/g)].map((found) => found[1] ?? found[2] ?? found[3] ?? '');
	return new Set(strings.flatMap((text) => text.toLowerCase().split(/[^\w-]+/)));
}

/**
 * Every file of the sounds the code names, all variations: `n` may pick any. A sound of a drum machine (`rolandtr909_bd`)
 * is named by its bank and its part apart, or whole.
 */
export function songSoundUrls(code: string, sounds: readonly SoundInfo[]): string[] {
	const words = wordsOf(code);
	const named = (name: string): boolean => {
		const at = name.lastIndexOf('_');
		return words.has(name) || (at > 0 && words.has(name.slice(0, at)) && words.has(name.slice(at + 1)));
	};
	return soundFiles(sounds.filter(({ name }) => named(name.toLowerCase())));
}

/** The files of these sounds that come from the network, each once. */
export function soundFiles(sounds: readonly { urls?: string[] | undefined }[]): string[] {
	return [...new Set(sounds.flatMap(({ urls = [] }) => urls))].filter((url) => /^https?:/.test(url) && keptAs(url) === 'sound');
}
