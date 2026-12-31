// The web editor as an app: it can be installed, it starts without a network, and it says when a new version is there.
// The files of a version are kept by the service worker (worker.ts).
import { sourceUrl, takenVersion, type VersionQuestion, versionLabel } from '../../shared/appVersion';
import type { Host } from '../host';
import type { Prompts } from '../prompts';
import type { StatusBar } from '../statusBar';

/** What Chrome and Edge give for their install button. Safari has "Add to Home Screen" in its own menu. */
interface InstallEvent extends Event {
	prompt(): Promise<unknown>;
	readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Written by the build: the number of the version, and the commit it was made from. */
declare const __VERSION__: string;
declare const __BUILD__: string;

const LOOK_MS = 60 * 60 * 1000;
const ANSWER_MS = 3000;
/** The version of this page, as its service worker calls it (scripts/web/app.mjs). */
const OWN = document.querySelector<HTMLMetaElement>('meta[name="strdltn-version"]')?.content;
const TRIED = 'strdltn.triedVersion';

/** Undefined when the worker says nothing. */
function ask(worker: ServiceWorker, question: VersionQuestion): Promise<string | undefined> {
	return new Promise((done) => {
		const { port1, port2 } = new MessageChannel();
		port1.onmessage = ({ data }) => done(String(data));
		setTimeout(() => done(undefined), ANSWER_MS);
		worker.postMessage(question, [port2]);
	});
}

export class App {
	private looked = Date.now();
	private sign: HTMLButtonElement | undefined;
	private taken = false;
	/** Whether the user did something on the page. Until then nothing is lost when it starts again. */
	private touched = false;
	/** Whether the user asked for the newest version, so it is not only shown when it comes. */
	private wanted = false;

	constructor(
		private readonly host: Host,
		private readonly status: StatusBar,
		private readonly prompts: Prompts,
		private readonly playing: () => boolean,
	) {
		this.tag();
		window.addEventListener('beforeinstallprompt', (event) => this.offer(event as InstallEvent));
		if (matchMedia('(display-mode: standalone)').matches) this.stay();
		for (const hand of ['pointerdown', 'keydown']) window.addEventListener(hand, () => (this.touched = true), { capture: true, once: true });
	}

	/** After the start of the editor: the files are fetched once more for the start without a network. */
	async keepFiles(): Promise<void> {
		// Not on a page without https.
		if (!('serviceWorker' in navigator)) return;
		const { serviceWorker } = navigator;
		try {
			const registration = await serviceWorker.register('service-worker.js', { updateViaCache: 'none' });
			this.watch(registration);
			registration.addEventListener('updatefound', () => this.watch(registration));
			serviceWorker.addEventListener('controllerchange', () => void this.changed());
			document.addEventListener('visibilitychange', () => {
				this.look(registration);
				if (this.unseen && registration.waiting) void this.arrived(registration.waiting);
			});
		} catch (error) {
			// The editor runs as before, it only needs the network to start.
			console.warn('strdltn: no start without a network.', error);
		}
	}

	/** An app stays open for days: it looks for a new version when the user comes back to it. */
	private look(registration: ServiceWorkerRegistration): void {
		if (document.hidden || Date.now() - this.looked < LOOK_MS) return;
		this.looked = Date.now();
		// Without a network there is nothing to find.
		registration.update().catch(() => undefined);
	}

	private watch({ installing, waiting }: ServiceWorkerRegistration): void {
		// The first one of all is not a new version.
		if (!navigator.serviceWorker.controller) return;
		if (waiting) void this.arrived(waiting);
		// Both at once: the page has the one that waits already, and the next one comes.
		installing?.addEventListener('statechange', () => installing.state === 'installed' && void this.arrived(installing));
	}

	/** A page that was only opened goes to the new version by itself: a sign at its foot is easily missed on a phone. */
	private async arrived(next: ServiceWorker): Promise<void> {
		const version = await ask(next, 'version');
		// The page has it already, only the browser did not let the old worker go yet.
		if (version === OWN) return;
		const { wanted } = this;
		this.wanted = false;
		this.newVersion(() => this.restart(next));
		if (wanted && !this.playing()) return this.restart(next);
		if ((this.touched && !this.unseen) || version === sessionStorage.getItem(TRIED)) return;
		// Once: a version whose files are gone must not start the page again and again.
		if (version) sessionStorage.setItem(TRIED, version);
		if (await this.saved()) await this.take(next);
	}

