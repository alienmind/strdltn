// The test API of the extension: what `activate()` returns, for the integration test (src/test/m0.ts) and the probes.
// It reads the parts of the extension and drives them as a hand would. Nothing in the extension calls it.
import * as vscode from 'vscode';
import { BROWSER_VIEW, type BrowserFilterState, type FromBrowser } from '../shared/browser';
import { CATEGORIES } from '../shared/catalog';
import type { FromWebview, SoundInfo } from '../shared/protocol';
import type { FromArrangement } from '../shared/arrangement';
import type { Lfo } from '../shared/lfo';
import type { FromMixer, MixerViewMode } from '../shared/mixer';
import type { FromDevices, RackPageState } from '../shared/devices';
import type { FilterSlope } from '../shared/filterCurve';
import type { ControlsState } from '../shared/controls';
import type { BrowserView } from './browser';
import type { SongList } from './files';
import type { FirmwareLibrary } from './firmware';
import type { FirmwareStore } from './firmwareStore';
import type { HotSwap } from './hotSwap';
import type { FirmwareScreen } from './screen';
import type { FirmwareMarket } from './market';
import type { InstalledFirmware } from '../shared/firmware';
import { readChains } from '../shared/chains';
import type { ArrangementView } from './arrangement';
import type { Automation } from './automation';
import type { ClipEditors } from './clips';
import type { FromClip } from '../shared/clipView';
import type { DevicesView } from './devices';
import type { MidiBridge } from './midi';
import type { MidiExport, MidiRenderResult } from './midiExport';
import type { MidiPorts } from '../shared/midi';
import type { MixerView } from './mixer';
import type { RackHost, RackWrite } from './rack';
import type { Place } from './surface';
import { lf } from '../shared/sync';
import type { PackCache, CacheUsage } from './packs';
import type { Session } from './session';
import type { SnippetLibrary } from './snippets';
import type { WelcomeScreen } from './welcome';
import type { TutorialGame, VerifyOutcome } from './tutorial';
import type { TutorialAction } from '../shared/tutorial';

