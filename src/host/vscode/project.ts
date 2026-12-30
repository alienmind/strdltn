import * as vscode from 'vscode';
import type { Home, Project, Watcher } from '../model/model';
import { together } from '../model/signal';
import { placeOf, uriOf } from './places';

export const project: Project = {
	get folders() {
		return (vscode.workspace.workspaceFolders ?? []).map(({ name, uri }) => ({ name, place: placeOf(uri) }));
	},
	onFolders: (listener) => vscode.workspace.onDidChangeWorkspaceFolders(() => listener()),
	folderOf: (place) => {
		const folder = vscode.workspace.getWorkspaceFolder(uriOf(place));
		return folder && placeOf(folder.uri);
	},
	label: (place, withFolder) => vscode.workspace.asRelativePath(uriOf(place), withFolder),
	find: async (glob, { without, most } = {}) => (await vscode.workspace.findFiles(glob, without, most)).map(placeOf),
	watch: (glob, folder): Watcher => {
		const watcher = vscode.workspace.createFileSystemWatcher(folder ? new vscode.RelativePattern(uriOf(folder), glob) : glob);
		const ends: vscode.Disposable[] = [watcher];
		const on = (event: vscode.Event<vscode.Uri>): Watcher['onCreate'] => (listener) => {
			const end = event((uri) => listener(placeOf(uri)));
			ends.push(end);
			return end;
		};
		return { onCreate: on(watcher.onDidCreate), onChange: on(watcher.onDidChange), onRemove: on(watcher.onDidDelete), dispose: () => together(...ends).dispose() };
	},
};

type Homes = Pick<vscode.ExtensionContext, 'extension' | 'extensionMode' | 'extensionUri' | 'globalStorageUri' | 'storageUri'>;
let context: Homes | undefined;

export function openHome(from: Homes): void {
	context = from;
}

function opened(): Homes {
	if (!context) throw new Error('the places of the tool are not known yet');
	return context;
}

const MODES = { [vscode.ExtensionMode.Production]: 'production', [vscode.ExtensionMode.Development]: 'development', [vscode.ExtensionMode.Test]: 'test' } as const;

export const home: Home = {
	get version() {
		return String((opened().extension.packageJSON as { version?: unknown }).version ?? '');
	},
	get mode() {
		return MODES[opened().extensionMode];
	},
	get tool() {
		return placeOf(opened().extensionUri);
	},
	get kept() {
		return placeOf(opened().globalStorageUri);
	},
	get keptHere() {
		const { storageUri } = opened();
		return storageUri && placeOf(storageUri);
	},
};
