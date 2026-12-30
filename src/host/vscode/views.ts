import * as vscode from 'vscode';
import type { Views } from '../model/views';

export const views: Views = {
	reveal: async (view, { quietly = false } = {}) => {
		// Only its focus command opens a view that was never open. The focus goes back to the editor group.
		await vscode.commands.executeCommand(`${view}.focus`);
		if (quietly) await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
	},
};
