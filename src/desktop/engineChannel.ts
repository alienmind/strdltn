// The control channel between the engine server and the engine page (src/engine/control.ts): commands go down as
// Server-Sent Events, answers and states come up as POST /report. A command carries an id; the page's answer with that
// id settles it. One page is meant to be connected; with several, each gets the command and the first answer counts.
//
// SSE down and POST up, not a WebSocket: Node has no WebSocket server, and this keeps the bundle free of a
// dependency. Both are plain HTTP on loopback; the page's fetch keeps its connection open between posts.
// No `vscode` import and only erasable TypeScript: Node runs this file as it is (the gauge, the unit test).
import type { ServerResponse } from 'node:http';
import { Answers } from '../shared/answers.ts';
import { bytesReplacer } from '../shared/bytesJson.ts';
import { type EngineCommandBody, type EngineState, type PageReport, readReport } from '../shared/engineControl.ts';
import type { FromPage } from '../shared/engineRelay.ts';
import type { TakeResult } from '../shared/takeAssembly.ts';

/** How often an idle event stream gets a comment line, so that nothing between the two ends closes it. */
const KEEP_ALIVE_MS = 15_000;

export class EngineChannel {
	private readonly clients = new Set<ServerResponse>();
	private readonly answers = new Answers<unknown>();
	private readonly listeners = new Set<(report: PageReport) => void>();
	private readonly connectionListeners = new Set<(connected: boolean) => void>();
	/** The last state the page sent, and when (ms since the epoch). */
	lastState: EngineState | undefined;
	lastStateAt = 0;

	/** Keeps a GET /events response open as the page's event stream. */
	connect(response: ServerResponse, onClose: (listener: () => void) => void): void {
		response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
		// The page's EventSource tries again a second after the stream breaks: a server back after a reload finds it.
		response.write('retry: 1000\n\n');
		const first = !this.connected;
		this.clients.add(response);
		const timer = setInterval(() => response.write(': alive\n\n'), KEEP_ALIVE_MS);
		if (first) this.connectionChanged();
		onClose(() => {
			clearInterval(timer);
			this.clients.delete(response);
			if (this.connected) return;
			this.lastState = undefined;
			this.connectionChanged();
		});
	}

	get connected(): boolean {
		return this.clients.size > 0;
	}

	/** Sends a command and resolves with the page's answer, or undefined after `timeoutMs` or with no page. */
	ask(command: EngineCommandBody, timeoutMs = 10_000): Promise<unknown> {
		return this.answers.ask((id) => {
			if (!this.connected) return false;
			const line = `data: ${JSON.stringify({ ...command, id }, bytesReplacer)}\n\n`;
			for (const client of this.clients) client.write(line);
			return true;
		}, timeoutMs);
	}

	/** A report from the page, as it came: an answer settles its command, a state is kept, listeners hear every one. */
	report(value: unknown): boolean {
		const report = readReport(value);
		if (!report) return false;
		if (report.type === 'answer') this.answers.answer(report.id, report.result);
		else if (report.type === 'state') {
			this.lastState = report.state;
			this.lastStateAt = Date.now();
		}
		for (const listener of this.listeners) listener(report);
		return true;
	}

	/** A message of the page that came by a route of its own (a firmware's screen), already checked there. */
	post(message: FromPage): void {
		for (const listener of this.listeners) listener({ type: 'post', message });
	}

	/** A take of the page put together from its own POSTs (src/shared/takeAssembly.ts). */
	take(take: number, result: TakeResult): void {
		for (const listener of this.listeners) listener({ type: 'take', take, result });
	}

	onReport(listener: (report: PageReport) => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	/** Called with `true` when the first page connects and `false` when the last one goes. */
	onConnection(listener: (connected: boolean) => void): () => void {
		this.connectionListeners.add(listener);
		return () => this.connectionListeners.delete(listener);
	}

	/** Resolves true once a connected page has booted (its default sounds are in), false after `timeoutMs`. */
	waitForBoot(timeoutMs: number): Promise<boolean> {
		if (this.connected && this.lastState?.booted) return Promise.resolve(true);
		return new Promise((resolve) => {
			const timer = setTimeout(() => {
				stop();
				resolve(false);
			}, timeoutMs);
			const stop = this.onReport((report) => {
				if (report.type !== 'state' || !report.state.booted) return;
				clearTimeout(timer);
				stop();
				resolve(true);
			});
		});
	}

	close(): void {
		for (const client of this.clients) client.end();
		this.clients.clear();
	}

	private connectionChanged(): void {
		for (const listener of this.connectionListeners) listener(this.connected);
	}
}
