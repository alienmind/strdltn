// Integration test that runs inside a real VS Code (see scripts/test-vscode.mjs).
// It drives the extension through its commands and reads what the webviews logged. Most steps record facts; the
// checks (m0/checks.ts) compare a fact with what should happen, and never stop the run.
// The steps are in m0/, one file per area, and run in this order: each leaves the demo playing for the next.
import { createRequire } from 'node:module';
import * as vscode from 'vscode';
import type { StrdltnApi } from '../extension/extension';
import { runArrangement } from './m0/arrangement';
import { runAudio } from './m0/audio';
import { runAutomation } from './m0/automation';
import { runBatchB } from './m0/batchB';
import { runBrowser } from './m0/browser';
import { runClipReading } from './m0/clipReading';
import { runClipEditors, runPartClips } from './m0/clips';
import { runSessionClips } from './m0/sessionClips';
import { createContext, type Ctx } from './m0/context';
import { type Snapshot, snapshotSongs } from './m0/workspaceSnapshot';
import { runControlSurfaces } from './m0/controlSurfaces';
import { runControlsEdits, runControlsWhilePlaying } from './m0/controls';
import { runDocShots } from './m0/docShots';
import { runDropRelay } from './m0/dropRelay';
import { runEditor } from './m0/editor';
import { runEditorFeatures } from './m0/editorFeatures';
import { runEnginePage } from './m0/enginePage';
import { runFiles, runHydra } from './m0/files';
import { runGesturesDevices } from './m0/gesturesDevices';
import { runGesturesViews } from './m0/gesturesViews';
import { runIdle } from './m0/idle';
import { runHostContract } from './m0/hostContract';
import { runHandControls } from './m0/handControls';
import { runInlineScopes } from './m0/inlineScopes';
import { runLiveArm } from './m0/liveArm';
import { runFirmware } from './m0/firmware';
import { runMacros } from './m0/macros';
import { runMidiClips } from './m0/midiClips';
import { runMixerButtons, runMixerModel, runMixerPlaces } from './m0/mixer';
import { runNativeEditor } from './m0/nativeEditor';
import { runOneEngine } from './m0/oneEngine';
import { runPlugins } from './m0/plugins';
import { runPackImport } from './m0/packImport';
import { runPacks } from './m0/packs';
import { runPanels } from './m0/panels';
import { runSongSplit } from './m0/songSplit';
import { runRack } from './m0/rack';
import { runRackComponents } from './m0/rackComponents';
import { runRackDevices } from './m0/rackDevices';
import { runRackMore } from './m0/rackMore';
import { runRackPictures } from './m0/rackPictures';
import { runRackShared } from './m0/rackShared';
import { runQuantize } from './m0/quantize';
import { runStepsRows } from './m0/stepsRows';
import { runTransport } from './m0/transport';
import { runTutorial } from './m0/tutorial';
import { runTour } from './m0/tour';
import { runTyping } from './m0/typing';
import { runNoFolder } from './m0/noFolder';
import { runUnsavedSong } from './m0/unsavedSong';

/** A step kept outside src/: STRDLTN_TEST_STEP is a CommonJS file with `run(t)`, for a check of your own over your own songs. */
async function runStepFile(t: Ctx): Promise<void> {
	const file = process.env.STRDLTN_TEST_STEP;
	if (!file) throw new Error('STRDLTN_TEST_STEP names no file');
	await (createRequire(file)(file) as { run(t: Ctx): Promise<void> }).run(t);
}

const STEPS: [string, (t: Ctx) => Promise<void>][] = [
	['editor', runEditor],
	['mixerModel', runMixerModel],
	['controls', runControlsWhilePlaying],
	['mixerPlaces', runMixerPlaces],
	['mixerButtons', runMixerButtons],
	['controlsEdits', runControlsEdits],
	['dropRelay', runDropRelay],
	['panels', runPanels],
	['arrangement', runArrangement],
	['controlSurfaces', runControlSurfaces],
	['quantize', runQuantize],
	['clipEditors', runClipEditors],
	['partClips', runPartClips],
	['sessionClips', runSessionClips],
	['clipReading', runClipReading],
	['midiClips', runMidiClips],
	['songSplit', runSongSplit],
	['liveArm', runLiveArm],
	['automation', runAutomation],
	['macros', runMacros],
	['batchB', runBatchB],
	['tutorial', runTutorial],
	['tour', runTour],
	['rack', runRack],
	['rackMore', runRackMore],
	['rackComponents', runRackComponents],
	['rackPictures', runRackPictures],
	['rackDevices', runRackDevices],
	['rackShared', runRackShared],
	['typing', runTyping],
	['inlineScopes', runInlineScopes],
	['handControls', runHandControls],
	['editorFeatures', runEditorFeatures],
	['gesturesDevices', runGesturesDevices],
	['stepsRows', runStepsRows],
	['gesturesViews', runGesturesViews],
	['browser', runBrowser],
	['transport', runTransport],
	['idle', runIdle],
	['audio', runAudio],
	['enginePage', runEnginePage],
	['nativeEditor', runNativeEditor],
	['oneEngine', runOneEngine],
	['unsavedSong', runUnsavedSong],
	['hostContract', runHostContract],
	// A window without a folder: node scripts/test-vscode.mjs --no-folder
	['noFolder', runNoFolder],
	['plugins', runPlugins],
	['packs', runPacks],
	['packImport', runPackImport],
	['firmware', runFirmware],
	['files', runFiles],
	['docShots', runDocShots],
	['hydra', runHydra],
	['file', runStepFile],
];

