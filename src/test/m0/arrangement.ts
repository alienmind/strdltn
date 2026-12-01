// Steps of the integration test: the song tab's Arrangement and Session modes.
import * as vscode from 'vscode';
import { type Ctx, EDITOR } from './context';

/** demo.strudel and examples/12-video.strudel in the Arrangement and the Session, a scene launch and clip launches. */
export async function runArrangement(t: Ctx): Promise<void> {
	const { api, steps, folder, save, until, has, shot } = t;
	// 2a3g. The song tab's Arrangement and Session modes (DAW-10): demo.strudel while it plays, then
	// examples/12-video.strudel. The sections and their names, the lanes and clips the engine sampled, the playhead, and
	// a scene launch in Session mode that should land on the start of its section at the next bar line. Pictures of
	// both modes.
	{
		const results: Record<string, unknown> = {};
		steps.arrangement = results;
		const video = vscode.Uri.joinPath(folder, 'examples', '12-video.strudel');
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
			await shot('arrangement-demo');
			await vscode.commands.executeCommand('strdltn.stop');

			await vscode.commands.executeCommand('vscode.openWith', video, EDITOR);
			await until(() => has('editor', video, 'local samples'), 30000);
			await vscode.commands.executeCommand('strdltn.play');
			await until(() => has('editor', video, 'report:'), 30000);
			// The new tab opens on the code: its viewport goes to the Arrangement.
			await api.arrangementShow('arrangement');
			await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
			results.videoSampled = await sampledFor('12-video.strudel');
			results.video = summary();
			results.videoPlayhead = await playhead();
			results.videoState = api.arrangement().state;
			await shot('arrangement');

			// A launch of scene 5 (DROP, from bar 51): queued until the next bar line, then the song plays from the
			// section's start. `jump.at` is the bar line on the old timeline; the clock after it is in the section.
			const target = 4;
			results.session = await api.arrangementShow('session');
			const clockBefore = api.controls()?.clock?.cycle;
			api.arrangementMessage({ type: 'launch', section: target });
			const queued = await until(() => api.arrangement().jumps.some((jump) => jump.state === 'queued' && jump.section === target), 5000);
			const queuedState = await api.arrangementShow('session');
			await shot('session');
			const landed = await until(() => api.arrangement().jumps.some((jump) => jump.state === 'landed' && jump.section === target), 10000);
			const jump = api.arrangement().jumps.find((j) => j.state === 'queued' && j.section === target);
			const section = /@(\d+(?:\.\d+)?)\+(\d+(?:\.\d+)?)$/.exec(api.arrangement().sections[target] ?? '');
			const start = section ? Number(section[1]) : undefined;
			const length = section ? Number(section[2]) : undefined;
			// Music Controls' clock follows the jump with its next tick.
			const within = (cycle?: number) => cycle !== undefined && start !== undefined && length !== undefined && cycle >= start && cycle < start + length;
			await until(() => within(api.controls()?.clock?.cycle), 5000);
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
				inSection: within(clockAfter),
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
			arrangementChecks(t, results);
			results.toggle = await laneToggle(t, video);
			results.launchStopped = await launchWhileStopped(t, video);
			await api.arrangementShow('arrangement');
		} catch (error) {
			results.error = String(error);
		} finally {
			await vscode.commands.executeCommand('strdltn.stop');
			const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === video.toString());
			await vscode.window.tabGroups.close(open, true);
			// The next steps want the demo playing again, and its code in its tab.
			await t.backToDemo();
			await vscode.commands.executeCommand('strdltn.view.strudel');
		}
		save();
	}
}

type Results = Record<string, unknown>;
const at = (value: unknown, key: string): unknown => (value && typeof value === 'object' ? (value as Results)[key] : undefined);

