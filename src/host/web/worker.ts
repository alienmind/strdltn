// The worker of the web editor: it runs the extension's host code (src/extension/) on the bridge in this folder, with the
// files of the page and the user's own from the browser's storage. The page (src/web/) draws and sends what the hand does.
import { manifest } from 'strdltn:manifest';
import { pageFiles } from 'strdltn:files';
import { demoSong } from '../../web/demoSong';
import { activate } from '../../extension/extension';
import type { StrdltnApi } from '../../extension/api';
import { Disposable } from './basics';
import { executeCommand, registerCommand, runCommand } from './commands';
import { documents } from './documents';
import { fileAction } from './fileActions';
import { EXTENSION, files, ROOT, STORAGE } from './files';
import type { OwnEntry } from './fileTree';
import { midiHeard } from './node/threads';
import { cancelProgress, message, setStatusBarMessage } from './prompts';
import type { FromShell } from './protocol';
import { openState, settings, SETTINGS_KEY } from './settings';
import { answered, onShell, post } from './shell';
import { openSong } from './songsIn';
import { opened, Store } from './store';
import { Uri } from './uri';
import { ExtensionMode } from './vscode';
import { OPEN_TABS_KEY, window } from './window';

/** The manual, which the extension opens as a PDF from the web: here it comes with the page. */
const MANUAL = /strdltn-manual\.pdf$/;

type Values = Map<string, unknown>;

/** The API of the extension, for the test of the page (`strdltn.web.api`). */
let api: StrdltnApi | undefined;

function registerCommands(): void {
	const open = (uri: unknown) => window.open(uri as Uri);
	const at = (uri: unknown) => (uri as Uri).path;
	registerCommand('vscode.open', open);
	registerCommand('vscode.openWith', open);
	registerCommand('setContext', (key, value) => post({ type: 'context', key: String(key), value }));
	registerCommand('workbench.action.openSettings', () => post({ type: 'openSettings' }));
	registerCommand('workbench.action.focusActiveEditorGroup', () => post({ type: 'focusEditor' }));
	registerCommand('revealInExplorer', () => post({ type: 'reveal', view: 'files', focus: true }));
	registerCommand('revealFileInOS', (uri) => fileAction({ action: 'download', path: at(uri).slice(ROOT.length + 1) }));
	registerCommand('workbench.profiles.actions.manageProfiles', () => message('info')('The strdltn profile is for VS Code on your computer. Here everything is set up already.'));
	registerCommand('strdltn.web.openExternal', (url) => (MANUAL.test(String(url)) ? window.open(Uri.file(`${ROOT}/help/USERMANUAL.md`)) : post({ type: 'external', url: String(url) })));
	registerCommand('strdltn.web.activeText', () => documents.all.get(window.active?.uri?.path ?? '')?.getText());
	registerCommand('strdltn.web.delete', async (uri) => {
		for (const tab of window.tabs.filter((one) => one.uri && (one.uri.path === at(uri) || one.uri.path.startsWith(`${at(uri)}/`)))) window.close(tab);
		await files.delete(uri as Uri);
	});
	registerCommand('strdltn.web.api', async (name, ...args) => {
		const call = (api as unknown as Record<string, unknown> | undefined)?.[String(name)];
		return typeof call === 'function' ? await call(...args) : call;
	});
}

function contextOf(values: Values) {
	const extensionUri = Uri.file(EXTENSION);
	const extension = { id: 'alienmind.strdltn', packageJSON: { version: manifest.version }, extensionUri };
	return {
		subscriptions: [] as Disposable[],
		extension,
		extensionUri,
		extensionPath: EXTENSION,
		extensionMode: ExtensionMode.Production,
		globalStorageUri: Uri.file(STORAGE),
		storageUri: Uri.file(`${STORAGE}/project`),
		asAbsolutePath: (path: string) => `${EXTENSION}/${path}`,
		globalState: openState('globalState', values.get('globalState')),
		workspaceState: openState('workspaceState', values.get('workspaceState')),
	};
}

async function start({ base, songs }: Extract<FromShell, { type: 'start' }>): Promise<void> {
	opened.store = await Store.open();
	const [own, values] = await Promise.all([opened.store.all<OwnEntry>('files'), opened.store.all<unknown>('values')]);
	files.open(new Map(Object.entries(pageFiles).map(([path, file]) => [`${ROOT}/${path}`, file])), own, base);
	const defaults = Object.fromEntries(manifest.settings.flatMap(({ settings: list }) => list.map(([key, entry]) => [key, entry.default])));
	settings.open(defaults, (values.get(SETTINGS_KEY) as Record<string, unknown> | undefined) ?? {});
	registerCommands();
	const context = contextOf(values);
	const firstVisit = !values.has(OPEN_TABS_KEY);
	// The Welcome Screen is one click away in the Browser's title: a visit starts with a song.
	if (firstVisit) await context.globalState.update('strdltn.welcomeDismissed', true);
	files.sendList();
	post({ type: 'ready' });
	api = activate(context as unknown as Parameters<typeof activate>[0]);
	const demo = demoSong((path) => path in pageFiles);
	if (firstVisit && demo) await window.open(Uri.file(`${ROOT}/${demo}`));
	else await window.restore(values.get(OPEN_TABS_KEY));
	for (const { text, folder } of songs) await openSong(text, folder);
	window.send();
}

async function receive(message_: FromShell): Promise<void> {
	switch (message_.type) {
		case 'start':
			return start(message_);
		case 'view':
			if (!window.songMessage(message_.webview, message_.message)) window.webview(message_.webview)?.receive(message_.message);
			return;
		case 'sight':
			return window.sight(message_.view, message_.visible);
		case 'tab': {
			const tab = window.tabs.find((one) => one.id === message_.tab);
			if (tab) window[message_.action](tab);
			return;
		}
		case 'command':
			return command(message_);
		case 'answer':
			return answered(message_.id, message_.value);
		case 'cancel':
			return cancelProgress(message_.id);
		case 'setting':
			return settings.set(message_.key, message_.value);
		case 'file':
			return fileAction(message_.request);
		case 'song':
			return openSong(message_.text, message_.folder);
		case 'midi':
			return midiHeard.fire(message_.message);
		case 'flush':
			return documents.saveAll();
	}
}

/** With an `id` somebody waits for what the command gives back. */
async function command({ command: name, args = [], id }: Extract<FromShell, { type: 'command' }>): Promise<void> {
	if (id === undefined) return runCommand(name, ...args);
	const value = await executeCommand(name, ...args);
	post({ type: 'result', id, value: value === undefined ? undefined : JSON.parse(JSON.stringify(value)) });
}

onShell((message_) => {
	receive(message_).catch((error: Error) => {
		console.error(error);
		if (message_.type === 'start') post({ type: 'failed', message: error.message });
		else setStatusBarMessage(`strdltn: ${error.message}`, 8000);
	});
});
