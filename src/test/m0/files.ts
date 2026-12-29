// Steps of the integration test: every template file plays, and Hydra when it is named.
import * as vscode from 'vscode';
import { type Ctx, EDITOR, sleep } from './context';
import { gesture, look } from './gesture';

/** Every snippet and example plays; the Devices view while OBERVAVE plays. */
export async function runFiles(t: Ctx): Promise<void> {
	const { api, steps, quick, save, session, until, has, lf, last, shot, restore, rackShow } = t;
	// 7b. Every snippet and example of the template plays. This is what catches a
	// function or a sound name that the pinned Strudel version does not have.
	const files = (await vscode.workspace.findFiles('{lib,examples}/**/*.strudel')).sort((a, b) => a.path.localeCompare(b.path));
	const fileProblems: Record<string, string[]> = {};
	let filesChecked = 0;
	for (const file of quick ? [] : files) {
		if (file.path.includes('hydra')) continue;
		filesChecked++;
		await vscode.commands.executeCommand('vscode.openWith', file, EDITOR);
		await until(() => has('editor', file, 'local samples'), 30000);
		await vscode.commands.executeCommand('strdltn.play');
		const played = await until(() => has('editor', file, 'report:'), 30000);
		// A measurement: an error of a song (a sound not found, a bad call) shows while its first cycles play.
		await sleep(3000);
		const logs = session('editor', file)?.logs ?? [];
		// Not problems: the capability probes (they report a refusal as text), and
		// upstream's message for a kick that ducks an orbit before anything played on it.
		const bad = logs.filter(
			(line) => /error|not found/i.test(line) && !/click inside|\] info: (midi|webgpu|audio outputs): |duck target orbit/.test(line),
		);
		if (!played) bad.unshift('did not play');
		else if (!last('editor', file, 'report:')?.includes('started=true')) bad.unshift('did not start');
		if (bad.length) fileProblems[vscode.workspace.asRelativePath(file)] = [...new Set(bad)].slice(0, 5);
		// The Devices view while OBERVAVE plays (phase 4 step 7): its copies, their parameters, the frames that
		// reached the view, and a picture. Then one panel maximized, and taken out into a tab and back.
		if (file.path.endsWith('07-vibefm1-obervave.strudel')) {
			await vscode.commands.executeCommand('strdltn.devices.focus');
			// A firmware screen gets frames only in the view's sight: the Rack of the part that plays it is shown.
			const firmwarePart = /^(\$\w+):[^$]*?vibefm1/m.exec(lf(await (await vscode.workspace.openTextDocument(file)).getText()))?.[1];
			if (firmwarePart) await rackShow(file, firmwarePart);
			const scrolled = await scrollToScreen(t);
			const framesAt = api.devices().frames;
			await until(() => api.devices().frames > framesAt + 30, 15000);
			const now = api.devices();
			steps.devices = {
				list: now.devices.map((d) => `${d.key} params=${d.params.length}`),
				frames: now.frames - framesAt,
				scrolled,
				panels: now.state?.panels,
			};
			await shot('devices');
			// The header follows a renamed chain: the panel is kept (same parameters), its name changes.
			const document = await vscode.workspace.openTextDocument(file);
			const original = document.getText();
			// The chain that plays the firmware: its label may be on a line above `.s("vibefm1:...")`.
			const label = /^\$(\w+):[^$]*?vibefm1/m.exec(lf(original))?.[1];
			if (label) {
				const renamed = original.replace(`$${label}:`, '$zzrenamed:');
				await restore(file, renamed);
				await vscode.commands.executeCommand('strdltn.play');
				const followed = await until(() => api.devices().state?.panels.some((panel) => panel.where.includes('zzrenamed')) === true, 10000);
				steps.devicesRename = { label, followed, panels: api.devices().state?.panels.map((panel) => panel.where) };
				await restore(file, original);
				await (await vscode.workspace.openTextDocument(file)).save();
			} else {
				steps.devicesRename = { error: 'no vibefm1 chain label found' };
			}
			save();
		}
		// MIDI through the extension host's worker (phase 5): the ports it found, and how late it sent.
		if (file.path.endsWith('09-midi-out.strudel')) steps.midi = await api.midi();
		await vscode.commands.executeCommand('strdltn.stop');
		await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
		save();
	}
	steps.filesChecked = filesChecked;
	steps.fileProblems = fileProblems;
	if (!quick) {
		const of = (name: string) => Object.entries(fileProblems).find(([path]) => path.endsWith(name))?.[1];
		t.expect('V1', 'examples/12-video.strudel plays without a problem', of('12-video.strudel'), undefined);
		t.expect('F2', 'without an FM-1, examples/13-fm1-shrub-midi.strudel plays and nothing stops it', of('13-fm1-shrub-midi.strudel'), undefined);
		t.expect('X31', 'examples/11-fm1-synths.strudel plays without a problem', of('11-fm1-synths.strudel'), undefined);
		t.expect('play', 'every template file plays', Object.keys(fileProblems), []);
		const devices = steps.devices as { list?: string[]; frames?: number } | undefined;
		t.expectTrue('X31', 'OBERVAVE of example 07 has parameters and its frames reach the Devices view', (devices?.list ?? []).some((d) => /obervave.*params=[1-9]/.test(d)) && (devices?.frames ?? 0) > 0);
		t.expect('X31', 'the panel follows a renamed part', (steps.devicesRename as { followed?: boolean } | undefined)?.followed, true);
	}
	save();
}

