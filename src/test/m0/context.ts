// What every step of the integration test shares: the extension's API, the workspace, the result file, the checks, and
// the small helpers to wait, read a song, ask the runner for a picture or for real input.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as vscode from 'vscode';
import type { StrdltnApi } from '../../extension/extension';
import { must } from '../../shared/must';
import { Checks } from './checks';

export const EDITOR = 'strdltn.editor';
export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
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
	const folder = must(vscode.workspace.workspaceFolders?.[0], 'the workspace folder').uri;
	const shots = process.env.STRDLTN_TEST_SHOTS;
	const session = (mode: string, uri: vscode.Uri) => api.sessions().find((s) => s.mode === mode && s.uri === uri.toString());
	const until = async (test: () => boolean, ms: number) => {
		const end = Date.now() + ms;
		while (Date.now() < end) {
			if (test()) return true;
			await sleep(200);
		}
		return false;
	};
	const has = (mode: string, uri: vscode.Uri, text: string) => !!session(mode, uri)?.logs.some((line) => line.includes(text));
	const problems = (mode: string, uri: vscode.Uri) => session(mode, uri)?.logs.filter((line) => /\] (error|warn): /.test(line)) ?? [];
	const text = async (uri: vscode.Uri) => (await vscode.workspace.openTextDocument(uri)).getText();
	const textLf = async (uri: vscode.Uri) => lf(await text(uri));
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
		has,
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
			await sleep(300);
			writeFileSync(join(shots, `${name}.request`), '');
			await until(() => existsSync(join(shots, `${name}.png`)), 8000);
		},
		restore: async (uri: vscode.Uri, original: string) => {
			const document = await vscode.workspace.openTextDocument(uri);
			const edit = new vscode.WorkspaceEdit();
			edit.replace(uri, new vscode.Range(0, 0, document.lineCount, 0), original);
			await vscode.workspace.applyEdit(edit);
			await sleep(300);
		},
		input: inputFor(shots, until),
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
		/** The demo in front and playing again, as most steps leave it for the next. */
		backToDemo: async () => {
			await vscode.commands.executeCommand('vscode.openWith', vscode.Uri.joinPath(folder, 'demo.strudel'), EDITOR);
			await sleep(800);
			await vscode.commands.executeCommand('strdltn.play');
			await sleep(2000);
		},
	};
}

/**
 * Real clicks and keys, sent by the runner through the DevTools protocol (see "real input" in scripts/test-vscode.mjs).
 * Resolves to what the editor holds after.
 */
function inputFor(shots: string | undefined, until: (test: () => boolean, ms: number) => Promise<boolean>) {
	let inputCount = 0;
	return async (match: string, actions: unknown[]): Promise<InputResult> => {
		if (!shots) return { error: 'no runner' };
		const name = `input-${++inputCount}`;
		writeFileSync(join(shots, `${name}.input`), JSON.stringify({ match, actions }));
		const done = join(shots, `${name}.done`);
		if (!(await until(() => existsSync(done), 60000))) return { error: 'the runner did not answer' };
		await sleep(100);
		return JSON.parse(readFileSync(done, 'utf8')) as InputResult;
	};
}
