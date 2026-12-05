// Part of the integration step `enginePage`: in browser mode the song keeps playing across a switch between the Strudel
// editor and VS Code's text editor (`strdltn.toggleMode`). The view that closes does not stop the page; the new view
// of the song takes it over at the page's cycle.
import * as vscode from 'vscode';
import type { EngineState } from '../../shared/engineControl';
import type { Ctx } from './context';

const pageState = async (t: Ctx) => (await t.api.engineState()) as EngineState | undefined;

/** One switch: the page never stops meanwhile, and its cycle goes on from where it was. */
async function switchOnce(t: Ctx): Promise<{ keptPlaying: boolean; cycleGoesOn: boolean; from: number; to: number }> {
	const from = (await pageState(t))?.cycle ?? 0;
	await vscode.commands.executeCommand('strdltn.toggleMode');
	let keptPlaying = true;
	// The handover lasts up to 4 s: the page is read through it, and a stop anywhere in it counts.
	const end = Date.now() + 5000;
	while (Date.now() < end) {
		if ((await pageState(t))?.started !== true) keptPlaying = false;
		await new Promise((resolve) => setTimeout(resolve, 250));
	}
	const to = (await pageState(t))?.cycle ?? 0;
	return { keptPlaying, cycleGoesOn: to > from + 1, from: Math.round(from * 10) / 10, to: Math.round(to * 10) / 10 };
}

export async function runPageSwitch(t: Ctx, song: vscode.Uri, results: Record<string, unknown>): Promise<void> {
	await t.until(async () => (await pageState(t))?.started === true, 15000);
	results.toText = await switchOnce(t);
	results.textInFront = vscode.window.activeTextEditor?.document.uri.toString() === song.toString();
	results.toStrudel = await switchOnce(t);
	results.strudelPlays = await t.until(() => t.session('editor', song)?.started === true, 5000);
}

export function checkPageSwitch(t: Ctx, r: Record<string, unknown>): void {
	const toText = r.toText as { keptPlaying?: boolean; cycleGoesOn?: boolean } | undefined;
	const toStrudel = r.toStrudel as { keptPlaying?: boolean; cycleGoesOn?: boolean } | undefined;
	t.expectTrue('ENGINE', 'the song plays on in the page from the Strudel editor to the text editor', toText?.keptPlaying && toText.cycleGoesOn);
	t.expectTrue('ENGINE', 'the song plays on in the page from the text editor to the Strudel editor', toStrudel?.keptPlaying && toStrudel.cycleGoesOn);
	t.expect('ENGINE', 'the Strudel editor shows the song playing after the switch back', r.strudelPlays, true);
}
