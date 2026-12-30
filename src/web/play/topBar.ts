// The bar on top of the page, in the look of Music Controls: the transport pill, the bar.beat readout, the tempo, the
// song's name with its dot, and what is done with the song as a whole.
import { createBeatHud } from '../../browser/beatHud';
import { icon } from '../../browser/icons';
import { songTitle } from '../songTitle';
import { byId } from './elements';

/** The clock of the page: how often its position is read. Between two reads the readout runs by itself. */
const CLOCK_MS = 500;

export interface SongClock {
	cycle: number;
	cps: number;
}

export type Tone = 'idle' | 'play' | 'error';

export class TopBar {
	private readonly play = byId('play', HTMLButtonElement);
	private readonly dot = byId('dot', HTMLElement);
	private readonly name = byId('song-name', HTMLElement);
	private readonly status = byId('status', HTMLElement);
	private readonly tempo = byId('tempo', HTMLElement);
	private readonly showBeat = createBeatHud(byId('beat', HTMLElement));
	private playing = false;

	/** `clock` is asked only while the song plays. */
	constructor(private readonly clock: () => SongClock) {
		for (const [id, name] of [['new', 'add'], ['demo', 'song'], ['open', 'folder'], ['save', 'save'], ['share', 'open']] as const) byId(id, HTMLButtonElement).insertAdjacentHTML('afterbegin', icon(name));
		setInterval(() => this.follow(), CLOCK_MS);
	}

	toggled(playing: boolean): void {
		this.playing = playing;
		this.play.classList.toggle('on', playing);
		this.play.title = playing ? 'Play the changes (Ctrl+Enter)' : 'Play (Ctrl+Enter)';
		this.follow();
	}

	follow(): void {
		const clock = this.playing ? this.clock() : undefined;
		this.showBeat({ known: true, playing: this.playing, ...(clock ? { clock: { ...clock, at: Date.now() } } : {}) });
		// Four beats to a cycle, as everywhere in strdltn.
		this.tempo.textContent = clock ? String(Math.round(clock.cps * 240 * 10) / 10) : '-';
	}

	say(message: string, tone: Tone): void {
		this.status.textContent = message;
		this.status.title = message;
		this.dot.classList.toggle('play', tone === 'play');
		this.dot.classList.toggle('err', tone === 'error');
	}

	showSong(text: string): void {
		const title = songTitle(text) ?? 'Untitled';
		if (this.name.textContent === title) return;
		this.name.textContent = title;
		this.name.title = title;
	}
}
