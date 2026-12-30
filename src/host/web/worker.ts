// The worker of the web editor: it runs the tool's host code (src/extension/) on the model in this folder, with the files
// of the page and the user's own from the browser's storage. The page (src/web/) draws and sends what the hand does.
import { pageFiles } from 'strdltn:files';
import { manifest } from 'strdltn:manifest';
import type { StrdltnApi } from '../../extension/api';
import { activate } from '../../extension/extension';
import { demoSong } from '../../web/demoSong';
import { actions, runCommand } from './commands';
import { documents } from './documents';
import { fileAction } from './fileActions';
import { files, ROOT } from './files';
import type { OwnEntry } from './fileTree';
import { midiHeard } from './node/threads';
import { cancelTask, say } from './notices';
import { here } from './project';
import type { FromShell } from './protocol';
import { openValues, settings, stores } from './settings';
import { answered, onShell, post } from './shell';
import { openSong } from './songsIn';
import { opened, Store } from './store';
import { OPEN_TABS, window } from './window';

/** The API of the tool, for the test of the page (`strdltn.web.api`). */
let api: StrdltnApi | undefined;

function registerCommands(): void {
	actions.register('strdltn.web.saveAll', () => documents.saveAll());
	actions.register('strdltn.web.activeText', () => window.active?.place && documents.at(window.active.place)?.text);
	actions.register('strdltn.web.api', async (name: string, ...args: unknown[]) => {
		const call = (api as unknown as Record<string, unknown> | undefined)?.[name];
		return typeof call === 'function' ? await call(...args) : call;
	});
}

async function start({ base, songs }: Extract<FromShell, { type: 'start' }>): Promise<void> {
	opened.store = await Store.open();
	const [own, values] = await Promise.all([opened.store.all<OwnEntry>('files'), opened.store.all<unknown>('values')]);
	files.open(new Map(Object.entries(pageFiles).map(([path, file]) => [`${ROOT}/${path}`, file])), own, base);
	openValues(values, Object.fromEntries(manifest.settings.flatMap(({ settings: list }) => list.map(([key, entry]) => [key, entry.default]))));
	registerCommands();
	const firstVisit = !values.has(OPEN_TABS);
	// The Welcome Screen is one click away in the Browser's title: a visit starts with a song.
	if (firstVisit) await stores.user.set('strdltn.welcomeDismissed', true);
	files.sendList();
	post({ type: 'ready' });
	// Nothing ends the tool here but the end of the page.
	api = activate([]);
	const demo = demoSong((path) => path in pageFiles);
	if (firstVisit && demo) await window.open(here(`${ROOT}/${demo}`));
	else await window.restore(values.get(OPEN_TABS));
	for (const { text, folder } of songs) await openSong(text, folder);
	window.send();
}

async function receive(message: FromShell): Promise<void> {
	switch (message.type) {
		case 'start':
			return start(message);
		case 'view':
			return window.receive(message.webview, message.message);
		case 'sight':
			return window.sight(message.view, message.visible);
		case 'tab': {
			const tab = window.tabs.find((one) => one.id === message.tab);
			if (tab) window[message.action](tab);
			return;
		}
		case 'command':
			return command(message);
		case 'answer':
			return answered(message.id, message.value);
		case 'cancel':
			return cancelTask(message.id);
		case 'setting':
			return settings.set(message.key, message.value);
		case 'file':
			return fileAction(message.request);
		case 'song':
			return openSong(message.text, message.folder);
		case 'midi':
			return midiHeard.fire(message.message);
		case 'flush':
			return void documents.saveAll();
	}
}

/** With an `id` somebody waits for what the command gives back. */
async function command({ command: name, args = [], id }: Extract<FromShell, { type: 'command' }>): Promise<void> {
	const value = await runCommand(name, ...args);
	if (id !== undefined) post({ type: 'result', id, value: value === undefined ? undefined : JSON.parse(JSON.stringify(value)) });
}

onShell((message) => {
	receive(message).catch((error: Error) => {
		console.error(error);
		if (message.type === 'start') post({ type: 'failed', message: error.message });
		else say(`strdltn: ${error.message}`, 8000);
	});
});
