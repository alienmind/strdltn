// The page's end of the control channel (standalone/engine/channel.mjs): commands arrive on the event stream, answers
// and states go back with POST /report.
import { type EngineCommand, type EngineState, readCommand } from '../../../src/shared/engineControl';

export class Control {
	private readonly events: EventSource;

	constructor(
		private readonly handle: (command: EngineCommand) => Promise<unknown>,
		private readonly state: () => EngineState,
		private readonly warn: (message: string) => void,
	) {
		this.events = new EventSource('/events');
		// After a reconnect the server may be a new one: it learns the state again.
		this.events.onopen = () => this.reportState();
		this.events.onmessage = (event: MessageEvent<string>) => void this.received(event.data);
	}

	reportState(): void {
		void this.post({ type: 'state', state: this.state() });
	}

	private async received(data: string): Promise<void> {
		let command: EngineCommand | undefined;
		try {
			command = readCommand(JSON.parse(data));
		} catch (error) {
			this.warn(`control: not JSON: ${String(error)}`);
			return;
		}
		if (!command) return this.warn(`control: not a command: ${data.slice(0, 200)}`);
		let result: unknown;
		try {
			result = await this.handle(command);
		} catch (error) {
			result = { ok: false, error: String((error as Error)?.message ?? error) };
		}
		await this.post({ type: 'answer', id: command.id, result });
	}

	private async post(report: unknown): Promise<void> {
		try {
			await fetch('/report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(report) });
		} catch (error) {
			// The server is gone (the gauge closed it): the event stream reconnects when it is back.
			console.warn('report not sent', error);
		}
	}
}
