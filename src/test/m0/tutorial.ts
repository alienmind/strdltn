// Steps of the integration test: the tutorial game.
import * as vscode from 'vscode';
import { STAGES } from '../../shared/levels';
import { must } from '../../shared/must';
import { retryAndSfx, tutorialChecks } from './tutorialChecks';
import type { Ctx } from './context';
import { placeOf } from '../../host/vscode/places';

/** Stage 1.1 failed and passed, 1.2 with a hint and a Hardcore time-out. */
export async function runTutorial(t: Ctx): Promise<void> {
	const { api, steps, folder, save, session, until, has, problems, lf, shot, restore } = t;
	// 2a3m. The tutorial game (#6d) through the API, as the HUD's buttons send it. Stage 1.1 opens from its starter
	// (tutorial/1-1.strudel); Verify of the starter fails (the message, the marked line, the red wash the page drew);
	// the solution goes into the file below the header comments and Verify passes (the wash goes, the score and the
	// streak go up). Next opens stage 1.2; a hint is taken; Hardcore with a par of 1 s runs out (the streak breaks, the
	// wash is red again); the solution then passes late, without the Hardcore mark and with the hint's penalty. The
	// tutorial files and the progress in globalState are taken away after.
	{
		const results: Record<string, unknown> = {};
		steps.tutorial = results;
		const tutorialDir = vscode.Uri.joinPath(folder, 'tutorial');
		const hadDir = await vscode.workspace.fs.stat(tutorialDir).then(
			() => true,
			() => false,
		);
		const first = must(STAGES[0], 'stage 1-1');
		const second = must(STAGES[1], 'stage 1-2');
		const opened: vscode.Uri[] = [];
		/** The stage's starter header with the solution under it, as a user would write it. */
		const solved = (stage: (typeof STAGES)[number]) => `${stage.starterCode.split('\n').filter((line) => line.startsWith('//') && !line.includes('TODO')).join('\n')}\n${stage.solution}\n`;
		try {
			await vscode.commands.executeCommand('strdltn.stop');
			await api.tutorialReset();
			const one = await api.tutorialOpen(first.id, true);
			const uri1 = one && vscode.Uri.parse(one.uri);
			if (!one || !uri1) throw new Error('stage 1-1 did not open');
			opened.push(uri1);
			results.opened = { path: vscode.workspace.asRelativePath(uri1), starterText: one.text === lf(first.starterCode), editor: !!session('editor', uri1) };
			results.hudDrawn = await until(() => !!api.tutorialState(placeOf(uri1)).view, 15000);
			const starter = await api.tutorialVerify(placeOf(uri1));
			await until(() => api.tutorialState(placeOf(uri1)).view?.wash === 'fail', 5000);
			const failed = api.tutorialState(placeOf(uri1));
			results.starter = {
				passed: starter?.passed,
				message: starter?.result.failed?.message,
				line: starter?.result.failed?.line,
				error: starter?.error,
				wash: failed.view?.wash,
				drawnMessage: failed.view?.message,
				markedLine: failed.view?.line,
				fails: failed.attempt?.fails,
			};
			await shot('tutorial-fail');
			const scoreBefore = failed.progress.score;
			await restore(uri1, solved(first));
			const pass = await api.tutorialVerify(placeOf(uri1));
			await until(() => api.tutorialState(placeOf(uri1)).view?.wash !== 'fail', 5000);
			const passed = api.tutorialState(placeOf(uri1));
			results.solution = {
				passed: pass?.passed,
				failed: pass?.result.failed?.message,
				points: pass?.points,
				scoreBefore,
				scoreAfter: passed.progress.score,
				streak: passed.progress.streak,
				stage: passed.progress.stages[first.id],
				wash: passed.view?.wash,
				sfx: passed.view?.sfx,
				next: passed.hud?.next,
			};
			await shot('tutorial-pass');

			// Next, then a hint.
			await api.tutorialAction(placeOf(uri1), 'next');
			const uri2 = vscode.Uri.joinPath(tutorialDir, `${second.id}.strudel`);
			opened.push(uri2);
			results.nextOpened = await until(() => has('editor', uri2, 'local samples'), 30000);
			await until(() => !!api.tutorialState(placeOf(uri2)).view, 10000);
			const hinted = await api.tutorialAction(placeOf(uri2), 'hint');
			results.hint = { hints: hinted.attempt?.hints, shown: hinted.hud?.hints, left: hinted.hud?.hintsLeft };

			// Hardcore with a par of 1 s: it runs out.
			const streakBefore = api.tutorialState(placeOf(uri2)).progress.streak;
			api.tutorialHardcore(true, 1, placeOf(uri2));
			// Past the par of 1 s: timed out, and the page has drawn the red and its message.
			await until(() => {
				const now = api.tutorialState(placeOf(uri2));
				return now.attempt?.timedOut === true && now.view?.wash === 'fail' && /Time is up/i.test(now.view?.message ?? '');
			}, 6000);
			const late = api.tutorialState(placeOf(uri2));
			results.hardcore = {
				streakBefore,
				streakAfter: late.progress.streak,
				hardcoreStreak: late.progress.hardcoreStreak,
				timedOut: late.attempt?.timedOut,
				wash: late.view?.wash,
				message: late.view?.message,
				sfx: late.view?.sfx,
			};
			await shot('tutorial-timeout');

			// The solution after the time ran out: a pass without the Hardcore mark, with the hint's penalty.
			await restore(uri2, solved(second));
			const after = await api.tutorialVerify(placeOf(uri2));
			const end = api.tutorialState(placeOf(uri2));
			results.latePass = { passed: after?.passed, points: after?.points, stage: end.progress.stages[second.id], score: end.progress.score, streak: end.progress.streak };
			results.browserRows = api.browserFind({ category: 'tutorial' }).length;
			tutorialChecks(t, results);
			results.retryAndSfx = await retryAndSfx(t, uri2, second.starterCode);
			results.healthy = { problems: [...problems('editor', uri1).slice(-5), ...problems('editor', uri2).slice(-5)] };
		} catch (error) {
			results.error = String(error);
		} finally {
			api.tutorialHardcore(false, 0);
			await api.tutorialReset();
			results.progressAfterReset = api.tutorialState().progress.score;
			await vscode.commands.executeCommand('strdltn.stop');
			for (const uri of opened) {
				const exists = await vscode.workspace.fs.stat(uri).then(
					() => true,
					() => false,
				);
				if (!exists) continue;
				await (await vscode.workspace.openTextDocument(uri)).save();
				const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === uri.toString());
				await vscode.window.tabGroups.close(open, true).then(undefined, () => undefined);
				await vscode.workspace.fs.delete(uri).then(undefined, () => undefined);
			}
			if (!hadDir) await vscode.workspace.fs.delete(tutorialDir, { recursive: true }).then(undefined, () => undefined);
			await t.backToDemo();
		}
		save();
	}
}
