// What the engine page plays (`strdltn.experimental.engineHost` = `browser`, src/extension/enginePage.ts). The songs' webviews still
// evaluate (highlight, widgets, the clocks of the views) with their sound off (`silent` in the editor settings); this
// class passes what they evaluate and their stops on to the page.
import { type Song, texts } from '#host';
import type { Disposable, Log } from '#host';
import { type EngineCommandBody, readPlayResult } from '../shared/engineControl';
import type { EngineClock } from '../shared/engineEvents';
import type { ToPlugins } from '../shared/plugins';
import type { ToWebview } from '../shared/protocol';
import type { EvalTiming } from '../shared/quantize';
import { remoteStep, type RemoteSend } from '../shared/remoteEngine';
import type { EnginePage } from './enginePage';
import type { MidiBridge } from './midi';
import { PageRelay } from './pageRelay';
import { PageTakes } from './pageTakes';
import type { Session } from './session';

export interface RemoteEngineDeps {
	midi(): MidiBridge | undefined;
	limiterOn(): boolean;
	plugins(session: Session): ToPlugins;
	showCode(on: boolean): void;
	/**
	 * Another view of `document` than `gone` plays it now (the Strudel editor, or the stage of VS Code's text editor
	 * after a mode switch); false when the song is in no view any more.
	 */
	resume(document: Song, gone: Session): boolean;
}

/** How long a song that lost its last view keeps playing in the page while another view of it comes up, ms. */
const HANDOVER_MS = 4000;
const HANDOVER_LOOK_MS = 250;
/** The page may have to open first, and wait for a click. */
const SOUNDS_MS = 60_000;

export class RemoteEngine implements Disposable {
	/** The song the page plays: during a handover, the view that closed. */
	private owner: Session | undefined;
	/** The view of the playing song closed (a mode switch): the page plays on until another view of it takes over. */
	private handover: { timer: ReturnType<typeof setInterval>; until: number; resumed: boolean } | undefined;
	/** Code a webview evaluated without an error, waiting for the state report that says whether it plays. */
	private readonly fresh = new Map<Session, { code: string; at: EvalTiming | undefined }>();
	/** The views whose first state report after loading was seen. */
	private readonly greeted = new WeakSet<Session>();
	/** The view whose song the page last gave a clock of: it is heard. */
	private heard: Session | undefined;
	/** One request at a time, in order: a stop must not overtake the play before it. */
	private queue: Promise<void> = Promise.resolve();
	private readonly disposables: Disposable[] = [];
	private readonly relay: PageRelay;
	private readonly takes: PageTakes;

	constructor(
		readonly page: EnginePage,
		private readonly output: Log,
		private readonly deps: RemoteEngineDeps,
	) {
		this.relay = new PageRelay({ relay: (message) => page.relay(message), owner: () => this.live, output, ...deps });
		this.takes = new PageTakes({ send: (command) => this.sendTake(command), owner: () => this.live, output });
		this.disposables.push(
			page.onLost(() => this.lost()),
			// A page that comes back to a host that plays nothing (a window reloaded within the page's grace) stops: no
			// song plays on with no way to stop it.
			page.onConnected(() => {
				if (!this.owner) void page.stop();
			}),
			page.onReport((report) => {
				if (report.type === 'clock') this.clock(report.clock);
				if (report.type === 'post') this.relay.fromPage(report.message);
				if (report.type === 'take') this.takes.ended(report.take, report.result);
			}),
		);
	}

	/** A message the host sent a song's webview: the page takes those that change the song it plays, and makes the takes. */
	forward(session: Session, message: ToWebview): void {
		if (this.active && !this.takes.forward(session, message)) this.relay.forward(session, message);
	}

	/** A slider of `document` moved live (its id in the evaluated code). */
	slider(document: Song, id: string, value: number): void {
		if (this.active) this.relay.slider(document, id, value);
	}

	/** True when the songs sound in the engine page. */
	get active(): boolean {
		return this.page.browser;
	}

	/** The song the page plays. */
	get playing(): Song | undefined {
		return this.owner?.document;
	}

	/** The view that plays the page's song, none while one is being handed over. */
	private get live(): Session | undefined {
		return this.handover ? undefined : this.owner;
	}

	/** True when `session` is the song the page plays. */
	owns(session: Session): boolean {
		return this.owner === session;
	}

	/** Plays the song of `session` in the page if it does not yet. True once it is heard there, false when that takes too long or `wanted` says no. */
	async sounds(session: Session, wanted: () => boolean): Promise<boolean> {
		if (this.live !== session || this.heard !== session) session.play();
		for (const until = Date.now() + SOUNDS_MS; Date.now() < until && wanted(); ) {
			if (this.live === session && this.heard === session) return true;
			await new Promise((done) => setTimeout(done, HANDOVER_LOOK_MS));
		}
		return false;
	}

	/** `strdltn: Measure audio` in the page, once the play on its way there has arrived: the probe measures what plays. */
	async measure(bars: number): Promise<unknown> {
		await this.queue;
		return this.page.measure(bars);
	}

	/** A webview evaluated; `code` is what it evaluated, sent only by a silent webview. */
	evaluated(session: Session, ok: boolean, code: string | undefined, at?: EvalTiming): void {
		if (ok && code !== undefined) this.fresh.set(session, { code, at });
		if (!ok && this.active) this.takes.evaluationFailed(session);
	}

