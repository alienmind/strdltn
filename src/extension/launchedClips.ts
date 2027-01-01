// A clip that plays because a hand launched it and that the song does not play by itself sounds from code of its own
// (`soloClipCode`), so an edit of it would be silent until the next launch. After each evaluation of the song the engines get
// that code again, in the place of what plays.
import type { Song } from '#host';
import { soloClipCode } from '../shared/clipEdit';
import { playsInSong } from '../shared/controlSurface/clipButtons';
import { songParts } from '../shared/songParts';
import type { Parts } from './parts';

export function refreshLaunched(p: Pick<Parts, 'arrangement' | 'mixer' | 'sessions'>, song: Song): void {
	if (song !== p.mixer.front()) return;
	const launches = p.arrangement.session()?.launches;
	if (!launches?.size) return;
	const parts = songParts(song.text);
	for (const [column, { chain: label, clip }] of launches) {
		const chain = parts[column]?.chain;
		if (chain === undefined || clip === undefined || playsInSong(song.text, chain, clip)) continue;
		const solo = soloClipCode(song.text, chain, clip);
		if (solo) p.sessions.ready(song)?.launch({ type: 'launchClip', chain: label, clip, solo, refresh: true });
	}
}
