// Steps of the integration test: the Faders view (the Mixer) of demo.strudel, its moves, and its buttons on a scratch song.
import * as vscode from 'vscode';
import { must } from '../../shared/must';
import { type Ctx, sleep } from './context';

/** The model of demo.strudel, the panel made tall enough, and the sidechain cables. */
export async function runMixerModel(t: Ctx): Promise<void> {
	const { api, steps } = t;
	// 2a3. The Mixer: the model of demo.strudel, every strip folded, then growl unfolded.
	const mixer = api.mixer();
	const sliderName = (i?: number) => (i === undefined ? undefined : (mixer.model && must(mixer.model.sliders[i], `slider ${i}`).label));
	steps.mixerSong = mixer.song;
	steps.mixerModel = mixer.model && {
		chains: mixer.model.chains.map((c) => `${c.name} gain=${sliderName(c.gain)} controls=${c.controls.map(sliderName).join('+')} orbit=${c.orbit}`),
		ducks: mixer.model.ducks.map((d) => `${must(mixer.model!.chains[d.from], `chain ${d.from}`).name}->${d.to === undefined ? 'empty' : must(mixer.model!.chains[d.to], `chain ${d.to}`).name}@${d.orbit}`),
		global: mixer.model.global.length,
	};
	// The panel tall enough for the whole Mixer: the editor is made lower, a step at a time, until
	// the Mixer's strips stop scrolling. The panel's height is not the same from run to run (about 290 px in a full
	// run, 420 in a quick one, at 1920x1200), and VS Code has no command that sets it. Growing the focused panel
	// with workbench.action.increaseViewSize was tried and dropped: in a full run it grew the editor instead.
	t.allStrips();
	{
		let state = await api.mixerShow([]);
		let shrinks = 0;
		for (; shrinks < 10 && state?.scrolls; shrinks++) {
			await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
			await vscode.commands.executeCommand('workbench.action.decreaseViewHeight');
			// The panel takes the new height on its next frames; the page reports its size only when asked.
			await sleep(300);
			state = await api.mixerShow([]);
		}
		steps.panelFits = { shrinks, scrolls: state?.scrolls, fits: state?.fits };
	}
	steps.mixerFolded = await api.mixerShow([]);
	await runMixerBack(t);
}

/** FADERS-BACK: the strips turned around show a jack each and the cables, no fader, in the same height; and back. */
async function runMixerBack(t: Ctx): Promise<void> {
	const { api, steps, until, expect, shot } = t;
	const now = () => api.mixer().state;
	const faders = () => now()?.strips.reduce((sum, strip) => sum + strip.faders, 0) ?? -1;
	const front = { strips: now()?.strips.length ?? -1, faders: faders() };
	expect('FADERS-BACK', 'the front has faders and makes no jack or cable', front.faders > 0 && now()?.jacks === 0 && now()?.cables === 0, true);
	await vscode.commands.executeCommand('strdltn.faders.turn');
	try {
		await until(() => now()?.jacks === front.strips && (now()?.cables ?? 0) > 0, 5000);
		// Every sidechain cable in its own color, the color of the strip it plugs into.
		const colors = now()?.cableColors ?? [];
		steps.mixerCables = { cables: now()?.cables, colors, distinct: new Set(colors).size, fits: now()?.fits };
		expect('FADERS-BACK', 'behind, a jack per part and no fader', JSON.stringify([now()?.jacks, faders()]), JSON.stringify([front.strips, 0]));
		expect('FADERS-BACK', 'a cable per duck of the song', now()?.cables, api.mixer().model?.ducks.filter((duck) => duck.to !== undefined).length);
		expect('FADERS-BACK', 'the back needs no more height than the front', now()?.scrolls, false);
		// For the picture only: the second half of the turn, which the page does not report.
		await sleep(400);
		await shot('mixer-back');
	} finally {
		await vscode.commands.executeCommand('strdltn.faders.turn');
	}
	await until(() => now()?.jacks === 0 && faders() === front.faders, 5000);
	expect('FADERS-BACK', 'turned again, the faders are there', JSON.stringify([now()?.jacks, now()?.cables, faders()]), JSON.stringify([0, 0, front.faders]));
}

