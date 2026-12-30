import * as vscode from 'vscode';
import type { Settings } from '../model/model';

export const settings: Settings = {
	get: <T>(key: string, fallback?: T) => vscode.workspace.getConfiguration().get<T>(key) ?? (fallback as T),
	set: async (key, value) => vscode.workspace.getConfiguration().update(key, value, vscode.ConfigurationTarget.Global),
	onChange: (listener) => vscode.workspace.onDidChangeConfiguration((event) => listener((touches) => event.affectsConfiguration(touches))),
	show: async (key = '@ext:alienmind.strdltn') => void (await vscode.commands.executeCommand('workbench.action.openSettings', key)),
};
