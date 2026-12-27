// Steps of the integration test: the Welcome tab, a firmware on the stream bus, and the panels that hide.
import * as vscode from 'vscode';
import { type Ctx, EDITOR, sleep } from './context';

/** Welcome once, .gain(0) on a firmware line, and the panels that step aside. */
export async function runPanels(t: Ctx): Promise<void> {
	const { api, steps, folder, demo, save, session, until, has, started, text, restore } = t;
	// 2a3d. The Welcome tab opens by itself once per start: a second call in the same start does not open it again.
	{
		const at = api.welcome();
		const first = api.welcomeStartup();
		await until(() => api.welcome().shown, 3000);
		const second = api.welcomeStartup();
		steps.welcomeOnce = { before: at, first, second, after: api.welcome() };
		// The page draws after its ready message is answered; nothing reports that it has drawn.
		await sleep(1500);
		await t.shot('welcome');
		const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => /Welcome to/.test(tab.label));
		await vscode.window.tabGroups.close(open, true);
		save();
	}

	// 2a3e. The line's effects reach a firmware's stream (src/webview/streamBus.ts). Before the bus,
	// `.gain()` on a vibefm1 line changed nothing. `.gain(0)` on OBERVAVE's pad in example 07 (a held chord, so
	// it is loud all the time; the bass is sparse and ducked) must silence its meter while the rest plays. The
	// loudest reading over 3 s of every meter is recorded, to tell a missing meter from silence.
	{
		const file = vscode.Uri.joinPath(folder, 'examples', '07-vibefm1-obervave.strudel');
		const original = await text(file);
		const results: Record<string, unknown> = {};
		const level = (value?: [number | null, number | null]) => (value ? Math.max(value[0] ?? -200, value[1] ?? -200) : undefined);
		const snapshot = async () => {
			const loudest: Record<string, number> = {};
			for (let i = 0; i < 12; i++) {
				for (const [key, value] of Object.entries(api.mixer().meterPeaks)) loudest[key] = Math.max(loudest[key] ?? -200, level(value) ?? -200);
				// A measurement over time: the loudest of 12 readings, 250 ms apart.
				await sleep(250);
			}
			return loudest;
		};
		try {
			await vscode.commands.executeCommand('vscode.openWith', file, EDITOR);
			await until(() => has('editor', file, 'local samples'), 30000);
			await vscode.commands.executeCommand('strdltn.play');
			results.started = await until(() => session('editor', file)?.started === true, 30000);
			results.firmwareRunning = await until(() => api.devices().devices.some((device) => device.id === 'obervave'), 40000);
			await vscode.commands.executeCommand('strdltn.mixer.focus');
			await until(() => api.mixer().song === vscode.workspace.asRelativePath(file), 5000);
			t.allStrips();
			// The pad's meter reports once the Faders view gets frames; the loudest reading is taken over 3 s after.
			await until(() => (level(api.mixer().meterPeaks.$pad) ?? -200) > -60, 8000);
			results.song = api.mixer().song;
			results.loud = await snapshot();
			await restore(file, original.replace('.velocity(.6).orbit(3)', '.velocity(.6).orbit(3).gain(0)'));
			await vscode.commands.executeCommand('strdltn.play');
			await until(() => (level(api.mixer().meterPeaks.$pad) ?? -200) < -60, 6000);
			results.quiet = await snapshot();
			const loud = (results.loud as Record<string, number | undefined>).$pad;
			const quiet = (results.quiet as Record<string, number | undefined>).$pad;
			results.silenced = loud !== undefined && quiet !== undefined && loud > -60 && quiet < -60;
			results.logs = session('editor', file)?.logs.filter((line) => /firmware|error/i.test(line)).slice(-6);
		} catch (error) {
			results.error = String(error);
		} finally {
			await vscode.commands.executeCommand('strdltn.stop');
			await restore(file, original);
			await (await vscode.workspace.openTextDocument(file)).save();
			const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === file.toString());
			await vscode.window.tabGroups.close(open, true);
		}
		steps.firmwareGainBus = results;
		save();
	}

	// 2a3f. The Faders, Devices and Visuals tabs hide while other code is in front and nothing plays.
	{
		await vscode.commands.executeCommand('strdltn.stop');
		await until(() => !started(demo), 5000);
		const notes = await vscode.workspace.openTextDocument(vscode.Uri.joinPath(folder, 'reference', 'strudel-tutorial.md'));
		await vscode.window.showTextDocument(notes, { preview: false });
		await until(() => !api.panelsShown(), 3000);
		const onMarkdown = api.panelsShown();
		const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === notes.uri.toString());
		await vscode.window.tabGroups.close(open, true);
		await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
		await until(() => api.panelsShown(), 3000);
		steps.panelsAutoHide = { onMarkdown, onSong: api.panelsShown() };
		// The next steps want the demo playing again.
		await t.backToDemo();
		save();
	}
}
