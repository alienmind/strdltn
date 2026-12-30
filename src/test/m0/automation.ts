// Steps of the integration test: Record Automation and the curve it writes.
import * as vscode from 'vscode';
import { automationChecks, handEdit } from './automationChecks';
import { type Ctx, EDITOR, sleep } from './context';
import { placeOf } from '../../host/vscode/places';

/** A take written as an arrange() curve, played, overridden by hand and re-enabled. */
export async function runAutomation(t: Ctx): Promise<void> {
	const { api, steps, folder, save, session, until, has, problems, shot } = t;
	// 2a3j. Automation: a small song whose drums play through `const VOL = slider(...)`. Record Automation is
	// armed through the API, the slider is moved through the path of the Faders view (`mixerSlider`) for about two
	// cycles, and when Record goes off the take is written into the song as an `arrange()` curve in place of VOL
	// (`/*auto VOL*/`). We record the line written, that the engine plays it without an error, that a move by hand
	// turns the curve off (`/*auto off`), that Re-enable writes it back, and what the Arrangement view draws. No
	// side file may appear.
	{
		const results: Record<string, unknown> = {};
		steps.automation = results;
		const file = vscode.Uri.joinPath(folder, 'zz-auto-test.strudel');
		const json = vscode.Uri.joinPath(folder, 'zz-auto-test.arrangement.json');
		const exists = (uri: vscode.Uri) => vscode.workspace.fs.stat(uri).then(() => true, () => false);
		const song = ['setcps(0.5)', 'const VOL = slider(0.5, 0, 1)', '$drums: s("bd*4, hh*8").gain(VOL)', ''].join('\n');
		const healthy = () => {
			const s = session('editor', file);
			return { started: s?.started, error: s?.error, problems: problems('editor', file).slice(-5) };
		};
		const lane = async () => (await api.automation(placeOf(file))).view.lanes.find((l) => l.key === 'VOL');
		try {
			await vscode.commands.executeCommand('strdltn.stop');
			await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(song));
			await vscode.workspace.fs.delete(json).then(undefined, () => undefined);
			await vscode.commands.executeCommand('vscode.openWith', file, EDITOR);
			await until(() => has('editor', file, 'local samples'), 30000);
			await vscode.commands.executeCommand('strdltn.play');
			await until(() => !!session('editor', file)?.started, 20000);
			// The fader moves go to the Faders view's song: this one, read.
			await until(() => api.mixer().song?.endsWith(file.path.split('/').pop() ?? '') === true && (api.mixer().model?.sliders.length ?? 0) > 0, 8000);

			// Record: up from 0.1 to 0.9 in 2 s (one cycle at 0.5 cps), then down to 0.3 in 1 s, then held 1 s.
			api.automationRecord(true);
			results.armed = api.controls()?.automation;
			const startClock = api.controls()?.clock;
			const moves: number[] = [];
			for (let i = 0; i <= 20; i++) {
				const value = Math.round((0.1 + (0.8 * i) / 20) * 100) / 100;
				api.mixerSlider(0, String(value));
				moves.push(value);
				await sleep(100);
			}
			for (let i = 1; i <= 10; i++) {
				api.mixerSlider(0, String(Math.round((0.9 - (0.6 * i) / 10) * 100) / 100));
				await sleep(100);
			}
			await sleep(1000);
			api.automationRecord(false);
			await until(() => api.controls()?.automation?.armed === false, 3000);
			const recorded = await api.automation(placeOf(file));
			const vol = recorded.view.lanes.find((l) => l.key === 'VOL');
			results.recorded = {
				// False when the take kept nothing: no lane VOL with points, or no curve in the code.
				ok: (recorded.lanes.find((l) => l.key === 'VOL')?.points ?? 0) > 1 && recorded.code.some((line) => line.includes('/*auto VOL*/')),
				hostCounts: (({ automationLanes, automationPoints }) => ({ automationLanes, automationPoints }))(api.arrangement()),
				code: recorded.code,
				lanes: recorded.view.lanes.map((l) => ({ key: l.key, points: l.points.length, on: l.on, color: l.color })),
				first: vol?.points[0],
				last: vol?.points.at(-1),
				points: vol?.points,
				moves: moves.length + 10,
				clockAtArm: startClock && Math.round(startClock.cycle * 1000) / 1000,
				takes: recorded.takes,
				sideFile: await exists(json),
			};

			// The curve plays: the engine evaluated the written line without an error. One cycle at 0.5 cps, so an
			// error of the curve, which shows when the engine asks it for events, has come.
			await sleep(2000);
			results.playback = { ...healthy(), laneOn: (await lane())?.on };

			// A move by hand while the curve plays turns it off; Re-enable turns it on again.
			api.mixerSlider(0, '0.33');
			await until(async () => (await lane())?.on === false, 4000);
			const after = await api.automation(placeOf(file));
			results.override = {
				laneOn: after.view.lanes.find((l) => l.key === 'VOL')?.on,
				overridden: after.view.overridden,
				controls: api.controls()?.automation,
				overrides: after.overrides,
				code: after.code,
			};
			results.view = await api.arrangementShow('arrangement');
			await shot('automation-lane');
			// The circular arrow beside the circle in Music Controls.
			await api.browserMessage({ type: 'automation', action: 'reenable' });
			await until(async () => (await lane())?.on === true, 3000);
			results.reenabled = { laneOn: (await lane())?.on, controls: api.controls()?.automation, code: (await api.automation(placeOf(file))).code };
			results.healthy = healthy();
			automationChecks(t, results);
			results.handEdit = await handEdit(t, file);
		} catch (error) {
			results.error = String(error);
		} finally {
			api.automationRecord(false);
			await vscode.commands.executeCommand('strdltn.stop');
			await (await vscode.workspace.openTextDocument(file)).save();
			const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === file.toString());
			await vscode.window.tabGroups.close(open, true);
			for (const uri of [file, json]) await vscode.workspace.fs.delete(uri).then(undefined, () => undefined);
			await t.backToDemo();
		}
		save();
	}
}