/** What `activate` returns. Only the integration test in `src/test/` uses it. */
export interface StrdltnApi {
	sessions(): { mode: string; uri: string; started: boolean; error?: string; logs: string[] }[];
	/** What the status bar item shows, or undefined while it is hidden. */
	status(): { text: string; tooltip: string } | undefined;
	/** What the caches of the open workspace folders hold. */
	packCache(): Promise<CacheUsage>;
	/** The MIDI ports, and how many events the worker sent and how late. Undefined while no song used MIDI. */
	midi(): Promise<{ ports?: MidiPorts; stats?: { sent: number; late: { p50: number; max: number } } }>;
	/** How many sounds the list holds that is kept for the next start. */
	rememberedSounds(): Promise<number>;
	sounds(): SoundInfo[];
	snippets(): string[];
	/** The songs of the workspace, as paths from the workspace folder. */
	files(): string[];
	snippetDetails(): { name: string; folder: string; title: string; category?: string; fields: number; codeStartsWith: string }[];
	/** How many items each category of the Browser holds. */
	browserCounts(): Record<string, number>;
	/** The ids of the items a filter gives, worked out in the host. */
	browserFind(filter: Partial<BrowserFilterState>): string[];
	/** The headings of a category in the Browser: the banks of Drums, the folders of Songs. */
	browserGroups(category: BrowserFilterState['category']): string[];
	/** Sets what the Browser shows, as a click in a tree would, and returns what it reports back. */
	browserShow(filter: Partial<BrowserFilterState>, open?: string[]): Promise<unknown>;
	/** What the Browser's page reported last: the filter, the counts, which panes are open. */
	browserState(): unknown;
	/** Opens and folds the Browser's panes and selects a row by item id (`menu`: and opens its right-click menu). For the pictures. */
	browserStage(panes: Record<string, boolean>, select?: string, menu?: boolean): Promise<unknown>;
	/** Opens or closes the Browser's Filter popup, and returns what the page reports. */
	browserFilterPopup(open: boolean): Promise<unknown>;
	/** Hands a message to the Strudel editor's host as if its page had sent it (a pointer coming in, for the drop relay). */
	editorMessage(uri: vscode.Uri, message: FromWebview): Promise<boolean>;
	/** Hands a message to the Mixer's host as if its page had sent it. */
	mixerMessage(message: FromMixer): void;
	/** What Music Controls were sent last: tempo, clock, sections, limiter. */
	controls(): ControlsState | undefined;
	/** The Welcome tab's auto-open state. */
	welcome(): { dismissed: boolean; shown: boolean; wouldAutoShow: boolean };
	/** Runs the Welcome tab's start-up decision as a start outside a test host would; returns whether it opened. */
	welcomeStartup(): boolean;
	/** Whether the Faders, Devices, Arrangement and Visuals views are shown now (`strdltn.showPanels`). */
	panelsShown(): boolean;
	/** Handles a message as if the Browser had sent it: a click on a row, a color. */
	browserMessage(message: FromBrowser): Promise<void>;
	/** The previews the Browser played without the engine. */
	browserPreviews(): string[];
	/** The Mixer's model of the song in front. */
	mixer(): ReturnType<MixerView['current']>;
	/** The firmwares of the Library's Firmware category, and what the screen popup reports. */
	firmware(): {
		installed: InstalledFirmware[];
		hub: number;
		hubError?: string;
		/** The ids under Available, in the Library's order. */
		available: string[];
		pictures: string[];
		picturesMade: string[];
		picturesFailed: string[];
		installs: string[];
		screen: ReturnType<FirmwareScreen['current']>;
	};
	/** Opens the screen popup of an installed firmware, as its button in the Library does. */
	firmwareScreen(id: string | undefined): void;
	/** The firmware copies the Devices view lists, the frames passed on, and what its page reports. */
	devices(): ReturnType<DevicesView['current']>;
	/** What strdltn::Arrangement shows: sections, lanes and clips, the last page report, the launches seen. */
	arrangement(): ReturnType<ArrangementView['current']>;
	/** Opens strdltn::Arrangement in a mode and returns what its page reports after it has drawn. */
	arrangementShow(mode: 'arrangement' | 'session'): ReturnType<ArrangementView['show']>;
	/** Hands a message to the Arrangement's host as if its page had sent it: a scene launch, a seek. */
	arrangementMessage(message: FromArrangement): void;
	/** Opens the clip editor of part `label` of a song, as its gutter button does, and returns what its page reports. */
	clipOpen(uri: vscode.Uri, label: string, from?: number): Promise<Extract<FromClip, { type: 'state' }> | undefined>;
	/** Brings the clip tab of `label` to the front and returns what its page reports. */
	clipShow(label: string): Promise<Extract<FromClip, { type: 'state' }> | undefined>;
	/** What the open clip tabs show: the model, the line of the part, the writes and the last refusal. */
	clips(): ReturnType<ClipEditors['current']>;
	/** Hands a message to a clip tab's host as if its page had sent it (an edit), and waits for the write. */
	clipMessage(label: string, message: FromClip): Promise<boolean>;
	clipCloseAll(): void;
	/**
	 * Render to .mid without asking: the whole song (`part` undefined) or one part by its engine label (`$lead`, `$#0`),
	 * `cycles` from the start, replacing a file that is there. Returns where it wrote and what the tracks hold.
	 */
	midiRender(uri: vscode.Uri, part: string | undefined, cycles: number): Promise<MidiRenderResult>;
	/**
	 * MIDI bytes as if a MIDI input named `port` had sent them (`[0x90, 60, 100]`), through the same path as a real
	 * input, so a clip recording hears them. Works without the MIDI worker or any hardware.
	 */
	midiInject(port: string, bytes: number[]): void;
	/** Record Automation on or off (toggles without `on`), as its button in Music Controls. */
	automationRecord(on?: boolean): void;
	/**
	 * The automation of a song, after its file was read and every write landed: the file's text, the lanes as the
	 * Arrangement view gets them, and the echoes of playback (the value the engine took, the cycle it was meant for, the
	 * value of the lane there, and how far ahead of the engine's clock it arrived).
	 */
	automation(uri: vscode.Uri): Promise<ReturnType<Automation['current']>>;
	/** Unfolds the named strips of the Mixer, folds the others, and returns what it reports. */
	mixerShow(unfold: string[]): ReturnType<MixerView['show']>;
	/** Moves a fader of the Mixer, as a drag would. For the test. */
	mixerSlider(index: number, value: string): void;
	/** Floats the Mixer (in a new window when `window`) or docks it. Returns the place and how many pages it has had. */
	mixerPlace(where: 'float' | 'tab' | 'dock'): Promise<{ floating: boolean; pages: number }>;
	/** M, S or G of a chain, as a click sends it. */
	mixerToggle(chain: number, button: 'mute' | 'solo' | 'gain' | 'scope'): Promise<void>;
	/** The BPM box: a number, or undefined as a double click. */
	mixerTempo(bpm: number | undefined): Promise<void>;
	/** A sidechain cable dropped on a strip, or pulled off onto nothing. */
	mixerCable(from: number, drop: { to: number; move?: number } | { orbit: number }): Promise<void>;
	/** Puts the editor's cursor on a chain of the Mixer's song. */
	mixerReveal(chain: number): void;
	/** Shows ALL, CHAINS or MIDI in the Faders view, and returns what its page reports once it shows it. */
	mixerView(view: MixerViewMode): ReturnType<MixerView['showView']>;
	/**
	 * The MIDI routing of the song in front: `routes` (`chain`, `name`, `port`, `channel`, `line` = the part's text),
	 * `devices` (`key` = `port#channel`, `port`, `channel`, `chains` by name, `inCode`, `notes` = note ons sent), `lfos`
	 * (`index`, `chain`, `call`, `shape`, `period`, `min`, `max`, `source`, `text`), `midiAvailable`, `ports`, and
	 * `page`: what the page drew (`view`, `devices` with `cables`, `midiCables`, `midiNote`, `macros`, `macrosMapped`,
	 * `snapshots`, `snapshotsFilled`, `lfos`).
	 */
	mixerRouting(): ReturnType<MixerView['routingState']>;
	/** A purple cable from part `chain` dropped on the strip of `to`, or pulled off onto nothing (`to` undefined). */
	mixerMidiRoute(chain: number, to: { port: string; channel: number } | undefined): Promise<void>;
	/** `+ device`: a MIDI strip for a port and channel, or (`remove`) one no part uses taken away. */
	mixerMidiDevice(port: string, channel: number, remove?: boolean): void;
	/**
	 * The LFO drawer: `{ slider, chain? }` with an LFO applies it to that slider (where part `chain` uses it, every use
	 * without one); `{ lfo }` with an LFO changes LFO number `lfo` (`readLfos` order), without one removes it.
	 */
	mixerLfo(target: { slider: number; chain?: number } | { lfo: number }, lfo?: Lfo): Promise<void>;
	/** A macro: `{ map: slider }` adds or takes off a slider (Map mode), `{ value }` turns it (0 to 1), `{ key, min?, max?, remove? }` edits a mapping, `{ name }` renames it. */
	mixerMacro(macro: number, action: { map: number } | { value: number } | { key: string; min?: number; max?: number; remove?: boolean } | { name: string }): void;
	/** A snapshot slot: store, recall or clear. */
	mixerSnapshot(slot: number, action: 'store' | 'recall' | 'clear'): void;
	/** Morph toward snapshot `slot`, `amount` from 0 to 1. */
	mixerMorph(slot: number, amount: number): void;
	/**
	 * The macros and snapshots of the song in front, once the project file is written: `song` (path), `macros`
	 * (`name`, `value`, `mappings` of `key`, `min`, `max`), `snapshots` (`values` by slider name, or null), `values`
	 * (every slider now, by name), `keys` (slider names in index order), `stored` (the song's entry in strdltn.index.json).
	 */
	mixerPerformance(): ReturnType<MixerView['performanceState']>;
	/** Takes the song in front out of strdltn.index.json. */
	mixerPerformanceClear(): Promise<void>;
	/** Puts the cursor of the song in front on the first place `text` is written. For the video's capture. */
	revealText(text: string): Promise<boolean>;
	/** Sends MIDI bytes to an output now: the video's capture plays a controller through a loopback port. */
	midiSend(port: string, bytes: number[]): Promise<boolean>;
	/** The remote sample packs seen so far and whether they are in the cache. */
	packs(): { source: string; files: number; complete: boolean; note?: string }[];
	/**
	 * Sound hot-swap (UX-4). `hotSwap` locks: at `offset` (of the `\n` text) of the song `uri`, or at the cursor of the
	 * song in front, as `strdltn.hotSwap` does. Every call returns `hotSwapState()`: `active`, `kind` ('sound' | 'bank'),
	 * `label`, `word`, `bank`, `original` ({word, bank}), `candidates` (count), `index`, `current` (item id), `line`
	 * (the text of the token's line now), `steps`, `undoDepth` (Undo steps of Music Controls for the song).
	 */
	hotSwap(uri?: vscode.Uri, offset?: number): Promise<ReturnType<HotSwap['state']>>;
	/** Up (-1) or Down (+1), as the keys in the Browser; waits for the edit. */
	hotSwapStep(delta: number): Promise<ReturnType<HotSwap['state']>>;
	/** Enter (`keep` true) or Escape. */
	hotSwapEnd(keep: boolean): Promise<ReturnType<HotSwap['state']>>;
	hotSwapState(): ReturnType<HotSwap['state']>;
	/** `strdltn.newTrack` without the inline rename: the new file's `uri`, Browser `path` and item `id`, and its `text`. */
	newTrack(group?: string): Promise<{ uri: string; path?: string; id?: string; text: string } | undefined>;
	/** Renames a song or snippet row (`id`, as `song:<path>`) to `name` (`.strudel` added): the new `uri` and `path`, or `error`. */
	songRename(id: string, name: string): Promise<{ uri: string; path?: string } | { error: string }>;
	/** Deletes a song or snippet row without asking (to the trash where there is one). */
	songDelete(id: string): Promise<boolean>;
	/** The Places of `strdltn.browser.folders` as the Browser found them: `label`, `uri`, `setting`. */
	songPlaces(): { label: string; uri: string; setting: string }[];
	/**
	 * A parameter of the first running copy of firmware `id` (by index, id or name), as the Devices view last got it:
	 * `key`, `engine`, `index`, `value` (from the last frame; frames come while a panel draws), `midiIn` (MIDI messages
	 * routed to the copy by `.midi("vibefm1:<id>")`).
	 */
	firmwareParam(id: string, param: string | number): ReturnType<DevicesView['param']>;
	/** "Insert slider" on a knob of that parameter, at `value`: the constant's `name` and the part's `line` after, or `error`. */
	firmwareInsertSlider(id: string, param: string | number, value: number): Promise<{ name: string; line: string } | { error: string }>;
	/** What firmwares read from and wrote to `.strdltn/firmware-store/` in this session: `reads` ({id, files}), `writes` ({id, name, bytes}). */
	firmwareStore(): { reads: { id: string; files: string[] }[]; writes: { id: string; name: string; bytes: number | null }[] };
	/** What the global firmware cache holds: `files`, `bytes`. */
	firmwareCacheUsage(): Promise<{ files: number; bytes: number }>;
	/** `strdltn.clearFirmwareCache` without its confirmation: `before`, `after` ({files, bytes}), and the parts `kept`. */
	firmwareCacheClear(): Promise<{ before: { files: number; bytes: number }; after: { files: number; bytes: number }; kept: string[] }>;
	/**
	 * The tutorial game (#6d). `tutorialOpen` opens stage `id` (`1-1`) as `tutorial/<id>.strudel` in the Strudel editor,
	 * from its starter when the file is missing or `reset`, and waits until its page is ready: the file's `uri` and `text`.
	 */
	tutorialOpen(id: string, reset?: boolean): Promise<{ uri: string; text: string } | undefined>;
	/**
	 * Verify of the stage file `uri` without playing it: `stage`, `passed`, `result` (`passed`, `results` of `label`,
	 * `ok`, `message`, `line`, and `failed`), `points` (on the first pass), `score`, `streak`, `error` (the engine's).
	 */
	tutorialVerify(uri: vscode.Uri): Promise<VerifyOutcome | undefined>;
	/** A HUD button (`hint`, `next`, `retry`, `hardcore`, `sfx`; `verify` as above) on the stage file `uri`; returns `tutorialState(uri)`. */
	tutorialAction(uri: vscode.Uri, action: TutorialAction): Promise<ReturnType<TutorialGame['state']>>;
	/** Hardcore on or off for every stage; `parSeconds` replaces every stage's par time (0 gives them back). Starts the clock of the open stage `uri`. */
	tutorialHardcore(on: boolean, parSeconds?: number, uri?: vscode.Uri): ReturnType<TutorialGame['state']>;
	/**
	 * `progress` (what globalState keeps: `score`, `streak`, `bestStreak`, `hardcoreStreak`, `hardcore`, `sfx`, `stages`
	 * by id with `stars`, `best`, `bestSeconds`, `hardcore`, `passes`), and for a stage file `uri`: `stage`, `attempt`
	 * (`fails`, `hints`, `passed`, `deadline`, `parSeconds`, `timedOut`), `hud` (what the host sent the page) and `view`
	 * (what the page drew: `wash` 'fail' | 'pass' | 'none', `message`, `line`, `collapsed`, `secondsLeft`, `sfx`).
	 * `files`: the stage files of this session.
	 */
	tutorialState(uri?: vscode.Uri): ReturnType<TutorialGame['state']>;
	/** Forgets the progress in globalState and every attempt. The files stay. */
	tutorialReset(): Promise<void>;
	/**
	 * The Rack of the Devices view (UX-7, UX-8), for the song in front of the Faders view: `song`, `part` (its name),
	 * `rack` (`chain`, `name`, `cards` with `id`, `kind`, `title`, `section`, `bypassed`, `calls` and `params` of `name`,
	 * `kind` 'slider' | 'literal' | 'modulated' | 'text' | 'missing', `value`, `slider`, `min`, `max`; `filter`;
	 * `addable`), `page` (what the page drew: `cards`, `curve` with each band's dB at its cutoff, `spectrumFrames`,
	 * `spectrumNonzero`), `spectrum` (`on`, `label`, `frames` passed to the page, `nonzero` bands of the last) and
	 * `lastWrite` (`action`, `line` = the part's text after it, or `refused`).
	 */
	rack(): ReturnType<RackHost['current']>;
	/** Makes part `part` (index, name or label) of song `song` (a uri string or a vscode.Uri) the Rack's part. */
	rackSelect(song: string | vscode.Uri, part: number | string): Promise<ReturnType<RackHost['current']>>;
	/** As a selection from offset `from` to `to` (LF text) in an editor of the song: a Rack for each part it touches. */
	rackSelectRange(song: string | vscode.Uri, from: number, to: number): Promise<ReturnType<RackHost['current']>>;
	/** A knob of card `card` (`lowpass`, `p0`) turned to `value`: `move` moves a slider live, `end` (the default) writes. */
	rackKnob(card: string, param: string, value: number, phase?: 'move' | 'end'): Promise<RackWrite | undefined>;
	/** Several knobs in one gesture, as the filter curve's node writes cutoff and Q. */
	rackKnobs(changes: { card: string; param: string; value: number }[], phase?: 'move' | 'end'): Promise<RackWrite | undefined>;
	rackPin(card: string, param: string): Promise<RackWrite | undefined>;
	rackBypass(card: string): Promise<RackWrite | undefined>;
	/** The pattern FX cards in a new order, by id. */
	rackOrder(order: string[]): Promise<RackWrite | undefined>;
	/** `+ Add effect` of a kind (`distort`, `rev`); `values` sets the first knobs, as the curve's double click does. */
	rackAdd(kind: string, values?: Record<string, number>): Promise<RackWrite | undefined>;
	rackSlope(slope: FilterSlope): Promise<RackWrite | undefined>;
	/** The filter curve as the host computes it: `spec`, 64 `points` ({freq, db}), `atCutoff` ({type, freq, db}). */
	rackCurve(): ReturnType<RackHost['curve']>;
	/** The spectrum on or off, as the page asks for it while the curve is shown. Returns `rack().spectrum`. */
	rackSpectrum(on: boolean): ReturnType<RackHost['current']>['spectrum'];
	/** Any message of the Rack's page, as the page sends it. */
	rackMessage(message: FromDevices): Promise<RackWrite | undefined>;
	/** What the Rack's page drew last. */
	rackPage(): RackPageState | undefined;
	/**
	 * The `stack(...)` groups of the song in front (#6b): `stacks` (`index`, `chain`, `member`, `from`, `to`,
	 * `members`), `members` (`index`, `chain`, `parent`, `stack`, `name`, `muted`, `mutable`, `orbit`, `gain`,
	 * `controls`, `text`) and `page` (the groups the Faders view drew: `name`, `open`, `members` with `name`,
	 * `muted`, `mutable`, `open`, `faders`, `cables`).
	 */
	mixerStacks(): ReturnType<MixerView['stacksState']>;
	/** M or S of member `member` (`StackMember.index`), as its button sends it. */
	mixerMember(member: number, button: 'mute' | 'solo'): Promise<void>;
	/** Unfolds the named stack groups of the Faders view (and members, as `<part>/<member index>`), folds the others. */
	mixerGroups(open: string[]): Promise<ReturnType<MixerView['stacksState']>>;
	previewSounds(): boolean;
	identity: string;
}

