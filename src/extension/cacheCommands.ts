// The commands that show and empty the caches: the sample packs of the workspace (.strdltn/cache) and the global
// firmware cache.
import * as vscode from 'vscode';
import { formatBytes, type CacheUsage } from './packs';
import type { Parts } from './parts';

type Usage = { files: number; bytes: number };

export const workspaceUris = (): vscode.Uri[] => (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri);

const describe = (usage: CacheUsage) => `${formatBytes(usage.bytes)} in ${usage.files} files${usage.packs.length ? ` (${usage.packs.join(', ')})` : ''}`;

export function registerCacheCommands(p: Parts): vscode.Disposable[] {
	return [
		vscode.commands.registerCommand('strdltn.clearFirmwareCache', () => clearFirmwareCache(p, true)),
		vscode.commands.registerCommand('strdltn.showPackCache', () => showPackCache(p)),
		vscode.commands.registerCommand('strdltn.clearPackCache', () => clearPackCache(p)),
	];
}

async function showPackCache(p: Parts): Promise<void> {
	const usage = await p.packs.usage(workspaceUris());
	if (!usage.files) return void vscode.window.showInformationMessage('The sample pack cache is empty.');
	const answer = await vscode.window.showInformationMessage(`Sample pack cache (.strdltn/cache): ${describe(usage)}.`, 'Clear cache');
	if (answer) await clearPackCache(p);
}

async function clearPackCache(p: Parts): Promise<void> {
	if (p.packs.busy) return void vscode.window.showWarningMessage('A sample pack is being downloaded. Clear the cache when it is done.');
	const usage = await p.packs.usage(workspaceUris());
	if (!usage.files) return void vscode.window.showInformationMessage('The sample pack cache is empty.');
	const answer = await vscode.window.showWarningMessage(
		'Delete the sample pack cache?',
		{
			modal: true,
			detail: `${describe(usage)}, in .strdltn/cache. A song that loads a pack downloads it again the next time it is opened or edited. To stop that, turn off the setting strdltn.remoteSamples.cache.`,
		},
		'Delete',
	);
	if (answer !== 'Delete') return;
	await p.packs.clear(workspaceUris());
	void vscode.window.showInformationMessage(`Sample pack cache deleted: ${formatBytes(usage.bytes)}.`);
}

/**
 * Empties the global firmware cache (the hub downloads, the pictures, the fm1-live runner, the flash files) after a
 * confirmation. Firmwares installed in a project and the copies of `.strdltn/cache/firmware/` stay. fm1-live stops
 * first, so its runner can be deleted on Windows.
 */
export async function clearFirmwareCache(p: Parts, ask: boolean): Promise<{ before: Usage; after: Usage; kept: string[] }> {
	const before = await p.market.previews.usage();
	if (!before.files) {
		if (ask) void vscode.window.showInformationMessage('The firmware cache is empty.');
		return { before, after: before, kept: [] };
	}
	if (ask) {
		const answer = await vscode.window.showWarningMessage(
			'Delete the firmware cache?',
			{
				modal: true,
				detail: `${formatBytes(before.bytes)} in ${before.files} files: firmwares downloaded from the repositories, their pictures, the fm1-live runner and the flash files, in the extension's global storage. Firmwares installed in a project (firmware/) and the copies in .strdltn/cache/firmware/ stay. What is deleted is downloaded again when it is needed.`,
			},
			'Delete',
		);
		if (answer !== 'Delete') return { before, after: before, kept: [] };
	}
	p.nativeFm1.stopAll();
	const { kept } = await p.market.clearCache();
	const after = await p.market.previews.usage();
	p.output.appendLine(`firmware cache: ${formatBytes(before.bytes)} deleted${kept.length ? `, kept ${kept.join(', ')}` : ''}`);
	if (ask) void vscode.window.showInformationMessage(`Firmware cache deleted: ${formatBytes(before.bytes - after.bytes)}.${kept.length ? ` Not deleted: ${kept.join(', ')}.` : ''}`);
	return { before, after, kept };
}
