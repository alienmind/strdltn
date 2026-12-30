// Steps of the integration test: the clip editors and several clips per part.
import * as vscode from 'vscode';
import { setEuclid, toggleStep } from '../../shared/steps';
import type { ClipGesture } from '../../shared/clipEdit';
import { clipEditorChecks, partClipChecks } from './clipReading';
import { type Ctx, EDITOR } from './context';
import { placeOf } from '../../host/vscode/places';

/** The piano roll and the step sequencer on a scratch song, an edit through each, scale lock. */
export async function runClipEditors(t: Ctx): Promise<void> {
	const { api, steps, folder, save, session, until, has, problems, textLf, shot, evaluation } = t;
	// 2a3h. Clip editors: a small song with a melody part and a drum part. The piano roll and the step
	// sequencer open through the API as their gutter buttons open them (a popup over the song tab), an edit goes in through each as their page
	// sends it, and we record the line after each write, that the song still plays without an error, and pictures.
	{
		const results: Record<string, unknown> = {};
		steps.clips = results;
		const file = vscode.Uri.joinPath(folder, 'zz-clip-test.strudel');
		const song = ['setcpm(120/4)', 'const SCALE = "c:major"', '$lead: note("c3 e3 g3 b3").s("sawtooth").lpf(1200).gain(.5)', '$drums: s("bd*4, ~ sd ~ sd")', ''].join('\n');
		const lineOf = async (label: string) => (await textLf(file)).split('\n').find((line) => line.startsWith(`${label}:`));
		const clip = (label: string) => api.clips().find((c) => c.label === label);
		const healthy = () => {
			const s = session('editor', file);
			return { started: s?.started, error: s?.error, problems: problems('editor', file).slice(-5) };
		};
		try {
			await vscode.commands.executeCommand('strdltn.stop');
			await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(song));
			await vscode.commands.executeCommand('vscode.openWith', file, EDITOR);
			await until(() => has('editor', file, 'local samples'), 30000);
			await vscode.commands.executeCommand('strdltn.play');
			await until(() => !!session('editor', file)?.started, 20000);

			results.leadOpened = await api.clipOpen(placeOf(file), '$lead');
			// The tab asks the engine what the part plays; the answer comes with the next model.
			await until(() => (clip('$lead')?.model?.played?.length ?? 0) > 0, 8000);
			const lead = clip('$lead');
			results.lead = { visible: lead?.visible, editable: lead?.model?.editable, reason: lead?.model?.reason, notes: lead?.model?.melody?.notes.length, played: lead?.model?.played?.length, cycles: lead?.model?.cycles };
			await shot('pianoroll');
			// Shorten b3 to an eighth and add d4 after it: "c3 e3 g3 b3" becomes "c3@2 e3@2 g3@2 b3 d4".
			const notes = (lead?.model?.melody?.notes ?? []).map((n) => (n.pitch === 59 ? { ...n, length: 0.125 } : n));
			notes.push({ start: 0.875, length: 0.125, pitch: 62, velocity: 1, chance: 1 });
			// clipMessage resolves after the write; the clip's model is read from the text on every call.
			await api.clipMessage('$lead', { type: 'notes', notes, velocity: false });
			results.leadLine = await lineOf('$lead');
			results.leadWrites = clip('$lead')?.writes;
			results.leadRefused = clip('$lead')?.refused;
			await evaluation();
			results.leadAfter = await api.clipShow('$lead');
			results.leadHealthy = healthy();
			await shot('pianoroll-edited');

			// Scale lock: the line to degrees of the song scale (`.scale(SCALE)`), then back to note names.
			await api.clipMessage('$lead', { type: 'scaleLock', scale: 'c:major', follow: true });
			results.scaleLine = await lineOf('$lead');
			await evaluation();
			results.scaleAfter = await api.clipShow('$lead');
			results.scaleHealthy = healthy();
			await shot('pianoroll-scale');
			await api.clipMessage('$lead', { type: 'scaleLock' });
			results.unscaleLine = await lineOf('$lead');
			results.scaleRefused = clip('$lead')?.refused;

			results.drumsOpened = await api.clipOpen(placeOf(file), '$drums');
			await until(() => (clip('$drums')?.model?.played?.length ?? 0) > 0, 8000);
			const drums = clip('$drums')?.model?.drums;
			// `groups`: every drum part of the song, as the step sequencer shows them together.
			results.drums = { rows: drums?.rows.map((r) => r.sound), steps: drums?.steps, played: clip('$drums')?.model?.played?.length, groups: clip('$drums')?.model?.groups?.map((g) => g.label) };
			if (drums) {
				// The snare on step 15 too, then the kick as an Euclid ring of 3 over 8 turned by 2.
				await api.clipMessage('$drums', { type: 'drums', drums: toggleStep(drums, 1, 14) });
				results.drumsToggled = await lineOf('$drums');
				const now = clip('$drums')?.model?.drums;
				if (now) await api.clipMessage('$drums', { type: 'drums', drums: setEuclid(now, 0, 3, 8, 2) });
				results.drumsEuclid = await lineOf('$drums');
			}
			results.drumsWrites = clip('$drums')?.writes;
			results.drumsRefused = clip('$drums')?.refused;
			await evaluation();
			results.drumsAfter = await api.clipShow('$drums');
			results.drumsHealthy = healthy();
			await shot('stepsequencer');
			clipEditorChecks(t, results);
		} catch (error) {
			results.error = String(error);
		} finally {
			api.clipCloseAll();
			await vscode.commands.executeCommand('strdltn.stop');
			const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === file.toString());
			await vscode.window.tabGroups.close(open, true);
			await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
			await t.backToDemo();
		}
		save();
	}
}

