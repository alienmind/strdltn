// The play page: one song in a browser tab, to hear and to read. Nothing in it can be changed here. A link holds the whole
// song behind its `#` (src/shared/shareLink.ts) and stays in the address, so a reload or a copy of the address is the song.
import './page.css';
import { sourceUrl } from '../../shared/appVersion';
import { songFromLink } from '../../shared/shareLink';
import { countVisit } from '../countVisit';
import { byId } from './elements';
import { LinkDialog } from './linkDialog';
import { Player } from './player';
import { type Tone, TopBar } from './topBar';

declare const __BUILD__: string;

const DEMO = 'songs/demo.strudel';

class PlayPage {
	private readonly bar = new TopBar(() => this.player.clock);
	private readonly problem = byId('problem', HTMLElement);
	private readonly linked = byId('from-link', HTMLElement);
	private readonly links = new LinkDialog((link) => {
		location.hash = new URL(link).hash;
	});
	private readonly player: Player;

	constructor(text: string, fromLink: boolean, problem: string | undefined) {
		this.player = new Player(byId('editor', HTMLElement), text, {
			ready: () => this.say('ready'),
			toggled: (playing) => this.toggled(playing),
			error: (message) => this.evaluated(message),
			warn: (message) => this.say(message),
		});
		this.shown(text, fromLink, problem);
		this.listen();
	}

	private listen(): void {
		byId('source', HTMLAnchorElement).href = sourceUrl(__BUILD__);
		byId('play', HTMLButtonElement).addEventListener('click', () => this.run());
		byId('stop', HTMLButtonElement).addEventListener('click', () => void this.player.stop());
		byId('demo', HTMLButtonElement).addEventListener('click', () => this.openDemo());
		byId('share', HTMLButtonElement).addEventListener('click', () => this.links.show(this.player.text));
		window.addEventListener('hashchange', () => void this.openAddress());
		// Before the editor's own keys, so that Play goes through one way only.
		window.addEventListener('keydown', (event) => this.key(event), { capture: true });
		document.addEventListener('strudel.log', (event) => {
			const detail = (event as CustomEvent<{ message?: unknown; type?: unknown }>).detail;
			if (detail?.type === 'error') this.say(String(detail.message));
		});
	}

	private key(event: KeyboardEvent): void {
		if (!event.ctrlKey && !event.metaKey) return;
		const action = event.key === 'Enter' ? () => this.run() : event.key === '.' ? () => void this.player.stop() : undefined;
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

	private evaluated(problem: string | undefined): void {
		this.showProblem(problem);
		this.bar.follow();
		this.say(problem ? 'error in the code' : this.player.playing ? 'playing' : 'ready', problem ? 'error' : undefined);
	}

	private openDemo(): void {
		if (location.hash) location.hash = '';
		else void this.openAddress();
	}

	private async openAddress(): Promise<void> {
		const { text, fromLink, problem } = await songOfAddress();
		this.player.open(text);
		this.shown(text, fromLink, problem);
	}

	private shown(text: string, fromLink: boolean, problem: string | undefined): void {
		this.bar.showSong(text);
		this.linked.hidden = !fromLink;
		this.showProblem(problem);
		void countVisit(fromLink ? text : undefined);
	}

	private showProblem(message: string | undefined): void {
		this.problem.textContent = message ?? '';
		this.problem.hidden = !message;
	}

	private say(message: string, tone: Tone = this.player?.playing ? 'play' : 'idle'): void {
		this.bar.say(message, tone);
	}
}

/** The song of the link in the address; without one, or with a damaged one, the demo. */
async function songOfAddress(): Promise<{ text: string; fromLink: boolean; problem?: string }> {
	let problem: string | undefined;
	try {
		const text = songFromLink(location.hash);
		if (text !== undefined) return { text, fromLink: true };
	} catch (error) {
		problem = `The song in this address was not opened: ${(error as Error).message}.`;
	}
	const answer = await fetch(DEMO);
	if (!answer.ok) return { text: '', fromLink: false, problem: problem ?? 'The demo did not load.' };
	return { text: (await answer.text()).replaceAll('\r\n', '\n'), fromLink: false, ...(problem ? { problem } : {}) };
}

void songOfAddress().then(({ text, fromLink, problem }) => new PlayPage(text, fromLink, problem));
