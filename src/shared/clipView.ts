// Messages between the host and a clip editor tab (strdltn::Clip), and the model the tab draws. The page draws a piano
// roll for a melody part and a step sequencer for a drum part; every edit goes back as the whole new clip, and the host
// writes it into the song's text. See "Clip editors" in doc/ARCHITECTURE.md.
import type { ClipKind } from './clip.ts';
import type { NoteStyle, PlayedNote, RollNote } from './pianoroll.ts';
import type { Drums } from './steps.ts';

export interface ClipModel {
	song: string;
	label: string;
	name: string;
	color?: string;
	kind: ClipKind;
	/** The clip's string can be written. */
	editable: boolean;
	/** Why it cannot, shown in the toolbar. */
	reason?: string;
	/** Things to know that do not stop the writing: transforms after the string, a scale we cannot name. */
	notices: string[];
	bank?: string;
	scale?: string;
	/** Root and steps of the scale, for the rows of a part in scale degrees. */
	scaleSteps?: { root: number; steps: number[] };
	/** The first cycle shown and how many. */
	from: number;
	cycles: number;
	/** Lengths the toolbar offers. */
	lengths: number[];
	melody?: { notes: RollNote[]; style: NoteStyle; flats: boolean; velocityWritable: boolean; grid: number };
	drums?: Drums;
	/** What the engine plays in the shown cycles, from the last evaluation. Undefined when the song was not evaluated. */
	played?: PlayedNote[];
	/** The line of the part as it is now, for the tooltip of the title. */
	line: string;
}

export type ToClip =
	| { type: 'model'; model: ClipModel }
	| { type: 'clock'; cycle: number; cps: number; at: number }
	| { type: 'playing'; on: boolean }
	/** An edit that could not be written, and why. */
	| { type: 'refused'; reason: string }
	/** Asks the page to say what it shows. For the integration test. */
	| { type: 'report' };

export type FromClip =
	| { type: 'ready' }
	/** The piano roll's notes after a gesture. `velocity`: velocities were changed by hand, write them. */
	| { type: 'notes'; notes: RollNote[]; velocity: boolean }
	/** The step sequencer's rows after a gesture. */
	| { type: 'drums'; drums: Drums }
	/** Another clip length from the toolbar. */
	| { type: 'length'; cycles: number }
	/** What the page shows, after it has drawn. For the integration test. */
	| { type: 'state'; kind: ClipKind; editable: boolean; notes: number; rows: number; steps: number; hits: number; played: number; ghosts: number; playhead?: number; width: number; height: number }
	| { type: 'log'; message: string };
