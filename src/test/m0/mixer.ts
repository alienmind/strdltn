// Steps of the integration test: the Faders view (the Mixer) of demo.strudel, its moves, and its buttons on a scratch song.
import * as vscode from 'vscode';
import { must } from '../../shared/must';
import { type Ctx, sleep } from './context';

/** The model of demo.strudel, the panel made tall enough, and the sidechain cables. */
export async function runMixerModel(t: Ctx): Promise<void> {
	const { api, steps } = t;
	// 2a3. The Mixer: the model of demo.strudel, every strip folded, then bass unfolded.
	const mixer = api.mixer();
	const sliderName = (i?: number) => (i === undefined ? undefined : (mixer.model && must(mixer.model.sliders[i], `slider ${i}`).label));
	steps.mixerSong = mixer.song;
	steps.mixerModel = mixer.model && {
		chains: mixer.model.chains.map((c) => `${c.name} gain=${sliderName(c.gain)} controls=${c.controls.map(sliderName).join('+')} orbit=${c.orbit}`),
		ducks: mixer.model.ducks.map((d) => `${must(mixer.model!.chains[d.from], `chain ${d.from}`).name}->${d.to === undefined ? 'empty' : must(mixer.model!.chains[d.to], `chain ${d.to}`).name}@${d.orbit}`),
		global: mixer.model.global.length,
	};
	// The panel tall enough for the whole Mixer, cables included: the editor is made lower, a step at a time, until
	// the Mixer's strips stop scrolling. The panel's height is not the same from run to run (about 290 px in a full
	// run, 420 in a quick one, at 1920x1200), and VS Code has no command that sets it. Growing the focused panel
	// with workbench.action.increaseViewSize was tried and dropped: in a full run it grew the editor instead.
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
	// Every sidechain cable in its own color (the color of the strip it plugs into), and every strip whole in the panel.
	steps.mixerCables = (() => {
		const state = api.mixer().state;
		const colors = state?.cableColors ?? [];
		return { cables: state?.cables, colors, distinct: new Set(colors).size, fits: state?.fits };
	})();
}

/** The Mixer moved to a tab, a window and back. */
export async function runMixerPlaces(t: Ctx): Promise<void> {
	const { api, steps, save, until, shot, expect } = t;
	await shot('mixer');
	steps.mixerBass = await api.mixerShow(['bass']);
	// For the picture only: mixerShow resolves on the page's report, the cables are drawn on the frame after.
	await sleep(300);
	await shot('mixer-bass');
	// Spike W1: the Mixer moves to an editor tab, into a window of its own and back.
	// Each move should give a new page that unfolds bass again, from the host's memory.
	const mixerMove = async (where: 'tab' | 'float' | 'dock') => {
		const before = api.mixer().pages;
		const old = api.mixer().state;
		const place = await api.mixerPlace(where);
		const newPage = await until(() => api.mixer().pages > before, 8000);
		// A report of the new page (not the last one of the old page) that has unfolded bass from the host's memory.
		await until(() => {
			const state = api.mixer().state;
			return !!state && state !== old && state.strips.some((s) => s.name === 'bass' && s.unfolded);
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
		expect('G6', `moved to ${where}, bass is unfolded again from the host's memory`, move?.unfolded?.includes('bass'), true);
	}
	save();
}

/** M, S, G, BPM and cables on a scratch song. */
export async function runMixerButtons(t: Ctx): Promise<void> {
	const { api, steps, folder, save, until, renewed, textLf, shot } = t;
	// Each button writes the song (awaited); the Faders model is read again a moment after, and the next read needs it.
	const model = () => api.mixer().model;
	// 2a3b. M, S and G of the Mixer, on a scratch song, so demo.strudel stays as it is.
	{
		const uri = vscode.Uri.joinPath(folder, 'zz-mixer-test.strudel');
		const song = '// mixer test, written by the integration test and deleted after it\n$kick: s("bd*4").gain(slider(0.7, 0, 1))\n$riser: s("pulse").orbit(4)\n';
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