/** The parts of the extension the API reads. `activate()` builds them and hands them over. */
export interface ApiDeps {
	arrangement: ArrangementView;
	automation: Automation;
	browser: BrowserView;
	clips: ClipEditors;
	devices: DevicesView;
	firmwareLibrary: FirmwareLibrary;
	firmwareStore: FirmwareStore;
	hotSwap: HotSwap;
	market: FirmwareMarket;
	midi: MidiBridge;
	midiExport: MidiExport;
	mixer: MixerView;
	mixerPlace: Place;
	packs: PackCache;
	rack: RackHost;
	screen: FirmwareScreen;
	sessions: Set<Session>;
	snippets: SnippetLibrary;
	songs: SongList;
	status: vscode.StatusBarItem;
	tutorial: TutorialGame;
	welcome: WelcomeScreen;
	identity: string;
	context: vscode.ExtensionContext;
	clearFirmwareCache: (ask: boolean) => Promise<{ before: { files: number; bytes: number }; after: { files: number; bytes: number }; kept: string[] }>;
	frontEditor: () => Session | undefined;
	hotSwapAtCursor: () => Promise<boolean>;
	readSounds: () => Promise<SoundInfo[]>;
	revealOffset: (document: vscode.TextDocument, offset: number) => Promise<void>;
	workspaceUris: () => vscode.Uri[];
	/** Read when called: it changes after activation. */
	panelsShown(): boolean;
	/** Read when called: it changes after activation. */
	statusVisible(): boolean;
	/** Read when called: it changes after activation. */
	remembering(): Promise<unknown>;
}