/** The Mixer moved to a tab, a window and back. */
export async function runMixerPlaces(t: Ctx): Promise<void> {
	const { api, steps, save, until, shot, expect } = t;
	t.allStrips();
	await shot('mixer');
	const shown = await api.mixerShow(['bass', 'growl']);
	steps.mixerUnfolded = shown;
	expect('G6', 'growl has a second slider and unfolds', shown?.strips.find((s) => s.name === 'growl')?.unfolded, true);
	expect('G6', 'bass has only its gain and stays folded', shown?.strips.find((s) => s.name === 'bass')?.unfolded, false);
	// For the picture only: mixerShow resolves on the page's report, the meters are drawn on the frame after.
	await sleep(300);
	await shot('mixer-unfolded');
	await hiddenExtras(t);
	// The Mixer moves to an editor tab, into a window of its own and back.
	// Each move should give a new page that unfolds growl again, from the host's memory.
	const mixerMove = async (where: 'tab' | 'float' | 'dock') => {
		const before = api.mixer().pages;
		const old = api.mixer().state;
		const place = await api.mixerPlace(where);
		const newPage = await until(() => api.mixer().pages > before, 8000);
		// A report of the new page (not the last one of the old page) that has unfolded growl from the host's memory.
		await until(() => {
			const state = api.mixer().state;
			return !!state && state !== old && state.strips.some((s) => s.name === 'growl' && s.unfolded);
		}, 5000);
		const state = api.mixer().state;
		return { ...place, newPage, strips: state?.strips.length, unfolded: state?.strips.filter((s) => s.unfolded).map((s) => s.name) };
	};
	steps.mixerTab = await mixerMove('tab');
	await shot('mixer-tab');
	steps.mixerFloat = await mixerMove('float');
	steps.mixerDock = await mixerMove('dock');
	await shot('mixer-docked');
	for (const [where, move] of Object.entries({ tab: steps.mixerTab, float: steps.mixerFloat, dock: steps.mixerDock }) as [string, { newPage?: boolean; unfolded?: string[] }][]) {
		expect('G6', `the Faders view moved to ${where} gets a new page`, move?.newPage, true);
		expect('G6', `moved to ${where}, growl is unfolded again from the host's memory`, move?.unfolded?.includes('growl'), true);
	}
	save();
}

/** FADERS-EXTRAS: the scopes hidden from the title bar are not made at all, and come back. */
async function hiddenExtras(t: Ctx): Promise<void> {
	const { api, until, expect, shot } = t;
	const made = () => api.mixer().state?.scopes ?? -1;
	const before = made();
	try {
		await vscode.commands.executeCommand('strdltn.faders.hideScopes');
		await until(() => made() === 0, 5000);
		expect('FADERS-EXTRAS', 'hidden, no scope is made', made(), 0);
		await shot('mixer-plain');
	} finally {
		await vscode.commands.executeCommand('strdltn.faders.showScopes');
	}
	await until(() => made() === before, 5000);
	expect('FADERS-EXTRAS', 'shown again, as many as before', made(), before);
}

/** M, S, G, BPM and cables on a scratch song. */
export async function runMixerButtons(t: Ctx): Promise<void> {
	const { api, steps, folder, save, until, renewed, textLf, shot } = t;
	// Each button writes the song (awaited); the Faders model is read again a moment after, and the next read needs it.
	const model = () => api.mixer().model;
	// 2a3b. M, S and G of the Mixer, on a scratch song, so demo.strudel stays as it is.
	{
		const uri = vscode.Uri.joinPath(folder, 'zz-mixer-test.strudel');
		const song = '// mixer test, written by the integration test and deleted after it\n$kick: s("bd*4").gain(slider(0.7, 0, 1)).lpf(slider(900, 100, 5000))\n$riser: s("pulse").orbit(4)\n';
		await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(song));
		const results: Record<string, unknown> = {};
		try {
			await vscode.commands.executeCommand('vscode.openWith', uri, 'default');
			await until(() => api.mixer().song?.endsWith('zz-mixer-test.strudel') === true && api.mixer().model?.chains.length === 2, 5000);
			const click = async (name: string, chain: number, button: 'mute' | 'solo' | 'gain' | 'scope') => {
				await renewed(model, () => api.mixerToggle(chain, button));
				results[name] = (await textLf(uri)).split('\n').slice(1, 3);
			};
			await click('muteKick', 0, 'mute');
			await click('soloKick', 0, 'solo');
			await click('unmuteKick', 0, 'mute');
			await click('gainOnRiser', 1, 'gain');
			await click('gainOffRiser', 1, 'gain');
			await click('unsoloKick', 0, 'solo');
			await click('scopeOnRiser', 1, 'scope');
			await click('scopeOffRiser', 1, 'scope');
			results.model = api.mixer().model?.chains.map((c) => `${c.label} muted=${c.muted} solo=${c.solo} gain=${c.gain !== undefined}`);
			// The BPM box: typed, then a double click back to Strudel's default.
			await renewed(model, () => api.mixerTempo(128));
			results.tempo128 = { line: (await textLf(uri)).split('\n')[1], bpm: api.mixer().model?.tempo?.bpm };
			await renewed(model, () => api.mixerTempo(undefined));
			// Cables, as a drop sends them: kick onto riser (orbit 4, its own), then pulled off.
			const cable = async (name: string, drop: { to: number; move?: number } | { orbit: number }) => {
				await renewed(model, () => api.mixerCable(0, drop));
				results[name] = { lines: (await textLf(uri)).split('\n').slice(1, 3), ducks: api.mixer().model?.ducks.map((d) => `${d.from}>${d.to}@${d.orbit}`) };
			};
			await cable('duckRiser', { to: 1 });
			await cable('pullOff', { orbit: 4 });
			results.tempoDefault = { lines: (await textLf(uri)).split('\n').length, tempo: api.mixer().model?.tempo ?? 'none' };
			results.sight = await sightChecks(t);
			await api.mixerShow([]);
			await shot('mixer-buttons');
		} finally {
			await (await vscode.workspace.openTextDocument(uri)).save();
			const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === uri.toString());
			await vscode.window.tabGroups.close(open, true);
			await vscode.workspace.fs.delete(uri);
		}
		steps.mixerButtons = results;
		save();
	}
}

