// Checks of the hot-swap, songs as files, Places and the firmware runtime, and of the rename of a snippet (B10).
import * as vscode from 'vscode';
import type { Ctx } from './context';

type Results = Record<string, unknown>;
const at = (value: unknown, key: string): unknown => (value && typeof value === 'object' ? (value as Results)[key] : undefined);

/** Hot-swap, B1 to B4, from what runBatchB recorded. */
function hotSwapChecks(t: Ctx, results: Results): void {
	const { expect, expectTrue, expectMatch } = t;
	const original = '$kick: s("bd*4").bank("RolandTR909")';
	expect('B1', 'the lock is active on the kick', [at(results.lock, 'active'), at(results.lock, 'word')], [true, 'bd']);
	expectTrue('B1', 'it lists other machines with a bd', ((at(results.lock, 'candidates') as number) ?? 0) > 1);
	expectMatch('B2', 'Down writes another bank', at(results.down1, 'line'), /\.bank\("(?!RolandTR909")[^"]+"\)/);
	expectTrue('B2', 'each press changes the bank', at(results.down1, 'line') !== at(results.down2, 'line'));
	expect('B3', 'Escape puts the bank back', results.lineAfterEscape, original);
	expect('B3', 'Undo does not step through the swaps', at(results.escape, 'undoDepth'), at(results.lock, 'undoDepth'));
	expectTrue('B4', 'Enter keeps the new bank', typeof results.lineAfterEnter === 'string' && results.lineAfterEnter !== original);
	expect('B4', 'one Undo step', at(results.enter, 'undoDepth'), ((at(results.again, 'undoDepth') as number) ?? 0) + 1);
	expect('B4', 'the song plays without an error', at(results.swapHealthy, 'error'), undefined);
}

/** Songs as files, Places and the firmware runtime, B6 to B15, from what runBatchB recorded. */
function fileAndFirmwareChecks(t: Ctx, results: Results): void {
	const { expect, expectTrue, expectMatch } = t;
	const made = String(at(results.newTrack, 'text') ?? '');
	expectTrue('B6', 'a new track has its title, tempo and kick', /\/\/ @title New Track/.test(made) && /setcpm\(120\/4\)/.test(made) && /\$kick: s\("bd\*4"\)/.test(made));
	expect('B6', 'it is listed in the Browser', at(results.newTrack, 'listed'), true);
	expect('B7', 'the rename takes the old name away and makes the new one', [at(results.rename, 'oldGone'), at(results.rename, 'newExists')], [true, true]);
	expect('B7', 'the editor follows the new name', at(results.rename, 'editorOnNewName'), true);
	expect('B9', 'Delete removes the file and its row', [at(results.delete, 'deleted'), at(results.delete, 'gone'), at(results.delete, 'listed')], [true, true, false]);
	expect('B11', 'a Place from strdltn.browser.folders lists its songs', at(results.place, 'listed'), true);
	expect('B12', '.vp("a_cutoff", 20) reaches the firmware', at(results.vpAt20, 'value'), 20);
	expect('B12', 'and 90 after the change', at(results.vpAt90, 'value'), 90);
	expectMatch('B13', 'Insert slider writes .vp("a_resonance", PAD_A_RESONANCE)', at(results.insertSlider, 'line'), /\.vp\("a_resonance", PAD_A_RESONANCE\)/);
	expect('B14', 'the firmware store writes and deletes a file', [at(results.store, 'written'), at(results.store, 'deleted')], [true, true]);
	expectTrue('B15', '.midi("vibefm1:obervave") reaches the copy', ((results.midiRouted as number) ?? 0) > 0);
	expect('B15', 'the song plays without an error', at(results.vpHealthy, 'error'), undefined);
}

export function batchBChecks(t: Ctx, results: Results): void {
	hotSwapChecks(t, results);
	fileAndFirmwareChecks(t, results);
}

/** B10: a snippet renamed from the Browser keeps its header. */
export async function snippetRename(t: Ctx): Promise<Results> {
	const { api, folder, until, exists, text, expect, expectTrue } = t;
	const dir = vscode.Uri.joinPath(folder, 'lib', 'zz-test');
	const file = vscode.Uri.joinPath(dir, 'zz-snippet.strudel');
	const header = '// @title ZZ test snippet\n// @category drums\n// @details Written by the integration test and deleted after it.\n';
	const out: Results = {};
	try {
		await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(`${header}s("bd*2")\n`));
		const listed = await until(() => api.snippets().includes('zz-test/zz-snippet'), 10000);
		out.listed = listed;
		const renamed = await api.songRename('snippet:zz-test/zz-snippet', 'zz-snippet-renamed');
		out.renamed = renamed;
		const target = vscode.Uri.joinPath(dir, 'zz-snippet-renamed.strudel');
		expect('B10', 'the snippet file is renamed', [await exists(file), await exists(target)], [false, true]);
		expectTrue('B10', 'it keeps its header', (await exists(target)) && (await text(target)).replace(/\r\n/g, '\n').startsWith(header));
		expectTrue('B10', 'Snippets lists the new name', await until(() => api.snippets().includes('zz-test/zz-snippet-renamed'), 5000));
	} finally {
		await vscode.workspace.fs.delete(dir, { recursive: true }).then(undefined, () => undefined);
	}
	return out;
}
