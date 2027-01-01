// What an opened page of ours sends to be counted: which page it is, and for a link that holds a song a short code of that
// song. The same song has the same code, so a track that many people open shows as one line. The song itself is never
// sent: it stays behind the `#` of the address, and the code does not lead back to it.

const COUNTER = 'https://strdltn.goatcounter.com/count';
/** Our own addresses only. A copy of the page on another server counts nothing, and neither does localhost. */
const PAGES: Readonly<Record<string, string>> = { 'livecode.strdltn.com': '/livecode', 'play.strdltn.com': '/play', 'push.strdltn.com': '/push' };
const CODE_LENGTH = 10;

/** The first characters of the SHA-256 of a song, in hex. */
export async function songCode(song: string): Promise<string> {
	const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(song.trim()));
	return [...new Uint8Array(sum)].map((byte) => byte.toString(16).padStart(2, '0')).join('').slice(0, CODE_LENGTH);
}

/** The address that counts a visit of `host`, by asking for a picture of one pixel. Undefined on a page that is not ours. */
export async function visitAddress(host: string, song: string | undefined): Promise<string | undefined> {
	const page = PAGES[host];
	if (!page) return undefined;
	return `${COUNTER}?${new URLSearchParams({ p: song === undefined ? page : `${page}/song/${await songCode(song)}` })}`;
}