/** Steps that run only when named. */
const ONLY_NAMED = ['hydra', 'file', 'noFolder'];

/**
 * The smoke suite (pnpm test:smoke): one step per area, the most used paths, for a check during the work. The editor
 * (load, play, an error and its fix), Music Controls, the Faders model as its buttons edit it, the Arrangement and
 * Session, the clip editors, the tour and the Rack. They run in the order of STEPS, each leaving the demo playing for the next.
 */
const SMOKE = ['editor', 'controls', 'mixerButtons', 'controlsEdits', 'arrangement', 'clipEditors', 'tour', 'rack', 'idle', 'oneEngine', 'unsavedSong', 'hostContract'];

/** The longest a step may take; the full run plays every example in one step, so it gets more. */
const STEP_LIMIT_MS = 4 * 60_000;
// audio: a gauge run (STRDLTN_AUDIO_WAIT, 64 bars) waits and plays for close to 4 minutes by itself.
const LONG_STEPS: Record<string, number> = { files: 20 * 60_000, file: 6 * 60 * 60_000, audio: 8 * 60_000 };

function withinLimit(work: Promise<void>, name: string): Promise<void> {
	const ms = LONG_STEPS[name] ?? STEP_LIMIT_MS;
	return Promise.race([work, new Promise<void>((_, reject) => setTimeout(() => reject(new Error(`step ${name} did not finish in ${ms / 1000} s`)), ms))]);
}

export async function run(): Promise<void> {
	const result: Record<string, unknown> = { vscode: vscode.version, steps: {} };
	const errors: Record<string, string> = {};
	let save = () => undefined as unknown;
	let songs: Snapshot | undefined;
	/** Seconds each step took, to see where a run spends its time. */
	const times: Record<string, number> = {};
	try {
		const extension = vscode.extensions.getExtension<StrdltnApi>('alienmind.strdltn')!;
		const api = await extension.activate();
		result.identity = api.identity;
		const t = createContext(api, result);
		songs = await snapshotSongs(t.folder);
		save = t.save;
		// The side bar shows [str]dltn's Browser, not the Explorer a new window opens with: the pictures
		// and the video show our views. The focus goes back to the editors.
		await vscode.commands.executeCommand('strdltn.browser.focus');
		await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup');
		// STRDLTN_TEST_ONLY=rackMore,liveArm runs those steps alone, to work on a failing area without the whole run.
		// STRDLTN_TEST_SMOKE=1 (pnpm test:smoke) runs the smoke suite.
		const named = process.env.STRDLTN_TEST_ONLY?.split(',').map((s) => s.trim()).filter(Boolean);
		const only = named?.length ? named : process.env.STRDLTN_TEST_SMOKE === '1' ? SMOKE : undefined;
		for (const [name, step] of STEPS.filter(([n]) => (only?.length ? only.includes(n) : !ONLY_NAMED.includes(n)))) {
			// A step that throws, or waits past its limit, is recorded and the next one runs: one broken area does not hide
			// the others, and a promise that never settles does not hang the run.
			console.log(`test: step ${name}`);
			const started = Date.now();
			await withinLimit(step(t), name).catch((error: unknown) => {
				errors[name] = String((error as Error)?.stack ?? error);
				result.errors = errors;
			});
			times[name] = Math.round((Date.now() - started) / 1000);
			result.stepSeconds = times;
			t.save();
		}
		result.finished = true;
		result.logs = api.sessions().map((s) => ({ mode: s.mode, uri: s.uri.split('/').pop(), logs: s.logs }));
	} catch (error) {
		result.error = String((error as Error)?.stack ?? error);
	}
	result.songsRestored = await songs?.restore().catch((error: unknown) => [String(error)]);
	// The runner closes a window that hangs on its way out after this (scripts/test-vscode.mjs).
	result.ended = true;
	save();
	// Revert rather than save: the test must not write to the template.
	await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor').then(undefined, () => undefined);
}
