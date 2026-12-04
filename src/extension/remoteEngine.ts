// The engine page of the standalone app plays the song instead of the webviews, when the launcher gave its address in
// STRDLTN_ENGINE_URL. The webviews still evaluate (highlight, widgets, the clocks of the views) with their sound off
// (`silent` in the editor settings); this class passes what they evaluate and their stops to the page's server.
import type * as vscode from 'vscode';
import { engineUrl, remoteStep, type RemoteSend } from '../shared/remoteEngine';
import type { Session } from './session';

export class RemoteEngine {
	private owner: Session | undefined;
	/** Code a webview evaluated without an error, waiting for the state report that says whether it plays. */
	private readonly fresh = new Map<Session, string>();
	/** One request at a time, in order: a stop must not overtake the play before it. */
	private queue: Promise<void> = Promise.resolve();

	private constructor(
		private readonly url: string,
		private readonly output: vscode.OutputChannel,
	) {
		output.appendLine(`the songs play in the engine page at ${url}`);
	}

	/** An engine when the launcher set the variable, else undefined and every song plays in its webview. */
	static fromEnvironment(output: vscode.OutputChannel): RemoteEngine | undefined {
		const url = engineUrl(process.env);
		return url ? new RemoteEngine(url, output) : undefined;
	}

	/** A webview evaluated; `code` is what it evaluated, sent only by a silent webview. */
	evaluated(session: Session, ok: boolean, code: string | undefined): void {
		if (ok && code !== undefined) this.fresh.set(session, code);
	}

	/** A webview reported its state: the engine page plays, updates or stops. */
	state(session: Session): void {
		const fresh = this.fresh.get(session);
		this.fresh.delete(session);
		const step = remoteStep(this.owner, { id: session, started: session.state.started, fresh });
		this.owner = step.owner;
		for (const message of step.send) this.send(message);
	}

	/** A tab closed: its song stops in the engine page too. */
	closed(session: Session): void {
		this.fresh.delete(session);
		if (this.owner !== session) return;
		this.owner = undefined;
		this.send({ type: 'stop' });
	}

	private send(message: RemoteSend): void {
		this.queue = this.queue.then(() => this.post(message));
	}

	private async post(message: RemoteSend): Promise<void> {
		try {
			const response = await fetch(`${this.url}/${message.type}`, { method: 'POST', body: message.type === 'play' ? message.code : '' });
			const answer: unknown = await response.json().catch(() => undefined);
			const failed = !response.ok || (answer && typeof answer === 'object' && 'ok' in answer && answer.ok === false);
			if (failed) this.output.appendLine(`engine page: ${message.type} answered ${response.status} ${JSON.stringify(answer)}`);
		} catch (error) {
			this.output.appendLine(`engine page: ${message.type} failed: ${(error as Error).message}`);
		}
	}
}
