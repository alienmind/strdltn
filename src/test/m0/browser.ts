// Steps of the integration test: the Browser, its filters, previews and inserts, and a new sample folder.
import * as vscode from 'vscode';
import { type Ctx, sleep } from './context';

/** For the pictures only: browserShow resolves on the page's report, the rows and their pictures fill in after. */
const forPicture = () => sleep(300);

interface Shown {
	results: number;
	rows: number;
	places: number;
}

/** The engine's sound list, the filters, a color, previews and inserts. */
export async function runBrowser(t: Ctx): Promise<void> {
	const { api, steps, folder, demo, save, session, until, has, problems, text, shot, restore } = t;
	// 2b. The Browser: the engine's own list, preview and insert.
	const demoText = await text(demo);
	steps.soundsArrived = await until(() => api.sounds().length > 50, 40000);
	steps.browserCounts = api.browserCounts();
	// The list is written to a file 2 seconds after it settles, for the next start.
	await until(async () => (await api.rememberedSounds()) > 50, 8000);
	steps.rememberedSounds = await api.rememberedSounds();
	const pick = (test: (s: { name: string; type: string; tag?: string; count: number }) => boolean) => api.sounds().find(test);
	const picks = {
		local: pick((s) => s.tag === 'local'),
		sample: pick((s) => s.name === 'bd'),
		drumMachine: pick((s) => s.tag === 'drum-machines'),
		synth: pick((s) => s.name === 'sawtooth'),
		soundfont: pick((s) => s.type === 'soundfont'),
	};
	steps.soundPicks = Object.fromEntries(Object.entries(picks).map(([key, s]) => [key, s && `${s.name} (${s.type}, ${s.count})`]));
	await vscode.commands.executeCommand('strdltn.browser.focus');
	await vscode.commands.executeCommand('workbench.action.closeAuxiliaryBar');
	await vscode.commands.executeCommand('notifications.clearAll');
	steps.drumBanks = api.browserGroups('drums').length;
	steps.previewSoundsOn = api.previewSounds();
	steps.snippetDetails = api.snippetDetails().slice(0, 3);
	// The songs: every folder with .strudel files, and nothing else.
	steps.files = api.files().length;
	steps.songFolders = api.browserGroups('songs');
	steps.filesByFolder = Object.fromEntries(
		[...new Set(api.files().map((path) => path.split('/').slice(0, -1).join('/') || '.'))].map((folder) => [
			folder,
			api.files().filter((path) => (path.split('/').slice(0, -1).join('/') || '.') === folder).length,
		]),
	);
	// What the Browser shows for a few filters, as the webview reports it, and the same
	// filters worked out in the host.
	const everything = { query: '', chips: [], color: undefined, place: undefined };
	const first = (await api.browserShow({ ...everything, category: 'all' })) as Shown;
	steps.browserAll = first;
	// A side bar is narrow: its first screen is the places, which hold everything, not the items.
	t.expect('BP1', 'the first screen of the Browser is its places', first.places > 5 && first.places === first.rows && first.results > 500, true);
	await forPicture();
	await shot('browser');
	const machines = (await api.browserShow({ ...everything, category: 'drums' })) as Shown;
	t.expect('BP2', 'Drums shows its machines first', machines.places > 20 && machines.places === machines.rows, true);
	// A place without places in it: its items alone.
	steps.browserSongs = await api.browserShow({ ...everything, category: 'songs', group: 'examples' });
	await forPicture();
	await shot('files-view');
	const tr909 = api.browserGroups('drums').find((bank) => /^rolandtr909$/i.test(bank));
	steps.browserDrums = await api.browserShow({ ...everything, category: 'drums', group: tr909 });
	await forPicture();
	await shot('sounds-view');
	const search = (await api.browserShow({ ...everything, category: 'all', query: '909 bd' })) as Shown;
	steps.browserSearch = search;
	t.expect('BP3', 'a search shows items', search.places === 0 && search.rows > 0, true);
	steps.browserSearchHost = api.browserFind({ category: 'all', query: '909 bd' }).slice(0, 5);
	steps.browserChips = await api.browserShow({ ...everything, category: 'drums', chips: ['Drums/Kick', 'Maker/Roland'] });
	// The tags live in the Filter popup; only the picked ones show as pills under the place.
	steps.browserFilterPopup = await api.browserFilterPopup(true);
	await shot('browser-filter');
	steps.browserFilterClosed = await api.browserFilterPopup(false);
	await shot('browser-filter-picked');
	await forPicture();
	await shot('browser-chips');
	steps.browserFunctions = await api.browserShow({ ...everything, category: 'functions', query: 'lpf' });
	await forPicture();
	await shot('reference');
	// One search over every view: lpf finds functions, snippets and songs together.
	steps.browserSearchAll = await api.browserShow({ ...everything, category: 'all', query: 'lpf' });
	await forPicture();
	await shot('browser-global');
	// A color, as the star of the player gives it: the project file keeps it. The file is
	// removed again when the test made it, so the template stays as it is in git.
	const indexFile = vscode.Uri.joinPath(folder, 'strdltn.index.json');
	const indexExisted = await vscode.workspace.fs.stat(indexFile).then(() => true, () => false);
	await api.browserMessage({ type: 'color', ids: ['sound:bd'], color: 1, on: true });
	steps.browserColorSaved = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(indexFile))).items?.['sound:bd'];
	steps.browserColorFilter = await api.browserShow({ ...everything, category: 'all', color: 1 });
	await forPicture();
	await shot('browser-color');
	await api.browserMessage({ type: 'color', ids: ['sound:bd'], color: 1, on: false });
	if (!indexExisted) await vscode.workspace.fs.delete(indexFile);
	await vscode.commands.executeCommand('workbench.action.closeSidebar');
	// For the picture only: the editor takes the side bar's room on its next frames.
	await sleep(400);
	await shot('editor');
	await vscode.commands.executeCommand('strdltn.browser.focus');
	const previews: Record<string, boolean> = {};
	for (const [key, sound] of Object.entries(picks)) {
		if (!sound) continue;
		await vscode.commands.executeCommand('strdltn.previewSound', { kind: 'sound', sound });
		previews[key] = await until(() => has('editor', demo, `preview: ${sound.name}:0`), 15000);
		// One preview after the other: a preview on top of the last one cuts it.
		await sleep(300);
	}
	steps.previews = previews;
	// A click on the name of a sound: heard, with preview on, and nothing is typed.
	const previewCount = (mode: string) => session(mode, demo)?.logs.filter((line) => line.includes('preview: bd:0')).length ?? 0;
	if (picks.sample) {
		const heardBefore = previewCount('editor');
		const playedBefore = api.browserPreviews().length;
		// What the Browser sends when a row is clicked with preview on. No song plays here,
		// so Results plays the sample itself, without the engine.
		await api.browserMessage({ type: 'play', id: `sound:${picks.sample.name}` });
		steps.clickSoundInStrudelEditor = {
			playedByBrowser: await until(() => api.browserPreviews().length > playedBefore, 8000),
			byBrowser: api.browserPreviews().slice(playedBefore),
			byEngine: previewCount('editor') > heardBefore,
			typedNothing: (await text(demo)) === demoText,
		};
		// A plain wave is made in the page too.
		const wavesBefore = api.browserPreviews().length;
		await api.browserMessage({ type: 'play', id: 'sound:sawtooth' });
		steps.previewWaveByBrowser = (await until(() => api.browserPreviews().length > wavesBefore, 5000)) && api.browserPreviews().slice(wavesBefore);
	}
	if (picks.soundfont) {
		await vscode.commands.executeCommand('strdltn.insertSound', { kind: 'sound', sound: picks.soundfont });
		steps.insertSoundInStrudelEditor = await until(async () => (await text(demo)).includes(picks.soundfont!.name), 3000);
		await restore(demo, demoText);
		// The same through the insert button of a row in the Browser, and the .bank() button of a heading.
		await api.browserMessage({ type: 'insert', id: `sound:${picks.soundfont.name}` });
		await until(async () => (await text(demo)).includes(`note("c3").s("${picks.soundfont!.name}")`), 3000);
		steps.browserInsertSoundAtCursor = (await text(demo)).includes(picks.soundfont.name);
		// A soundfont needs a note: insert types the code that plays it.
		steps.browserInsertSoundAsCode = (await text(demo)).includes(`note("c3").s("${picks.soundfont.name}")`);
		await restore(demo, demoText);
		await api.browserMessage({ type: 'insertText', text: '.bank("RolandTR909")' });
		await until(async () => (await text(demo)).length === demoText.length + '.bank("RolandTR909")'.length, 3000);
		steps.browserInsertBankAtCursor = (await text(demo)).length === demoText.length + '.bank("RolandTR909")'.length;
		await restore(demo, demoText);
	}
	steps.soundProblems = problems('editor', demo);
	save();

	// 2c. A new folder of samples shows up without a reload.
	const zap = vscode.Uri.joinPath(folder, 'samples', 'zap-test');
	try {
		await vscode.workspace.fs.copy(vscode.Uri.joinPath(folder, 'samples', 'blip'), zap, { overwrite: true });
		steps.newSampleFolderSeen = await until(() => api.sounds().some((s) => s.name === 'zap-test'), 20000);
	} finally {
		await vscode.workspace.fs.delete(zap, { recursive: true }).then(undefined, () => undefined);
	}
	save();
}