	/** A webview reported its state: the engine page plays, updates or stops. */
	state(session: Session): void {
		const fresh = this.fresh.get(session);
		this.fresh.delete(session);
		if (!this.active) return;
		const before = this.owner;
		if (this.joins(session)) return;
		// Another view of the song that plays (after a mode switch) takes the page over without a stop: the song goes on.
		const sameSong = !!before && before !== session && before.document === session.document;
		const step = remoteStep(sameSong ? undefined : this.owner, { id: session, started: session.state.started, fresh: fresh?.code, at: fresh?.at });
		if (sameSong && step.owner === undefined) return;
		if (step.owner !== before) this.endHandover();
		if (step.owner !== before || !session.state.started) this.heard = undefined;
		this.owner = step.owner;
		if (before && step.owner && before !== step.owner && !sameSong) this.overtaken(before);
		for (const message of step.send) this.send(message, session);
	}

	/**
	 * Another song took the page over from `session`: its silent webview stops with it, or it would go on saying that it
	 * plays, and its Devices view empties, as the firmwares that run are the new song's.
	 */
	private overtaken(session: Session): void {
		void session.receive({ type: 'devices', devices: [] });
		if (session.state.started) session.stop();
	}

	/**
	 * A view that just loaded, of the song the page plays from another view (the Strudel editor opened while VS Code's
	 * text editor of the song played it): it plays too, and takes the page over at the page's cycle.
	 */
	private joins(session: Session): boolean {
		if (!session.ready || this.greeted.has(session)) return false;
		this.greeted.add(session);
		const owner = this.owner;
		if (session.state.started || !owner || owner === session || owner.document !== session.document || !this.page.connected) return false;
		this.output.line(`engine page: ${session.document.name} opened in the ${session.mode}; it takes the page over from the ${owner.mode}`);
		session.play();
		return true;
	}

	/**
	 * A view closed. The song of the page plays on while another view of it comes up (a switch between the Strudel
	 * editor and VS Code's text editor): that view plays and takes the page over from its cycle. With no other view
	 * within HANDOVER_MS the song stops.
	 */
	closed(session: Session): void {
		this.fresh.delete(session);
		if (this.owner !== session || this.handover) return;
		const handover = { until: Date.now() + HANDOVER_MS, resumed: false, timer: setInterval(() => this.lookForView(session), HANDOVER_LOOK_MS) };
		this.handover = handover;
		this.output.line(`engine page: the view of ${session.document.name} closed; the song plays on while another view of it comes up`);
	}

	private lookForView(gone: Session): void {
		const handover = this.handover;
		if (!handover) return;
		if (!handover.resumed) handover.resumed = this.deps.resume(gone.document, gone);
		if (Date.now() < handover.until) return;
		this.endHandover();
		if (this.owner !== gone) return;
		this.owner = undefined;
		this.send({ type: 'stop' }, gone);
	}

	private endHandover(): void {
		if (this.handover) clearInterval(this.handover.timer);
		this.handover = undefined;
	}

	dispose(): void {
		this.endHandover();
		this.disposables.forEach((d) => d.dispose());
	}

	/**
	 * The page's clock: the song's webview draws in it (it runs no scheduler of its own while silent), and the views that
	 * follow the clock get it as they got the webview's.
	 */
	private clock(clock: EngineClock): void {
		const owner = this.live;
		if (!owner) return;
		this.heard = owner;
		owner.post({ type: 'engineClock', clock });
		void owner.receive({ type: 'clock', ...clock });
	}

	/** The page went away while it played (its tab closed): the song stops, and the next Play opens the page again. */
	private lost(): void {
		const owner = this.live;
		this.endHandover();
		this.owner = undefined;
		this.heard = undefined;
		this.relay.gone();
		this.takes.lost();
		if (!owner) return;
		this.output.line('engine page: closed while a song played; the song stops');
		void owner.receive({ type: 'take', take: { do: 'off' } });
		owner.stop();
	}

	private send(message: RemoteSend, session: Session): void {
		this.queue = this.queue.then(() => this.run(message, session));
	}

	private async run(message: RemoteSend, session: Session): Promise<void> {
		try {
			if (message.type === 'stop') return await this.page.stop();
			const command = this.takes.play(session, message.code, message.at);
			const result = await this.page.play(command, session.document, () => refocus(session));
			if (command.type === 'render' && !result.ok) this.takes.ended(command.take, { ok: false, kind: 'render', error: result.error ?? 'the engine page did not start the render' });
			this.relay.started();
			this.takes.played(session);
		} catch (error) {
			this.output.line(`engine page: ${message.type} failed: ${(error as Error).message}`);
		}
	}

	/** A command of Record, after the plays and stops on their way: a recording that the page refused ends at once. */
	private sendTake(command: EngineCommandBody): void {
		this.queue = this.queue.then(async () => {
			const answer = readPlayResult(await this.page.command(command));
			if (answer.ok || command.type !== 'record' || !command.on) return;
			this.takes.ended(command.take, { ok: false, kind: 'record', error: answer.error ?? 'the engine page did not answer' });
		});
	}
}

/** The song back in front of its group after the engine page opened there, with the focus. */
function refocus(session: Session): Thenable<unknown> {
	if (session.mode === 'editor') return Promise.resolve(session.panel.reveal());
	return texts.open(session.document);
}
