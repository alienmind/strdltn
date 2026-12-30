// Steps of the integration test: render to .mid and recording into a clip.
import * as vscode from 'vscode';
import { must } from '../../shared/must';
import { readSmf } from '../../shared/smf';
import { midiClipChecks, stopDuringRecord } from './recordStop';
import { type Ctx, EDITOR, sleep } from './context';
import { placeOf } from '../../host/vscode/places';

/** Render of the song and of a part, read back, then a recording into each clip. */
export async function runMidiClips(t: Ctx): Promise<void> {
	const { api, steps, folder, save, session, until, has, problems, textLf, shot } = t;
	// 2a3i. MIDI clips (#17, #18): a small song with a melody part and a drum part. Render to .mid of the whole song
	// (while stopped: the engine evaluates without playing) and of one part, read back with our SMF reader; then a
	// recording into each clip, with note ons injected through the MIDI bridge as a MIDI input would send them
	// (`midiInject`), and we record the lines after the writes and that the song still plays without an error.
	{
		const results: Record<string, unknown> = {};
		steps.midiClips = results;
		const file = vscode.Uri.joinPath(folder, 'zz-midi-test.strudel');
		const mids = [vscode.Uri.joinPath(folder, 'zz-midi-test.mid'), vscode.Uri.joinPath(folder, 'zz-midi-test.lead.mid')];
		const song = ['setcps(0.5)', '$lead: note("c3 e3 g3 b3").s("sawtooth").lpf(1200).gain(.5)', '$drums: s("bd*4, ~ sd ~ sd")', ''].join('\n');
		const lineOf = async (label: string) => (await textLf(file)).split('\n').find((line) => line.startsWith(`${label}:`));
		const clip = (label: string) => api.clips().find((c) => c.label === label);
		const healthy = () => {
			const s = session('editor', file);
			return { started: s?.started, error: s?.error, problems: problems('editor', file).slice(-5) };
		};
		const inspect = async (uri: vscode.Uri) => {
			try {
				const bytes = await vscode.workspace.fs.readFile(uri);
				const smf = readSmf(bytes);
				return { bytes: bytes.length, header: [...bytes.slice(0, 14)], format: smf.format, ppq: smf.ppq, tracks: smf.tracks.map((t) => ({ name: t.name, noteOns: t.noteOns })) };
			} catch (error) {
				return { error: String(error) };
			}
		};
		/** Waits, in short steps, until the recording of `label` hears cycle `target`. */
		const heardAt = async (label: string, target: number) => {
			const end = Date.now() + 6000;
			while (Date.now() < end) {
				const r = clip(label)?.record;
				if (!r || r.phase === 'off' || (r.now ?? -1) >= target) return r?.now;
				await sleep(15);
			}
			return undefined;
		};
		/** Arms the recording of `label`, plays `notes` ([cycle in the recording, pitch]) into it, and waits for the write. */
		const recordInto = async (label: string, overdub: boolean, snap: number, notes: [number, number][]) => {
			const out: Record<string, unknown> = {};
			const writes = clip(label)?.writes ?? 0;
			await api.browserMessage({ type: 'overdub', on: overdub });
			await api.browserMessage({ type: 'recordInput', input: 'all' });
			await api.clipMessage(label, { type: 'record', on: true, snap });
			out.armed = clip(label)?.record.phase;
			// In short steps: the first note is due a sixteenth after the recording starts.
			const armedUntil = Date.now() + 15000;
			while (clip(label)?.record.phase !== 'recording' && clip(label)?.record.phase !== 'off' && Date.now() < armedUntil) await sleep(15);
			out.recording = clip(label)?.record.phase === 'recording';
			const r = clip(label)?.record;
			out.window = { start: r?.start, end: r?.end };
			const sent: number[] = [];
			for (const [at, pitch] of notes) {
				const heard = await heardAt(label, (r?.start ?? 0) + at);
				if (heard !== undefined) sent.push(Math.round(heard * 1000) / 1000);
				api.midiInject('strdltn test', [0x90, pitch, 100]);
				// How long the key is held: the note's length.
				await sleep(120);
				api.midiInject('strdltn test', [0x80, pitch, 0]);
			}
			out.sentAt = sent;
			out.heard = (clip(label)?.record.notes.length ?? 0) + (clip(label)?.record.hits.length ?? 0);
			out.ended = await until(() => clip(label)?.record.phase === 'off', 10000);
			await until(() => (clip(label)?.writes ?? 0) > writes || !!clip(label)?.refused, 4000);
			out.result = clip(label)?.record.result;
			out.line = await lineOf(label);
			out.writes = clip(label)?.writes;
			out.refused = clip(label)?.refused;
			return out;
		};
		try {
			await vscode.commands.executeCommand('strdltn.stop');
			await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(song));
			await vscode.commands.executeCommand('vscode.openWith', file, EDITOR);
			await until(() => has('editor', file, 'local samples'), 30000);

			// The whole song, 4 bars: 16 lead notes, 24 drum hits. Then the lead alone, 2 bars: 8 notes.
			results.song = await api.midiRender(placeOf(file), undefined, 4);
			results.songFile = await inspect(must(mids[0], 'the song .mid'));
			results.part = await api.midiRender(placeOf(file), '$lead', 2);
			results.partFile = await inspect(must(mids[1], 'the part .mid'));

			await vscode.commands.executeCommand('strdltn.play');
			await until(() => !!session('editor', file)?.started, 20000);
			results.leadOpened = await api.clipOpen(placeOf(file), '$lead');
			// d4 f4 a4 c5, one on each beat of the recorded bar: replaces "c3 e3 g3 b3".
			results.lead = await recordInto('$lead', false, 4, [
				[0.02, 62],
				[0.27, 65],
				[0.52, 69],
				[0.77, 72],
			]);
			results.drumsOpened = await api.clipOpen(placeOf(file), '$drums');
			// Overdub: a kick on the second sixteenth and a snare on the last one, added to "bd*4, ~ sd ~ sd".
			results.drums = await recordInto('$drums', true, 16, [
				[0.0625, 36],
				[0.9375, 38],
			]);
			await t.evaluation();
			results.healthy = healthy();
			await shot('clip-recorded');
			midiClipChecks(t, results);
			results.stopDuringRecord = await stopDuringRecord(t, file, clip);
		} catch (error) {
			results.error = String(error);
		} finally {
			api.clipCloseAll();
			await vscode.commands.executeCommand('strdltn.stop');
			const open = vscode.window.tabGroups.all.flatMap((group) => group.tabs).filter((tab) => (tab.input as { uri?: vscode.Uri })?.uri?.toString() === file.toString());
			await vscode.window.tabGroups.close(open, true);
			for (const uri of [file, ...mids]) await vscode.workspace.fs.delete(uri).then(undefined, () => undefined);
			await t.backToDemo();
		}
		save();
	}
}
