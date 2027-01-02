// A microphone recorded with a control surface: Record with an audio part in front, or a press on one of its empty pads.
// The take itself is the Session's (audioTakes.ts), so the page and the surface show and end the same one.
import type { Song } from '#host';
import { takeWords } from '../shared/audioTake';
import { sceneToRecord } from '../shared/controlSurface/audioPads';
import type { ScreenView } from '../shared/controlSurface/screen/view';
import { songParts } from '../shared/songParts';
import { isAudioPart } from '../shared/takeClip';
import type { Parts } from './parts';

export class SurfaceAudio {
	/** Whether a part is an audio part, read once per text. */
	private read?: { song: Song; version: number; chain: number; audio: boolean };

	constructor(private readonly p: Pick<Parts, 'arrangement' | 'audioTakes' | 'mixer'>) {}

	private get song(): Song | undefined {
		return this.p.mixer.front();
	}

	/** A take goes on in the song in front. */
	get on(): boolean {
		return !!this.song && !!this.p.audioTakes.view(this.song).now;
	}

	isAudio(chain: number | undefined): boolean {
		const { song, read } = this;
		if (!song || chain === undefined) return false;
		if (read?.song !== song || read.version !== song.version || read.chain !== chain) this.read = { song, version: song.version, chain, audio: isAudioPart(song.text, chain) };
		return !!this.read?.audio;
	}

	/** Record: a take for part `chain`, or the end of the one that goes on. */
	toggle(chain: number): void {
		const { song } = this;
		const session = this.p.arrangement.session();
		if (!song || !session) return;
		if (this.on) return this.p.audioTakes.ask(song, { do: 'stop' });
		const column = songParts(song.text).findIndex((part) => part.chain === chain);
		const section = sceneToRecord(session, column);
		if (column >= 0 && section !== undefined) this.p.audioTakes.ask(song, { do: 'record', chain: column, section });
	}

	/** A pad of the Session. */
	press(column: number, section: number): void {
		const { song } = this;
		if (song) this.p.audioTakes.ask(song, this.on ? { do: 'stop' } : { do: 'record', chain: column, section });
	}

	/** Undo while a take goes on: nothing of it is kept. */
	cancel(): boolean {
		const { song } = this;
		if (!song || !this.on) return false;
		this.p.audioTakes.ask(song, { do: 'cancel' });
		return true;
	}

	/** How long the next take is, in bars. */
	get bars(): number | undefined {
		return this.song && this.p.audioTakes.view(this.song).bars;
	}

	setBars(bars: number): void {
		if (this.song) this.p.audioTakes.ask(this.song, { do: 'bars', bars });
	}

	/** In place of the page while a take goes on. */
	get screen(): ScreenView | undefined {
		const now = this.song && this.p.audioTakes.view(this.song).now;
		if (!now) return undefined;
		const line = now.phase === 'asking' ? 'Allow the microphone in the browser' : now.phase === 'recording' ? 'Record ends the take, Undo drops it' : (now.input ?? '');
		return { kind: 'text', title: takeWords(now), line };
	}
}
