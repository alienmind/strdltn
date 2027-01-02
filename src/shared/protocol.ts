// Messages between the extension host and a webview. Both sides
// import this file.
import type { ActivityReport, FromArrangement, ToArrangement } from './arrangement';
import type { FunctionDoc } from './catalog';
import type { DeviceInfo, DeviceRequest } from './devices';
import type { InsertArgument } from './context';
import type { FirmwareCacheMap, FirmwareRuntime } from './firmware';
import type { LatencyHint } from './latency';
import type { MidiOut, MidiPorts } from './midi';
import type { RenderHap } from './midiRender';
import type { PackInfo } from './packs';
import type { PadLoad } from './padLoading';
import type { FromTake, ToTake } from './audioTake';
import type { PadsAsked, TapAsked } from './padSound';
import type { FromPlugins, ToPlugins } from './plugins';
import type { PartHit } from './rack/hits';
import type { LensHap } from './rack/lens';
import type { SampleFile } from './sampleClip';
import type { SyncUpdate } from './sync';
import type { HudPlace, TutorialAction, TutorialHud } from './tutorial';
import type { ClipLaunch, ClipLaunchView } from './clipLaunch';
import type { FromClipPopup, ToClipPopup } from './clipView';
import type { ControlsState } from './controls';
import type { EngineClock, EngineEvent } from './engineEvents';
import type { EvalTiming } from './quantize';
import type { FromStrip } from './strip';

/** 'editor': the webview is the editor of the file. 'stage': code hidden, visuals only. */
export type Mode = 'editor' | 'stage';

/** Sound name -> list of absolute URLs, the shape upstream `samples()` accepts. */
export type SampleMap = Record<string, string[]>;

/** One entry of the engine's sound list, as shown in the Sounds view. */
export interface SoundInfo {
	name: string;
	/** superdough's own type: 'sample', 'synth', 'soundfont', 'wavetable'... */
	type: string;
	/** Set by whoever loaded the sound. We use 'local' and, like strudel.cc, 'drum-machines'. */
	tag?: string;
	/** Number of variations (`name:0`, `name:1`...). 1 for a synth. */
	count: number;
	/** Names for the variations, when they have names: the firmwares of `vibefm1`. Then `name:<variation>` is typed. */
	variations?: string[];
	/**
	 * The files of a sample or wavetable, one per variation, as superdough has them (full
	 * addresses). A pitched map gives the files of its note closest to A3. For previews
	 * without the engine (src/shared/preview.ts).
	 */
	urls?: string[];
}

/** A VIBE FM (.wasm) or real FM-1 hardware (.fwsc) firmware. */
export interface FirmwareInfo {
	/** The firmware's own id, lower case. It is what follows `vibefm1:` or `fm1:` in a song. */
	id: string;
	name: string;
	author?: string;
	version?: string;
	license?: string;
	description?: string;
	runtime?: FirmwareRuntime;
	/** The .wasm or .fwsc, as a webview URL. */
	url: string;
}

/** How the Strudel editor looks. From the settings `strdltn.editor.*`, resolved by the host. */
export interface EditorSettings {
	/** The name of an upstream theme, as in `themes` of `@strudel/codemirror`. */
	theme: string;
	fontFamily: string;
	/** In pixels. */
	fontSize: number;
	/** Upstream's completion list while typing (`strdltn.editor.autocomplete`). */
	autocomplete: boolean;
	/** Frames a second of the visuals: 60, 30 or 15 (`strdltn.visuals.frameRate`). */
	frameRate: number;
	/** "Visuals in editor" (`strdltn.visuals.inEditor`): off, the song's tab draws no Hydra, no painters and no highlight. */
	visualsInEditor: boolean;
	/** The song sounds in the engine page, not here: the page evaluates and draws but makes no sound. */
	silent?: boolean;
	/** The output buffer of the page's AudioContext (`strdltn.engine.latency`), taken when the page makes it. */
	latency: LatencyHint;
	/** `strdltn.experimental.samplePrefetch`: the samples of the next bars are loaded before their first hit (src/webview/samplePrefetch.ts). */
	samplePrefetch?: boolean;
}

/** What a webview is doing, for the status bar. */
export interface EngineState {
	/** The scheduler runs. */
	started: boolean;
	/** `AudioContext.state`: 'running', 'suspended'... */
	audio: string;
	/** The overlay "Click to enable audio" is up. */
	needsClick: boolean;
}

