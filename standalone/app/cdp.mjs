// A small DevTools protocol client for the measurement: it types into the workbench window the way a hand would.
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

export async function targets(port) {
	return fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
}

/** Waits until a target matches, for up to `seconds`. */
export async function waitForTarget(port, matches, seconds = 60) {
	for (let i = 0; i < seconds * 4; i++) {
		const found = await targets(port).then((list) => list.find(matches), () => undefined);
		if (found) return found;
		await sleep(250);
	}
	throw new Error(`no matching DevTools target in ${seconds} s`);
}

export class Page {
	nextId = 0;
	waiting = new Map();

	static async open(target) {
		const page = new Page(new WebSocket(target.webSocketDebuggerUrl));
		await new Promise((done, fail) => {
			page.socket.onopen = done;
			page.socket.onerror = () => fail(new Error('DevTools socket failed'));
		});
		return page;
	}

	constructor(socket) {
		this.socket = socket;
		socket.onmessage = (event) => {
			const message = JSON.parse(String(event.data));
			this.waiting.get(message.id)?.(message);
			this.waiting.delete(message.id);
		};
	}

	send(method, params = {}) {
		const id = ++this.nextId;
		return new Promise((done) => {
			this.waiting.set(id, done);
			this.socket.send(JSON.stringify({ id, method, params }));
		});
	}

	/** modifiers: 2 Ctrl, 8 Shift. */
	async key(key, code, keyCode, modifiers = 0) {
		await this.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: keyCode, modifiers });
		await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: keyCode, modifiers });
	}

	/** Quick Open (Ctrl+P) with a path. */
	async openFile(path) {
		await this.send('Page.bringToFront');
		await this.key('p', 'KeyP', 80, 2);
		await sleep(800);
		await this.send('Input.insertText', { text: path });
		await sleep(1500);
		await this.key('Enter', 'Enter', 13);
	}

	/** A command by its title, through the command palette (F1). */
	async command(title) {
		await this.send('Page.bringToFront');
		await this.key('F1', 'F1', 112);
		await sleep(800);
		await this.send('Input.insertText', { text: title });
		await sleep(1500);
		await this.key('Enter', 'Enter', 13);
	}

	close() {
		this.socket.close();
	}
}
