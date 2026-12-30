// The extension's entry: VS Code calls it. It gives the model what only VS Code can hand over and starts the tool.
import type * as vscode from 'vscode';
import { activate as start, type StrdltnApi } from '../../extension/extension';
import { openHome } from './project';
import { openSongs } from './songs';
import { openStores } from './stores';

export type { StrdltnApi };

export function activate(context: vscode.ExtensionContext): StrdltnApi {
	openStores(context);
	openHome(context);
	context.subscriptions.push(openSongs());
	return start(context.subscriptions);
}

export function deactivate(): void {}
