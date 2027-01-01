// What the host of the clip editors (clips.ts) keeps for the open editor and for a recording into it.
import type { Song } from '#host';
import type { FromClip, RecordView, ToClip } from '../shared/clipView';
import type { ClockSnapshot } from '../shared/controls';
import type { Take } from '../shared/midiRecord';
import type { PlayedNote } from '../shared/pianoroll';
import type { ClipSpot } from './handTab';

/** Where a clip editor is drawn and how it talks to its page. */
export interface ClipSurface {
	post(message: ToClip): void;
	/** Brings it to the front. */
	reveal(): void;
	readonly visible: boolean;
	onMessage(listener: (message: FromClip) => void): void;
	/** The editor went: closed by hand, or another part's editor took its place. */
	onClose(listener: () => void): void;
	close(): void;
}

/**
 * Seconds from the scheduler's clock to the speakers: the cyclist plays a hap `latency` (0.1 s) after its cycle comes
 * up, and the audio output adds its own. A player plays along with what is heard, so a note is placed this much
 * earlier. Expected from reading @strudel/core 1.2.6's cyclist, not measured by ear.
 */
export const RECORD_LATENCY = 0.12;

/** A recording of a tab: armed, counting in, or recording. Song cycles throughout, as heard. */
export interface Recording {
	overdub: boolean;
	input: string;
	snap: number;
	phase: RecordView['phase'];
	countIn?: number;
	start?: number;
	end?: number;
	takes: Take[];
	/** Notes held now, by pitch. */
	held: Map<number, Take>;
	timer: ReturnType<typeof setInterval>;
	/** What the tab was sent last, so a tick sends only a change. */
	last?: string;
}

/** The open editor: a part of a song. */
export interface ClipTab {
	surface: ClipSurface;
	document: Song;
	/** The part's label when the tab opened; found again without its mute and solo marks (`laneKey`). */
	label: string;
	/** A part in clip form (src/shared/partClips.ts): the clip the tab edits. */
	clip?: string;
	/** The clip tab follows the clip playing; `followBar` is the bar it last looked at. */
	follow: boolean;
	followBar?: number;
	/** Drums: the song bar whose scene the step sequencer shows (src/shared/drumScene.ts). */
	scene?: number;
	from: number;
	/** The clip a hand at a control surface chose or launched, and where it is (handTab.ts). */
	spot?: ClipSpot;
	cycles?: number;
	played?: PlayedNote[];
	/** Rows the step sequencer showed, kept while the tab is open: a row whose last hit was clicked off stays. */
	rows: string[];
	/** The step count chosen in the toolbar: the string read back is shown on it while its hits fit. */
	steps?: number;
	state?: Extract<FromClip, { type: 'state' }>;
	refused?: string;
	writes: number;
	clock?: ClockSnapshot;
	recording?: Recording;
	/** The octave of the computer keyboard. */
	octave: number;
	/** How the last recording ended, for the toolbar. */
	result?: string;
}
