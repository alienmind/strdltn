import * as vscode from 'vscode';
import type { Desk } from '../model/model';
import { uriOf } from './places';

export const desk: Desk = {
	copy: async (text) => vscode.env.clipboard.writeText(text),
	browse: async (address) => vscode.env.openExternal(vscode.Uri.parse(address, true)),
	showFile: async (file, { outside } = {}) => void (await vscode.commands.executeCommand(outside ? 'revealFileInOS' : 'revealInExplorer', uriOf(file))),
	profiles: async () => void (await vscode.commands.executeCommand('workbench.profiles.actions.manageProfiles')),
	get about() {
		const { appName, appHost, uiKind, remoteName } = vscode.env;
		return { app: appName, host: appHost, version: vscode.version, ui: uiKind === vscode.UIKind.Web ? ('Web' as const) : ('Desktop' as const), ...(remoteName ? { remote: remoteName } : {}) };
	},
};
