// The pads of the Session with a button held: Delete takes the clip out, Select puts the hand on it without playing it, and
// Duplicate takes the first one pressed to the next ones. The button of a scene takes it out, makes it once more or, with New,
// puts an empty one below it. Without a pad Duplicate is the button of the clip in front.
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
	/** The scene of `row` out, once more below itself, or an empty one below it. */
	scene(edit: SceneButton, row: number): void;
}

const SCENE_BUTTONS = ['delete', 'duplicate', 'new'] as const;
export type SceneButton = (typeof SCENE_BUTTONS)[number];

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

	/** The button of a scene. True: it was for the held button. */
	scene(edits: ClipEdits, held: ReadonlySet<HoldKey>, row: number): boolean {
		const edit = SCENE_BUTTONS.find((key) => held.has(key));
		if (!edit) return false;
		this.used = true;
		edits.scene(edit, row);
		return true;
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
