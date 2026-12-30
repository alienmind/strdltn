import * as vscode from 'vscode';
import type { Actions } from '../model/model';

export const actions: Actions = {
	register: (name, run) => vscode.commands.registerCommand(name, run as (...args: unknown[]) => unknown),
	run: async <T>(name: string, ...args: unknown[]) => vscode.commands.executeCommand<T>(name, ...args),
	names: async () => vscode.commands.getCommands(true),
};