/** A song by uri string (file:///..., vscode-remote://...), plain path or Uri, open or opened now. */
async function songDocument(song: string | vscode.Uri): Promise<vscode.TextDocument> {
	const uri = typeof song === 'string' ? (/^[a-z][\w+.-]+:/i.test(song) && !/^[a-z]:[\\/]/i.test(song) ? vscode.Uri.parse(song) : vscode.Uri.file(song)) : song;
	return vscode.workspace.textDocuments.find((doc) => doc.uri.toString() === uri.toString()) ?? (await vscode.workspace.openTextDocument(uri));
}

export function createApi(d: ApiDeps): StrdltnApi {
	return {
		...sessionApi(d),
		...midiApi(d),
		...browserApi(d),
		...mixerApi(d),
		...devicesApi(d),
		...arrangementApi(d),
		...clipApi(d),
		...firmwareApi(d),
		...rackApi(d),
		...tutorialApi(d),
	};
}

// One function per area, so each stays short and reads alone.

function sessionApi(d: ApiDeps): Pick<StrdltnApi, 'sessions' | 'status' | 'packCache' | 'rememberedSounds' | 'sounds' | 'snippets' | 'files' | 'identity' | 'snippetDetails' | 'editorMessage' | 'controls' | 'welcome' | 'welcomeStartup' | 'panelsShown' | 'revealText' | 'packs' | 'previewSounds'> {
	return {
	sessions: () =>
		[...d.sessions].map((s) => ({ mode: s.mode, uri: s.document.uri.toString(), started: s.started, error: s.error, logs: [...s.logs] })),
	status: () => (d.statusVisible() ? { text: d.status.text, tooltip: String(d.status.tooltip ?? '') } : undefined),
	packCache: () => d.packs.usage(d.workspaceUris()),
	rememberedSounds: async () => {
		await d.remembering();
		return (await d.readSounds()).length;
	},
	sounds: () => d.browser.allSounds(),
	snippets: () => d.snippets.all().map((snippet) => snippet.name),
	files: () => d.songs.all(),
	identity: d.identity,
	snippetDetails: () =>
		d.snippets.all().map((s) => ({ name: s.name, folder: s.folder, title: s.title, category: s.category, fields: s.fields.length, codeStartsWith: s.code.slice(0, 40) })),
	editorMessage: async (uri, message) => {
		const session = [...d.sessions].find((s) => s.mode === 'editor' && s.document.uri.toString() === uri.toString());
		if (!session) return false;
		await session.receive(message);
		return true;
	},
	controls: () => d.mixer.lastControls,
	welcome: () => ({ dismissed: d.welcome.dismissed, shown: d.welcome.shown, wouldAutoShow: d.welcome.wouldAutoShow() }),
	welcomeStartup: () => d.welcome.startup(false),
	panelsShown: () => d.panelsShown(),
	revealText: async (text) => {
		const session = d.frontEditor() ?? [...d.sessions].find((s) => s.panel.visible);
		if (!session) return false;
		const offset = lf(session.document.getText()).indexOf(text);
		if (offset < 0) return false;
		await d.revealOffset(session.document, offset);
		return true;
	},
	packs: () => d.packs.list(),
	previewSounds:() => d.context.globalState.get('strdltn.previewSounds', true),
	};
}

