// Steps of the integration test: the song tab's Arrangement and Session modes.
import * as vscode from 'vscode';
import { type Ctx, sleep } from './context';

/** demo.strudel in the Arrangement and the Session, a scene launch and clip launches. */
export async function runArrangement(t: Ctx): Promise<void> {
	const { api, steps, demo, save, until, shot } = t;
	// 2a3g. The song tab's Arrangement and Session modes, on demo.strudel while it plays. The sections and their names,
	// the lanes and clips the engine sampled, the playhead, and a scene launch in Session mode that should land on the
	// start of its section at the next bar line. Pictures of both modes.
	{
		const results: Record<string, unknown> = {};
		steps.arrangement = results;
		try {
			const sampledFor = (song: string) =>
				until(() => {
					const now = api.arrangement();
					return now.song?.endsWith(song) === true && now.sampled && now.lanes.some((lane) => lane.clips > 0);
				}, 40000);
			const summary = () => {
				const now = api.arrangement();
				return {
					song: now.song,
					sections: now.sections,
					tracks: now.tracks.length,
					lanes: now.lanes.length,
					clips: now.lanes.reduce((sum, lane) => sum + lane.clips, 0),
					perLane: now.lanes.map((lane) => `${lane.chain}:${lane.clips}`),
					sampleMs: now.ms,
				};
			};
			const playhead = async () => {
				const first = (await api.arrangementShow('arrangement'))?.playhead;
				let second = first;
				await until(async () => (second = (await api.arrangementShow('arrangement'))?.playhead) !== first, 4000);
				return { first, second, moves: first !== undefined && second !== undefined && second !== first };
			};
			await api.arrangementShow('arrangement');
			await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
			results.demoSampled = await sampledFor('demo.strudel');
			results.demo = summary();
			results.demoPlayhead = await playhead();
			results.demoState = api.arrangement().state;
			await shot('arrangement');

			// A launch of scene 3 (BREAK, from bar 5): queued until the next bar line, then the song plays from the
			// section's start. `jump.at` is the bar line on the old timeline; the clock after it is in the section.
			const target = 2;
			results.session = await api.arrangementShow('session');
			// The pictures are taken before the launch and after its checks: a picture takes longer than a section of 2 bars.
			await shot('session');
			const clockBefore = api.controls()?.clock?.cycle;
			api.arrangementMessage({ type: 'launch', section: target });
			const queued = await until(() => api.arrangement().jumps.some((jump) => jump.state === 'queued' && jump.section === target), 5000);
			const queuedState = await api.arrangementShow('session');
			const landed = await until(() => api.arrangement().jumps.some((jump) => jump.state === 'landed' && jump.section === target), 10000);
			const jump = api.arrangement().jumps.find((j) => j.state === 'queued' && j.section === target);
			// Music Controls' clock follows the jump with its next tick.
			await until(() => inSection(t, target), 5000);
			const clockAfter = api.controls()?.clock?.cycle;
			const landedState = await api.arrangementShow('session');
			results.launch = {
				clockBefore,
				queued,
				queuedScene: queuedState?.queued,
				jump,
				// The bar line it waited for is the next one, or the one after when the scheduler had already queried past it.
				nextBar: jump !== undefined && clockBefore !== undefined && jump.at > clockBefore && jump.at - clockBefore <= 2.5,
				landed,
				clockAfter,
				inSection: inSection(t, target, clockAfter),
				playingScene: landedState?.playingScene,
			};
			await shot('session-landed');

			// One cell: the first part loops scene 1 from the next bar, the others follow the song; the same cell stops
			// it; a scene launch clears the launches.
			api.arrangementMessage({ type: 'launchClip', chain: 0, section: 1 });
			const launched = await until(() => api.arrangement().launches.some((l) => l.section === 1), 5000);
			const launchedState = await api.arrangementShow('session');
			await shot('session-clip');
			api.arrangementMessage({ type: 'launchClip', chain: 0 });
			const stopped = await until(() => api.arrangement().launches.some((l) => l.section === undefined), 5000);
			api.arrangementMessage({ type: 'launch', section: 0 });
			const cleared = await until(() => api.arrangement().launches.length === 0, 5000);
			results.clipLaunch = { launched, stopped, cleared, launches: api.arrangement().launches, healthy: launchedState?.mode === 'session' };
			results.held = await sceneStays(t);
			arrangementChecks(t, results);
			await liveKeys(t, demo);
			results.toggle = await laneToggle(t, demo);
			results.launchStopped = await launchWhileStopped(t, demo);
			await api.arrangementShow('arrangement');
		} catch (error) {
			results.error = String(error);
		} finally {
			await vscode.commands.executeCommand('strdltn.stop');
			// The next steps want the demo playing again, and its code in its tab.
			await t.backToDemo();
			await vscode.commands.executeCommand('strdltn.view.strudel');
		}
		save();
	}
}

