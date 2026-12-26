// Steps of the integration test: the help of VS Code's text editor on a song (hover, signature, completion), and the
// section picker of the song tab's title bar.
import * as vscode from 'vscode';
import { type Ctx, EDITOR, sleep } from './context';
import { lookUntil } from './gesture';

type Results = Record<string, unknown>;

const hoverText = (hovers: vscode.Hover[] | undefined) =>
	(hovers ?? []).flatMap((h) => h.contents.map((c) => (typeof c === 'string' ? c : 'value' in c ? c.value : ''))).join('\n');

/** W9 and W13 in the text editor: a hover card, the signature hint and the completion list. */
async function textEditorHelp(t: Ctx, out: Results): Promise<void> {
	const { folder, closeTabs, expect, expectTrue, expectMatch } = t;
	const file = vscode.Uri.joinPath(folder, 'zz-help.strudel');
	const song = '$: note("c3 e3").s("sawtooth").lpf(800).cutoff(900).room(.3)\n$x: s("bd").lp\n$y: s("bd").lpf(800, \n';
	await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(song));
	try {
		const document = await vscode.workspace.openTextDocument(file);
		await vscode.window.showTextDocument(document);
		const pos = (needle: string, after = 1) => document.positionAt(song.indexOf(needle) + after);
		const hover = (needle: string) => vscode.commands.executeCommand<vscode.Hover[]>('vscode.executeHoverProvider', file, pos(needle));
		const lpf = hoverText(await hover('lpf('));
		const room = hoverText(await hover('room('));
		const cutoff = hoverText(await hover('cutoff('));
		const inString = hoverText(await hover('c3 e3'));
		out.hover = { lpf: lpf.slice(0, 200), room: room.slice(0, 80), cutoff: cutoff.slice(0, 120), inString };
		expectMatch('W9', 'a hover on lpf shows its call', lpf, /lpf\(/);
		expectMatch('W9', 'a hover on room shows its help', room, /room/);
		expectMatch('W9', 'a hover on cutoff shows lpf', cutoff, /lpf/);
		expect('W9', 'nothing for a word inside a string', inString, '');
		const help = await vscode.commands.executeCommand<vscode.SignatureHelp>('vscode.executeSignatureHelpProvider', file, document.positionAt(song.indexOf('lpf(800, \n') + 'lpf('.length), '(');
		out.signature = { label: help?.signatures[0]?.label, active: help?.activeParameter };
		expectMatch('W13', 'the signature hint of lpf', help?.signatures[0]?.label, /^lpf\(/);
		const list = await vscode.commands.executeCommand<vscode.CompletionList>('vscode.executeCompletionItemProvider', file, document.positionAt(song.indexOf('.lp\n') + 3), '.');
		const labels = (list?.items ?? []).map((item) => (typeof item.label === 'string' ? item.label : item.label.label));
		out.completion = labels.filter((l) => l.startsWith('lp')).slice(0, 10);
		expectTrue('W13', 'the list offers lpf and lpq', labels.includes('lpf') && labels.includes('lpq'));
	} finally {
		await closeTabs(file);
		await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
	}
}

/** W16: the section picker of the title bar switches the tab to the Arrangement. */
async function sectionPicker(t: Ctx, out: Results): Promise<void> {
	const { api, demo, has, until, shot, expect } = t;
	await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
	await until(() => has('editor', demo, 'local samples'), 30000);
	await vscode.commands.executeCommand('strdltn.view.code');
	// The tab shows the code on its next frames; the code view reports nothing back.
	await sleep(300);
	const clockBefore = api.controls()?.clock?.cycle;
	// The command waits for the quick pick; the first item, COUNTDOWN, is taken as Enter takes it.
	let picked = false;
	const picking = vscode.commands.executeCommand('strdltn.view.sections').then(() => (picked = true));
	// The quick pick opens and fills a moment later, and VS Code reports nothing of it to an extension: Enter again
	// until one lands.
	await sleep(1000);
	await shot('sections-pick');
	await until(async () => {
		if (!picked) await vscode.commands.executeCommand('workbench.action.acceptSelectedQuickOpenItem');
		return picked;
	}, 5000);
	await picking;
	// The page itself: the Arrangement reports its state only once the song has played.
	const timeline = await lookUntil(t, '.arrangement .timeline', (g) => (g.read?.count ?? 0) > 0, 5000);
	await shot('sections-picked');
	out.sections = { timeline: timeline.read?.count, error: timeline.error, clockBefore, clockAfter: api.controls()?.clock?.cycle };
	expect('W16', 'a pick switches the tab to the Arrangement', timeline.read?.count, 1);
	await vscode.commands.executeCommand('strdltn.view.code');
}

/** W9, W13 and W16; leaves the demo playing. */
export async function runEditorFeatures(t: Ctx): Promise<void> {
	const out: Results = {};
	t.steps.editorFeatures = out;
	for (const [name, part] of [['textEditorHelp', textEditorHelp], ['sectionPicker', sectionPicker]] as const) {
		// Each part on its own, so one that throws does not hide the other; the error is in the result.
		await part(t, out).catch((error: unknown) => {
			out[`${name}Error`] = String(error);
		});
	}
	await t.backToDemo();
}
