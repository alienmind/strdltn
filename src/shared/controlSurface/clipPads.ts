// The pads of the Session with a button held: Delete takes the clip out, Select puts the hand on it without playing it, and
// Duplicate takes the first one pressed to the next ones. Without a pad Duplicate is the button of the clip in front.
import type { HoldKey } from './model.ts';

export interface ClipPlace {
	column: number;
	row: number;
}

/** What a surface can do to a clip besides playing it. */
export interface ClipEdits {
	remove(place: ClipPlace): void;
	copy(from: ClipPlace, to: ClipPlace): void;
	select(place: ClipPlace): void;
}

export class ClipPads {
	private from?: ClipPlace | undefined;
	/** A pad was pressed while Duplicate is down. */
	private used = false;

	/** Duplicate goes down. */
	begin(): void {
		this.from = undefined;
		this.used = false;
	}

	/** A pad that is no clip, a sound of the Drum Rack, has its own use of Duplicate. */
	use(): void {
		this.used = true;
	}

	/** Duplicate is let go. True: no pad was pressed with it. */
	end(): boolean {
		return !this.used;
	}

	/** True: the pad was for the held button. */
	press(edits: ClipEdits, held: ReadonlySet<HoldKey>, place: ClipPlace): boolean {
		if (held.has('delete')) edits.remove(place);
		else if (held.has('duplicate')) {
			this.used = true;
			if (this.from) edits.copy(this.from, place);
			else this.from = place;
		} else if (held.has('select')) edits.select(place);
		else return false;
		return true;
	}
}
