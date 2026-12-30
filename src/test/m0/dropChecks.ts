// Checks of the drop relay and of Render with the limiter on, and a firmware dropped on a part (X44).
import * as vscode from 'vscode';
import type { Ctx } from './context';
import { placeOf } from '../../host/vscode/places';

type Results = Record<string, unknown>;
const at = (value: unknown, key: string): unknown => (value && typeof value === 'object' ? (value as Results)[key] : undefined);

/** What runDropRelay recorded: a drop adds one line, a cancel or a late pointer none; Render with LIM on works (F3). */
export function dropChecks(t: Ctx, results: Results): void {
	const { expect, expectTrue } = t;
	const added = (key: string) => ((at(results[key], 'linesAfter') as number) ?? 0) - ((at(results[key], 'linesBefore') as number) ?? 0);
	expect('X44', 'a drop from the Browser onto the editor adds one line', added('dropped'), 1);
	expect('X44', 'a cancelled drag adds nothing', added('cancelled'), 0);
	expect('X44', 'a pointer long after the drag adds nothing', added('late'), 0);
	const files = (at(results.renderWithLimiter, 'files') as string[] | undefined) ?? [];
	expectTrue('F3', 'Render with LIM on writes the .mp3', files.some((name) => name.endsWith('.mp3')));
	// The engine's own warning that the test window has had no click is not an error of the render.
	const renderErrors = ((at(results.renderWithLimiter, 'errors') as string[] | undefined) ?? []).filter((e) => !/warn: AudioContext is "suspended"/.test(e));
	expect('F3', 'Render with LIM on logs no error', renderErrors.length, 0);
}

/** X44: OBERVAVE dropped on `$bass` swaps its sound; dropped on a drum part it adds a new part line. */
export async function firmwareDrop(t: Ctx): Promise<Results> {
	const { api, folder, textLf, changes, openSong, closeTabs, expect, expectMatch } = t;
	const file = vscode.Uri.joinPath(folder, 'zz-firmware-drop.strudel');
	const song = 'setcps(0.5)\n$bass: note("c2 eb2 g2 bb2").lpf(800)\n$kick: s("bd*4")\n';
	const out: Results = {};
	// The first drop installs the firmware: seconds of a download.
	const dropAt = async (needle: string) => {
		const at = (await textLf(file)).indexOf(needle) + 2;
		await api.browserMessage({ type: 'dragItem', id: 'firmware:obervave' });
		await api.browserMessage({ type: 'dragEnd', outside: true });
		return (await changes(() => textLf(file), () => api.editorMessage(placeOf(file), { type: 'pointerEnter', offset: at }), 20000)).split('\n');
	};
	try {
		await openSong(file, song, false);
		const onBass = await dropAt('$bass:');
		out.onBass = onBass;
		expectMatch('X44', 'on bass the sound becomes .s("vibefm1:obervave"), the notes and effects stay', onBass.find((l) => l.startsWith('$bass:')), /^\$bass: note\("c2 eb2 g2 bb2"\)\.lpf\(800\)\.s\("vibefm1:obervave"\)/);
		await t.restore(file, song);
		const before = (await textLf(file)).split('\n').filter((l) => l.startsWith('$')).length;
		const onKick = await dropAt('$kick:');
		out.onKick = onKick;
		expect('X44', 'on a drum part the kick line stays', onKick.find((l) => l.startsWith('$kick:')), '$kick: s("bd*4")');
		expect('X44', 'and a new part line is added', onKick.filter((l) => l.startsWith('$')).length, before + 1);
	} finally {
		await (await vscode.workspace.openTextDocument(file)).save();
		await closeTabs(file);
		await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
	}
	return out;
}
