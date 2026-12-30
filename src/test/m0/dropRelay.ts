// Steps of the integration test: Browser drops by the drop relay, and Render with the limiter on.
import * as vscode from 'vscode';
import { RELAY_MS } from '../../shared/dropRelay';
import { dropChecks, firmwareDrop } from './dropChecks';
import { type Ctx, EDITOR, sleep } from './context';
import { placeOf } from '../../host/vscode/places';

/** How long a drop that should not happen is given to show up: the host makes a drop in a few ms. */
const NO_DROP_MS = 500;

/** Drops onto the editor and the Mixer, then a render with LIM on. */
export async function runDropRelay(t: Ctx): Promise<void> {
	const { api, steps, folder, save, session, until, changedFrom, has, problems, textLf } = t;
	// 2a3c. Browser drops by the drop relay, and Render with the limiter on, on a scratch song in the Strudel editor.
	// A real drag never reaches the editor (see "Drop relay" in doc/ARCHITECTURE.md), so the test sends what the
	// pages send: the Browser's dragItem and dragEnd, and the editor's or Mixer's pointerEnter.
	{
		const uri = vscode.Uri.joinPath(folder, 'zz-relay-test.strudel');
		const song = '// relay test, written by the integration test and deleted after it\n// @length 2\nsetcpm(240/4)\n$hats: s("hh*8").gain(slider(0.5, 0, 1))\n';
		await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(song));
		const results: Record<string, unknown> = {};
		const made: vscode.Uri[] = [];
		try {
			await vscode.commands.executeCommand('vscode.openWith', uri, EDITOR);
			await until(() => has('editor', uri, 'local samples'), 30000);
			// The Browser finds what is dragged in the list the engine sends once its sounds are loaded.
			await until(() => api.sounds().some((s) => s.name === 'bd'), 40000);
			const lines = async () => (await textLf(uri)).split('\n').filter((line) => line.startsWith('$')).length;
			const drag = async (id: string, end: () => Promise<void>, trim?: string) => {
				const before = await lines();
				const at = (await textLf(uri)).length;
				await api.browserMessage({ type: 'dragItem', id, trim });
				await end();
				const enter = () => api.editorMessage(placeOf(uri), { type: 'pointerEnter', offset: at });
				return { before, enter };
			};
			// Let go outside the Browser, then the pointer comes into the editor: one new line.
			{
				const { before, enter } = await drag('sound:bd', () => api.browserMessage({ type: 'dragEnd', outside: true }));
				await enter();
				results.dropped = { linesBefore: before, linesAfter: await changedFrom(lines, before, 3000) };
			}
			// Let go inside the Browser (a cancel, or a drop on itself): nothing.
			{
				const { before, enter } = await drag('sound:bd', () => api.browserMessage({ type: 'dragEnd', outside: false }));
				await enter();
				// Nothing to wait for: the check is that no line comes.
				await sleep(NO_DROP_MS);
				results.cancelled = { linesBefore: before, linesAfter: await lines() };
			}
			// The pointer comes in long after the drag ended elsewhere: nothing.
			{
				const { before, enter } = await drag('sound:bd', () => api.browserMessage({ type: 'dragEnd', outside: true }));
				// Past the relay's window, which is the point of this case.
				await sleep(RELAY_MS * 2);
				await enter();
				await sleep(NO_DROP_MS);
				results.late = { linesBefore: before, linesAfter: await lines() };
			}
			// The pointer comes in first, then the drag's end arrives: one new line, with the trim of the waveform.
			{
				const { before, enter } = await drag('sound:bd', async () => undefined, '.begin(0.1).end(0.5)');
				await enter();
				await api.browserMessage({ type: 'dragEnd', outside: true });
				const linesAfter = await changedFrom(lines, before, 3000);
				const text = await textLf(uri);
				results.trimmedFirstEnter = { linesBefore: before, linesAfter, trimmed: text.includes('.begin(0.1).end(0.5)') };
			}
			// Onto the Mixer's strips.
			{
				const before = await lines();
				await api.browserMessage({ type: 'dragItem', id: 'sound:sawtooth' });
				await api.browserMessage({ type: 'dragEnd', outside: true });
				api.mixerMessage({ type: 'pointerEnter', onStrips: true });
				results.mixer = { linesBefore: before, linesAfter: await changedFrom(lines, before, 3000) };
			}
			await (await vscode.workspace.openTextDocument(uri)).save();
			// Audio starts only after a click in the page: play once so the runner clicks the overlay.
			await vscode.commands.executeCommand('strdltn.play');
			results.playedBeforeRender = await until(() => session('editor', uri)?.started === true, 30000);
			await vscode.commands.executeCommand('strdltn.stop');
			await until(() => session('editor', uri)?.started === false, 5000);
			// Render with LIM on: before the fix the render threw (the output was on the limiter) or was audible.
			api.mixerMessage({ type: 'limiter', on: true });
			const start = Date.now();
			await vscode.commands.executeCommand('strdltn.render');
			const renders = async () =>
				(await vscode.workspace.fs.readDirectory(folder)).filter(([name]) => name.startsWith('zz-relay-test') && /\.(wav|mp3)$/.test(name)).map(([name]) => name);
			let found: string[] = [];
			const end = Date.now() + 40000;
			while (Date.now() < end && !found.some((name) => name.endsWith('.mp3'))) {
				found = await renders();
				await sleep(100);
			}
			made.push(...found.map((name) => vscode.Uri.joinPath(folder, name)));
			results.renderWithLimiter = {
				files: found,
				seconds: Math.round((Date.now() - start) / 1000),
				errors: problems('editor', uri),
				log: session('editor', uri)?.logs.filter((line) => /render/.test(line)).slice(-4),
			};
			api.mixerMessage({ type: 'limiter', on: false });
			dropChecks(t, results);
			results.firmwareDrop = await firmwareDrop(t);
		} finally {
			await vscode.commands.executeCommand('strdltn.stop');
			const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === uri.toString());
			await vscode.window.tabGroups.close(open, true);
			await vscode.workspace.fs.delete(uri).then(undefined, () => undefined);
			for (const file of made) await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
		}
		steps.dropRelay = results;
		save();
	}
}
