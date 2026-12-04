// What the engine page plays (`strdltn.experimental.engineHost` = `browser`, src/extension/enginePage.ts). The songs' webviews still
// evaluate (highlight, widgets, the clocks of the views) with their sound off (`silent` in the editor settings); this
// class passes what they evaluate and their stops on to the page.
import * as vscode from 'vscode';
import { type EngineCommandBody, readPlayResult } from '../shared/engineControl';
import type { EngineClock } from '../shared/engineEvents';
import type { ToWebview } from '../shared/protocol';
import { remoteStep, type RemoteSend } from '../shared/remoteEngine';
import type { EnginePage } from './enginePage';
import type { MidiBridge } from './midi';
import { PageRelay } from './pageRelay';
import { PageTakes } from './pageTakes';
import type { Session } from './session';

export class RemoteEngine implements vscode.Disposable {
	private owner: Session | undefined;
	/** Code a webview evaluated without an error, waiting for the state report that says whether it plays. */
	private readonly fresh = new Map<Session, string>();
	/** One request at a time, in order: a stop must not overtake the play before it. */
	private queue: Promise<void> = Promise.resolve();
	private readonly disposables: vscode.Disposable[] = [];
	private readonly relay: PageRelay;
	private readonly takes: PageTakes;

	constructor(
		readonly page: EnginePage,
		private readonly output: vscode.OutputChannel,
		deps: { midi(): MidiBridge | undefined; limiterOn(): boolean; showCode(on: boolean): void },
	) {
		this.relay = new PageRelay({ relay: (message) => page.relay(message), owner: () => this.owner, output, ...deps });
		this.takes = new PageTakes({ send: (command) => this.sendTake(command), owner: () => this.owner, output });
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
	slider(document: vscode.TextDocument, id: string, value: number): void {
		if (this.active) this.relay.slider(document, id, value);
	}

	/** True when the songs sound in the engine page. */
	get active(): boolean {
		return this.page.browser;
	}

	/** The song the page plays. */
	get playing(): vscode.TextDocument | undefined {
		return this.owner?.document;
	}

	/** True when `session` is the song the page plays. */
	owns(session: Session): boolean {
		return this.owner === session;
	}

	/** `strdltn: Measure audio` in the page, once the play on its way there has arrived: the probe measures what plays. */
	async measure(bars: number): Promise<unknown> {
		await this.queue;
		return this.page.measure(bars);
	}

	/** A webview evaluated; `code` is what it evaluated, sent only by a silent webview. */
	evaluated(session: Session, ok: boolean, code: string | undefined): void {
		if (ok && code !== undefined) this.fresh.set(session, code);
	}

	/** A webview reported its state: the engine page plays, updates or stops. */
	state(session: Session): void {
		const fresh = this.fresh.get(session);
		this.fresh.delete(session);
		if (!this.active) return;
		const before = this.owner;
		const step = remoteStep(this.owner, { id: session, started: session.state.started, fresh });
		this.owner = step.owner;
		// Another song took the page over: the firmwares that run are its own now, and the first song's Devices view empties.
		if (before && step.owner && before !== step.owner) void before.receive({ type: 'devices', devices: [] });
		for (const message of step.send) this.send(message, session);
	}

	/** A tab closed: its song stops in the engine page too. */
	closed(session: Session): void {
		this.fresh.delete(session);
		if (this.owner !== session) return;
		this.owner = undefined;
		this.send({ type: 'stop' }, session);
	}

	dispose(): void {
		this.disposables.forEach((d) => d.dispose());
	}

	/**
	 * The page's clock: the song's webview draws in it (it runs no scheduler of its own while silent), and the views that
	 * follow the clock get it as they got the webview's.
	 */
	private clock(clock: EngineClock): void {
		const owner = this.owner;
		if (!owner) return;
		owner.post({ type: 'engineClock', clock });
		void owner.receive({ type: 'clock', ...clock });
	}

	/** The page went away while it played (its tab closed): the song stops, and the next Play opens the page again. */
	private lost(): void {
		const owner = this.owner;
		this.owner = undefined;
		this.relay.gone();
		this.takes.lost();
		if (!owner) return;
		this.output.appendLine('engine page: closed while a song played; the song stops');
		owner.stop();
	}

	private send(message: RemoteSend, session: Session): void {
		this.queue = this.queue.then(() => this.run(message, session));
	}

	private async run(message: RemoteSend, session: Session): Promise<void> {
		try {
			if (message.type === 'stop') return await this.page.stop();
			const command = this.takes.play(session, message.code);
			const result = await this.page.play(command, session.document, () => refocus(session));
			if (command.type === 'render' && !result.ok) this.takes.ended(command.take, { ok: false, kind: 'render', error: result.error ?? 'the engine page did not start the render' });
			this.relay.started();
			this.takes.played(session);
		} catch (error) {
			this.output.appendLine(`engine page: ${message.type} failed: ${(error as Error).message}`);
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
	const panel = session.panel;
	if (session.mode === 'editor' && 'reveal' in panel && typeof panel.reveal === 'function') return Promise.resolve((panel as vscode.WebviewPanel).reveal(panel.viewColumn, false));
	return vscode.window.showTextDocument(session.document, { preserveFocus: false });
}
