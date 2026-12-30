// The page around a master plugin's own page: it carries the messages between the plugin's page, in a frame, and the
// extension host. In an editor tab over postMessage; in a browser, for a plugin that uses the camera or the screen, over
// the plugin page server (src/extension/plugins/pageServer.ts). It knows nothing of the plugin.
import './page.css';
import { frame as framed, Unframer } from '../shared/framing';
import type { FromPluginPanel, ToPluginPanel } from '../shared/pluginPanel';
import { vscodeApi } from '../ui/dom';

const MAX_DOWN = 16 * 1024 * 1024;
const RETRY_MS = 1000;

function note(text: string): void {
	const element = document.getElementById('note');
	if (!element) return;
	element.textContent = text;
	element.hidden = !text;
}

/** Hears the plugin's page, and nobody else. */
function listen(frame: HTMLIFrameElement, up: (data: Uint8Array<ArrayBuffer>) => void): void {
	window.addEventListener('message', (event: MessageEvent<unknown>) => {
		if (event.source !== frame.contentWindow) return;
		if (event.data instanceof ArrayBuffer) up(new Uint8Array(event.data));
		else if (event.data instanceof Uint8Array) up(event.data.slice());
	});
}

/** The plugin's page hears whole ArrayBuffers, as CLAP's webview extension says. */
function down(frame: HTMLIFrameElement, data: Uint8Array): void {
	const { buffer } = data.slice();
	frame.contentWindow?.postMessage(buffer, '*', [buffer]);
}

function inPanel(): void {
	const vscode = vscodeApi<FromPluginPanel>();
	const frame = document.createElement('iframe');
	// No origin of its own to share: the plugin's page reaches neither this page nor anything of VS Code.
	frame.sandbox.add('allow-scripts');
	listen(frame, (data) => vscode.postMessage({ type: 'page', data }));
	window.addEventListener('message', ({ data, source }: MessageEvent<ToPluginPanel>) => {
		if (source === frame.contentWindow) return;
		if (data.type === 'open') {
			frame.srcdoc = data.html;
			document.body.append(frame);
		} else if (data.type === 'messages') for (const message of data.messages) down(frame, message);
	});
	vscode.postMessage({ type: 'ready' });
}

class BrowserLink {
	private readonly waiting: Uint8Array<ArrayBuffer>[] = [];
	private sending = false;

	constructor(private readonly frame: HTMLIFrameElement) {
		listen(frame, (data) => {
			this.waiting.push(framed(data));
			void this.send();
		});
	}

	/** One POST at a time, so the messages arrive in order. What cannot be sent waits for the host to come back. */
	private async send(): Promise<void> {
		if (this.sending) return;
		this.sending = true;
		while (this.waiting.length) {
			const batch = this.waiting.slice();
			const sent = await fetch('up', { method: 'POST', body: new Blob(batch) }).then(
				(response) => response.ok,
				() => false,
			);
			if (sent) this.waiting.splice(0, batch.length);
			else await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
		}
		this.sending = false;
	}

	async receive(): Promise<void> {
		for (;;) {
			try {
				if (await this.stream()) return note('This plugin is open in another tab, or was closed in VS Code. You can close this tab.');
			} catch (error) {
				console.warn('the stream from VS Code broke', error);
			}
			note('Not connected to VS Code. Open the plugin there again.');
			await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
		}
	}

	/** Reads the host's messages until the stream ends; true when the host ended it for good, with an empty message. */
	private async stream(): Promise<boolean> {
		const response = await fetch('down');
		if (!response.ok || !response.body) return false;
		note('');
		const reader = response.body.getReader();
		const messages = new Unframer(MAX_DOWN);
		for (;;) {
			const { done, value } = await reader.read();
			if (done) return false;
			for (const message of messages.push(value)) {
				if (!message.length) return true;
				down(this.frame, message);
			}
		}
	}
}

const served = document.querySelector('iframe');
if (served) void new BrowserLink(served).receive();
else inPanel();
