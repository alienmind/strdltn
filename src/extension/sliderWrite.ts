// A fader moved while no engine has the song: its number is written into the code after a pause, read again from
// the text as it is then. One timer per slider: a macro moves several at once, and one shared timer wrote only the last.
import type { Song } from '#host';
import { readChains } from '../shared/chains';

/** How long a fader waits after its last move before it writes the code. As the stage's sliders did. */
const WRITE_PAUSE = 150;

export class SliderWrites {
	private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();

	/** Writes `value` as the number of slider `index` of `document` once the fader rests. */
	write(document: Song, index: number, value: string): void {
		clearTimeout(this.timers.get(index));
		this.timers.set(index, setTimeout(() => {
			this.timers.delete(index);
			const text = document.text;
			const fresh = readChains(text);
			const target = 'error' in fresh ? undefined : fresh.sliders[index];
			if (!target || text.slice(target.from, target.to) === value) return;
			void document.edit([{ from: target.from, to: target.to, insert: value }]);
		}, WRITE_PAUSE));
	}
}
