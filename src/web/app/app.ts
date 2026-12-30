// The web editor as an app: it can be installed, it starts without a network, and it says when a new version is there.
// The files of a version are kept by the service worker (worker.ts).
import type { Host } from '../host';
import type { Prompts } from '../prompts';
import type { StatusBar } from '../statusBar';

/** What Chrome and Edge give for their install button. Safari has "Add to Home Screen" in its own menu. */
interface InstallEvent extends Event {
	prompt(): Promise<unknown>;
	readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const LOOK_MS = 60 * 60 * 1000;

export class App {
	private looked = Date.now();
	private sign: HTMLButtonElement | undefined;
	private taken = false;
	/** Whether the user did something on the page. Until then nothing is lost when it starts again. */
	private touched = false;

	constructor(
		private readonly host: Host,
		private readonly status: StatusBar,
		private readonly prompts: Prompts,
		private readonly playing: () => boolean,
	) {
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
			serviceWorker.addEventListener('controllerchange', () => this.changed());
			document.addEventListener('visibilitychange', () => {
				this.look(registration);
				if (this.unseen && registration.waiting) void this.take(registration.waiting);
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
		if (waiting) return this.arrived(waiting);
		installing?.addEventListener('statechange', () => installing.state === 'installed' && this.arrived(installing));
	}

	/** A page that was only opened goes to the new version by itself: a sign at its foot is easily missed on a phone. */
	private arrived(next: ServiceWorker): void {
		this.newVersion(() => this.restart(next));
		if (!this.touched || this.unseen) void this.take(next);
	}

	/** In the background with no sound: nobody notices a restart, and the songs are saved before it. */
	private get unseen(): boolean {
		return document.hidden && !this.playing();
	}

	private async take(next: ServiceWorker): Promise<void> {
		if ((await this.host.ask('strdltn.web.saveAll')) === true) next.postMessage('take');
	}

	/** Another version serves the page now. It starts again when the user asked for that, has not used it yet, or does not see it. */
	private changed(): void {
		if (this.taken || !this.touched || this.unseen) return void this.reload();
		this.newVersion(() => this.restart());
	}

	private newVersion(run: () => Promise<void>): void {
		this.sign?.remove();
		this.sign = this.status.own('$(refresh) New version', 'A new version of strdltn is here. Click to restart with it: your files are saved first, and the sound stops', () => void run());
		this.sign.classList.add('on', 'new-version');
	}

	/** `next` is the version that waits. Without it the version has changed already, from another tab. */
	private async restart(next?: ServiceWorker): Promise<void> {
		if ((await this.host.ask('strdltn.web.saveAll')) !== true) return void this.prompts.notice('Not everything could be saved, so the new version waits. Download your songs from the Files view.', 'error');
		this.taken = true;
		if (next?.state !== 'installed') return location.reload();
		// Chrome lets the old version go when it is idle: at once, or after about 35 seconds (measured). A message to it only makes that later.
		this.sign?.replaceChildren('Restarting...');
		next.postMessage('take');
	}

	/** What was written while the old version went is saved too. */
	private async reload(): Promise<void> {
		await this.host.ask('strdltn.web.saveAll');
		location.reload();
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
