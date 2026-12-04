// What the engine page plays (`strdltn.engine.host` = `browser`, src/extension/enginePage.ts). The songs' webviews still
// evaluate (highlight, widgets, the clocks of the views) with their sound off (`silent` in the editor settings); this
// class passes what they evaluate and their stops on to the page.
import * as vscode from 'vscode';
import { remoteStep, type RemoteSend } from '../shared/remoteEngine';
import type { EnginePage } from './enginePage';
import type { Session } from './session';

export class RemoteEngine implements vscode.Disposable {
	private owner: Session | undefined;
	/** Code a webview evaluated without an error, waiting for the state report that says whether it plays. */
	private readonly fresh = new Map<Session, string>();
	/** One request at a time, in order: a stop must not overtake the play before it. */
	private queue: Promise<void> = Promise.resolve();
	private readonly disposables: vscode.Disposable[] = [];

	constructor(
		readonly page: EnginePage,
		private readonly output: vscode.OutputChannel,
	) {
		this.disposables.push(page.onLost(() => this.lost()));
	}

	/** True when the songs sound in the engine page. */
	get active(): boolean {
		return this.page.browser;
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
		const step = remoteStep(this.owner, { id: session, started: session.state.started, fresh });
		this.owner = step.owner;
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

	/** The page went away while it played (its tab closed): the song stops, and the next Play opens the page again. */
	private lost(): void {
		const owner = this.owner;
		this.owner = undefined;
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
			await this.page.play(message.code, session.document, () => refocus(session));
		} catch (error) {
			this.output.appendLine(`engine page: ${message.type} failed: ${(error as Error).message}`);
		}
	}
}

/** The song back in front of its group after the engine page opened there, with the focus. */
function refocus(session: Session): Thenable<unknown> {
	const panel = session.panel;
	if (session.mode === 'editor' && 'reveal' in panel && typeof panel.reveal === 'function') return Promise.resolve((panel as vscode.WebviewPanel).reveal(panel.viewColumn, false));
	return vscode.window.showTextDocument(session.document, { preserveFocus: false });
}
