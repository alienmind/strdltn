// Step of the integration test: inline scopes in the Strudel editor (GitHub issue 19). A song with one `._scope()`
// plays and stops, a second part with its own `._scope()` is typed below it, and the song plays again. Both parts must
// stay readable in the editor and in the file, each with a canvas of its own under it that draws.
import * as vscode from 'vscode';
import { type Ctx, lf } from './context';
import { gesture, look, lookUntil } from './gesture';

const FIRST = ['setcpm(140/4)', '', '//@color green', '$kick: note("c4 e4 b2").s("supersaw").lpf(3000)._scope()'].join('\n');
const SECOND = ['', '//@color blue', '$sythn: note("c a b d").s("sine")._scope()'].join('\n');
/**
 * How the second part comes in: typed at a person's pace, so each key is a write of its own (a closing quote over the one
 * the editor put there is a write that changes nothing), pasted, and as one input, which CodeMirror reads from the page.
 */
const CASES = [
	['typed', '\n', SECOND.split('\n').slice(1).flatMap((line) => [{ key: 'Enter' }, { type: line, delay: 40 }])],
	['pastedCrlf', '\r\n', [{ paste: SECOND }]],
	['inserted', '\n', [{ insert: SECOND }]],
] as const;
const CANVAS = '#editor .cm-content canvas';

export async function runInlineScopes(t: Ctx): Promise<void> {
	const { api, steps, folder, demo, closeTabs, expect, input, openSong, session, shot, textLf, until } = t;
	const visuals = vscode.workspace.getConfiguration('strdltn.visuals');
	// Another song's page behind this one shows the same elements to the runner.
	await closeTabs(demo);
	const seen: Record<string, unknown> = {};
	for (const [name, eol, add] of CASES) {
		const uri = vscode.Uri.joinPath(folder, `zz-scopes-${name}.strudel`);
		try {
			await openSong(uri, FIRST.replaceAll('\n', eol), true);
			await until(async () => ((await look(t, CANVAS)).read?.count ?? 0) === 1, 5000);
			await vscode.commands.executeCommand('strdltn.stop');
			await until(() => !session('editor', uri)?.started, 5000);
			const typed = await input('$kick: note("c4 e4 b2")', [{ click: FIRST.length }, { key: 'End' }, ...add]);
			// The keys reach the document after the editor, later on a loaded machine; how much later is recorded.
			const typedAt = Date.now();
			const arrived = until(async () => (await textLf(uri)).trimEnd() === FIRST + SECOND, 20000).then((ok) => ({ ok, ms: Date.now() - typedAt }));
			await vscode.commands.executeCommand('strdltn.play');
			await until(() => !!session('editor', uri)?.started, 20000);
			const canvases = await lookUntil(t, CANVAS, (r) => r.read?.count === 2 && r.read.elements.every((e) => e.painted), 6000);
			const lines = (await look(t, '#editor .cm-line')).read?.elements ?? [];
			await shot(`inline-scopes-${name}`);
			const shown = lines.map((line) => line.text).filter(Boolean);
			seen[name] = { typed: typed.error ?? lf(typed.text ?? ''), arrived: await arrived, canvases: canvases.read, lines };
			expect('IS1', `${name}: the file holds both parts`, (await textLf(uri)).trimEnd(), FIRST + SECOND);
			expect('IS1', `${name}: the editor shows every line`, shown, (FIRST + SECOND).split('\n').filter(Boolean));
			expect('IS2', `${name}: each part has a scope that draws`, canvases.read?.elements.map((e) => e.painted), [true, true]);
			const [kick, synth] = ['$kick', '$sythn'].map((label) => lines.find((line) => line.text.startsWith(label))?.rect.y ?? -1);
			const [first, second] = (canvases.read?.elements ?? []).map((e) => e.rect.y);
			expect('IS2', `${name}: each scope is under its own part`, [kick, first, synth, second].every((y, i, all) => i === 0 || (y ?? -1) > (all[i - 1] ?? -1)), true);
			seen[`${name}Mode`] = visuals.get('inEditor');
			seen[`${name}Log`] = api.sessions().find((s) => s.uri === uri.toString())?.logs.slice(-12);
		} finally {
			await vscode.commands.executeCommand('strdltn.stop');
			await (await vscode.workspace.openTextDocument(uri)).save();
			await closeTabs(uri);
			await vscode.workspace.fs.delete(uri);
		}
	}
	seen.off = await visualsOff(t).catch((error: unknown) => String(error));
	steps.inlineScopes = seen;
	await t.backToDemo();
}

/** IS3: with "Visuals in editor" off a scope says so, and a click on it turns them on. */
async function visualsOff(t: Ctx): Promise<unknown> {
	const { closeTabs, expect, folder, openSong, session, shot, until } = t;
	const uri = vscode.Uri.joinPath(folder, 'zz-scopes-off.strudel');
	const setting = () => vscode.workspace.getConfiguration('strdltn.visuals');
	const painted = (r: { read?: { elements: { painted?: boolean }[] } }) => r.read?.elements.map((e) => e.painted);
	try {
		await setting().update('inEditor', false, vscode.ConfigurationTarget.Global);
		await openSong(uri, FIRST, true);
		await until(() => !!session('editor', uri)?.started, 20000);
		const off = await lookUntil(t, CANVAS, (r) => !!painted(r)?.[0], 5000);
		await shot('inline-scopes-off');
		expect('IS3', 'visuals off: the scope of a playing part has a note on it', painted(off), [true]);
		await gesture(t, CANVAS, [{ click: true }]);
		await until(() => setting().get('inEditor') === true, 5000);
		expect('IS3', 'a click on it turns the visuals on', setting().get('inEditor'), true);
		return off.read;
	} finally {
		await setting().update('inEditor', true, vscode.ConfigurationTarget.Global);
		await vscode.commands.executeCommand('strdltn.stop');
		await closeTabs(uri);
		await vscode.workspace.fs.delete(uri);
	}
}