	/** In the background with no sound: nobody notices a restart, and the songs are saved before it. */
	private get unseen(): boolean {
		return document.hidden && !this.playing();
	}

	private async saved(): Promise<boolean> {
		return (await this.host.ask('strdltn.web.saveAll')) === true;
	}

	/** The page starts again at once with the files of `next`. The browser changes the worker when it likes, which may be minutes later. */
	private async take(next: ServiceWorker): Promise<void> {
		this.taken = true;
		// Without an answer the page starts again when the worker has changed.
		if (!(await ask(next, 'take'))) return;
		// What this page still loads would hold the old worker, and with it the files of the old version.
		navigator.serviceWorker.controller?.postMessage('leave' satisfies VersionQuestion);
		await this.reload();
	}

	/** Another worker serves the page now, for this tab or from another one. */
	private async changed(): Promise<void> {
		if ((await takenVersion(caches)) === OWN) return;
		if (this.taken || !this.touched || this.unseen) return this.reload();
		this.newVersion(() => this.restart());
	}

	private newVersion(run: () => Promise<void>): void {
		this.status.say('');
		this.sign?.remove();
		this.sign = this.status.own('$(refresh) New version', 'A new version of strdltn is here. Click to restart with it: your files are saved first, and the sound stops', () => void run());
		this.sign.classList.add('on', 'new-version');
	}

	/** `next` is the version that waits. Without it the version has changed already, from another tab. */
	private async restart(next?: ServiceWorker): Promise<void> {
		if (!(await this.saved())) return void this.prompts.notice('Not everything could be saved, so the new version waits. Download your songs from the Files view.', 'error');
		this.sign?.replaceChildren('Restarting...');
		if (next?.state === 'installed') return this.take(next);
		location.reload();
	}

	/** What was written since the first save is saved too. */
	private async reload(): Promise<void> {
		await this.saved();
		location.reload();
	}

	/** The version, always in the status line. A click looks for a newer one and restarts with it. */
	private tag(): void {
		const label = versionLabel(__VERSION__, __BUILD__);
		this.status.own(label, `strdltn ${label}. Click to look for a new version`, () => void this.update(label));
		// The license asks a page for the source of exactly what it runs.
		this.status.own('Source', 'The source code of this version, on GitHub (AGPL-3.0)', () => window.open(sourceUrl(__BUILD__), '_blank', 'noopener'));
	}

	private async update(label: string): Promise<void> {
		const registration = await navigator.serviceWorker?.getRegistration();
		if (!registration?.active) return void this.prompts.notice(`This is strdltn ${label}. The page keeps no version here: load it again to get the newest one.`);
		this.looked = Date.now();
		this.wanted = true;
		this.status.say('Looking for a new version...');
		try {
			await registration.update();
		} catch {
			this.wanted = false;
			return void this.prompts.notice('The server did not answer, so there is no way to know if there is a new version.', 'warning');
		}
		const { installing, waiting } = registration;
		if (installing) {
			this.status.say('Getting the new version...', 60_000);
			// A download that breaks off ends here. The next click tries again.
			installing.addEventListener('statechange', () => installing.state === 'redundant' && this.wanted && void this.prompts.notice('The new version could not be loaded. Try again later.', 'warning'));
			return;
		}
		if (waiting && (await ask(waiting, 'version')) !== OWN) return this.arrived(waiting);
		this.wanted = false;
		this.status.say('');
		void this.prompts.notice(`strdltn ${label} is the newest version.`);
	}

	private offer(event: InstallEvent): void {
		event.preventDefault();
		const sign = this.status.own('$(window) Install', 'Install strdltn as an app: its own window, and it starts without a network', () => {
			void event.prompt();
			void event.userChoice.then(({ outcome }) => outcome === 'accepted' && this.stay());
			// The browser takes one answer for each offer.
			sign.remove();
		});
	}

	/** The songs of an installed app are not to be cleared away when the disk gets full. */
	private stay(): void {
		void navigator.storage?.persist?.();
	}
}
