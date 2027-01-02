// What a session (src/extension/session.ts) needs from the extension, and what it tells it: the one SessionHost of the
// extension is made in src/extension/sessionHost.ts.
import type { Song } from '#host';
import type { Log, Place } from '#host';
import type { ActivityReport, FromArrangement } from '../shared/arrangement';
import type { FunctionDoc } from '../shared/catalog';
import type { EvalTiming } from '../shared/quantize';
import type { ClipLaunchView } from '../shared/clipLaunch';
import type { FromClipPopup } from '../shared/clipView';
import type { DeviceInfo } from '../shared/devices';
import type { ClipHap, FromWebview, ScopeFrame, SoundInfo, ToWebview, TutorialView } from '../shared/protocol';
import type { SampleFile } from '../shared/sampleClip';
import type { FromPlugins } from '../shared/plugins';
import type { HudPlace, TutorialAction } from '../shared/tutorial';
import type { FromStrip } from '../shared/strip';
import type { PageMode } from '../shared/viewHistory';
import type { FirmwareCache } from './firmware';
import type { MidiBridge } from './midi';
import type { PackCache } from './packs';
import type { Session } from './session';

/** What a session needs from the extension, and what it tells it. */
export interface SessionHost {
	output: Log;
	packs: PackCache;
	firmwareCache: FirmwareCache;
	midi: MidiBridge;
	/** Evaluation errors go here, so they show in the Problems view and as squiggles in the native editor. */
	/** The songs sound in the engine page: every webview is silent. */
	engineSilent(): boolean;
	onDispose(session: Session): void;
	/** Its tab came to the front or left it. VS Code tells the tab groups first, when `panel.active` still says the tab before. */
	onFront?(session: Session): void;
	onSounds(sounds: SoundInfo[]): void;
	/** The waves of the song's inline scopes, for the Mixer. */
	onScopes?(document: Song, scopes: ScopeFrame[]): void;
	/** MIDI learn for a slider of the song, by where its number starts. */
	onKnobLearn?(document: Song, from: number | undefined, toggle?: boolean): Promise<void>;
	/** Remove of the MIDI mappings popup: the row names its slider by CC and line, found again in the text as it is now. */
	onMappingRemove?(session: Session, cc: number, line: number): Promise<void>;
	/** M or S line action clicked in the code editor gutter. */
	onToggleChain?(document: Song, chain: number, button: 'mute' | 'solo'): Promise<void>;
	/** The clip button of a part in the gutter: open its piano roll or step sequencer; `cursor` of the page picks the clip. */
	onOpenClip?(document: Song, chain: number, cursor?: number): void;
	/** A message of the clip window over the page's viewport. */
	onClipEditor?(session: Session, message: FromClipPopup): void;
	/** The viewport of the page shows the code, the Arrangement or the Session. */
	onViewMode?(session: Session, mode: PageMode): void;
	/** A button of the strip on top of the song. */
	onStrip?(session: Session, ask: FromStrip): void;
	/** `session.panes` changed, or the page took another song. */
	onSongPanes?(session: Session): void;
	/** A message of the Arrangement or Session drawn in the page's viewport. */
	onArrangement?(session: Session, message: FromArrangement): void;
	/** A click in a clip's popup went to the code at this offset. */
	onViewJump?(session: Session, offset: number): void;
	/** The reference of a function by its name or a synonym, for the help under the pointer. */
	functionDoc?(name: string): FunctionDoc | undefined;
	/** An evaluation ended, well or not: the clip editors ask the engine again what the part plays. */
	onEvaluated?(session: Session, ok: boolean, code?: string, at?: EvalTiming): void;
	/** The answer to `clipQuery`. */
	onClipHaps?(session: Session, id: number, haps: ClipHap[] | undefined): void;
	/** The answer to `lensQuery`. */
	onLensHaps?(answer: Extract<FromWebview, { type: 'lensHaps' }>): void;
	/** The answer to `midiQuery`, for Render to .mid. */
	onMidiHaps?(session: Session, answer: Extract<FromWebview, { type: 'midiHaps' }>): void;
	/** The answer to `compareSong`, for the split of a song into tracks. */
	onSongCompared?(answer: Extract<FromWebview, { type: 'songCompared' }>): void;
	/** The answer to `measureAudio`, for `strdltn: Measure audio`. */
	onAudioMeasured?(answer: Extract<FromWebview, { type: 'audioMeasured' }>): void;
	/** A knob that waits for pickup moved, for the Mixer's dim handle. */
	onKnobGhost?(document: Song, from: number, value: number | undefined): void;
	/** A slider of the song moved live, for the Mixer and for automation. */
	onSliderLive?(document: Song, from: number, value: number, id?: string): void;
	/** The engine state, the error or the active tab changed. The status bar follows. */
	onState(session: Session): void;
	/** The firmware copies this engine runs, for the Devices view. */
	onDevices?(session: Session, devices: DeviceInfo[]): void;
	/** A display frame of one of them. */
	onFrame?(session: Session, key: string, px: Uint8Array, values: number[]): void;
	/** The spectrum of a part a Rack shows (64 log bands), its notes as they sound, or what a take of an input is at. */
	onPartLive?(session: Session, message: Extract<FromWebview, { type: 'spectrum' | 'hits' | 'padLoad' | 'take' }>): void;
	/** The cursor of the Strudel editor rests at `offset` (of the `\n` text): the Rack follows the part under it. */
	onCaret?(session: Session, offset: number, anchor: number): void;
	/** A recording or a render came back: write it next to the song. */
	onAudio?(session: Session, kind: 'record' | 'render', wav: Uint8Array, info: { seconds: number; peak?: number }): Promise<void>;
	/** An insert of the Browser is in the song: as the part `part`, or at the cursor. */
	onInserted?(document: Song, part?: string): void;
	/** An item (from the Browser) or plain text was dropped onto the Strudel editor. */
	onDropSamples?(document: Song, offset: number, samples: SampleFile[]): void;
	onDrop?(document: Song, offset: number, info: { id?: string; index?: number; text?: string }): Promise<void>;
	/** The pointer came into the editor at `offset`: the drop relay of the Browser decides whether it was a drop. */
	onPointerEnter?(document: Song, offset: number): void;
	/** Engine asks for the cached `fm1_web.wasm` file so it can emulate `.fwsc` firmwares. */
	onWantEmuWasm?(): Promise<Place | undefined>;
	/** Live scheduler clock snapshot while playing, for the Browser Transport HUD. */
	onClock?(document: Song, clock: { cycle: number; cps: number; at: number }): void;
	/** Every message the host sends a song's webview: the engine page takes those that change the playing song. */
	onPost?(session: Session, message: ToWebview): void;
	/** What each part plays in each bar, after an evaluation, for the Arrangement view. */
	onActivity?(document: Song, report: ActivityReport): void;
	/** The parts launched by hand from the Session grid changed. */
	onClipLaunches?(document: Song, launches: ClipLaunchView[]): void;
	/** A launch of a section: queued, landed on its bar, or dropped. */
	onJump?(document: Song, jump: Omit<Extract<FromWebview, { type: 'jump' }>, 'type'>): void;
	/** Whether a song tab shows the Arrangement or the Session, sent when a webview becomes ready. */
	activityWanted?(): boolean;
	/** The parts whose strips a Faders view in sight shows of this engine's song, false when none shows it; sent when a webview becomes ready. */
	metersWanted?(session: Session): string[] | false;
	/** Initial Master safety limiter state sent when a webview becomes ready. */
	limiterEnabled?(): boolean;
	/** A VIBE firmware starts in this engine: the files it stored before (`.strdltn/firmware-store/<firmware>/`). */
	onFirmwareStoreRead?(session: Session, firmware: string): Promise<Record<string, Uint8Array>>;
	/** A firmware wrote a stored file, or deleted it (`data` null). */
	onFirmwareStore?(session: Session, firmware: string, name: string, data: Uint8Array | null): void;
	/** What a master plugin says: messages for its page, its state for the song, whether it works. */
	onPlugins?(session: Session, message: FromPlugins): void;
	/** The page has its content: a tutorial file gets its HUD now. */
	onReady?(session: Session): void;
	/** A button of the tutorial HUD. */
	onTutorial?(session: Session, action: TutorialAction): void;
	/** The answer to `tutorialQuery`. */
	onTutorialHaps?(session: Session, answer: Extract<FromWebview, { type: 'tutorialHaps' }>): void;
	/** What the tutorial HUD drew. */
	onTutorialView?(session: Session, view: TutorialView): void;
	/** The tutorial HUD was moved or folded. */
	onTutorialPlace?(place: HudPlace): void;
}
