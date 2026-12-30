// The web editor: one song in a browser tab, with nothing to install. A link can hold the whole song behind its `#`
// (src/shared/shareLink.ts), and opens it here as text.
import './page.css';
import { songFromLink } from '../../shared/shareLink';
import { byId } from './elements';
import { LinkDialog } from './linkDialog';
import { Player } from './player';
import { type Origin, SongStore } from './songStore';
import { songFileName } from '../songTitle';
import { type Tone, TopBar } from './topBar';

const FIRST_SONG = 'songs/demo.strudel';
const SAVE_MS = 400;
const NEW_SONG = 'setcpm(120/4)\n\n$drums: s("bd*4, [~ hh]*4, ~ cp ~ cp")\n';

class WebEditor {
	private readonly store = new SongStore();
	private readonly bar = new TopBar(() => this.player.clock);
	private readonly problem = byId('problem', HTMLElement);
	private readonly banner = byId('from-link', HTMLElement);
	private readonly file = byId('file', HTMLInputElement);
	private readonly links = new LinkDialog((text) => this.open(text, 'link'));
	private readonly player: Player;
	private origin: Origin;
	private saveTimer: ReturnType<typeof setTimeout> | undefined;
	private saved: string;

	constructor(song: { text: string; origin: Origin }, problem: string | undefined) {
		this.origin = song.origin;
		this.saved = song.text;
		this.player = new Player(byId('editor', HTMLElement), song.text, {
			ready: () => this.say('ready'),
			toggled: (playing) => this.toggled(playing),
			error: (message) => this.evaluated(message),
			warn: (message) => this.say(message),
		});
		this.bar.showSong(song.text);
		this.showProblem(problem);
		this.showOrigin();
		this.listen();
		if (song.origin === 'link') this.store.save(song);
	}

	private listen(): void {
		byId('play', HTMLButtonElement).addEventListener('click', () => this.run());
		byId('stop', HTMLButtonElement).addEventListener('click', () => void this.player.stop());
		byId('new', HTMLButtonElement).addEventListener('click', () => this.replace(NEW_SONG));
		byId('demo', HTMLButtonElement).addEventListener('click', () => void this.openDemo());
		byId('open', HTMLButtonElement).addEventListener('click', () => this.file.click());
		byId('save', HTMLButtonElement).addEventListener('click', () => this.download());
		byId('share', HTMLButtonElement).addEventListener('click', () => this.links.show(this.player.text));
		byId('keep', HTMLButtonElement).addEventListener('click', () => this.replace(this.player.text));
		byId('back', HTMLButtonElement).addEventListener('click', () => this.open(this.store.ownSong ?? NEW_SONG, 'own'));
		this.file.addEventListener('change', () => void this.openFile());
		window.addEventListener('hashchange', () => this.openAddress());
		// Before the editor's own keys, so that Play goes through one way only.
		window.addEventListener('keydown', (event) => this.key(event), { capture: true });
		document.addEventListener('strudel.log', (event) => {
			const detail = (event as CustomEvent<{ message?: unknown; type?: unknown }>).detail;
			if (detail?.type === 'error') this.say(String(detail.message));
		});
		byId('editor', HTMLElement).addEventListener('input', () => this.saveSoon());
		// A slider in the code edits the text without an input event.
		setInterval(() => this.save(), 2000);
		window.addEventListener('pagehide', () => this.save());
	}

	private key(event: KeyboardEvent): void {
		if (!event.ctrlKey && !event.metaKey) return;
		const action = event.key === 'Enter' ? () => this.run() : event.key === '.' ? () => void this.player.stop() : event.key === 's' ? () => this.download() : undefined;
		if (!action) return;
		event.preventDefault();
		event.stopPropagation();
		action();
	}

	private run(): void {
		if (!this.player.playing) this.say('starting');
		this.player.play().catch((error: Error) => this.showProblem(error.message));
	}

	private toggled(playing: boolean): void {
		this.bar.toggled(playing);
		this.say(playing ? 'playing' : 'stopped');
	}

	/** After each evaluation: the tempo may be another one, and the song plays on when the code has a mistake. */
	private evaluated(problem: string | undefined): void {
		this.showProblem(problem);
		this.bar.follow();
		this.say(problem ? 'error in the code' : this.player.playing ? 'playing' : 'ready', problem ? 'error' : undefined);
	}

	/** A song from the address, when the user opens another link in the same tab. */
	private openAddress(): void {
		const { text, problem } = readAddress(location.hash);
		if (text !== undefined) this.open(text, 'link');
		this.showProblem(problem);
	}

	private open(text: string, origin: Origin): void {
		clearTimeout(this.saveTimer);
		this.origin = origin;
		this.player.open(text);
		this.showProblem(undefined);
		this.saved = '';
		this.save();
		this.showOrigin();
	}

	/** Puts `text` in the place of the user's own song, which is asked first when that would lose it. */
	private replace(text: string): void {
		const own = this.origin === 'own' ? this.player.text : this.store.ownSong;
		if (own?.trim() && own !== text && !confirm('This replaces your song on this page. Save it to a file first if you want it back. Replace it?')) return;
		this.open(text, 'own');
	}

	private async openDemo(): Promise<void> {
		const text = await fetchSong(FIRST_SONG);
		if (text === undefined) this.showProblem('The demo did not load.');
		else this.replace(text);
	}

	private async openFile(): Promise<void> {
		const file = this.file.files?.[0];
		// The same file can be picked again.
		this.file.value = '';
		if (file) this.replace(await readFile(file));
	}

	private download(): void {
		const link = document.createElement('a');
		link.href = URL.createObjectURL(new Blob([this.player.text], { type: 'text/plain' }));
		link.download = songFileName(this.player.text);
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
	}

	private saveSoon(): void {
		clearTimeout(this.saveTimer);
		this.saveTimer = setTimeout(() => this.save(), SAVE_MS);
	}

	private save(): void {
		const text = this.player.text;
		if (text === this.saved) return;
		this.bar.showSong(text);
		try {
			this.store.save({ text, origin: this.origin });
			this.saved = text;
		} catch (error) {
			this.showProblem(`Your changes are not kept in this browser: ${(error as Error).message}. Save the song to a file.`);
		}
	}

	private showOrigin(): void {
		this.banner.hidden = this.origin === 'own';
	}

	private showProblem(message: string | undefined): void {
		this.problem.textContent = message ?? '';
		this.problem.hidden = !message;
	}

	private say(message: string, tone: Tone = this.player?.playing ? 'play' : 'idle'): void {
		this.bar.say(message, tone);
	}
}

async function readFile(file: File): Promise<string> {
	const text = await file.text();
	return text.replaceAll('\r\n', '\n');
}

async function fetchSong(path: string): Promise<string | undefined> {
	const answer = await fetch(path);
	return answer.ok ? (await answer.text()).replaceAll('\r\n', '\n') : undefined;
}

/** The song in the address, which is then made short again: a reload shows the user's edits, not the link's song. */
function readAddress(hash: string): { text?: string; problem?: string } {
	if (location.hash) history.replaceState(null, '', location.pathname);
	try {
		return { text: songFromLink(hash) };
	} catch (error) {
		return { problem: `The song in this address was not opened: ${(error as Error).message}.` };
	}
}

async function start(): Promise<void> {
	const store = new SongStore();
	const pending = store.takePendingLink();
	const { text, problem } = readAddress(location.hash || pending);
	const song = text === undefined ? store.load() : { text, origin: 'link' as const };
	new WebEditor(song ?? { text: (await fetchSong(FIRST_SONG)) ?? NEW_SONG, origin: 'own' }, problem);
}

void start();
