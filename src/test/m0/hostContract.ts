// The contract of the hosts (../contract/cases.ts) on VS Code's side of it, through the model the extension itself uses.
import * as vscode from 'vscode';
import { Place } from '../../host/model/place';
import { runContract } from '../contract/cases';
import type { Ctx } from './context';

export async function runHostContract(t: Ctx): Promise<void> {
	const at = vscode.Uri.joinPath(t.folder, 'contract');
	await vscode.workspace.fs.createDirectory(at);
	let count = 0;
	try {
		await runContract({ host: t.api.host, folder: Place.read(at.toString()), check: (label, actual, expected) => void t.expect(`HC${++count}`, label, actual, expected) });
	} finally {
		await vscode.workspace.fs.delete(at, { recursive: true });
	}
}