/**
 * FADERS-SIGHT on the scratch song (a comment, $kick, $riser): the strips follow the editor's cursor and selection, the
 * Master always shown; Expand all and Collapse all act on the strips shown, a hidden strip keeps its fold.
 */
async function sightChecks(t: Ctx): Promise<Record<string, unknown>> {
	const { api, until, expect, shot } = t;
	const strips = () => (api.mixer().state?.strips ?? []).map((s) => `${s.name}${s.unfolded ? '+' : ''}`).join(' ');
	const shows = async (expected: string) => (await until(() => strips() === expected, 3000), strips());
	const kickAt = () => api.mixer().model?.chains[0]?.from ?? 0;
	await vscode.commands.executeCommand('strdltn.mixer.focus');
	const out: Record<string, unknown> = {};
	t.allStrips();
	await shows('kick riser');
	api.mixerSelect(0, 0);
	out.comment = await shows('kick riser');
	await shot('faders-sight-comment');
	// The real path: the cursor of the native editor that shows the song, reported once it rests.
	const document = vscode.window.visibleTextEditors.find((e) => e.document.uri.toString().endsWith('zz-mixer-test.strudel'))?.document;
	const at = document ? document.positionAt(document.getText().indexOf('pulse')) : undefined;
	out.cursorPlaced = !!document && !!at && !!(await vscode.window.showTextDocument(document, { selection: new vscode.Range(at, at) }));
	out.riser = await shows('riser');
	await shot('faders-sight-riser');
	t.allStrips();
	out.all = await shows('kick riser');
	api.mixerSelect(kickAt(), kickAt());
	await shows('kick');
	await vscode.commands.executeCommand('strdltn.mixer.expandAll');
	out.expanded = await shows('kick+');
	t.allStrips();
	out.allAfterExpand = await shows('kick+ riser');
	await vscode.commands.executeCommand('strdltn.mixer.collapseAll');
	out.collapsed = await shows('kick riser');
	// A knob on the kick's gain (`.knob(20)`, as map mode writes it): the kick's strip stays with the cursor on riser.
	if (document) {
		const edit = new vscode.WorkspaceEdit();
		const end = document.positionAt(document.getText().indexOf('slider(0.7, 0, 1)') + 'slider(0.7, 0, 1)'.length);
		edit.insert(document.uri, end, '.knob(20)');
		await vscode.workspace.applyEdit(edit);
		await until(() => api.mixer().model?.sliders.some((s) => s.knob === 20) === true, 3000);
		api.mixerSelect(document.getText().indexOf('pulse'), document.getText().indexOf('pulse'));
		out.mapped = await shows('kick riser');
	}
	expect('FADERS-SIGHT', 'a strip on a MIDI knob stays shown with the cursor in another part', out.mapped, 'kick riser');
	expect('FADERS-SIGHT', 'a cursor on a line that is not a part keeps the strips', out.comment, 'kick riser');
	expect('FADERS-SIGHT', 'the cursor in a part shows its strip', out.riser, 'riser');
	expect('FADERS-SIGHT', 'the whole song selected shows every strip', out.all, 'kick riser');
	expect('FADERS-SIGHT', 'Expand all unfolds the strips shown', out.expanded, 'kick+');
	expect('FADERS-SIGHT', 'a strip hidden during Expand all keeps its fold', out.allAfterExpand, 'kick+ riser');
	expect('FADERS-SIGHT', 'Collapse all folds the strips shown', out.collapsed, 'kick riser');
	return out;
}