/** A slider a MIDI knob moves: the CC, and its line (1-based) and code. CC and line name it (src/shared/mappings.ts). */
export interface MappingRow {
	cc: number;
	line: number;
	code: string;
}

export type ToWebview =
	/** The song's master plugins and what their pages say (src/shared/plugins.ts). */
	| ToPlugins
	/** From the engine that plays the song, for a page that only draws it. See src/shared/engineEvents.ts. */
	| EngineEvent
	/** `text` with `\n` line endings, as every text and offset between the two sides. `version` starts the sync, see src/shared/sync.ts. */
	| { type: 'init'; text: string; version: number; mode: Mode; samples: SampleMap; firmware: FirmwareInfo[]; settings: EditorSettings }
	| { type: 'settings'; settings: EditorSettings }
	/** Changes the host accepted, in order: the webview's own, confirmed, and everyone else's. */
	| { type: 'changes'; updates: SyncUpdate[] }
	/** The two sides could not be kept in step. The webview takes this text and version, and drops its unconfirmed changes. */
	| { type: 'reset'; text: string; version: number }
	| { type: 'samples'; samples: SampleMap }
	| { type: 'firmware'; firmware: FirmwareInfo[] }
	/** Which `firmware('https://...')` addresses of the song have a cached copy, and its URL. */
	| { type: 'firmwareCache'; map: FirmwareCacheMap }
	| { type: 'packs'; packs: PackInfo[] }
	/** `at: 'now'`: an edit from a view, heard at once; else the evaluation waits for the song's quantization (quantize.ts). */
	| { type: 'play'; at?: EvalTiming }
	/** `strdltn: Diagnostics`: the page logs its browser and audio state (src/webview/diagnose.ts). */
	| { type: 'diagnose' }
	/** `strdltn: Measure audio`: measures `bars` bars of the song as it plays (src/webview/audioProbePage.ts). Answered with `audioMeasured`. */
	| { type: 'measureAudio'; id: number; bars: number }
	/** Ends the measurement that runs now, with the whole bars it has. */
	| { type: 'measureAudioStop' }
	| { type: 'stop' }
	| { type: 'preview'; name: string; index: number; /** 0 to 1. */ level: number }
	/** A pad played by hand: heard at once, as its part sounds (src/webview/padTap.ts). */
	| ({ type: 'tap' } & TapAsked)
	/** The pads are on screen: fetch and decode their samples. */
	| ({ type: 'loadPads' } & PadsAsked)
	/** `bare` replaces `text` when the cursor is inside a string: the name alone, not a call. `bank` adds/updates `.bank("...")` when inserting inside `s("...")`. */
	| { type: 'insert'; text: string; bare?: string; argument?: InsertArgument; bank?: string }
	/** Puts the cursor at an offset of the code, from a click on a strip of the Mixer. */
	| { type: 'select'; offset: number }
	/** The song's central viewport: the code, the Arrangement or the Session (src/shared/viewHistory.ts). */
	| { type: 'viewMode'; mode: 'strudel' | 'arrangement' | 'session' }
	/** What the strip on top of the song shows (src/strip/strip.ts). */
	| { type: 'controls'; state: ControlsState }
	/** Collapse or Expand in the strip's menu: every part of the song folds, or everything unfolds. */
	| { type: 'foldParts'; fold: boolean }
	/** The answer to `functionDoc`: the reference of a function, or nothing when the name is none. */
	| { type: 'functionDoc'; id: number; doc?: FunctionDoc }
	/** A message of strdltn::Arrangement for the Arrangement or Session drawn in this page's viewport. */
	| { type: 'arrangement'; message: ToArrangement }
	/**
	 * A fader of the Mixer moved the slider whose number starts at `from` in the code. The
	 * sound changes at once and the number in the code follows. `value` is the text to write.
	 */
	| { type: 'sliderValue'; index: number; from?: number; value: string }
	/** The answer to `cacheFiles`. `base` is the address of the cached folder when every file is in it. */
	| { type: 'cachedFiles'; id: number; base?: string }
	/** A request of the Devices view for one of this engine's firmware copies. */
	| { type: 'device'; request: DeviceRequest }
	/** Record on: play if it does not, and record what plays. Off: stop recording and send the audio. */
	| { type: 'record'; on: boolean }
	/** A take of an input into a scene of the song (src/webview/audioTakes.ts). */
	| { type: 'take'; ask: ToTake }
	/** Render the song offline, `cycles` long, and send the audio. The song stops first. */
	| { type: 'render'; cycles: number }
	/** The MIDI ports of the machine, once the song uses MIDI and when they change. */
	| { type: 'midiPorts'; ports: MidiPorts }
	/** The answer to `midiPing`: the host's clock (`epochNow`) when it read the ping. */
	| { type: 'midiPong'; id: number; sent: number; now: number }
	/** A message from a MIDI input the song listens to. `at`: when the host read it (`epochNow`), for the latency measure. */
	| { type: 'midiIn'; port: string; bytes: number[]; at?: number }
	/** The part armed for recording plays input `port` while armed, as if it had `.midiin` (undefined: none). */
	| { type: 'midiMonitor'; chain?: number; port?: string }
	/** A VS Code command bound to an editing key (Ctrl+F...) asks CodeMirror to run its action. */
	| { type: 'editorAction'; action: EditorAction }
	/** Ctrl+Alt+K: the page answers `knobLearnAt` with the slider under its cursor. */
	| { type: 'knobLearn' }
	/** MAPPINGS in Music Controls: the song's MIDI mappings as a popup over the page. */
	| { type: 'mappings'; rows: MappingRow[] }
	/** The slider whose number starts at `from` waits for a CC (its knob button is red); undefined: none waits. */
	| { type: 'knobLearning'; from?: number }
	/** Answer to `wantEmuWasm`: webview URL of the cached fm1-emu `fm1_web.wasm`, if available. */
	| { type: 'emuWasm'; url?: string }
	/** Toggle the Master output safety limiter (`DynamicsCompressorNode`) on `destinationGain`. */
	| { type: 'limiter'; on: boolean }
	/** Jump the running scheduler to `cycle`. */
	| { type: 'seek'; cycle: number }
	/**
	 * A scene of the Session grid: jump to the start of section `section` at the next bar line, or at once (`now`), and
	 * stay in it. Answered with `jump`.
	 */
	| { type: 'launch'; section: number; now?: boolean }
	/** Back to Arrangement: no scene stays and no part is launched by hand any more, the song plays on. */
	| { type: 'release' }
	/** The loop brace of the Arrangement: these bars play again and again; none without `range`. */
	| { type: 'loop'; range?: { start: number; bars: number } }
	/** To a silent webview: the engine page's time line moved, its launched parts are at these cycles now. */
	| { type: 'clipsMoved'; launches: ClipLaunchView[] }
	/**
	 * One clip of the Session grid: part `chain` loops `section` from the next bar line, or stops there (nothing given).
	 * A clip `clip` of a part in clip form loops its run `span` of the song, or plays from `solo`, code evaluated beside
	 * the song when the clip has no run. `at`: the bar the engine page chose, for a silent webview that follows it.
	 * `refresh`: the clip plays already and its code changed, `solo` takes the place of what plays.
	 */
	| ({ type: 'launchClip'; at?: number; refresh?: true } & ClipLaunch)
	/** The Arrangement view is open (`on`): sample what each part plays after every evaluation, and now if the last sampling is old. */
	| { type: 'activity'; on: boolean }
	/**
	 * A Faders view in sight shows this song (`on`): read the meters and send `scopes`, of the whole mix and of the parts
	 * labelled `parts` (the strips shown; every part when not given). Otherwise no meter is read.
	 */
	| { type: 'meters'; on: boolean; parts?: string[] }
	/** Keep the main thread busy for `ms`: the host finds this page's process by its CPU time. */
	/** A clip editor asks what part `chain` (its label, `$#0` for the first `$:`) plays from cycle `from` for `cycles` cycles. */
	| { type: 'clipQuery'; id: number; chain: string; from: number; cycles: number }
	/**
	 * The Rack asks what the calls of a part did: `code` is the part's chain taken apart (src/shared/rack/lensCode.ts), run
	 * beside the song when `source` is the text this page evaluated last. `steps`: the calls asked about. Answered with
	 * `lensHaps`.
	 */
	| { type: 'lensQuery'; id: number; source: string; code: string; steps: number[]; from?: number }
	/** The clip window over the viewport: open it on a part (`title`), a message for it, or take it away. */
	| ToClipPopup
	/**
	 * Render to .mid: every hap with an onset that the parts `chains` (labels as `clipQuery` takes them; every part when
	 * undefined) play in [0, cycles). Answered with `midiHaps`. A song not evaluated yet is evaluated without playing.
	 */
	| { type: 'midiQuery'; id: number; chains?: string[]; cycles: number }
	/** Whether `code` plays the same notes as the song over [0, cycles), asked before a rewrite. Answered with `songCompared`. */
	| { type: 'compareSong'; id: number; code: string; cycles: number }
	/** Where the cursor of the Strudel editor is: answered with `cursor`. The sound hot-swap locks there. */
	| { type: 'askCursor'; id: number }
	/** The answer to `firmwareStoreRead`: the files a firmware stored before, by name. */
	| { type: 'firmwareStoreFiles'; id: number; files: Record<string, Uint8Array> }
	/** The tutorial HUD of a tutorial file (`tutorial/1-2.strudel`), whole; null takes it away. See src/shared/tutorial.ts. */
	| { type: 'tutorial'; hud: TutorialHud | null }
	/**
	 * Verify of the tutorial: evaluate the code as it is now (without starting a stopped song) and answer `tutorialHaps`
	 * with every hap of every part in [0, cycles), all fields of their values.
	 */
	| { type: 'tutorialQuery'; id: number; cycles: number }
	/** Ctrl+Alt+V: what the HUD's Verify button does. */
	| { type: 'tutorialVerify' }
	/**
	 * The Rack's filter curve is shown for the part tagged `chain` (`$lead`, `$#0`): send its spectrum about 20 times a
	 * second as `spectrum`. Undefined stops it.
	 */
	| { type: 'spectrum'; chains?: string[] };

