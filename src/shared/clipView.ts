// Messages between the host and a clip editor tab (strdltn::Clip), and the model the tab draws. The page draws a piano
// roll for a melody part and a step sequencer for a drum part; every edit goes back as the whole new clip, and the host
// writes it into the song's text. See "Clip editors" in doc/ARCHITECTURE.md.
import type { ClipKind } from './clip.ts';
import type { DrumGroup } from './drumScene.ts';
import type { PadView } from './padTaps.ts';
import type { NoteStyle, PlayedNote, RollNote } from './pianoroll.ts';
import type { SampleFile } from './sampleClip.ts';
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
	/** The song's scale, `const SCALE = "g:phrygian"`, offered first by the scale lock. */
	songScale?: string;
	/** The part follows it: `.scale(SCALE)`. */
	followsSong?: boolean;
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
	/** A part in clip form: the clip edited and every clip of the part, for the clip tabs of the toolbar. */
	clip?: string;
	clips?: string[];
	/** The clip tab follows the clip playing as the song moves. */
	follow?: boolean;
	/** Drums: every drum part of the song in the scene of song bar `scene`, this part's group selected. */
	groups?: DrumGroup[];
	scene?: number;
	/** Drums: the pads of the part's Drum Rack. */
	pads?: PadView[];
	/** The pads or the keys were played and that is not written yet. */
	tapped?: boolean;
	/** A melody: the sound it plays, and why another one cannot be picked. */
	sound?: { name?: string; fixed?: string };
}

/** What a recording shows in the tab: its phase, the count-in, and the notes or hits heard so far. */
export interface RecordView {
	/** `waiting`: armed, for the song to play or for the next bar line; `countIn`: the bar before the recording. */
	phase: 'off' | 'waiting' | 'countIn' | 'recording';
	/** Overdub, set in Music Controls. */
	overdub: boolean;
	/** Beats left of the count-in. */
	beats?: number;
	/** 0 to 1 through the recording. */
	progress?: number;
	/** The song's cycle as heard now, and where the recording runs (song cycles). For the integration test. */
	now?: number;
	start?: number;
	end?: number;
	/** What was heard so far, on the clip's grid: notes in the rows of the piano roll, or hits as row and step. */
	notes: RollNote[];
	hits: { row: number; step: number }[];
	/** The Z/X octave shift of the computer keyboard. */
	octave: number;
	/** The result of the last recording: "4 notes written", "nothing heard". */
	result?: string;
}

export type ToClip =
	| { type: 'model'; model: ClipModel }
	| { type: 'clock'; cycle: number; cps: number; at: number }
	| { type: 'playing'; on: boolean }
	/** An edit that could not be written, and why. */
	| { type: 'refused'; reason: string }
	/** Asks the page to say what it shows. For the integration test. */
	| { type: 'report' }
	| { type: 'record'; view: RecordView };

export type FromClip =
	| { type: 'ready' }
	/** The piano roll's notes after a gesture. `velocity`: velocities were changed by hand, write them. */
	| { type: 'notes'; notes: RollNote[]; velocity: boolean }
	/** The step sequencer's rows after a gesture; `part`: of another drum part's group, which becomes the selected part. */
	| { type: 'drums'; drums: Drums; part?: { label: string; clip?: string } }
	/** An audio file dropped on the editor: the clip plays it. */
	| { type: 'samples'; samples: SampleFile[] }
	/** A clip tab of the toolbar: edit that clip of the part. */
	| { type: 'clip'; clip: string }
	/** The Follow toggle of the toolbar. */
	| { type: 'follow'; on: boolean }
	/** Another clip length from the toolbar. */
	| { type: 'length'; cycles: number }
	/** The Scale button: lock to `scale` (`follow`: as `.scale(SCALE)`, the song's scale), or unlock without one. */
	| { type: 'scaleLock'; scale?: string; follow?: boolean }
	/** What the page shows, after it has drawn. For the integration test. */
	| { type: 'state'; kind: ClipKind; editable: boolean; notes: number; rows: number; steps: number; hits: number; groups?: number; clip?: string; played: number; ghosts: number; playhead?: number; width: number; height: number }
	| { type: 'log'; message: string }
	/**
	 * The Record button: arm (count-in, then record the clip's length) or stop. `snap`: steps a cycle the notes snap to.
	 * Overdub and the input are the machine's, from Music Controls.
	 */
	| { type: 'record'; on: boolean; snap: number }
	/** A key of the computer keyboard as a MIDI note, while a recording is armed. */
	| { type: 'key'; pitch: number; on: boolean }
	/** A pad played by hand, and what was tapped last written into the clip. */
	| { type: 'tap'; sound: string }
	/** The pads are on screen: their samples are loaded before the first tap. */
	| { type: 'loadPads'; sounds: string[] }
	/** A key of a keyboard on the screen, down or up. `heard`: it is only listened to, neither recorded nor remembered. */
	| { type: 'note'; pitch: number; on: boolean; heard?: boolean; /** 0 to 1, from keys that have a touch. */ velocity?: number }
	/** The keys are on screen: as `loadPads`. */
	| { type: 'loadKeys'; pitches: number[] }
	/** `snap`: steps a cycle the keys played are written on. */
	| { type: 'capture'; snap?: number }
	/** The Sound button: asks for the sound of the part. */
	| { type: 'pickSound' }
	/** The Z/X octave shift of the computer keyboard. */
	| { type: 'octave'; octave: number }
	/** "Render .mid" of the toolbar: this part to a MIDI file. */
	| { type: 'renderMidi' };

/** The host to the Strudel editor's page that draws the clip window over its viewport (src/webview/clipWindow.ts). */
export type ToClipPopup = { type: 'clipEditorOpen'; title: string; chain: number; clip?: string } | { type: 'clipEditor'; message: ToClip } | { type: 'clipEditorClose' };

/** That page to the host: a message of the editor, or the popup closed by hand (Close, Escape, a click outside). */
export type FromClipPopup = { type: 'clipEditor'; message: FromClip } | { type: 'clipEditorClosed' };