/** A1, A5, A6, A9 to A11 and W2 from what the step recorded. */
function arrangementChecks(t: Ctx, results: Results): void {
	const { expect, expectTrue } = t;
	const video = results.video as { sections?: string[]; lanes?: number; clips?: number } | undefined;
	const labels = (video?.sections ?? []).map((s) => s.split('@')[0]);
	expect('A1', '12-video is sampled with clips in its lanes', results.videoSampled, true);
	expect('A1', '12 sections, COUNTDOWN first and END last', [labels.length, labels[0], labels.at(-1)], [12, 'COUNTDOWN', 'END']);
	expectTrue('A1', 'a lane per part, with clips', (video?.lanes ?? 0) > 3 && (video?.clips ?? 0) > 0);
	expect('A1', 'the playhead moves', at(results.videoPlayhead, 'moves'), true);
	expect('W2', 'the Arrangement of the playing demo moves its playhead (the sound goes on)', at(results.demoPlayhead, 'moves'), true);
	expect('A5', 'Session shows in the song tab', at(results.session, 'mode'), 'session');
	expectTrue('A5', 'the Session grid has filled cells', ((at(results.session, 'cells') as number) ?? 0) > 0);
	const launch = results.launch as Results | undefined;
	expect('A6', 'a scene launch is queued, then lands', [launch?.queued, launch?.landed], [true, true]);
	expect('A6', 'it waits for the next bar line', launch?.nextBar, true);
	expect('A6', 'after it the clock is in the section', launch?.inSection, true);
	expect('A6', 'the scene that plays is the launched one', launch?.playingScene, 4);
	const clips = results.clipLaunch as Results | undefined;
	expect('A9', 'a cell launches its part', clips?.launched, true);
	expect('A10', 'the same cell stops it', clips?.stopped, true);
	expect('A11', 'a scene launch takes every part back to the song', clips?.cleared, true);
}

/** A4: M, then S, on a lane header writes `_` and `S` on the part's label, and again takes them off. */
async function laneToggle(t: Ctx, video: vscode.Uri): Promise<Results> {
	const { api, text, textLf, changes, restore, expect } = t;
	const original = await text(video);
	const chain = api.arrangement().lanes[0]?.chain ?? '';
	const name = chain.replace(/^[_S]*\$/, '');
	const label = async () => (await textLf(video)).split('\n').find((line) => new RegExp(`^[_S]*\\$${name}:`).test(line))?.split(':')[0];
	const out: Results = { chain };
	try {
		for (const [key, button] of [['mute1', 'mute'], ['mute2', 'mute'], ['solo1', 'solo'], ['solo2', 'solo']] as const) {
			out[key] = await changes(label, () => api.arrangementMessage({ type: 'toggle', chain: 0, button }), 3000);
		}
	} finally {
		await restore(video, original);
	}
	expect('A4', 'M on the lane header writes _ on the label', out.mute1, `_$${name}`);
	expect('A4', 'M again takes it off', out.mute2, `$${name}`);
	expect('A4', 'S writes S on the label', out.solo1, `S$${name}`);
	expect('A4', 'S again takes it off', out.solo2, `$${name}`);
	return out;
}

/** A7: Stop, then a scene button: the song starts in that section and the tab stays on the Session. */
async function launchWhileStopped(t: Ctx, video: vscode.Uri): Promise<Results> {
	const { api, session, until, shot, expect, expectTrue } = t;
	await api.arrangementShow('session');
	await vscode.commands.executeCommand('strdltn.stop');
	await until(() => session('editor', video)?.started === false, 5000);
	const target = 2;
	api.arrangementMessage({ type: 'launch', section: target });
	const started = await until(() => session('editor', video)?.started === true, 15000);
	await until(() => api.arrangement().jumps.some((j) => j.state === 'landed' && j.section === target), 10000);
	const section = /@(\d+(?:\.\d+)?)\+(\d+(?:\.\d+)?)$/.exec(api.arrangement().sections[target] ?? '');
	const within = (cycle?: number) => !!section && cycle !== undefined && cycle >= Number(section[1]) && cycle < Number(section[1]) + Number(section[2]);
	// Music Controls' clock follows the jump with its next tick.
	await until(() => within(api.controls()?.clock?.cycle), 5000);
	const clock = api.controls()?.clock?.cycle;
	const inSection = within(clock);
	const out = { started, clock, section: api.arrangement().sections[target], inSection, mode: api.arrangement().state?.mode };
	await shot('session-launch-stopped');
	expect('A7', 'a scene button while stopped starts the song', started, true);
	expectTrue('A7', 'the song goes straight to that section', inSection);
	expect('A7', 'the song tab stays on the Session', out.mode, 'session');
	return out;
}
