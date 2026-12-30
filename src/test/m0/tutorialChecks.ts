// Checks of the tutorial game, and its Retry, Sound effects and the demo without a HUD (T7, T8, T11).
import type * as vscode from 'vscode';
import { type Ctx, sleep } from './context';
import { placeOf } from '../../host/vscode/places';

type Results = Record<string, unknown>;
const at = (value: unknown, key: string): unknown => (value && typeof value === 'object' ? (value as Results)[key] : undefined);

/** T1 to T6 from what runTutorial recorded. */
export function tutorialChecks(t: Ctx, results: Results): void {
	const { expect, expectTrue, expectMatch } = t;
	expect('T1', 'stage 1.1 opens from its starter in the Strudel editor', [at(results.opened, 'path'), at(results.opened, 'starterText'), at(results.opened, 'editor')], ['tutorial/1-1.strudel', true, true]);
	expect('T1', 'the HUD is drawn', results.hudDrawn, true);
	expect('T1', 'Reference > Tutorial has 20 stages and the guided tour', results.browserRows, 21);
	expect('T2', 'Verify of the starter fails and the editor turns red', [at(results.starter, 'passed'), at(results.starter, 'wash')], [false, 'fail']);
	expectMatch('T2', 'the HUD says what it does not hear', at(results.starter, 'drawnMessage'), /I do not hear bd yet/);
	expectTrue('T2', 'a line is marked', typeof at(results.starter, 'markedLine') === 'number');
	expect('T3', 'the solution passes and the red goes', [at(results.solution, 'passed'), at(results.solution, 'wash') === 'fail'], [true, false]);
	expect('T3', '+150 points after a failed Verify, streak 1', [at(results.solution, 'points'), at(results.solution, 'streak')], [150, 1]);
	expectTrue('T3', 'Next lights up', at(results.solution, 'next'));
	expect('T4', 'Next opens 1.2', results.nextOpened, true);
	expectTrue('T4', 'a hint is shown and the count goes down', ((at(results.hint, 'hints') as number) ?? 0) === 1);
	expect('T6', 'Hardcore runs out: timed out, streak 0, red', [at(results.hardcore, 'timedOut'), at(results.hardcore, 'streakAfter'), at(results.hardcore, 'wash')], [true, 0, 'fail']);
	expectMatch('T6', 'the HUD says time is up', at(results.hardcore, 'message'), /Time is up/i);
	expect('T6', 'the solution passes late without the Hardcore mark', [at(results.latePass, 'passed'), at(at(results.latePass, 'stage'), 'hardcore') === true], [true, false]);
}

/** T7, T8 and T11: Retry gives the starter back, Sound effects off keeps the red wash, the demo has no HUD. */
export async function retryAndSfx(t: Ctx, uri: vscode.Uri, starter: string): Promise<Results> {
	const { api, demo, textLf, restore, until, steady, expect } = t;
	const out: Results = {};
	await restore(uri, `${starter}\n// a change\n`);
	const retried = await api.tutorialAction(placeOf(uri), 'retry');
	await until(async () => (await textLf(uri)) === t.lf(starter), 3000);
	out.retry = { text: (await textLf(uri)) === t.lf(starter), wash: retried.view?.wash, timedOut: retried.attempt?.timedOut };
	expect('T7', 'Retry puts the starter back', (await textLf(uri)) === t.lf(starter), true);
	// The action's answer is the page as it was before Retry; the page reports the cleared wash a moment later.
	await until(() => api.tutorialState(placeOf(uri)).view?.wash !== 'fail', 3000);
	expect('T7', 'the red goes', api.tutorialState(placeOf(uri)).view?.wash === 'fail', false);
	const sfxBefore = api.tutorialState(placeOf(uri)).progress.sfx;
	const off = await api.tutorialAction(placeOf(uri), 'sfx');
	// The page's report of the sounds it played, once it has taken the setting.
	const played = (await steady(() => api.tutorialState(placeOf(uri)).view?.sfx.length, 2000, 300)) ?? 0;
	expect('T8', 'Sound effects off is kept', off.progress.sfx, !sfxBefore);
	await api.tutorialVerify(placeOf(uri));
	await until(() => api.tutorialState(placeOf(uri)).view?.wash === 'fail', 5000);
	// Nothing to wait for: the check is that no buzz comes with the red.
	await sleep(500);
	out.sfx = { before: sfxBefore, progress: off.progress.sfx, played: api.tutorialState(placeOf(uri)).view?.sfx.slice(played) };
	expect('T8', 'a wrong Verify with sounds off plays no buzz', api.tutorialState(placeOf(uri)).view?.sfx.length, played);
	expect('T8', 'a wrong Verify still shows the red wash', api.tutorialState(placeOf(uri)).view?.wash, 'fail');
	await api.tutorialAction(placeOf(uri), 'sfx');
	expect('T8', 'a second click turns the sounds back on', api.tutorialState(placeOf(uri)).progress.sfx, sfxBefore);
	expect('T11', 'demo.strudel has no HUD', api.tutorialState(placeOf(demo)).view, undefined);
	expect('T11', 'demo.strudel is not a stage', api.tutorialState(placeOf(demo)).stage, undefined);
	return out;
}