function midiApi(d: ApiDeps): Pick<StrdltnApi, 'midi' | 'midiRender' | 'midiInject' | 'midiSend'> {
	return {
	midi: async () => ({ ports: await d.midi.listPorts(), stats: await d.midi.stats() }),
	midiRender: async (uri, part, cycles) => d.midiExport.render(await vscode.workspace.openTextDocument(uri), { part, cycles, overwrite: true, quiet: true }),
	midiInject: (port, bytes) => d.midi.inject(port, bytes),
	midiSend: (port, bytes) => d.midi.sendNow(port, bytes),
	};
}

function browserApi(d: ApiDeps): Pick<StrdltnApi, 'browserCounts' | 'browserFind' | 'browserGroups' | 'browserShow' | 'browserMessage' | 'browserState' | 'browserStage' | 'browserFilterPopup' | 'browserPreviews' | 'hotSwap' | 'hotSwapStep' | 'hotSwapEnd' | 'hotSwapState' | 'newTrack' | 'songRename' | 'songDelete' | 'songPlaces'> {
	return {
	browserCounts: () => Object.fromEntries(CATEGORIES.map(({ id }) => [id, d.browser.find({ category: id }).length])),
	browserFind: (filter) => d.browser.find(filter).map((item) => item.id),
	browserGroups: (category) => [...new Set(d.browser.find({ category }).map((item) => item.group))].sort(),
	browserShow: async (filter) => {
		await vscode.commands.executeCommand(`${BROWSER_VIEW}.focus`);
		// A view opened for the first time needs a moment before it takes messages.
		for (let i = 0; i < 20 && !d.browser.state(); i++) await new Promise((resolve) => setTimeout(resolve, 250));
		d.browser.show({ group: undefined, ...filter });
		// The webview reports what it shows after it has drawn.
		await new Promise((resolve) => setTimeout(resolve, 600));
		return d.browser.state();
	},
	browserMessage: (message) => d.browser.handle(message),
	browserState: () => d.browser.state(),
	browserStage: async (panes, select, menu) => {
		d.browser.stage({ panes, select, menu });
		await new Promise((resolve) => setTimeout(resolve, 600));
		return d.browser.state();
	},
	browserFilterPopup: async (open) => {
		d.browser.stage({ filterOpen: open });
		await new Promise((resolve) => setTimeout(resolve, 600));
		return d.browser.state();
	},
	browserPreviews: () => [...d.browser.previews],
	hotSwap: async (uri, offset) => {
		if (uri && offset !== undefined) await d.hotSwap.start(await vscode.workspace.openTextDocument(uri), offset);
		else await d.hotSwapAtCursor();
		return d.hotSwap.state();
	},
	hotSwapStep: async (delta) => {
		await d.hotSwap.step(delta);
		return d.hotSwap.state();
	},
	hotSwapEnd: async (keep) => {
		await d.hotSwap.end(keep);
		return d.hotSwap.state();
	},
	hotSwapState: () => d.hotSwap.state(),
	newTrack: async (group) => {
		const made = await d.browser.newTrack(group, false);
		if (!made) return undefined;
		return { uri: made.uri.toString(), path: made.path, id: made.id, text: new TextDecoder().decode(await vscode.workspace.fs.readFile(made.uri)) };
	},
	songRename: async (id, name) => {
		const result = await d.browser.renameFile(id, name);
		return 'error' in result ? result : { uri: result.uri.toString(), path: result.path };
	},
	songDelete: (id) => d.browser.deleteFile(id, false),
	songPlaces: () => d.songs.places().map((place) => ({ label: place.label, uri: place.uri.toString(), setting: place.setting })),
	};
}

