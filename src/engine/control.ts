// The page's end of the control channel (src/desktop/engineChannel.ts): commands arrive on the event stream, answers
// and states go back with POST report, questions with POST ask. The addresses are relative: they stay below the
// session's token, which is the folder of this page.
import { bytesReplacer } from '../shared/bytesJson';
import { type EngineCommand, type EngineState, type PageQuestion, readCommand } from '../shared/engineControl';
import type { EngineClock } from '../shared/engineEvents';
import type { FromPage } from '../shared/engineRelay';
import type { TakeInfo, TakeKind } from '../shared/takeAssembly';

export interface ControlHandlers {
	handle(command: EngineCommand): Promise<unknown>;
	state(): EngineState;
	/** The stream broke: the extension host that drives the page is gone (a reload, VS Code closed) or restarting. */
	lost(): void;
	warn(message: string): void;
}

/** A stream that comes back within this is a hiccup, not a host that went away. */
const LOST_MS = 3000;

export class Control {
	private readonly events: EventSource;
	private lostTimer: ReturnType<typeof setTimeout> | undefined;

	constructor(private readonly handlers: ControlHandlers) {
		this.events = new EventSource('events');
		// After a reconnect the server may be a new one: it learns the state again.
		this.events.onopen = () => {
			clearTimeout(this.lostTimer);
			this.lostTimer = undefined;
			this.reportState();
		};
		this.events.onerror = () => {
			this.lostTimer ??= setTimeout(() => this.handlers.lost(), LOST_MS);
		};
		this.events.onmessage = (event: MessageEvent<string>) => void this.received(event.data);
	}

	reportState(): void {
		void this.post('report', { type: 'state', state: this.handlers.state() });
	}

	reportClock(clock: EngineClock): void {
		void this.post('report', { type: 'clock', clock });
	}

	/** A message for the views, as the song's webview would post it. */
	reportPost(message: FromPage): Promise<unknown> {
		return this.post('report', { type: 'post', message });
	}

	/** A firmware's screen: the pixels as they are, in a POST of their own. */
	reportFrame(key: string, px: Uint8Array, values: number[]): void {
		const query = new URLSearchParams({ key, values: values.join(',') });
		// The worklet's frame was transferred to this page: its buffer is a plain ArrayBuffer.
		void this.send(`frame?${query.toString()}`, px as Uint8Array<ArrayBuffer>, 'application/octet-stream');
	}

	/** A part of a take: its samples as they are, in a POST of their own (src/shared/takeAssembly.ts). True when taken. */
	async takePart(take: number, part: number, bytes: Uint8Array): Promise<boolean> {
		return (await this.send(`take?take=${take}&part=${part}`, bytes as Uint8Array<ArrayBuffer>, 'application/octet-stream')) !== undefined;
	}

	/** The last POST of a take: what its file is. True when the host had every part. */
	async takeDone(take: number, info: TakeInfo): Promise<boolean> {
		const query = new URLSearchParams({ take: String(take), done: '1', kind: info.kind, frames: String(info.frames), rate: String(info.rate), peak: String(info.peak), seconds: String(info.seconds) });
		return (await this.send(`take?${query.toString()}`, '', 'application/octet-stream')) !== undefined;
	}

	reportTakeFailed(take: number, kind: TakeKind, error: string): void {
		void this.post('report', { type: 'take', take, result: { ok: false, kind, error } });
	}

	/** A question to the extension host; undefined when it cannot answer. */
	ask(question: PageQuestion): Promise<unknown> {
		return this.post('ask', question);
	}

	private async received(data: string): Promise<void> {
		let command: EngineCommand | undefined;
		try {
			command = readCommand(JSON.parse(data));
		} catch (error) {
			this.handlers.warn(`control: not JSON: ${String(error)}`);
			return;
		}
		if (!command) return this.handlers.warn(`control: not a command: ${data.slice(0, 200)}`);
		let result: unknown;
		try {
			result = await this.handlers.handle(command);
		} catch (error) {
			result = { ok: false, error: String((error as Error)?.message ?? error) };
		}
		await this.post('report', { type: 'answer', id: command.id, result });
	}

	private post(path: string, body: unknown): Promise<unknown> {
		return this.send(path, JSON.stringify(body, bytesReplacer), 'application/json');
	}

	private async send(path: string, body: string | Uint8Array<ArrayBuffer>, type: string): Promise<unknown> {
		try {
			const response = await fetch(path, { method: 'POST', headers: { 'content-type': type }, body });
			return response.ok ? ((await response.json()) as unknown) : undefined;
		} catch (error) {
			// The server is gone: the event stream reconnects when it is back, and reports the state then.
			console.warn(`${path} not sent`, error);
			return undefined;
		}
	}
}
