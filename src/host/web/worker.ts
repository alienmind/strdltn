// The worker of the web editor: it runs the tool's host code (src/extension/) on the model in this folder, with the files
// of the page and the user's own from the browser's storage. The page (src/web/) draws and sends what the hand does.
import { pageFiles } from 'strdltn:files';
import { manifest } from 'strdltn:manifest';
import type { StrdltnApi } from '../../extension/api';
import { activate } from '../../extension/extension';
import { samplesFolderOf } from '../../extension/pageResources';
import { sampleNames } from '../../extension/samples';
import { soundsNamed } from '../../shared/sampleClip';
import { actions, runCommand } from './commands';
import { documents } from './documents';
import { fileAction } from './fileActions';
import { files } from './files';
import type { OwnEntry } from './fileTree';
import { GIT_COMMAND, type GitRequest } from './git/protocol';
import { clones } from './git/clones';
import { displayHeard, midiHeard } from './machine';
import { cancelTask, say } from './notices';
import type { FromShell } from './protocol';
import { openValues, settings, stores } from './settings';
import { answered, onShell, post } from './shell';
import { openSong } from './songsIn';
import { opened, Store } from './store';
import { texts } from './tabs';
import { OPEN_TABS, window } from './window';

/** The API of the tool, for the test of the page (`strdltn.web.api`). */
let api: StrdltnApi | undefined;

function registerCommands(): void {
	actions.register('strdltn.web.saveAll', () => documents.saveAll());
	actions.register('strdltn.web.activeText', () => window.active?.place && documents.at(window.active.place)?.text);
	actions.register('strdltn.web.goTo', async (offset: number) => {
		const song = window.active?.place && documents.at(window.active.place);
		if (song) await texts.open(song, offset);
	});
	actions.register('strdltn.web.ownSamples', async () => {
		const song = window.active?.place && documents.at(window.active.place);
		return song ? soundsNamed(song.text, await sampleNames(await samplesFolderOf(song))) : [];
	});
	actions.register(GIT_COMMAND, (request: GitRequest) => clones.answer(request));
	actions.register('strdltn.web.api', async (name: string, ...args: unknown[]) => {
		const call = (api as unknown as Record<string, unknown> | undefined)?.[name];
		return typeof call === 'function' ? await call(...args) : call;
	});
}

async function start({ base, songs, opensIn }: Extract<FromShell, { type: 'start' }>): Promise<void> {
	opened.store = await Store.open();
	const [own, values] = await Promise.all([opened.store.all<OwnEntry>('files'), opened.store.all<unknown>('values')]);
	files.open(new Map(Object.entries(pageFiles).map(([path, file]) => [`/${path}`, file])), own, base);
	openValues(values, Object.fromEntries(manifest.settings.flatMap(({ settings: list }) => list.map(([key, entry]) => [key, entry.default]))));
	registerCommands();
	const firstVisit = !values.has(OPEN_TABS);
	// The Welcome Screen is one click away in the Browser's title: the first visit starts with a new track, or with the song it brings.
	const fresh = firstVisit && !songs.length;
	if (firstVisit) await stores.user.set('strdltn.welcomeDismissed', true);
	files.sendList();
	post({ type: 'ready', fresh });
	// Nothing ends the tool here but the end of the page.
	api = activate([]);
	if (opensIn) await actions.run('strdltn.view.opensIn', opensIn);
	if (fresh) await actions.run('strdltn.newTrack', { rename: false });
	else if (!firstVisit) await window.restore(values.get(OPEN_TABS));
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
			if (!tab) return;
			return message.action === 'close' ? window.leave(tab) : window.show(tab);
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
		case 'display':
			return displayHeard.fire(message.message);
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