function mixerApi(d: ApiDeps): Pick<StrdltnApi, 'mixerMessage' | 'mixer' | 'mixerShow' | 'mixerSlider' | 'mixerToggle' | 'mixerTempo' | 'mixerCable' | 'mixerReveal' | 'mixerView' | 'mixerRouting' | 'mixerMidiRoute' | 'mixerMidiDevice' | 'mixerLfo' | 'mixerMacro' | 'mixerSnapshot' | 'mixerMorph' | 'mixerPerformance' | 'mixerPerformanceClear' | 'mixerStacks' | 'mixerMember' | 'mixerGroups' | 'mixerPlace'> {
	return {
	mixerMessage: (message) => d.mixer.receive(message),
	mixer: () => d.mixer.current(),
	mixerShow: async (unfold) => {
		if (!d.mixerPlace.floating) await vscode.commands.executeCommand('strdltn.mixer.focus');
		return d.mixer.show(unfold);
	},
	mixerSlider: (index, value) => d.mixer.moveSlider(index, value),
	mixerToggle: (chain, button) => d.mixer.toggle(chain, button),
	mixerTempo: (bpm) => d.mixer.setTempo(bpm),
	mixerCable: (from, drop) => d.mixer.cable(from, drop),
	mixerReveal: (chain) => d.mixer.revealChain(chain),
	mixerView: async (view) => {
		if (!d.mixerPlace.floating) await vscode.commands.executeCommand('strdltn.mixer.focus');
		return d.mixer.showView(view);
	},
	mixerRouting: () => d.mixer.routingState(),
	mixerMidiRoute: (chain, to) => d.mixer.edit(to ? { type: 'midiRoute', chain, port: to.port, channel: to.channel } : { type: 'unmidi', chain }),
	mixerMidiDevice: (port, channel, remove) => d.mixer.device(port, channel, remove),
	mixerLfo: (target, lfo) => {
		if ('slider' in target) return lfo ? d.mixer.edit({ type: 'lfo', slider: target.slider, chain: target.chain, lfo }) : Promise.resolve();
		return d.mixer.edit({ type: 'lfoEdit', index: target.lfo, lfo });
	},
	mixerMacro: (macro, action) => {
		if ('map' in action) d.mixer.mapMacro(macro, action.map);
		else if ('value' in action) d.mixer.turnMacro(macro, action.value);
		else d.mixer.editMacro(macro, action);
	},
	mixerSnapshot: (slot, action) => d.mixer.snapshot(slot, action),
	mixerMorph: (slot, amount) => d.mixer.morph(slot, amount),
	mixerPerformance: () => d.mixer.performanceState(),
	mixerPerformanceClear: () => d.mixer.forgetPerformance(),
	mixerStacks: () => d.mixer.stacksState(),
	mixerMember: (member, button) => d.mixer.toggleMember(member, button),
	mixerGroups: async (open) => {
		await d.mixer.showGroups(open);
		return d.mixer.stacksState();
	},
	mixerPlace: async (where) => {
		if (where === 'dock') await d.mixerPlace.dock();
		else await d.mixerPlace.float(where === 'float');
		return { floating: d.mixerPlace.floating, pages: d.mixer.pages };
	},
	};
}

