import * as vscode from 'vscode';
import { isIgnored, parseGitignore } from '../shared/gitignore';
import { STRDLTN_EXCLUDE_GLOB } from '../shared/workspace';

/**
 * A test for the files the workspace's `.gitignore` files leave out (every `.gitignore`, each for the folder that holds
 * it), so the Browser does not list scratch songs and audio of `tmp/` or `dist/`. Read again on each call: the lists are
 * built rarely.
 */
export async function gitIgnored(): Promise<(uri: vscode.Uri) => boolean> {
	const files = await vscode.workspace.findFiles('**/.gitignore', STRDLTN_EXCLUDE_GLOB);
	const sets: { folder: string; rules: ReturnType<typeof parseGitignore> }[] = [];
	for (const file of files) {
		try {
			const text = new TextDecoder().decode(await vscode.workspace.fs.readFile(file));
			sets.push({ folder: file.path.slice(0, file.path.lastIndexOf('/') + 1), rules: parseGitignore(text) });
		} catch (error) {
			// An unreadable .gitignore hides nothing; the list stays as it was before this filter.
			console.warn(`strdltn: could not read ${file.path}: ${(error as Error).message}`);
		}
	}
	return (uri) => sets.some(({ folder, rules }) => uri.path.startsWith(folder) && isIgnored(rules, uri.path.slice(folder.length)));
}