/** Hydra: loaded from unpkg.com at run time, needs WebGL. Runs only when named: `STRDLTN_TEST_ONLY=hydra`. */
export async function runHydra(t: Ctx): Promise<void> {
	const { steps, hydra, save, until, has, problems, last, shot, expect } = t;
	await vscode.commands.executeCommand('vscode.openWith', hydra, EDITOR);
	steps.hydraLoaded = await until(() => has('editor', hydra, 'local samples'), 30000);
	await vscode.commands.executeCommand('strdltn.play');
	steps.hydraPlayed = await until(() => has('editor', hydra, 'report:'), 40000);
	// A measurement: an error of Hydra (no WebGL, the script not loaded) shows while its first frames draw.
	await sleep(3000);
	steps.hydraReport = last('editor', hydra, 'report:');
	steps.hydraProblems = problems('editor', hydra);
	expect('HYDRA', 'the Hydra example plays', steps.hydraPlayed, true);
	await vscode.commands.executeCommand('workbench.action.closeSidebar');
	// For the picture only: the visuals take the side bar's room on their next frames.
	await sleep(600);
	await shot('hydra');
	await vscode.commands.executeCommand('strdltn.stop');
	save();
}

const RACK = '.panel.rack:has(.panel:not(.rack))';

/**
 * The firmware slot may sit past the right edge of its Rack in a short panel, where its screen gets no frames: the Rack
 * is scrolled right, as a hand would, until the screen is inside it. The wheel goes over a section title, which turns
 * no knob. Resolves to an error, or true.
 */
async function scrollToScreen(t: Ctx): Promise<string | true> {
	const inside = async () => {
		const body = (await look(t, `${RACK} .rack-body`)).read?.elements[0]?.rect;
		const screen = (await look(t, `${RACK} .screen canvas`)).read?.elements[0]?.rect;
		if (!body || !screen) return 'no firmware screen in a Rack';
		return screen.x >= body.x && screen.x + screen.w <= body.x + body.w;
	};
	for (let step = 0; step < 30; step++) {
		const now = await inside();
		if (now !== false) return now;
		const moved = await gesture(t, `${RACK} .rack-label`, [{ wheel: 0, dx: 120 }]);
		if (moved.error) return moved.error;
	}
	return 'the screen did not come inside the Rack';
}