function devicesApi(d: ApiDeps): Pick<StrdltnApi, 'devices'> {
	return {
	devices: () => d.devices.current(),
	};
}

function arrangementApi(d: ApiDeps): Pick<StrdltnApi, 'arrangement' | 'arrangementShow' | 'arrangementMessage' | 'automationRecord' | 'automation'> {
	return {
	arrangement: () => d.arrangement.current(),
	arrangementShow: (mode) => d.arrangement.show(mode),
	arrangementMessage: (message) => d.arrangement.receive(message),
	automationRecord: (on) => d.automation.setArmed(on ?? !d.automation.armed),
	automation: async (uri) => {
		const document = await vscode.workspace.openTextDocument(uri);
		await d.automation.settled(document);
		return d.automation.current(document);
	},
	};
}

function clipApi(d: ApiDeps): Pick<StrdltnApi, 'clipOpen' | 'clipShow' | 'clips' | 'clipMessage' | 'clipCloseAll'> {
	return {
	clipOpen: async (uri, label, from) => {
		const document = await vscode.workspace.openTextDocument(uri);
		const model = readChains(lf(document.getText()));
		if ('error' in model) return undefined;
		const chain = model.chains.findIndex((c) => c.label === label);
		if (chain < 0 || !d.clips.open(document, chain, from)) return undefined;
		return d.clips.show(label);
	},
	clipShow: (label) => d.clips.show(label),
	clips: () => d.clips.current(),
	clipMessage: (label, message) => d.clips.receive(label, message),
	clipCloseAll: () => d.clips.closeAll(),
	};
}

