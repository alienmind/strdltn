// Steps of the integration test: hot-swap, songs as files, Places and the firmware runtime.
import * as vscode from 'vscode';
import { batchBChecks, snippetRename } from './batchBChecks';
import { type Ctx, EDITOR, sleep } from './context';
import { gesture } from './gesture';
import { placeOf } from '../../host/vscode/places';

/** Hot-swap, songs as files, Places and the firmware runtime through the API, as the Browser and the Devices view send it. */
export async function runBatchB(t: Ctx): Promise<void> {
	const { api, steps, folder, save, session, until, has, problems, textLf, shot, restore, tabs } = t;
	// 2a3l. The same steps through the API, as the Browser's and the Devices view's pages send it.
	// Hot-swap: a lock on the kick of `s("bd*4").bank("RolandTR909")`, two steps down (the line each time), Escape (the
	// line back, and no Undo step left in Music Controls), again with Enter (kept, one Undo step). Songs as files: a new
	// track (the file and its starter), renamed (old name gone, new there, the editor on the new name), deleted. A Place
	// from `strdltn.browser.folders` under .strdltn/tmp (where the workspace search does not look). Firmware: `.vp()`
	// on OBERVAVE moves its parameter as the Devices view sees it, Insert slider writes the part, the store folder, and
	// `.midi("vibefm1:obervave")` reaches the copy. The cache clear runs at the end of the test (`firmwareCacheClear`),
	// so the later steps keep their downloads.
	{
		const results: Record<string, unknown> = {};
		steps.batchB = results;
		const swapFile = vscode.Uri.joinPath(folder, 'zz-hotswap-test.strudel');
		const vpFile = vscode.Uri.joinPath(folder, 'zz-vp-test.strudel');
		const placeDir = vscode.Uri.joinPath(folder, '.strdltn', 'tmp', 'zz-place');
		const closeTabs = async (uri: vscode.Uri) => {
			const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === uri.toString());
			await vscode.window.tabGroups.close(open, true).then(undefined, () => undefined);
		};
		const exists = (uri: vscode.Uri) => vscode.workspace.fs.stat(uri).then(
			() => true,
			() => false,
		);
		const made: vscode.Uri[] = [];
		try {
			await vscode.commands.executeCommand('strdltn.stop');
			// Hot-swap.
			const song = ['setcps(0.5)', '$kick: s("bd*4").bank("RolandTR909")', '$hats: s("hh*8").gain(.3)', ''].join('\n');
			await vscode.workspace.fs.writeFile(swapFile, new TextEncoder().encode(song));
			await vscode.commands.executeCommand('vscode.openWith', swapFile, EDITOR);
			await until(() => has('editor', swapFile, 'local samples'), 30000);
			await vscode.commands.executeCommand('strdltn.play');
			await until(() => !!session('editor', swapFile)?.started, 20000);
			const kick = song.indexOf('bd*4') + 1;
			results.lock = await api.hotSwap(placeOf(swapFile), kick);
			// For the picture only: the Browser draws the candidates on its next frames.
			await sleep(300);
			await shot('browser-hotswap');
			// Each step resolves after its edit, with the state after it.
			results.down1 = await api.hotSwapStep(1);
			results.down2 = await api.hotSwapStep(1);
			results.escape = await api.hotSwapEnd(false);
			results.lineAfterEscape = (await textLf(swapFile)).split('\n')[1];
			results.again = await api.hotSwap(placeOf(swapFile), kick);
			results.againDown = await api.hotSwapStep(1);
			results.enter = await api.hotSwapEnd(true);
			results.lineAfterEnter = (await textLf(swapFile)).split('\n')[1];
			await t.evaluation();
			results.swapHealthy = { started: session('editor', swapFile)?.started, error: session('editor', swapFile)?.error, problems: problems('editor', swapFile).slice(-5) };
			await vscode.commands.executeCommand('strdltn.stop');

			// Songs as files: a new track at the workspace root, renamed, then deleted.
			const track = await api.newTrack('.');
			const trackUri = track && vscode.Uri.parse(track.uri);
			if (trackUri) made.push(trackUri);
			results.newTrack = track && { path: track.path, id: track.id, text: track.text, exists: await exists(trackUri!), listed: api.files().includes(track.path ?? '') };
			// The new track opens in the Strudel editor; the rename is of an open song.
			if (trackUri) await until(() => has('editor', trackUri, 'local samples'), 15000);
			if (track?.id) {
				const renamed = await api.songRename(track.id, 'zz-renamed-track');
				const renamedUri = 'uri' in renamed ? vscode.Uri.parse(renamed.uri) : undefined;
				// The editor closes on the old name and opens on the new one.
				if (renamedUri) await until(() => !!session('editor', renamedUri) && tabs(renamedUri).length > 0, 8000);
				if (renamedUri) made.push(renamedUri);
				results.rename = {
					result: renamed,
					oldGone: !(await exists(trackUri!)),
					newExists: renamedUri ? await exists(renamedUri) : false,
					listed: 'path' in renamed ? api.files().includes(renamed.path ?? '') : false,
					editorOnNewName: renamedUri ? !!session('editor', renamedUri) : false,
					tabsOnNewName: renamedUri ? tabs(renamedUri) : [],
					sessions: api.sessions().filter((s) => /zz-renamed-track|New%20Track/.test(s.uri)).map((s) => s.uri.split('/').pop()),
				};
				// The Songs menu of that row, for the picture.
				if ('path' in renamed && renamed.path) {
					await api.browserShow({ query: '', chips: [], color: undefined, place: undefined, scope: undefined, builtin: undefined, category: 'songs', group: '.' });
					results.songsMenu = await api.browserStage({ controls: true, library: false, contents: true, reference: false }, `song:${renamed.path}`, true);
					await shot('browser-songs-menu');
					// Closed again: a menu left open in the Browser takes the clicks of later steps meant for another view's menu.
					await gesture(t, '.menu', [{ key: 'Escape' }], { read: { selector: '.menu', all: true }, until: (g) => (g.read?.count ?? 0) === 0, ms: 3000 });
					await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
					results.delete = { deleted: await api.songDelete(`song:${renamed.path}`), gone: renamedUri ? !(await exists(renamedUri)) : undefined, listed: api.files().includes(renamed.path) };
				}
			}

			// A Place: a folder the workspace search skips, through the setting (in the test profile's user settings, so the
			// music folder gets no .vscode/settings.json).
			await vscode.workspace.fs.createDirectory(placeDir);
			await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(placeDir, 'zz-place-song.strudel'), new TextEncoder().encode('$: s("bd sd")\n'));
			await vscode.workspace.getConfiguration('strdltn').update('browser.folders', ['.strdltn/tmp/zz-place'], vscode.ConfigurationTarget.Global);
			const placed = await until(() => api.files().includes('zz-place/zz-place-song.strudel'), 10000);
			results.place = { listed: placed, places: api.songPlaces(), groups: api.browserGroups('songs').filter((g) => g.startsWith('zz-place')) };
			results.placeShown = await api.browserShow({ query: '', chips: [], color: undefined, place: undefined, scope: undefined, builtin: undefined, category: 'songs', group: 'zz-place' });

			// Firmware: .vp() at 20, then at 90; the Devices view draws the copy, so its values come with the frames.
			const vpSong = (cutoff: number) =>
				[
					"firmware('https://raw.githubusercontent.com/Vibe-FM-SDK/vibe-fm-sdk/main/firmwares/obervave.wasm')",
					'setcpm(120/4)',
					`$pad: note("c3 e3 g3 c4").s("vibefm1:obervave").vp("a_cutoff", ${cutoff}).orbit(2)`,
					'$keys: note("<c5 g4>").midi("vibefm1:obervave").orbit(2)',
					'',
				].join('\n');
			await vscode.workspace.fs.writeFile(vpFile, new TextEncoder().encode(vpSong(20)));
			await vscode.commands.executeCommand('vscode.openWith', vpFile, EDITOR);
			await until(() => has('editor', vpFile, 'local samples'), 30000);
			await vscode.commands.executeCommand('strdltn.play');
			await until(() => !!session('editor', vpFile)?.started, 20000);
			await until(() => api.devices().devices.some((d) => d.id === 'obervave'), 30000);
			await vscode.commands.executeCommand('strdltn.devices.focus').then(undefined, () => undefined);
			// The values come with the frames of the copy the Devices view draws.
			const cutoff = () => api.firmwareParam('obervave', 'a_cutoff');
			await until(() => cutoff()?.value === 20, 10000);
			results.vpAt20 = cutoff();
			await restore(vpFile, vpSong(90));
			await vscode.commands.executeCommand('strdltn.play');
			// $keys sends one note a bar (2 s): the routed MIDI is counted after one has come.
			await until(() => cutoff()?.value === 90 && (cutoff()?.midiIn ?? 0) > 0, 10000);
			results.vpAt90 = api.firmwareParam('obervave', 'a_cutoff');
			results.midiRouted = api.firmwareParam('obervave', 'a_cutoff')?.midiIn;
			results.insertSlider = await api.firmwareInsertSlider('obervave', 'a_resonance', 40);
			results.vpLines = (await textLf(vpFile)).split('\n');
			await shot('devices-vp');
			// What OBERVAVE read at its start, and a write through the engine's own message (OBERVAVE writes only on
			// its SAVE flow, which no API reaches): the file lands in the store folder, and a delete takes it away.
			const storeFile = vscode.Uri.joinPath(folder, '.strdltn', 'firmware-store', 'obervave', 'zz-test');
			await api.editorMessage(placeOf(vpFile), { type: 'firmwareStore', firmware: 'obervave', name: 'zz-test', data: new Uint8Array([1, 2, 3]) });
			const written = await until(() => exists(storeFile), 3000);
			await api.editorMessage(placeOf(vpFile), { type: 'firmwareStore', firmware: 'obervave', name: 'zz-test', data: null });
			await until(async () => !(await exists(storeFile)), 3000);
			results.store = { ...api.firmwareStore(), written, deleted: !(await exists(storeFile)) };
			results.vpHealthy = { started: session('editor', vpFile)?.started, error: session('editor', vpFile)?.error, problems: problems('editor', vpFile).slice(-8) };
			batchBChecks(t, results);
			results.snippetRename = await snippetRename(t);
		} catch (error) {
			results.error = String(error);
		} finally {
			await api.hotSwapEnd(true).catch(() => undefined);
			await vscode.commands.executeCommand('strdltn.stop');
			await vscode.workspace.getConfiguration('strdltn').update('browser.folders', undefined, vscode.ConfigurationTarget.Global);
			for (const uri of [swapFile, vpFile, ...made]) {
				if (!(await exists(uri))) continue;
				await (await vscode.workspace.openTextDocument(uri)).save();
				await closeTabs(uri);
				await vscode.workspace.fs.delete(uri).then(undefined, () => undefined);
			}
			await vscode.workspace.fs.delete(placeDir, { recursive: true }).then(undefined, () => undefined);
			await t.backToDemo();
		}
		save();
	}
}
