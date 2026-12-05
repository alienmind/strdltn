// The first time a music folder opens (a `strdltn.code-profile` or a .strudel file in it), the strdltn side bar is put in
// front instead of the Explorer, so a new user lands on the Browser. Once per workspace: after that VS Code keeps the
// side bar the user left. A profile cannot do this: VS Code keeps the active side bar per workspace, not per profile.
import * as vscode from 'vscode';

const SHOWN_KEY = 'strdltn.sideBarShown';

export async function showSideBarOnFirstOpen(context: vscode.ExtensionContext): Promise<void> {
	if (context.workspaceState.get<boolean>(SHOWN_KEY) || !vscode.workspace.workspaceFolders?.length) return;
	const found = await vscode.workspace.findFiles('{strdltn.code-profile,*.strudel,*/*.strudel}', '**/node_modules/**', 1);
	if (!found.length) return;
	await context.workspaceState.update(SHOWN_KEY, true);
	await vscode.commands.executeCommand('workbench.view.extension.strdltn');
}