/** One note or hit a part plays, for a clip editor: start and end in cycles of the song, and what it plays. */
export type { RenderHap };

export interface ClipHap {
	begin: number;
	end: number;
	/** MIDI number of `note` (a name or a number) or of `freq`. */
	note?: number;
	/** `s` with its sample number: `bd`, `bd:3`. */
	sound?: string;
	velocity?: number;
}

/** The editing actions of the Strudel editor that VS Code's keys reach through our commands. */
export type EditorAction = 'find' | 'replace' | 'gotoLine' | 'selectNextMatch' | 'selectAllMatches';

/**
 * The level of one chain at one moment, for the pump meter of the Mixer: it jumps by the
 * gain of each note the chain plays and decays between them. `chain` is the label as the
 * song writes it (`$kick`), `$#2` for the third anonymous `$:`, empty for a song without labels.
 */
export interface ScopeFrame {
	chain: string;
	level: number;
	/**
	 * The chain's real audio, left and right: the loudest sample of the last 50 ms in dBFS (0 is full scale, above 0
	 * clips at the speakers), null for silence. Read from a meter the engine puts after each of the chain's notes.
	 * `chain` is `@master` for the whole mix.
	 */
	peak?: [number | null, number | null];
}

export type FromWebview =
	| FromPlugins
	| { type: 'ready' }
	/** A message of the Arrangement or Session drawn in the viewport, for strdltn::Arrangement's host. */
	| { type: 'arrangement'; message: FromArrangement }
	/** The pointer rests on a name in the Strudel editor: its help, if it is a function. */
	| { type: 'functionDoc'; id: number; name: string }
	/** A click in a clip's popup moved the viewport to the code at this offset (`\n` line ends): a step of the history. */
	| { type: 'viewJump'; offset: number }
	/** An insert of the Browser is in the code: as the part `part`, or at the cursor. */
	| { type: 'inserted'; part?: string }
	/** The Arrangement or the Session shows beside the code too (src/webview/songPanes.ts), whatever the viewport shows. */
	| { type: 'songPanes'; shown: boolean }
	/** A button of the strip on top of the song. */
	| { type: 'strip'; ask: FromStrip }
	/** The webview's unconfirmed changes, on top of `version`. Dropped by the host when it has moved on. */
	| { type: 'push'; version: number; updates: SyncUpdate[] }
	| { type: 'state'; state: EngineState }
	/** An evaluation ended. Without `error` it went well. `from` and `to` are offsets in the code. `code` is what was evaluated, sent by a silent page only. */
	/** `code` and `at` only from a silent webview: the engine page evaluates the same code, landing the same way. */
	| { type: 'evaluated'; error?: { message: string; from?: number; to?: number }; code?: string; at?: EvalTiming }
	/** A song called `samples(map, base)` with a remote base. The host says whether it has these files. */
	| { type: 'cacheFiles'; id: number; base: string; files: string[] }
	| { type: 'sounds'; sounds: SoundInfo[] }
	/** The level of each chain while the song plays, about 20 times a second, for the Mixer. */
	| { type: 'scopes'; scopes: ScopeFrame[] }
	/** The firmware copies that run, for the Devices view. Sent when one starts or ends. */
	| { type: 'devices'; devices: DeviceInfo[] }
	/** A display frame (480 x 320 RGB565) and the parameters' values of a copy a panel shows. */
	| { type: 'frame'; key: string; px: Uint8Array; values: number[] }
	| { type: 'log'; level: 'info' | 'warn' | 'error'; message: string }
	/**
	 * A recording or a render, as a 16-bit stereo WAV. `peak` is the loudest sample before it was written, 1 being full
	 * scale: a recording keeps what was heard, so above 1 it clipped.
	 */
	| { type: 'audio'; kind: 'record' | 'render'; wav: Uint8Array; seconds: number; peak?: number }
	/** What the take of an input is at, or its file. */
	| { type: 'take'; take: FromTake }
	| { type: 'audioError'; kind: 'record' | 'render'; message: string }
	/** Measures the clock offset to the host, see ClockOffset in src/shared/midi.ts. The first one starts the MIDI bridge. */
	| { type: 'midiPing'; id: number; sent: number }
	/** Notes and messages with the host time they are due, sent about 100 ms early. */
	| { type: 'midiOut'; events: MidiOut[] }
	| { type: 'midiListen'; port: string }
	/** The song stopped: drop this engine's queued events and turn its notes off. */
	| { type: 'midiPanic' }
	/** A knob that waits for pickup is at `value` (slider units); undefined once it caught the slider. For the Mixer's dim handle. */
	| { type: 'knobGhost'; from: number; value?: number }
	/**
	 * A slider's value changed live (a drag, a knob, a fader): `from` is where its number is now. For the Mixer. `id` is
	 * the slider's id in the evaluated code (`slider_<offset>`), which the engine page moves.
	 */
	| { type: 'sliderLive'; from: number; value: number; id?: string }
	/** MIDI learn for the slider whose number starts at `from` (undefined: no slider there). The host does the learn. */
	| { type: 'knobLearnAt'; from?: number; toggle?: boolean }
	/** A click on an inline widget while "Visuals in editor" is off: turn it on. */
	| { type: 'showVisuals' }
	/** Remove in the MIDI mappings popup: the knob off the slider of this row. The host posts `mappings` again after it. */
	| { type: 'mappingRemove'; cc: number; line: number }
	/** The clip button of chain `chain` in the gutter: open its piano roll or step sequencer. `cursor`: the page's cursor, which picks the clip. */
	| { type: 'openClip'; chain: number; cursor?: number }
	/** A message of the clip window, or its Close. */
	| FromClipPopup
	/** The answer to `clipQuery`; no `haps` when the engine has no pattern for the part (not evaluated yet). */
	| { type: 'clipHaps'; id: number; haps?: ClipHap[]; error?: string }
	/** The answer to `lensQuery`: the notes of the pattern after each call from cycle `base` on; `waiting` when the text is not evaluated. */
	| { type: 'lensHaps'; id: number; haps?: LensHap[][]; controls?: Record<number, LensHap[]>; errors?: Record<number, string>; base?: number; cycles?: number; waiting?: boolean; error?: string }
	/** The answer to `midiQuery`: the song's cps and each part's haps; `error` when the song does not evaluate. */
	| { type: 'midiHaps'; id: number; cps: number; parts?: { chain: string; haps: RenderHap[] }[]; error?: string }
	/** The answer to `compareSong`: the notes of the song, and how many only one of the two versions has. */
	| { type: 'songCompared'; id: number; notes?: number; different?: number; error?: string }
	/** M or S button clicked in the code editor's line-actions gutter for chain `chain`. */
	| { type: 'toggleChain'; chain: number; button: 'mute' | 'solo' }
	/** Something (a Browser synth/sound/firmware or plain text) was dropped onto the Strudel editor at `offset`. */
	/** Audio files dropped on the code. */
	| { type: 'dropSamples'; samples: SampleFile[]; offset: number }
	| { type: 'dropItem'; id?: string; index?: number; text?: string; offset: number }
	/** The pointer came into the editor from outside its page, over `offset`. The host's drop relay reads it. */
	| { type: 'pointerEnter'; offset: number }
	/** Engine asks the host to fetch/cache `fm1_web.wasm` on demand for `.fwsc` playback. */
	| { type: 'wantEmuWasm' }
	/** Live scheduler clock snapshot for the Browser Transport HUD (`BAR / BEAT` and arrangement progress). */
	| ({ type: 'clock' } & EngineClock)
	/** What each part plays in each bar, sampled after an evaluation, for the Arrangement view. */
	| { type: 'activity'; report: ActivityReport }
	/**
	 * A launch of section `section`: `queued` waits for bar `at`, `landed` jumped there to cycle `to`, `dropped` was
	 * replaced by another launch, or the song stopped before the bar. From `landed` on the scene stays, until `released`.
	 */
	| { type: 'jump'; state: 'queued' | 'landed' | 'dropped' | 'released'; section: number; at: number; to: number }
	/** The parts launched by hand and what each does from when: sent on each launch, and empty when they are cleared. */
	| { type: 'clipLaunches'; launches: ClipLaunchView[] }
	/** The answer to `askCursor`: the offset of the main cursor in the code. */
	| { type: 'cursor'; id: number; offset: number }
	/** A VIBE firmware starts: the files it stored in an earlier session, from `.strdltn/firmware-store/<firmware>/`. */
	| { type: 'firmwareStoreRead'; id: number; firmware: string }
	/** The answer to `measureAudio`: an AudioMeasurement (src/shared/audioReport.ts) that the host checks, or why there is none. */
	| { type: 'audioMeasured'; id: number; measurement?: unknown; error?: string }
	/** A firmware wrote a file with `vibe_host_store` (`data` null: it deleted it). The host keeps it on disk. */
	| { type: 'firmwareStore'; firmware: string; name: string; data: Uint8Array | null }
	/** A button of the tutorial HUD. Verify comes after the page has played the code (the click is the gesture audio needs). */
	| { type: 'tutorial'; action: TutorialAction }
	/** The answer to `tutorialQuery`: the parts' haps and the tempo, or the evaluation's error and where it is. */
	| { type: 'tutorialHaps'; id: number; cps: number; parts?: { chain: string; haps: RenderHap[] }[]; error?: string; errorFrom?: number }
	/** The HUD was moved or folded. */
	| { type: 'tutorialPlace'; place: HudPlace }
	/** What the HUD shows after a change, for the integration test: the wash, the message, the marked line. */
	| { type: 'tutorialView'; view: TutorialView }
	/** The part's spectrum for the Rack: 64 bands from 20 Hz to 20 kHz, 0 to 255 (`spectrumBins`). */
	| { type: 'spectrum'; chain: string; bins: number[]; wave?: number[] }
	/** Notes of a part a Rack in sight shows, each sent a little before it is heard. */
	| { type: 'hits'; chain: string; hits: PartHit[] }
	/** The samples of drum pads are on their way (src/webview/padTap.ts). */
	| { type: 'padLoad'; load: PadLoad }
	/** The cursor of the Strudel editor moved (sent 200 ms after it stops): the Rack follows the part under it. */
	| { type: 'caret'; offset: number; anchor?: number };