function firmwareApi(d: ApiDeps): Pick<StrdltnApi, 'firmware' | 'firmwareScreen' | 'firmwareParam' | 'firmwareInsertSlider' | 'firmwareStore' | 'firmwareCacheUsage' | 'firmwareCacheClear'> {
	return {
	firmware: () => ({
		installed: d.firmwareLibrary.all(),
		hub: d.market.hub.all().length,
		hubError: d.market.hub.error,
		available: d.market.availableIds(),
		pictures: Object.keys(d.market.previews.all()),
		picturesMade: [...d.market.previews.made],
		picturesFailed: [...d.market.previews.failed],
		installs: [...d.market.installed],
		screen: d.screen.current(),
	}),
	firmwareScreen: (id) => (id ? void d.screen.show(id) : d.screen.close()),
	firmwareParam: (id, param) => d.devices.param(id, param),
	firmwareInsertSlider: async (id, param, value) => {
		const found = d.devices.param(id, param);
		if (!found || found.index < 0) return { error: 'no such device or parameter' };
		return d.devices.insertSlider(found.engine, found.key, found.index, value);
	},
	firmwareStore: () => ({ reads: [...d.firmwareStore.reads], writes: [...d.firmwareStore.writes] }),
	firmwareCacheUsage: () => d.market.previews.usage(),
	firmwareCacheClear: () => d.clearFirmwareCache(false),
	};
}

function rackApi(d: ApiDeps): Pick<StrdltnApi, 'rack' | 'rackSelect' | 'rackSelectRange' | 'rackKnob' | 'rackKnobs' | 'rackPin' | 'rackBypass' | 'rackOrder' | 'rackAdd' | 'rackSlope' | 'rackCurve' | 'rackSpectrum' | 'rackMessage' | 'rackPage'> {
	return {
	rack: () => d.rack.current(),
	rackSelect: async (song, part) => {
		d.rack.select(await songDocument(song), part);
		d.rack.refresh();
		return d.rack.current();
	},
	rackSelectRange: async (song, from, to) => {
		d.rack.selectRanges(await songDocument(song), [{ from, to }]);
		d.rack.refresh();
		return d.rack.current();
	},
	rackKnob: (card, param, value, phase) => d.rack.handle({ type: 'rackKnob', changes: [{ card, param, value }], phase: phase ?? 'end' }),
	rackKnobs: (changes, phase) => d.rack.handle({ type: 'rackKnob', changes, phase: phase ?? 'end' }),
	rackPin: (card, param) => d.rack.handle({ type: 'rackPin', card, param }),
	rackBypass: (card) => d.rack.handle({ type: 'rackBypass', card }),
	rackOrder: (order) => d.rack.handle({ type: 'rackOrder', order }),
	rackAdd: (kind, values) => d.rack.handle({ type: 'rackAdd', kind, values }),
	rackSlope: (slope) => d.rack.handle({ type: 'rackSlope', slope }),
	rackCurve: () => d.rack.curve(),
	rackSpectrum: (on) => {
		void d.rack.handle({ type: 'rackSpectrum', on });
		return d.rack.current().spectrum;
	},
	rackMessage: (message) => d.rack.handle(message),
	rackPage: () => d.rack.current().page,
	};
}

function tutorialApi(d: ApiDeps): Pick<StrdltnApi, 'tutorialOpen' | 'tutorialVerify' | 'tutorialAction' | 'tutorialHardcore' | 'tutorialState' | 'tutorialReset'> {
	return {
	tutorialOpen: async (id, reset) => {
		const uri = await d.tutorial.open(id, { reset });
		if (!uri) return undefined;
		for (let i = 0; i < 300 && ![...d.sessions].some((s) => s.document.uri.toString() === uri.toString() && s.ready); i++) await new Promise((resolve) => setTimeout(resolve, 100));
		return { uri: uri.toString(), text: lf((await vscode.workspace.openTextDocument(uri)).getText()) };
	},
	tutorialVerify: async (uri) => d.tutorial.verify(await vscode.workspace.openTextDocument(uri)),
	tutorialAction: async (uri, action) => {
		const document = await vscode.workspace.openTextDocument(uri);
		await d.tutorial.action(document, action);
		return d.tutorial.state(document);
	},
	tutorialHardcore: (on, parSeconds, uri) => {
		const document = uri && vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString());
		const stage = document && d.tutorial.stageOf(document);
		d.tutorial.setHardcore(on, stage, parSeconds ?? 0);
		return d.tutorial.state(document);
	},
	tutorialState: (uri) => d.tutorial.state(uri && vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString())),
	tutorialReset: () => d.tutorial.resetProgress(),
	};
}

