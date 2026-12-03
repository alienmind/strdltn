// The control channel between the server and the engine page: the server sends with Server-Sent Events (one-way and
// plain HTTP, so the page needs no WebSocket and the server no dependency), the page answers with POST /report.
// A question carries an id; the page's answer with that id settles it. Usually one page is connected; with several,
// every page gets the question and the first answer counts.

/** How often an idle event stream gets a comment line, so that nothing between the two ends closes it. */
const KEEP_ALIVE_MS = 15_000;

export class Channel {
	/** @type {Set<import('node:http').ServerResponse>} */
	clients = new Set();
	/** @type {Map<number, { resolve: (value: unknown) => void, reject: (error: Error) => void, timer: NodeJS.Timeout }>} */
	pending = new Map();
	/** @type {Set<(report: Record<string, unknown>) => void>} */
	listeners = new Set();
	/** The last state the page sent, and when. */
	lastState = undefined;
	lastStateAt = 0;
	nextId = 1;

	/** Takes a GET /events request and keeps it open as an event stream. */
	connect(request, response) {
		response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
		response.write('retry: 1000\n\n');
		this.clients.add(response);
		const timer = setInterval(() => response.write(': alive\n\n'), KEEP_ALIVE_MS);
		request.on('close', () => {
			clearInterval(timer);
			this.clients.delete(response);
		});
	}

	get connected() {
		return this.clients.size > 0;
	}

	send(message) {
		const line = `data: ${JSON.stringify(message)}\n\n`;
		for (const client of this.clients) client.write(line);
	}

	/** Sends a question to the page and resolves with its answer, or rejects after `timeoutMs`. */
	ask(type, payload = {}, timeoutMs = 10_000) {
		if (!this.connected) return Promise.reject(new Error('no engine page is connected'));
		const id = this.nextId++;
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				this.pending.delete(id);
				reject(new Error(`the engine page did not answer "${type}" in ${timeoutMs} ms`));
			}, timeoutMs);
			this.pending.set(id, { resolve, reject, timer });
			this.send({ ...payload, type, id });
		});
	}

	/** A report from the page: an answer settles its question, a state is kept, every report goes to the listeners. */
	report(report) {
		if (!report || typeof report !== 'object') return;
		if (report.type === 'answer' && typeof report.id === 'number') {
			const waiting = this.pending.get(report.id);
			if (waiting) {
				clearTimeout(waiting.timer);
				this.pending.delete(report.id);
				waiting.resolve(report.result);
			}
		}
		if (report.type === 'state') {
			this.lastState = report.state;
			this.lastStateAt = Date.now();
		}
		for (const listener of this.listeners) listener(report);
	}

	/** Resolves once a page has booted (its sounds are loaded), or rejects after `timeoutMs`. */
	waitForPage(timeoutMs) {
		if (this.connected && this.lastState?.booted) return Promise.resolve();
		return new Promise((resolve, reject) => {
			const timer = setTimeout(() => {
				this.listeners.delete(listener);
				reject(new Error(`no engine page reported in ${timeoutMs} ms`));
			}, timeoutMs);
			const listener = (report) => {
				if (report.type !== 'state' || !report.state?.booted) return;
				clearTimeout(timer);
				this.listeners.delete(listener);
				resolve();
			};
			this.listeners.add(listener);
		});
	}

	close() {
		for (const client of this.clients) client.end();
		this.clients.clear();
		for (const [, waiting] of this.pending) {
			clearTimeout(waiting.timer);
			waiting.reject(new Error('the server closed'));
		}
		this.pending.clear();
	}
}