/** What the tutorial HUD drew last. */
export interface TutorialView {
	seq: number;
	/** The red wash stays until a Verify passes; the green flash fades by itself. */
	wash: 'fail' | 'pass' | 'none';
	message?: string;
	/** 0-based line the failure marks in the editor. */
	line?: number;
	collapsed: boolean;
	/** Seconds left on the Hardcore bar, when it runs. */
	secondsLeft?: number;
	/** The sound effects that played since the page loaded, by name. */
	sfx: string[];
}

export interface TextChange {
	from: number;
	to: number;
	insert: string;
}

/**
 * The smallest single replacement that turns `before` into `after`, or undefined when
 * they are equal. Both sides send whole texts and apply only this difference, so a
 * change far from the cursor does not move the cursor or reset the scroll position.
 */
export function diffText(before: string, after: string): TextChange | undefined {
	if (before === after) return undefined;
	const max = Math.min(before.length, after.length);
	let start = 0;
	while (start < max && before.charCodeAt(start) === after.charCodeAt(start)) start++;
	let endBefore = before.length;
	let endAfter = after.length;
	while (endBefore > start && endAfter > start && before.charCodeAt(endBefore - 1) === after.charCodeAt(endAfter - 1)) {
		endBefore--;
		endAfter--;
	}
	return { from: start, to: endBefore, insert: after.slice(start, endAfter) };
}
