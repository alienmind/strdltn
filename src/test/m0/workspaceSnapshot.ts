// The songs of the test's own template copy (src/test/workspace/), as they were before the run. Steps edit them in the
// editor and some save them (a rename followed by a restore saves whatever earlier steps left unsaved), so the run
// writes back every song that changed: the copy stays equal to the template between runs.
import * as vscode from 'vscode';

export interface Snapshot {
	/** Writes back each song that differs from the snapshot; the paths of those it wrote. */
	restore(): Promise<string[]>;
}

export async function snapshotSongs(folder: vscode.Uri): Promise<Snapshot> {
	const files = await vscode.workspace.findFiles(new vscode.RelativePattern(folder, '{demo.strudel,examples/**/*.strudel,lib/**/*.strudel}'));
	const kept = await Promise.all(files.map(async (uri) => ({ uri, bytes: await vscode.workspace.fs.readFile(uri) })));
	return {
		async restore() {
			const written: string[] = [];
			for (const { uri, bytes } of kept) {
				const now = await vscode.workspace.fs.readFile(uri).then(
					(read) => read,
					// Deleted by a step: written back below.
					() => undefined,
				);
				if (now && Buffer.from(now).equals(Buffer.from(bytes))) continue;
				await vscode.workspace.fs.writeFile(uri, bytes);
				written.push(vscode.workspace.asRelativePath(uri));
			}
			return written;
		},
	};
}
