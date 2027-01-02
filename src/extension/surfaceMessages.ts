// What a control surface tells the hand that plays it: in large letters on the display of a Push for a moment, and, when it is
// more than the value the hand just set, in the editor too, for a surface without a display.
import { notices } from '#host';
import { messageMs } from '../shared/controlSurface/screen/message';

export class SurfaceMessages {
	private last?: { text: string; until: number };

	/** On the display alone. */
	flash(text: string): void {
		this.last = { text, until: Date.now() + messageMs(text) };
	}

	say(text: string, ms = 5000): void {
		this.flash(text);
		void notices.hint(`strdltn: ${text}`, ms);
	}

	get shown(): string | undefined {
		return this.last && Date.now() < this.last.until ? this.last.text : undefined;
	}
}
