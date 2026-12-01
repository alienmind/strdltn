// Steps of the integration test: the song tab's Arrangement and Session modes.
import * as vscode from 'vscode';
import { type Ctx, EDITOR, sleep } from './context';

/** demo.strudel and examples/12-video.strudel in the Arrangement and the Session, a scene launch and clip launches. */
export async function runArrangement(t: Ctx): Promise<void> {
	const { api, steps, folder, demo, save, until, has, shot } = t;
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
				await sleep(2000);
				const second = (await api.arrangementShow('arrangement'))?.playhead;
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
			await sleep(1500);
			const jump = api.arrangement().jumps.find((j) => j.state === 'queued' && j.section === target);
			const clockAfter = api.controls()?.clock?.cycle;
			const section = /@(\d+(?:\.\d+)?)\+(\d+(?:\.\d+)?)$/.exec(api.arrangement().sections[target] ?? '');
			const start = section ? Number(section[1]) : undefined;
			const length = section ? Number(section[2]) : undefined;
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
				inSection: clockAfter !== undefined && start !== undefined && length !== undefined && clockAfter >= start && clockAfter < start + length,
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
			await api.arrangementShow('arrangement');
		} catch (error) {
			results.error = String(error);
		} finally {
			await vscode.commands.executeCommand('strdltn.stop');
			const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === video.toString());
			await vscode.window.tabGroups.close(open, true);
			await vscode.commands.executeCommand('vscode.openWith', demo, EDITOR);
			await sleep(800);
			// The next steps want the demo's code in its tab, and the demo playing again.
			await vscode.commands.executeCommand('strdltn.view.strudel');
			await vscode.commands.executeCommand('strdltn.play');
			await sleep(2000);
		}
		save();
	}
}