/** Whether the clock is in section `target`. The clock counts on when the song loops, so its bar is taken in the song. */
function inSection(t: Ctx, target: number, cycle = t.api.controls()?.clock?.cycle): boolean {
	const section = /@(\d+(?:\.\d+)?)\+(\d+(?:\.\d+)?)$/.exec(t.api.arrangement().sections[target] ?? '');
	const length = t.api.controls()?.lengthCycles;
	if (!section || cycle === undefined || !length) return false;
	const bar = cycle % length;
	return bar >= Number(section[1]) && bar < Number(section[1]) + Number(section[2]);
}

type Results = Record<string, unknown>;
const at = (value: unknown, key: string): unknown => (value && typeof value === 'object' ? (value as Results)[key] : undefined);

/** The scene that was launched last (of 2 bars) plays again and again, until Back to Arrangement. */
async function sceneStays(t: Ctx): Promise<Results> {
	const { api, until } = t;
	await until(() => inSection(t, 0), 5000);
	const cps = api.controls()?.clock?.cps ?? 0.5;
	// Longer than the scene: a song that went on would be in the next one. Nothing reports that it stayed.
	await sleep((3 / cps) * 1000);
	const stayed = inSection(t, 0);
	api.arrangementMessage({ type: 'release' });
	const released = await until(() => api.arrangement().jumps.some((jump) => jump.state === 'released'), 3000);
	const wentOn = await until(() => inSection(t, 1), (4 / cps) * 1000);
	return { stayed, released, wentOn };
}

/** Space with a cursor, the loop brace and a time command, as the Arrangement's page sends them. */
async function liveKeys(t: Ctx, song: vscode.Uri): Promise<void> {
	const { api, until, expect, expectTrue, restore, text } = t;
	const original = await text(song);
	const bar = () => (api.controls()?.clock?.cycle ?? -1) % (api.controls()?.lengthCycles ?? 1);
	try {
		api.arrangementMessage({ type: 'loop', loop: { start: 5, bars: 1, on: true } });
		api.arrangementMessage({ type: 'play', cycle: 5 });
		expectTrue('AR5', 'the song goes to the bar of the cursor', await until(() => bar() >= 5 && bar() < 6, 5000));
		const cps = api.controls()?.clock?.cps ?? 0.5;
		// Longer than the loop. Nothing reports that the song stayed in it.
		await sleep((2.5 / cps) * 1000);
		expectTrue('AR6', 'the loop brace keeps the song in its bars', bar() >= 5 && bar() < 6.2);
		api.arrangementMessage({ type: 'loop' });
		expectTrue('AR6', 'without it the song plays on', await until(() => bar() < 5 || bar() >= 6.3, 8000));
		api.arrangementMessage({ type: 'timeEdit', op: 'repeat', from: 0, to: 2, at: 2 });
		await until(() => songEnd(api.arrangement().sections) === 10, 5000);
		expect('AR7', 'two bars again make the song two bars longer', songEnd(api.arrangement().sections), 10);
	} finally {
		await restore(song, original);
	}
}

/** The bar after the last of a list of sections (`DROP@6+2`). */
const songEnd = (sections: string[]): number => {
	const [, start, bars] = /@(\d+(?:\.\d+)?)\+(\d+(?:\.\d+)?)$/.exec(sections.at(-1) ?? '') ?? [];
	return Number(start) + Number(bars);
};

