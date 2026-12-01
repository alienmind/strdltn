// Steps of the integration test: remote sample packs and their cache.
import * as vscode from 'vscode';
import { type Ctx, EDITOR, sleep } from './context';

/** A GitHub pack and an https pack listed, cached and served from the cache. */
export async function runPacks(t: Ctx): Promise<void> {
	const { api, steps, folder, save, until, has, problems, last } = t;
	// VSTRUDEL_TEST_QUICK=1 leaves out the two long parts, the pack download and the
	// play of every template file. For a change that does not touch them.
	const quick = process.env.VSTRUDEL_TEST_QUICK === '1';
	steps.quick = quick;

	// 7a. A song that loads a pack from GitHub: its sounds are listed before it has
	// played, and the pack is copied into the cache of the workspace.
	// A song of our own that loads someone's pack (the examples by other people were removed).
	const coastline = vscode.Uri.joinPath(folder, 'zz-pack-crate.strudel');
	if (!quick) {
	await vscode.workspace.fs.writeFile(coastline, new TextEncoder().encode(`samples('github:eddyflux/crate')
$: s("bd*4").bank("crate")
`));
	await vscode.commands.executeCommand('vscode.openWith', coastline, EDITOR);
	steps.packListedBeforePlay = await until(() => api.sounds().some((s) => s.tag === 'github:eddyflux/crate'), 40000);
	steps.packItems = api.browserFind({ place: 'packs' }).length;
	steps.packBanks = api.browserGroups('drums').filter((bank) => bank.startsWith('crate'));
	steps.packCached = await until(() => api.packs().some((pack) => pack.source === 'github:eddyflux/crate' && pack.complete), 180000);
	steps.packs = api.packs();
	steps.packServedFromCache = await until(() => has('editor', coastline, 'github:eddyflux/crate (cached): registered'), 20000);
	await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
	await vscode.workspace.fs.delete(coastline).then(undefined, () => undefined);

	// 7a2. A pack by its https address, and a map written in the song with a remote
	// base. The first play of the map is from the network, the next from the cache.
	// On a later run both are in the cache from the start.
	const packSong = vscode.Uri.joinPath(folder, 'zz-pack-test.strudel');
	const address = 'https://raw.githubusercontent.com/tidalcycles/uzu-drumkit/main/strudel.json';
	const base = 'github:tidalcycles/dirt-samples';
	const song = `samples('${address}')\nsamples({ zzbd: 'bd/BT0A0A7.wav' }, '${base}')\n$: s("zzbd*2")\n`;
	try {
		await vscode.workspace.fs.writeFile(packSong, new TextEncoder().encode(song));
		await vscode.commands.executeCommand('vscode.openWith', packSong, EDITOR);
		steps.httpsPackListed = await until(() => api.sounds().some((s) => s.tag === address), 40000);
		steps.httpsPackCached = await until(() => api.packs().some((pack) => pack.source === address && pack.complete), 120000);
		steps.httpsPackServedFromCache = await until(() => has('editor', packSong, `${address} (cached): registered`), 20000);
		await vscode.commands.executeCommand('strdltn.play');
		await until(() => has('editor', packSong, 'report:'), 30000);
		steps.baseFirstPlay = last('editor', packSong, `samples from ${base}`);
		steps.baseFilesCached = await until(() => api.packs().some((pack) => pack.source === base && pack.complete), 60000);
		await vscode.commands.executeCommand('strdltn.play');
		steps.baseServedFromCache = await until(() => has('editor', packSong, `samples from ${base}: cache`), 10000);
		await sleep(2000);
		steps.packSongProblems = problems('editor', packSong);
		await vscode.commands.executeCommand('strdltn.stop');
		await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
	} finally {
		await vscode.workspace.fs.delete(packSong).then(undefined, () => undefined);
	}
	steps.packs = api.packs();
	}
	steps.packCache = await api.packCache();
	save();
}
