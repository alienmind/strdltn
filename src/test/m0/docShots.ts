// Steps of the integration test: the pictures of the README and the manual, and the firmware cache cleared last.
import * as vscode from 'vscode';
import { type Ctx, EDITOR, sleep } from './context';

/** The window while the demo plays, the manual pictures, then the cache clear. */
export async function runDocShots(t: Ctx): Promise<void> {
	const { api, steps, demo, save, until, has, shot } = t;
	// 9. Pictures for README.md and doc/ABOUT.md: the window as a user sees it while a
	// song plays. The Strudel editor on the kick and its sliders and scopes, the Library
	// on Drums with the TR-909 open in Results, the Mixer with bass unfolded.
	// The pictures in doc/ are cut out of it, see "Screenshots" in doc/ARCHITECTURE.md.
	await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
	await until(() => has('editor', demo, 'local samples'), 30000);
	await vscode.commands.executeCommand('strdltn.play');
	await until(() => has('editor', demo, 'report:'), 30000);
	const tr909doc = api.browserGroups('drums').find((bank) => /^rolandtr909$/i.test(bank));
	await api.browserShow({ query: '', chips: [], color: undefined, place: undefined, scope: undefined, builtin: undefined, category: 'drums', group: tr909doc });
	await api.mixerShow(['bass']);
	const kick = api.mixer().model?.chains.findIndex((chain) => chain.name === 'kick') ?? -1;
	if (kick >= 0) api.mixerReveal(kick);
	// The cursor on $hhr scrolls the chains from $kick to $hh into view, with their scopes and sliders, for the
	// pictures of the editor (doc/USERMANUAL.md, editor.png).
	await api.revealText('$hhr:');
	// The Faders follow that cursor to $hhr; once it rested, the picture shows every strip again, bass unfolded.
	await until(() => api.mixer().sight.length === 1, 2000);
	t.allStrips();
	await api.mixerShow(['bass']);
	const framesBefore = api.mixer().scopeFrames;
	await until(() => api.mixer().scopeFrames - framesBefore > 20, 5000);
	// The scopes of the song reach the Mixer while it plays, about 20 frames a second.
	steps.mixerScopes = { frames: api.mixer().scopeFrames - framesBefore, scopes: api.mixer().lastScopes };
	await shot('doc-overview');
	// 9b. Pictures for doc/USERMANUAL.md, each in the state its SCREENSHOT SPEC asks for, while the demo plays. The
	// side bar is cut out of these by hand.
	const manualShots: Record<string, unknown> = {};
	steps.manualShots = manualShots;
	try {
		const open = { controls: true, library: true, contents: true, reference: false };
		const firstDrum = api.browserFind({ category: 'drums', group: tr909doc })[0];
		await api.browserShow({ query: '', chips: [], color: undefined, place: undefined, scope: undefined, builtin: undefined, category: 'drums', group: tr909doc });
		manualShots.browser = await api.browserStage(open, firstDrum);
		// For the pictures only: browserStage resolves on the page's report, the rows fill in after.
		await sleep(300);
		await shot('manual-browser');
		await api.browserShow({ query: 'lpf', chips: [], color: undefined, place: undefined, scope: undefined, builtin: undefined, category: 'functions' });
		manualShots.reference = await api.browserStage({ controls: true, library: false, contents: true, reference: true }, 'fn:lpf');
		await sleep(300);
		await shot('manual-reference');
		await api.browserShow({ query: '', chips: [], color: undefined, place: undefined, scope: undefined, builtin: undefined, category: 'fm1' });
		await until(() => api.firmware().hub > 0, 30000);
		const shrub = api.browserFind({ category: 'fm1' }).find((id) => /shrub/i.test(id));
		manualShots.fm1 = await api.browserStage({ controls: true, library: false, contents: true, reference: false }, shrub);
		manualShots.shrub = shrub;
		// For the picture only: the firmware's picture loads after its row is drawn.
		await sleep(800);
		await shot('manual-fm1');
		await api.browserShow({ query: '', chips: [], color: undefined, place: undefined, scope: undefined, builtin: undefined, category: 'drums', group: tr909doc });
	} catch (error) {
		manualShots.error = String(error);
	}
	save();
	await vscode.commands.executeCommand('strdltn.stop');
	// The global firmware cache cleared, as `strdltn.clearFirmwareCache` does after its confirmation. Last, so no step
	// after it has to download its firmwares and pictures again (the profile of a test run is new each time).
	steps.firmwareCacheClear = await api.firmwareCacheClear().catch((error) => String(error));
	const cleared = steps.firmwareCacheClear as { before: { files: number }; after: { files: number }; kept: string[] } | string;
	// A file in use (a running fm1-live) is kept and listed in `kept`.
	t.expect('B16', 'Clear firmware cache leaves only the files it lists as kept', typeof cleared === 'string' ? cleared : cleared.after.files <= cleared.kept.length, true);
}
