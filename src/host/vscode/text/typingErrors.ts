// The syntax of a song a moment after the typing stops, as a squiggle in the text editor and in the Problems view. An
// evaluation puts its own error there (src/extension/session.ts), which an edit takes away.
import { parseSong } from '../../../shared/ast';
import { explainError } from '../../../shared/errorWords';
import type { Disposable } from '../../model/signal';
import type { Song } from '../../model/song';
import { problems, songs } from '../songs';

const TYPING_MS = 300;

export function typingErrors(): Disposable {
	const waiting = new Map<Song, ReturnType<typeof setTimeout>>();
	const marked = new Set<Song>();
	const look = (song: Song) => {
		waiting.delete(song);
		try {
			parseSong(song.text);
			if (marked.delete(song)) problems.show(song, undefined);
		} catch (error) {
			const { message, place } = explainError(song.text, error as Error);
			marked.add(song);
			problems.show(song, { message, from: place?.from, to: place?.to });
		}
	};
	const changes = songs.onChange(({ song }) => {
		clearTimeout(waiting.get(song));
		waiting.set(song, setTimeout(() => look(song), TYPING_MS));
	});
	return {
		dispose: () => {
			changes.dispose();
			waiting.forEach((timer) => clearTimeout(timer));
		},
	};
}