/** A1, A5, A6, A9 to A11 and W2 from what the step recorded. */
function arrangementChecks(t: Ctx, results: Results): void {
	const { expect, expectTrue } = t;
	const song = results.demo as { sections?: string[]; lanes?: number; clips?: number } | undefined;
	const labels = (song?.sections ?? []).map((s) => s.split('@')[0]);
	expect('A1', 'the demo is sampled with clips in its lanes', results.demoSampled, true);
	expect('A1', 'the four sections by their names', labels, ['BASSES', 'KICK', 'BREAK', 'DROP']);
	expect('A1', 'a lane per part', song?.lanes, 7);
	expectTrue('A1', 'the lanes have clips', (song?.clips ?? 0) > 0);
	expect('W2', 'the Arrangement of the playing demo moves its playhead (the sound goes on)', at(results.demoPlayhead, 'moves'), true);
	expect('A5', 'Session shows in the song tab', at(results.session, 'mode'), 'session');
	expectTrue('A5', 'the Session grid has filled cells', ((at(results.session, 'cells') as number) ?? 0) > 0);
	const launch = results.launch as Results | undefined;
	expect('A6', 'a scene launch is queued, then lands', [launch?.queued, launch?.landed], [true, true]);
	expect('A6', 'it waits for the next bar line', launch?.nextBar, true);
	expect('A6', 'after it the clock is in the section', launch?.inSection, true);
	expect('A6', 'the scene that plays is the launched one', launch?.playingScene, 2);
	const clips = results.clipLaunch as Results | undefined;
	expect('A9', 'a cell launches its part', clips?.launched, true);
	expect('A10', 'the same cell stops it', clips?.stopped, true);
	expect('A11', 'a scene launch takes every part back to the song', clips?.cleared, true);
	const held = results.held as Results | undefined;
	expect('A6', 'a launched scene plays again and again', held?.stayed, true);
	expect('A6', 'after Back to Arrangement the song plays on', [held?.released, held?.wentOn], [true, true]);
}

/** A4: M, then S, on a lane header writes `_` and `S` on the part's label, and again takes them off. */
async function laneToggle(t: Ctx, song: vscode.Uri): Promise<Results> {
	const { api, text, textLf, changes, restore, expect } = t;
	const original = await text(song);
	const chain = api.arrangement().lanes[0]?.chain ?? '';
	const name = chain.replace(/^[_S]*\$/, '');
	const label = async () => (await textLf(song)).split('\n').find((line) => new RegExp(`^[_S]*\\$${name}:`).test(line))?.split(':')[0];
	const out: Results = { chain };
	try {
		for (const [key, button] of [['mute1', 'mute'], ['mute2', 'mute'], ['solo1', 'solo'], ['solo2', 'solo']] as const) {
			out[key] = await changes(label, () => api.arrangementMessage({ type: 'toggle', chain: 0, button }), 3000);
		}
	} finally {
		await restore(song, original);
	}
	expect('A4', 'M on the lane header writes _ on the label', out.mute1, `_$${name}`);
	expect('A4', 'M again takes it off', out.mute2, `$${name}`);
	expect('A4', 'S writes S on the label', out.solo1, `S$${name}`);
	expect('A4', 'S again takes it off', out.solo2, `$${name}`);
	return out;
}

/** A7: Stop, then a scene button: the song starts in that section and the tab stays on the Session. */
async function launchWhileStopped(t: Ctx, song: vscode.Uri): Promise<Results> {
	const { api, session, until, shot, expect, expectTrue } = t;
	await api.arrangementShow('session');
	await vscode.commands.executeCommand('strdltn.stop');
	await until(() => session('editor', song)?.started === false, 5000);
	const target = 1;
	const stoppedAt = api.controls()?.clock?.cycle;
	api.arrangementMessage({ type: 'launch', section: target });
	const started = await until(() => session('editor', song)?.started === true, 15000);
	// Shorter than the 3.5 s a song that started at bar 1 needs to reach the section by itself: that would be a wrong start.
	const landed = await until(() => api.controls()?.clock?.cycle !== stoppedAt && inSection(t, target), 2500);
	const clock = api.controls()?.clock?.cycle;
	const out = { started, clock, section: api.arrangement().sections[target], inSection: landed, mode: api.arrangement().state?.mode };
	await shot('session-launch-stopped');
	expect('A7', 'a scene button while stopped starts the song', started, true);
	expectTrue('A7', 'the song goes straight to that section', landed);
	expect('A7', 'the song tab stays on the Session', out.mode, 'session');
	return out;
}
