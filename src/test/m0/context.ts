// What every step of the integration test shares: the extension's API, the workspace, the result file, the checks, and
// the small helpers to wait, read a song, ask the runner for a picture or for real input.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as vscode from 'vscode';
import type { StrdltnApi } from '../../extension/extension';
import { must } from '../../shared/must';
import { Checks } from './checks';
import { changes, changedFrom, renewed, sleep, steady, until } from './wait';

export { sleep } from './wait';
export const EDITOR = 'strdltn.editor';
/** Text with every line ending as `\n`, as the Strudel editor holds it. Offsets of a click are in it. */
export const lf = (value: string) => value.replace(/\r\n/g, '\n');
export const count = (haystack: string, needle: string) => haystack.split(needle).length - 1;

export type Steps = Record<string, unknown>;
export type InputResult = { log?: { click: number; head?: number; focused?: boolean; error?: string }[]; text?: string; head?: number; error?: string };

export type Ctx = ReturnType<typeof createContext>;

/** The helpers of a run. `result` is the object written to the result file; `steps` and `checks` live in it. */
export function createContext(api: StrdltnApi, result: Record<string, unknown>) {
	const out = process.env.STRDLTN_TEST_OUT;
	const steps = result.steps as Steps;
	const checks = new Checks();
	result.checks = checks.list;
	const shots = process.env.STRDLTN_TEST_SHOTS;
	// Without a folder in the window (--no-folder): a place for what a step writes, which the extension does not know of.
	const folder = vscode.workspace.workspaceFolders?.[0]?.uri ?? vscode.Uri.file(join(must(shots, 'the folder of the pictures'), 'no-folder'));
	const session = (mode: string, uri: vscode.Uri) => api.sessions().find((s) => s.mode === mode && s.uri === uri.toString());
	const has = (mode: string, uri: vscode.Uri, text: string) => !!session(mode, uri)?.logs.some((line) => line.includes(text));
	const problems = (mode: string, uri: vscode.Uri) => session(mode, uri)?.logs.filter((line) => /\] (error|warn): /.test(line)) ?? [];
	const text = async (uri: vscode.Uri) => (await vscode.workspace.openTextDocument(uri)).getText();
	const textLf = async (uri: vscode.Uri) => lf(await text(uri));
	const started = (uri: vscode.Uri) => !!session('editor', uri)?.started;
	return {
		api,
		result,
		steps,
		checks,
		folder,
		shots,
		demo: vscode.Uri.joinPath(folder, 'demo.strudel'),
		hydra: vscode.Uri.joinPath(folder, 'examples', '04-hydra-visuals.strudel'),
		quick: process.env.STRDLTN_TEST_QUICK === '1',
		save: () => out && writeFileSync(out, JSON.stringify(result, null, 2)),
		expect: checks.expect.bind(checks),
		expectTrue: checks.expectTrue.bind(checks),
		expectMatch: checks.expectMatch.bind(checks),
		session,
		until,
		changes,
		changedFrom,
		steady,
		renewed,
		has,
		started,
		problems,
		text,
		textLf,
		lf,
		count,
		last: (mode: string, uri: vscode.Uri, needle: string) =>
			session(mode, uri)
				?.logs.filter((line) => line.includes(needle))
				.at(-1),
		/** Asks the runner (scripts/test-vscode.mjs) for a picture of the whole window. */
		shot: async (name: string) => {
			if (!shots) return;
			// A toast of an earlier step (an install, a render) would sit over the Mixer in every picture after it.
			await vscode.commands.executeCommand('notifications.clearAll').then(undefined, () => undefined);
			// The toasts fade out; nothing reports when the fade is over.
			await sleep(300);
			writeFileSync(join(shots, `${name}.request`), '');
			await until(() => existsSync(join(shots, `${name}.png`)), 8000);
		},
		restore: async (uri: vscode.Uri, original: string) => {
			const document = await vscode.workspace.openTextDocument(uri);
			const edit = new vscode.WorkspaceEdit();
			edit.replace(uri, new vscode.Range(0, 0, document.lineCount, 0), original);
			await vscode.workspace.applyEdit(edit);
			// The editor's page gets the text a moment after the document has it, and reports nothing back.
			await sleep(300);
		},
		input: inputFor(shots),
		/** The Faders show every strip, as a selection of the whole song in front would: a step that reads them all. */
		allStrips: () => api.mixerSelect(0, Number.MAX_SAFE_INTEGER),
		tabs: (uri: vscode.Uri) =>
			vscode.window.tabGroups.all.flatMap((group) =>
				group.tabs
					.filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === uri.toString())
					.map((tab) => (tab.input instanceof vscode.TabInputCustom ? 'custom' : tab.input instanceof vscode.TabInputText ? 'text' : 'other')),
			),
		closeTabs: async (uri: vscode.Uri) => {
			const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === uri.toString());
			// A tab that closed by itself in the meantime makes close() reject; nothing is left to close then.
			await vscode.window.tabGroups.close(open, true).then(undefined, () => undefined);
		},
		exists: (uri: vscode.Uri) =>
			vscode.workspace.fs.stat(uri).then(
				() => true,
				() => false,
			),
		/** Whether the song of `uri` still plays without an error. */
		healthy: (uri: vscode.Uri) => {
			const s = session('editor', uri);
			return { started: s?.started, error: s?.error, problems: problems('editor', uri).slice(-5) };
		},
		/** The line of part `label` (`$lead`) of the song. */
		lineOf: async (uri: vscode.Uri, label: string) => (await textLf(uri)).split('\n').find((line) => line.startsWith(`${label}:`)),
		/** Writes a scratch song, opens it in the Strudel editor and, with `play`, plays it until it has started. */
		openSong: async (uri: vscode.Uri, song: string | undefined, play: boolean) => {
			if (song !== undefined) await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(song));
			await vscode.commands.executeCommand('vscode.openWith', uri, EDITOR);
			await until(() => has('editor', uri, 'local samples'), 30000);
			if (!play) return;
			await vscode.commands.executeCommand('strdltn.play');
			await until(() => !!session('editor', uri)?.started, 20000);
		},
		/** Makes part `label` (`$lead`) of the song the Rack's part, and waits until the Devices page has drawn its cards. */
		rackShow: async (uri: vscode.Uri, label: string) => {
			await api.rackSelect(uri.toString(), label);
			const name = label.replace(/^[_S]*\$/, '');
			return until(() => api.rackPage()?.part === name && (api.rackPage()?.cards.length ?? 0) > 0, 8000);
		},
		/**
		 * After a write that makes the song play again: a clean evaluation reports nothing, only an error does, so a
		 * check that the song plays without an error looks this long after the write.
		 */
		evaluation: () => sleep(500),
		/** The demo in front and playing again, as most steps leave it for the next. */
		backToDemo: async () => {
			const demo = vscode.Uri.joinPath(folder, 'demo.strudel');
			await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
			// The views follow the song in front: the next step reads the demo's model, not the last scratch song's.
			await until(() => has('editor', demo, 'local samples') && api.mixer().song?.endsWith('demo.strudel') === true, 15000);
			await vscode.commands.executeCommand('strdltn.play');
			await until(() => started(demo), 20000);
		},
	};
}

/**
 * Real clicks and keys, sent by the runner through the DevTools protocol (see "real input" in scripts/test-vscode.mjs).
 * Resolves to what the editor holds after.
 */
function inputFor(shots: string | undefined) {
	let inputCount = 0;
	return async (match: string, actions: unknown[]): Promise<InputResult> => {
		if (!shots) return { error: 'no runner' };
		const name = `input-${++inputCount}`;
		writeFileSync(join(shots, `${name}.input`), JSON.stringify({ match, actions }));
		const done = join(shots, `${name}.done`);
		if (!(await until(() => existsSync(done), 60000))) return { error: 'the runner did not answer' };
		return JSON.parse(readFileSync(done, 'utf8')) as InputResult;
	};
}