/** A plain part placed by an arrange from the Arrangement, then launched from the Session. */
export async function runPartClips(t: Ctx): Promise<void> {
	const { api, steps, folder, save, session, until, changes, has, problems, textLf, shot, evaluation } = t;
	// 2a3h2. A plain part edited from the Arrangement: its first cut moves it into a const with an arrange over it in its
	// place (strdltn.arrangementStyle "arrange", the default), a drag rewrites the arrange's entries, a new clip is
	// refused, and the part launched from the Session. We
	// record the line after each write, the runs the view draws, the launch, and that the song still plays.
	{
		const results: Record<string, unknown> = {};
		steps.partClips = results;
		const file = vscode.Uri.joinPath(folder, 'zz-part-clips.strudel');
		const song = ['setcpm(120/4)', '// @length 8', '$bass: note("c2 eb2 g2 bb2").s("sawtooth").lpf(800).gain(.5)', '$drums: s("bd*4, hh*8")', ''].join('\n');
		const text = async () => (await textLf(file)).split('\n').filter((line) => /^(const (BASS|bass)|\$bass)/.test(line));
		const healthy = () => {
			const s = session('editor', file);
			return { started: s?.started, error: s?.error, problems: problems('editor', file).slice(-5) };
		};
		const gesture = (gesture: ClipGesture) => changes(text, () => api.arrangementMessage({ type: 'clipEdit', chain: 0, gesture }), 4000);
		try {
			await vscode.commands.executeCommand('strdltn.stop');
			await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(song));
			await vscode.commands.executeCommand('vscode.openWith', file, EDITOR);
			await until(() => has('editor', file, 'local samples'), 30000);
			await vscode.commands.executeCommand('strdltn.play');
			await until(() => !!session('editor', file)?.started, 20000);
			await api.arrangementShow('arrangement');
			// A gesture works on the lanes the Arrangement has sampled for this song.
			await until(() => api.arrangement().song?.endsWith('zz-part-clips.strudel') === true && api.arrangement().lanes.some((lane) => lane.chain === '$bass'), 10000);
			results.converted = await gesture({ op: 'delete', start: 4, bars: 4 });
			results.moved = await gesture({ op: 'move', start: 0, bars: 4, to: 2 });
			results.added = await gesture({ op: 'add', text: 'g2 bb2 c3 bb2' });
			results.lane = api.arrangement().lanes.find((lane) => lane.chain === '$bass');
			results.afterEdits = healthy();
			await shot('arrangement-clips');
			results.session = await api.arrangementShow('session');
			api.arrangementMessage({ type: 'launchClip', chain: 0, section: 0 });
			results.launched = await until(() => api.arrangement().launches.some((l) => l.chain === '$bass'), 8000);
			await evaluation();
			results.launches = api.arrangement().launches;
			// The meters flow only to a Faders view in sight: show it, then read a frame that came after.
			t.allStrips();
			await api.mixerShow([]);
			const framesBefore = api.mixer().scopeFrames;
			await until(() => api.mixer().scopeFrames > framesBefore + 2, 3000);
			results.bassLevel = api.mixer().meterPeaks['$bass'];
			results.afterLaunch = healthy();
			partClipChecks(t, results);
			await shot('session-clips');
		} catch (error) {
			results.error = String(error);
		} finally {
			await vscode.commands.executeCommand('strdltn.stop');
			const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === file.toString());
			await vscode.window.tabGroups.close(open, true);
			await vscode.workspace.fs.delete(file).then(undefined, () => undefined);
			await t.backToDemo();
		}
		save();
	}
}
