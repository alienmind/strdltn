import * as vscode from 'vscode';
import { BROWSER_VIEW, type BrowserFilterState, type FromBrowser } from '../shared/browser';
import { CATEGORIES } from '../shared/catalog';
import { chooseInsertEdits, type InsertArgument } from '../shared/context';
import { DROP_MIME, dropEdits } from '../shared/drop';
import type { ClipHap, FromWebview, SoundInfo } from '../shared/protocol';
import type { FromArrangement } from '../shared/arrangement';
import type { Lfo } from '../shared/lfo';
import type { FromMixer, MixerViewMode } from '../shared/mixer';
import type { FromDevices, RackPageState } from '../shared/devices';
import type { FilterSlope } from '../shared/filterCurve';
import type { ControlsState } from '../shared/controls';
import { BrowserView, INDEX_FILE } from './browser';
import { SongList } from './files';
import { FirmwareCache, FirmwareLibrary } from './firmware';
import { FirmwareStore } from './firmwareStore';
import { HotSwap } from './hotSwap';
import { SynthsGallery } from './gallery';
import { FirmwareScreen } from './screen';
import { FirmwareMarket } from './market';
import { firmwareLoadEdit, HARDWARE_FM1_PROFILES, hardwareFirmwareCode, type InstalledFirmware, midimapLoadEdit } from '../shared/firmware';
import { labelEdit, readChains } from '../shared/chains';
import { ArrangementView } from './arrangement';
import { Automation } from './automation';
import { ClipEditors } from './clips';
import type { FromClip } from '../shared/clipView';
import { DevicesView } from './devices';
import { KnobLearn } from './knobs';
import { MidiBridge } from './midi';
import { MidiExport, type MidiRenderResult } from './midiExport';
import { Fm1Flasher } from './fm1Flasher';
import { NativeFm1Host } from './nativeFm1';
import type { MidiPorts } from '../shared/midi';
import { MixerView } from './mixer';
import { RackHost, type RackWrite } from './rack';
import { Place } from './surface';
import { lf, lineColumn } from '../shared/sync';
import { formatBytes, PackCache, type CacheUsage } from './packs';
import { Session, type SessionHost } from './session';
import { saveAudio } from './render';
import { DEFAULT_RENDER_CYCLES, renderCycles } from '../shared/render';
import { SnippetLibrary } from './snippets';
import { WelcomeScreen } from './welcome';
import { TutorialGame, type VerifyOutcome } from './tutorial';
import { STAGES } from '../shared/levels';
import type { TutorialAction, TutorialHud } from '../shared/tutorial';
import { VISUALS_VIEW, VisualsView } from './visuals';

/** `git describe` of the checkout this bundle was built from. Set by scripts/build.mjs. */
declare const __BUILD__: string;

const EDITOR_VIEW_TYPE = 'strdltn.editor';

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

export function activate(context: vscode.ExtensionContext): StrdltnApi {
	const output = vscode.window.createOutputChannel('strdltn');
	// Says which copy is running: the promoted one in the maintainer's own editor
	// (extensionMode Production) or the work in progress in a development host.
	const identity = `strdltn ${context.extension.packageJSON.version} (build ${__BUILD__}, ${vscode.ExtensionMode[context.extensionMode].toLowerCase()})`;
	output.appendLine(identity);
	const sessions = new Set<Session>();
	const packs = new PackCache(output);
	const firmwareCache = new FirmwareCache(output);
	const firmwareLibrary = new FirmwareLibrary(firmwareCache);
	context.subscriptions.push(firmwareLibrary);
	const midi = new MidiBridge(context.asAbsolutePath('dist'), output);
	context.subscriptions.push(midi);
	const snippets = new SnippetLibrary();
	const visuals = new VisualsView();
	const songs = new SongList();
	context.subscriptions.push(songs);
	const firmwareStore = new FirmwareStore(output);
	const browser = new BrowserView(context, snippets, songs, output, {
		preview: (name, index) => previewSound(name, index),
		playing: () => [...sessions].some((s) => s.started),
		control: (message) => mixer.control(message),
		insert: (text, bare, argument, bank) => insertText(text, bare, argument, bank),
		insertFirmware: (text, bare, url) => insertFirmware(text, bare, url),
		insertHardware: (id) => insertHardware(id),
		showScreen: (id) => void screen.show(id),
		openEditor: (id) => market.openEditor(id),
		runNative: async (id) => {
			await nativeFm1.toggle(id);
		},
		manageRepos: () => market.manageRepos(),
		flashHardware: (id) => fm1Flasher.flash(id),
		install: (id) => market.install(id),
		installAll: (ids) => market.installAll(ids),
		firmwareFile: async (id) => (await market.screenSource(id))?.file,
		emuWasmFile: () => market.emuWasmFile().catch(() => undefined),
		previewMidi: (portHint, durationMs) => midi.previewNote(portHint, durationMs),
		wantFirmware: () => market.want(),
		openGallery: (tab) => gallery.open(tab),
		hotSwap: async (message) => {
			if (message.type === 'hotSwap') return void (await hotSwapAtCursor());
			if (message.type === 'hotSwapStep') return hotSwap.step(message.delta);
			if (message.type === 'hotSwapPick') return hotSwap.pick(message.id);
			return hotSwap.end(message.keep);
		},
		stopSong: (uri) => {
			for (const session of sessions) if (session.document.uri.toString() === uri.toString() && session.started) session.stop();
		},
		openTutorial: async (id) => {
			await tutorial.open(id);
		},
	});
	const market = new FirmwareMarket(context, firmwareLibrary, browser, output);
	context.subscriptions.push(market);
	const nativeFm1 = new NativeFm1Host(context, firmwareLibrary, market, output);
	const fm1Flasher = new Fm1Flasher(context, context.asAbsolutePath('dist'), firmwareLibrary, market, midi, output);
	let nativeRunningIds: string[] = [];
	const gallery = new SynthsGallery(context, output, {
		itemsFor: (webview) => browser.itemsFor(webview),
		user: () => browser.userIndex(),
		nativeRunning: () => nativeRunningIds,
		flashEnabled: () => vscode.workspace.getConfiguration('strdltn').get<boolean>('experimental.fm1Flash', false),
		wantFirmware: () => market.want(),
		playForWebview: (id, webview) => browser.playForWebview(id, webview),
		insert: (id) => browser.handle({ type: 'insert', id }),
		copy: (id) => browser.handle({ type: 'copy', id }),
		install: (id) => browser.handle({ type: 'install', id }),
		installAll: (ids) => browser.handle({ type: 'installAll', ids }),
		showScreen: (id) => void browser.handle({ type: 'screen', id }),
		openEditor: (id) => void browser.handle({ type: 'openEditor', id }),
		runNative: (id) => browser.handle({ type: 'runNative', id }),
		manageRepos: () => browser.handle({ type: 'manageRepos' }),
		flashHardware: (id) => browser.handle({ type: 'flashHardware', id }),
	});
	context.subscriptions.push(
		gallery,
		browser.onDidChangeItems(() => gallery.refreshItems()),
		browser.onDidChangeUser((user) => gallery.setUser(user)),
		nativeFm1,
		nativeFm1.onDidChange((ids) => {
			nativeRunningIds = ids;
			browser.setNativeRunning(ids);
			gallery.setNativeRunning(ids);
		}),
	);
	// The popup's Insert does what the Library row's does.
	const screen = new FirmwareScreen(
		context,
		(id) => market.screenSource(id),
		output,
		(id) => void browser.handle({ type: 'insert', id: `firmware:${id}` }),
		(id) => market.install(id),
	);
	void firmwareLibrary.refresh();
	// The MIDI category of the Browser: the ports of this machine, kept current by the worker (it reads them every 2 s).
	// Only where the extension host runs on the user's machine: in a Codespace it would list the cloud machine's.
	context.subscriptions.push(midi.onPorts((ports) => browser.setMidiPorts(ports)));
	// MIDI debugging: every message in and out as text in Output > strdltn (see MidiBridge).
	context.subscriptions.push(
		vscode.commands.registerCommand('strdltn.midi.toggleDebug', async () => {
			const config = vscode.workspace.getConfiguration('strdltn.midi');
			const on = !config.get<boolean>('debug', false);
			await config.update('debug', on, vscode.ConfigurationTarget.Global);
			if (on) output.show(true);
			void vscode.window.showInformationMessage(on ? 'MIDI messages now show in Output > strdltn.' : 'MIDI messages no longer show in the Output.');
		}),
	);
	if (!vscode.env.remoteName) void midi.listPorts();
	/** Evaluates the song again where it plays, so a mute, a solo or a new knob is heard at once. */
	const evaluateIfPlaying = (document: vscode.TextDocument) => {
		for (const session of sessions) if (session.document === document && session.ready && session.started) session.play();
	};
	const toggleChain = async (document: vscode.TextDocument, chain: number, button: 'mute' | 'solo') => {
		const text = lf(document.getText());
		const change = labelEdit(text, chain, button);
		if (!change) return;
		const from = lineColumn(text, change.from);
		const to = lineColumn(text, change.to);
		const edit = new vscode.WorkspaceEdit();
		edit.replace(document.uri, new vscode.Range(from.line, from.character, to.line, to.character), change.insert);
		if (await vscode.workspace.applyEdit(edit)) evaluateIfPlaying(document);
	};
	const knobs = new KnobLearn(midi, output, evaluateIfPlaying, toggleChain);
	context.subscriptions.push(knobs);
	const LIMITER_KEY = 'strdltn.masterLimiter';
	let limiterOn = context.globalState.get<boolean>(LIMITER_KEY, false);
	const setMasterLimiter = (on: boolean) => {
		limiterOn = on;
		void context.globalState.update(LIMITER_KEY, on);
		for (const session of sessions) session.setLimiter(on);
	};

	// Before the Mixer: its first read asks for the automation buttons of Music Controls.
	const automation = new Automation(output, {
		moveSlider: (document, index, from, value) => {
			const session = [...sessions].find((s) => s.document === document && s.ready && s.started);
			session?.moveSlider(index, from, value, true);
			return !!session;
		},
		isPlaying: (document) => [...sessions].some((s) => s.document === document && s.started),
	});
	context.subscriptions.push(automation);
	const mixer = new MixerView(context, output, {
		reveal: (document, offset) => {
			void revealOffset(document, offset);
			// A click on a strip's name: the Rack shows that part.
			rack.selectOffset(document, offset);
		},
		moveSlider: (document, index, from, value) => {
			const session = [...sessions].find((s) => s.document === document && s.ready);
			session?.moveSlider(index, from, value);
			return !!session;
		},
		evaluate: evaluateIfPlaying,
		learnKnob: (document, from) => knobs.learn(document, from, true),
		transport: (document, action) => {
			const session = [...sessions].find((s) => s.document === document && s.ready);
			if (session) return transportOn(session, action);
			// No engine has the song yet: open it and do it there, as the buttons of its title would.
			if (action !== 'stop') void vscode.commands.executeCommand('vscode.open', document.uri).then(() => vscode.commands.executeCommand(`strdltn.${action}`));
		},
		isPlaying: (document) => [...sessions].some((s) => s.document === document && s.started),
		busy: (document) => {
			const of = [...sessions].filter((s) => s.document === document);
			return { recording: of.some((s) => s.recording), rendering: of.some((s) => s.rendering) };
		},
		controls: (state) => browser.setControls(state),
		setLimiter: setMasterLimiter,
		limiterEnabled: () => limiterOn,
		hasError: (document) => [...sessions].some((s) => s.document === document && !!s.error),
		seek: (document, cycle) => {
			const session = [...sessions].find((s) => s.document === document && s.ready);
			session?.seek(cycle);
		},
		dropItem: (document, info) => dropOntoDocument(document, lf(document.getText()).length, info),
		pointerEntered: (document) => browser.pointerEntered(() => void dropOntoDocument(document, lf(document.getText()).length, {})),
		automation: (document, action) => {
			if (action === 'record') automation.setArmed(!automation.armed);
			else if (document) void automation.reenable(document);
		},
		automationState: (document) => ({ armed: automation.armed, overridden: !!document && automation.view(document).overridden }),
		songEntry: (song) => browser.songEntry(song),
		setSongEntry: (song, entry) => browser.setSongEntry(song, entry),
	});
	// The MIDI strips of the Faders view: the outputs for `+ device`, the notes for their LEDs, the macros from the project file.
	context.subscriptions.push(
		midi.onPorts((ports) => mixer.setMidiPorts(ports.outputs)),
		midi.onOut((events) => mixer.midiActivity(events)),
		browser.onDidChangeUser(() => mixer.reloadPerformance()),
	);
	// The Mixer docks in the bottom panel or floats in a window of its own. See "Dock and float" in doc/DAW-PLAN.md.
	// The Devices view keeps no page while hidden: a hidden page draws nothing, and the worklet stops at the frame it
	// waits an answer for. A new page asks for frames again.
	const devices = new DevicesView(context, output, (text) => insertText(text), evaluateIfPlaying);
	const rack = new RackHost(context, {
		front: () => mixer.front(),
		moveSlider: (_document, index, value) => mixer.moveSlider(index, value),
		evaluate: evaluateIfPlaying,
		isPlaying: (document) => [...sessions].some((s) => s.document === document && s.started),
		spectrum: (document, label) => {
			for (const session of sessions) session.spectrum(session.document === document ? label : undefined);
		},
		reveal: (document, offset) => void revealOffset(document, offset),
		post: (message) => devices.postView(message),
	});
	devices.setRack(rack);
	const hotSwap = new HotSwap(output, {
		items: () => browser.all(),
		evaluate: evaluateIfPlaying,
		undoGroup: (document, on) => mixer.undoGroup(document, on),
		undoDepth: (document) => mixer.undoDepth(document),
		show: (view) => void browser.setHotSwap(view),
	});
	/** Locks the hot-swap at the cursor of the song the user works in, picked as an insert picks it. */
	const hotSwapAtCursor = async (): Promise<boolean> => {
		const native = vscode.window.activeTextEditor;
		const strudel = activeEditorSession() ?? (isStrudel(native) ? undefined : lastSession('editor'));
		if (strudel) {
			const offset = await strudel.askCursor();
			if (offset !== undefined) return hotSwap.start(strudel.document, offset);
		}
		const editor = isStrudel(native) ? native : vscode.window.visibleTextEditors.find(isStrudel);
		if (editor) return hotSwap.start(editor.document, lf(editor.document.getText(new vscode.Range(new vscode.Position(0, 0), editor.selection.active))).length);
		void vscode.window.showInformationMessage('strdltn: open a .strudel song and put the cursor on a sound to hot-swap it.');
		return false;
	};
	const mixerPlace = new Place(mixer, { viewId: 'strdltn.mixer', tabType: 'strdltn.mixerTab', title: 'strdltn::Faders', contextKey: 'strdltn.mixerFloating' });
	/** Answers of the engines to `clipQuery`, by id. */
	const clipAnswers = new Map<number, (haps: ClipHap[] | undefined) => void>();
	let clipQueryId = 0;
	const clips = new ClipEditors(context, output, {
		query: (document, label, from, cycles) => {
			const session = [...sessions].find((s) => s.document === document && s.ready);
			const id = ++clipQueryId;
			if (!session?.clipQuery(id, label, from, cycles)) return Promise.resolve(undefined);
			return new Promise((resolve) => {
				const timer = setTimeout(() => {
					clipAnswers.delete(id);
					resolve(undefined);
				}, 3000);
				clipAnswers.set(id, (haps) => {
					clearTimeout(timer);
					clipAnswers.delete(id);
					resolve(haps);
				});
			});
		},
		evaluate: evaluateIfPlaying,
		isPlaying: (document) => [...sessions].some((s) => s.document === document && s.started),
		play: (document) => {
			const session = [...sessions].find((s) => s.document === document && s.ready);
			if (session) return session.play();
			void vscode.commands.executeCommand('vscode.open', document.uri).then(() => vscode.commands.executeCommand('strdltn.play'));
		},
		listen: (input) => midi.listenInputs(input),
		renderMidi: (document, label) => void midiExport.render(document, { part: label }),
	});
	// Recording into a clip hears every open input, and the clip tabs list the inputs.
	context.subscriptions.push(
		midi.onInput((message) => clips.midiIn(message.port, message.bytes, message.at)),
		midi.onPorts((ports) => clips.setInputs(ports.inputs)),
	);
	/** The engine of a song for Render to .mid: a tab that has it, else the song opened in the Strudel editor. */
	const engineFor = async (document: vscode.TextDocument): Promise<Session | undefined> => {
		let session = [...sessions].find((s) => s.document === document && s.ready) ?? [...sessions].find((s) => s.document === document);
		if (!session) {
			await vscode.commands.executeCommand('vscode.openWith', document.uri, EDITOR_VIEW_TYPE);
			session = [...sessions].find((s) => s.document.uri.toString() === document.uri.toString());
		}
		for (let i = 0; session && !session.ready && i < 300; i++) await new Promise((resolve) => setTimeout(resolve, 100));
		return session?.ready ? session : undefined;
	};
	const midiExport = new MidiExport(output, engineFor);
	/** Answers of the engines to `tutorialQuery`, by id. */
	const tutorialAnswers = new Map<number, (answer: Extract<FromWebview, { type: 'tutorialHaps' }>) => void>();
	let tutorialQueryId = 0;
	const tutorial = new TutorialGame(context, output, {
		probe: async (document, cycles) => {
			const session = await engineFor(document);
			const id = ++tutorialQueryId;
			if (!session?.tutorialQuery(id, cycles)) return undefined;
			// A first evaluation loads the default sound packs first; 20 s is the wait of a slow network.
			const answer = await new Promise<Extract<FromWebview, { type: 'tutorialHaps' }> | undefined>((resolve) => {
				const timer = setTimeout(() => {
					tutorialAnswers.delete(id);
					resolve(undefined);
				}, 20000);
				tutorialAnswers.set(id, (a) => {
					clearTimeout(timer);
					tutorialAnswers.delete(id);
					resolve(a);
				});
			});
			if (!answer) return undefined;
			return { code: lf(document.getText()), cycles, cps: answer.cps, parts: answer.parts ?? [], ...(answer.error ? { error: answer.error } : {}), ...(answer.errorFrom !== undefined ? { errorFrom: answer.errorFrom } : {}) };
		},
		sendHud: (document, hud: TutorialHud | null) => {
			for (const session of sessions) if (session.document === document && session.mode === 'editor') session.tutorialHud(hud);
		},
		itemsChanged: () => browser.setTutorial(tutorial.items()),
		hasPage: (uri) => [...sessions].some((s) => s.mode === 'editor' && s.document.uri.toString() === uri.toString()),
	});
	context.subscriptions.push(tutorial);
	browser.setTutorial(tutorial.items());
	/** The part under the cursor of the song in front, in either editor. */
	const openClipAtCursor = () => {
		const native = vscode.window.activeTextEditor;
		if (native?.document.languageId === 'strudel') {
			const text = native.document.getText(new vscode.Range(new vscode.Position(0, 0), native.selection.active));
			const chain = clips.chainAt(native.document, lf(text).length);
			if (chain !== undefined) return void clips.open(native.document, chain);
		}
		const session = [...sessions].find((s) => s.panel.active && s.mode === 'editor');
		if (session) return session.askClipAtCursor();
		void vscode.window.showInformationMessage('strdltn: put the cursor on a part of a song to open its clip.');
	};
	/** strdltn::Arrangement is open: the engines sample their parts after each evaluation. */
	let arrangementOpen = false;
	const arrangement = new ArrangementView(context, output, {
		want: (on) => {
			arrangementOpen = on;
			for (const session of sessions) session.wantActivity(on);
		},
		seek: (document, cycle) => [...sessions].find((s) => s.document === document && s.ready)?.seek(cycle),
		launch: (document, section) => {
			const session = [...sessions].find((s) => s.document === document && s.ready && s.started);
			session?.launch(section);
			return !!session;
		},
		toggleChain: (document, chain, button) => toggleChain(document, chain, button),
		openClip: (document, chain, bar) => void clips.open(document, chain, bar),
		isPlaying: (document) => [...sessions].some((s) => s.document === document && s.started),
		play: (document) => {
			const session = [...sessions].find((s) => s.document === document && s.ready);
			if (session) return session.play();
			void vscode.commands.executeCommand('vscode.open', document.uri).then(() => vscode.commands.executeCommand('strdltn.play'));
		},
		automation: (document) => automation.view(document),
		automationPoints: (document, key, points) => automation.setPoints(document, key, points),
		automationOn: (document, key, on) => automation.setOn(document, key, on),
		automationReenable: (document) => automation.reenable(document),
	});
	context.subscriptions.push(
		automation.onDidChange((uri) => {
			mixer.refreshControls();
			arrangement.automationChanged(uri);
		}),
	);
	const diagnostics = vscode.languages.createDiagnosticCollection('strdltn');
	// Right side, beside the language of the file: it is about the file in front.
	const status = vscode.window.createStatusBarItem('strdltn.status', vscode.StatusBarAlignment.Right, 101);
	status.name = 'strdltn';
	status.command = 'strdltn.togglePlay';
	// The item cannot be asked whether it shows. The test wants to know.
	let statusVisible = false;
	const showStatus = (visible: boolean) => {
		statusVisible = visible;
		if (visible) status.show();
		else status.hide();
	};
	const host: SessionHost = {
		output,
		packs,
		firmwareCache,
		midi,
		diagnostics,
		onDispose: (session) => {
			sessions.delete(session);
			devices.forget(session);
			updateStatus();
		},
		// Every engine loads the same packs, so the list of the engine that spoke last is the list.
		onScopes: (document, scopes) => mixer.setScopes(document, scopes),
		onClock: (document, clock) => {
			clips.setClock(document, clock);
			mixer.setClock(document, clock);
			arrangement.setClock(document, clock);
			automation.setClock(document, clock);
		},
		onActivity: (document, report) => arrangement.setActivity(document, report),
		activityWanted: () => arrangementOpen,
		onJump: (document, jump) => arrangement.setJump(document, jump),
		limiterEnabled: () => limiterOn,
		onSliderLive: (document, from, value, echo) => {
			rack.sliderLive(document, from, value);
			mixer.sliderLive(document, from, value);
			automation.sliderLive(document, from, value, echo);
		},
		onKnobGhost: (document, from, value) => mixer.knobGhost(document, from, value),
		onKnobLearn: (document, from, toggle) => knobs.learn(document, from, toggle),
		onToggleChain: toggleChain,
		onOpenClip: (document, chain) => void clips.open(document, chain),
		onEvaluated: (session) => clips.evaluated(session.document),
		onClipHaps: (_session, id, haps) => clipAnswers.get(id)?.(haps),
		onMidiHaps: (_session, answer) => midiExport.answer(answer),
		onReady: (session) => {
			if (session.mode === 'editor') tutorial.pageReady(session.document);
		},
		onTutorial: (session, action) => void tutorial.action(session.document, action),
		onTutorialHaps: (_session, answer) => tutorialAnswers.get(answer.id)?.(answer),
		onTutorialView: (session, view) => tutorial.viewReported(session.document, view),
		onTutorialPlace: (place) => tutorial.setPlace(place),
		onDrop: (document, offset, info) => dropOntoDocument(document, offset, info),
		onPointerEnter: (document, offset) => browser.pointerEntered(() => void dropOntoDocument(document, offset, {})),
		onWantEmuWasm: () => market.emuWasmFile().catch(() => undefined),
		onFirmwareStoreRead: (session, firmware) => firmwareStore.read(session.document.uri, firmware),
		onFirmwareStore: (session, firmware, name, data) => void firmwareStore.write(session.document.uri, firmware, name, data),
		onDevices: (session, list) => devices.setDevices(session, list),
		onFrame: (session, key, px, values) => devices.frame(session, key, px, values),
		onSpectrum: (session, chain, bins) => rack.spectrumFrame(session.document, chain, bins),
		onCaret: (session, offset) => rack.selectOffset(session.document, offset),
		onAudio: async (session, kind, wav, info) => {
			try {
				const files = await saveAudio(session.document.uri, kind, wav);
				const clipped = info.peak !== undefined && info.peak > 1 ? `, clipped: it peaked at ${info.peak.toFixed(2)} of full scale` : '';
				output.appendLine(`${kind}: ${files.map((f) => vscode.workspace.asRelativePath(f)).join(', ')} (${info.seconds.toFixed(1)} s${clipped})`);
				void songs.refresh();
				const name = files[0].path.split('/').pop();
				void vscode.window.showInformationMessage(`strdltn: ${kind === 'render' ? 'rendered' : 'recorded'} ${name} and its .mp3 (${info.seconds.toFixed(1)} s${clipped})`, 'Play', 'Reveal').then((choice) => {
					if (choice === 'Play') void vscode.commands.executeCommand('vscode.open', files[0]);
					if (choice === 'Reveal') void vscode.commands.executeCommand('revealInExplorer', files[0]);
				});
			} catch (error) {
				void vscode.window.showErrorMessage(`strdltn: could not write the ${kind === 'render' ? 'render' : 'recording'}: ${(error as Error).message}`);
			}
		},
		onSounds: (list) => {
			browser.setSounds(list);
			rememberSoundsSoon(list);
		},
		onState: (session) => {
			// A song that starts brings the Mixer to the front, as the maintainer asked: while
			// it plays, that is where its levels are. Not when the Arrangement or the Devices
			// tab is in front: a scene launched from a stopped song starts it, and the view the
			// click was in must stay (reported on 2026-11-30).
			mixer.setPlaying(session.document, session.started);
			rack.playingChanged(session.document);
			arrangement.setPlaying(session.document, session.started);
			clips.setPlaying(session.document, session.started);
			automation.setPlaying(session.document, [...sessions].some((s) => s.document === session.document && s.started));
			if (session.started && !playing.has(session)) {
				playing.add(session);
				if (!arrangement.visible && !devices.visible) void mixerPlace.reveal();
			} else if (!session.started) playing.delete(session);
			updateStatus();
			updatePanels();
		},
	};
	/** The sessions that played at the last state report, to see a song start. */
	const playing = new Set<Session>();

	const find = (uri: vscode.Uri, mode: Session['mode']) =>
		[...sessions].find((s) => s.mode === mode && s.document.uri.toString() === uri.toString());
	const activeEditorSession = () => [...sessions].find((s) => s.mode === 'editor' && s.panel.active);
	/** The session the user was in last. Focus is in a side bar view when this is asked. */
	const lastSession = (mode?: Session['mode']) =>
		[...sessions].filter((s) => !mode || s.mode === mode).sort((a, b) => b.lastActiveAt - a.lastActiveAt)[0];
	const isStrudel = (editor: vscode.TextEditor | undefined): editor is vscode.TextEditor => editor?.document.languageId === 'strudel';
	/**
	 * The session of the tab in front: the Strudel editor or the stage that is active, or
	 * the stage of the native editor that is active. Undefined in any other tab.
	 */
	const frontSession = () => {
		const native = vscode.window.activeTextEditor;
		return [...sessions].find((s) => s.panel.active) ?? (isStrudel(native) ? find(native.document.uri, 'stage') : undefined);
	};
	/** The Strudel editor in front, not a stage. */
	const frontEditor = () => [...sessions].find((s) => s.panel.active && s.mode === 'editor');
	/** A song that still plays in a tab that is not in front. The one the user was in last. */
	const playingElsewhere = () =>
		[...sessions].filter((s) => s.started).sort((a, b) => b.lastActiveAt - a.lastActiveAt)[0];

	context.subscriptions.push(
		output,
		vscode.window.registerCustomEditorProvider(
			EDITOR_VIEW_TYPE,
			{
				resolveCustomTextEditor(document, panel) {
					// The Strudel editor replaces the stage of the same file. Two engines on
					// one file would play the pattern twice.
					find(document.uri, 'stage')?.panel.dispose();
					sessions.add(new Session(context, document, panel, 'editor', host));
					updateStatus();
				},
			},
			// Without retainContextWhenHidden the webview is destroyed when its tab is
			// hidden, and the sound stops with it.
			{ webviewOptions: { retainContextWhenHidden: true }, supportsMultipleEditorsPerDocument: false },
		),
		// The Browser keeps its page while hidden, so its filters and open headings survive a
		// switch to another side bar.
		vscode.window.registerWebviewViewProvider('strdltn.browser', browser.provider('library'), { webviewOptions: { retainContextWhenHidden: true } }),
		// The Mixer keeps its page too, so its strips stay unfolded behind the Terminal tab.
		vscode.window.registerWebviewViewProvider('strdltn.mixer', mixerPlace, { webviewOptions: { retainContextWhenHidden: true } }),
		vscode.window.registerWebviewViewProvider('strdltn.devices', devices),
		// Not kept while hidden: the host holds the mode and the sampling, and a new page gets them on `ready`.
		vscode.window.registerWebviewViewProvider('strdltn.arrangement', arrangement),
		vscode.commands.registerCommand('strdltn.arrangement.toggleMode', () => arrangement.setMode()),
		vscode.commands.registerCommand('strdltn.automation.record', () => automation.setArmed(!automation.armed)),
		vscode.commands.registerCommand('strdltn.automation.reenable', () => {
			const document = mixer.front();
			if (document) return automation.reenable(document);
		}),
		vscode.commands.registerCommand('strdltn.clip.open', openClipAtCursor),
		vscode.commands.registerCommand('strdltn.clip.openLine', async (arg?: { lineNumber: number; uri: vscode.Uri }) => {
			if (!arg?.uri) return openClipAtCursor();
			const document = await vscode.workspace.openTextDocument(arg.uri);
			const line = document.lineAt(arg.lineNumber - 1);
			const offset = lf(document.getText(new vscode.Range(new vscode.Position(0, 0), new vscode.Position(line.lineNumber, line.firstNonWhitespaceCharacterIndex)))).length;
			const chain = clips.chainAt(document, offset);
			if (chain === undefined) return void vscode.window.showInformationMessage('strdltn: this line is not part of a melody or drum part.');
			clips.open(document, chain);
		}),
		// The stage plays here, so it keeps its page (and its sound) while another tab of the panel is in front.
		vscode.window.registerWebviewViewProvider(VISUALS_VIEW, visuals, { webviewOptions: { retainContextWhenHidden: true } }),
		vscode.commands.registerCommand('strdltn.mixer.float', () => mixerPlace.float()),
		vscode.commands.registerCommand('strdltn.mixer.dock', () => mixerPlace.dock()),
		diagnostics,
		status,
		vscode.window.onDidChangeActiveTextEditor(() => updateStatus()),
		vscode.commands.registerCommand('strdltn.focusSearch', () => browser.focusSearch()),
		vscode.commands.registerCommand('strdltn.refreshBrowser', () =>
			Promise.all([browser.refresh(), ...[...sessions].flatMap((s) => [s.refreshSamples(), s.refreshFirmware()])]),
		),
		vscode.workspace.onDidChangeWorkspaceFolders(() => browser.refresh()),

		vscode.commands.registerCommand('strdltn.record', async () => {
			const session = await readySession();
			if (session) transportOn(session, 'record');
		}),
		vscode.commands.registerCommand('strdltn.render', async () => {
			const session = await readySession();
			if (session) transportOn(session, 'render');
		}),
		// The Command Palette and the title buttons of the Faders and Arrangement views: the whole song in front.
		vscode.commands.registerCommand('strdltn.renderMidi', async (arg?: { uri?: vscode.Uri | string; part?: string; cycles?: number }) => {
			const document = await songForMidi(arg?.uri);
			if (!document) return void vscode.window.showInformationMessage('strdltn: open a .strudel song to render it to .mid.');
			return midiExport.render(document, { part: arg?.part, cycles: arg?.cycles });
		}),
		vscode.commands.registerCommand('strdltn.play', async () => {
			const session = activeEditorSession() ?? (await stageForActiveTextEditor()) ?? onlySession();
			session?.play();
		}),
		// Stop is for the song in front. With nothing playing there, it is for the song
		// that plays in another tab, so the key always ends a sound you hear.
		vscode.commands.registerCommand('strdltn.stop', () => {
			browser.stopPreview();
			gallery.stopPreview();
			midi.stopPreview();
			const front = frontSession();
			(front?.started ? front : (playingElsewhere() ?? front))?.stop();
		}),
		vscode.commands.registerCommand('strdltn.stopAll', () => {
			browser.stopPreview();
			gallery.stopPreview();
			midi.stopPreview();
			sessions.forEach((s) => s.stop());
		}),
		// Dropping a synth, firmware, drum or snippet from the Browser onto the native VS Code editor.
		vscode.languages.registerDocumentDropEditProvider('strudel', {
			async provideDocumentDropEdits(document, position, dataTransfer) {
				const mime = dataTransfer.get(DROP_MIME);
				let id: string | undefined;
				let index: number | undefined;
				if (mime) {
					try {
						const parsed = JSON.parse(await mime.asString()) as { id?: string; index?: number };
						id = parsed.id;
						index = parsed.index;
					} catch {
						// Fall back to lastDrag below.
					}
				}
				const resolved = browser.resolveDrop(id, index);
				if (!resolved) return undefined;
				const { item } = resolved;
				if (item.kind === 'firmware' && item.available) {
					await market.install(item.id.slice('firmware:'.length));
				}
				const text = lf(document.getText());
				const offset = textOffset(text, position);
				const midiPort = item.kind === 'firmware' && item.runtime === 'hardware' ? midi.findOutput('fm-1') : undefined;
				const changes = dropEdits(item, text, offset, resolved.index, { midiPort });
				const edit = new vscode.WorkspaceEdit();
				if (item.kind === 'firmware' && item.runtime === 'hardware') {
					const profile = HARDWARE_FM1_PROFILES.find((p) => p.id === item.id.slice('firmware:'.length));
					const mapLoad = profile ? midimapLoadEdit(text, profile) : undefined;
					if (mapLoad) {
						const p = lineColumn(text, mapLoad.offset);
						edit.insert(document.uri, new vscode.Position(p.line, p.character), mapLoad.text);
					}
				} else if (item.kind === 'firmware' && !item.available && item.runtime !== 'fwsc' && item.url) {
					const load = firmwareLoadEdit(text, item.url);
					if (load) {
						const p = lineColumn(text, load.offset);
						edit.insert(document.uri, new vscode.Position(p.line, p.character), load.text);
					}
				}
				for (const change of changes) {
					const from = lineColumn(text, change.from);
					const to = lineColumn(text, change.to);
					edit.replace(document.uri, new vscode.Range(from.line, from.character, to.line, to.character), change.insert);
				}
				const drop = new vscode.DocumentDropEdit('');
				drop.additionalEdit = edit;
				return drop;
			},
		}),
		// The click on the status bar item.
		vscode.commands.registerCommand('strdltn.togglePlay', () => {
			const session = frontSession() ?? (isStrudel(vscode.window.activeTextEditor) ? undefined : playingElsewhere());
			if (session?.started) return session.stop();
			return vscode.commands.executeCommand('strdltn.play');
		}),
		vscode.commands.registerCommand('strdltn.hotSwap', () => hotSwapAtCursor()),
		vscode.commands.registerCommand('strdltn.tutorial.open', async (arg?: string | { id?: string }) => {
			let id = typeof arg === 'string' ? arg : arg?.id;
			if (!id) {
				const progress = tutorial.state().progress.stages;
				const pick = await vscode.window.showQuickPick(
					STAGES.map((s) => ({ label: `${s.chapter}.${s.index} ${s.title}`, description: progress[s.id] ? '*'.repeat(progress[s.id].stars) : '', detail: s.brief, id: s.id })),
					{ title: 'strdltn: Play a tutorial stage', matchOnDetail: true },
				);
				id = pick?.id;
			}
			if (id) await tutorial.open(id);
		}),
		// Ctrl+Alt+V. In the Strudel editor its page plays the code first, as the HUD's Verify button does.
		vscode.commands.registerCommand('strdltn.tutorial.verify', async () => {
			const front = frontEditor();
			if (front && tutorial.stageOf(front.document)) return front.tutorialVerify();
			const native = vscode.window.activeTextEditor;
			if (native && tutorial.stageOf(native.document)) return void (await tutorial.verify(native.document));
			void vscode.window.showInformationMessage('strdltn: Verify works in a tutorial stage. Run "strdltn: Play a tutorial stage" to start one.');
		}),
		vscode.commands.registerCommand('strdltn.newTrack',(arg?: { group?: string }) => browser.newTrack(typeof arg?.group === 'string' ? arg.group : undefined)),
		vscode.commands.registerCommand('strdltn.clearFirmwareCache', () => clearFirmwareCache(true)),
		vscode.commands.registerCommand('strdltn.showPackCache', showPackCache),
		vscode.commands.registerCommand('strdltn.clearPackCache', clearPackCache),
		vscode.commands.registerCommand('strdltn.openStage', () => stageForActiveTextEditor()),
		vscode.commands.registerCommand('strdltn.toggleMode', toggleMode),
		// VS Code's editing keys in the Strudel editor. Upstream's CodeMirror binds none of
		// these keys (Ctrl+F, Ctrl+H, Ctrl+G, Ctrl+D, Ctrl+Shift+L), so the key leaves the webview and VS Code runs these, bound under
		// `activeCustomEditorId == strdltn.editor`. A user rebinds them like any command.
		knobs.onLearning(({ document, from }) => {
			for (const session of sessions) if (session.document === document) session.knobLearning(from);
			mixer.knobLearning(document, from);
		}),
		// Ctrl+Alt+K: the Strudel editor knows its own cursor; the native editor's is here.
		vscode.commands.registerCommand('strdltn.knobLearn', () => {
			const editor = frontEditor();
			if (editor) return editor.knobLearn();
			const native = vscode.window.activeTextEditor;
			if (isStrudel(native)) return knobs.learnAtOffset(native.document, native.document.offsetAt(native.selection.active));
		}),
		// The line number menu and M / S / C hover links of the native editor.
		vscode.commands.registerCommand('strdltn.knobLearnLine', async (arg?: { lineNumber: number; uri: vscode.Uri }) => {
			if (!arg) return;
			const document = await vscode.workspace.openTextDocument(arg.uri);
			return knobs.learnLine(document, arg.lineNumber - 1, true);
		}),
		vscode.commands.registerCommand('strdltn.knobLearnAtLine', async (arg?: { uri: string; from: number; toggle?: boolean }) => {
			if (!arg) return;
			const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(arg.uri));
			return knobs.learn(document, arg.from, arg.toggle ?? true);
		}),
		vscode.commands.registerCommand('strdltn.toggleChainLine', async (arg?: { uri: string; chain: number; button: 'mute' | 'solo' }) => {
			if (!arg) return;
			const document = await vscode.workspace.openTextDocument(vscode.Uri.parse(arg.uri));
			return toggleChain(document, arg.chain, arg.button);
		}),
		vscode.commands.registerCommand('strdltn.muteChainLine', async (arg?: { lineNumber: number; uri: vscode.Uri }) => {
			if (!arg) return;
			const document = await vscode.workspace.openTextDocument(arg.uri);
			return knobs.toggleChainAtLine(document, arg.lineNumber - 1, 'mute');
		}),
		vscode.commands.registerCommand('strdltn.soloChainLine', async (arg?: { lineNumber: number; uri: vscode.Uri }) => {
			if (!arg) return;
			const document = await vscode.workspace.openTextDocument(arg.uri);
			return knobs.toggleChainAtLine(document, arg.lineNumber - 1, 'solo');
		}),
		...(['find', 'replace', 'gotoLine', 'selectNextMatch', 'selectAllMatches'] as const).map((action) =>
			vscode.commands.registerCommand(`strdltn.editor.${action}`, () => frontEditor()?.editorAction(action)),
		),

		// The Browser calls these itself. They stay commands for keybindings and for the test,
		// with a sound or a snippet given by name.
		vscode.commands.registerCommand('strdltn.previewSound', (arg: { sound: { name: string }; index?: number }) => previewSound(arg.sound.name, arg.index ?? 0)),
		vscode.commands.registerCommand('strdltn.insertSound', (arg: { sound: { name: string } }) => insertText(arg.sound.name)),
		// The header of a snippet describes it. Only the code goes into the song.
		vscode.commands.registerCommand('strdltn.insertSnippet', (snippet: { name: string }) => {
			const found = snippets.find(snippet.name);
			if (found) return insertText(found.code);
		}),
		vscode.commands.registerCommand('strdltn.runNativeFm1', async (id?: string) => {
			if (typeof id === 'string' && id) {
				await nativeFm1.toggle(id);
				return;
			}
			const picks = [
				{ label: 'SHRUB (native fm1-live JIT)', id: 'shrub', description: 'Run your SHRUB .fwsc natively at 240 MHz' },
				...firmwareLibrary
					.all()
					.filter((fw) => fw.runtime === 'fwsc')
					.map((fw) => ({ label: fw.name, id: fw.id, description: `Installed .fwsc (${fw.path})` })),
			];
			const chosen = await vscode.window.showQuickPick(picks, { placeHolder: 'Choose an FM-1 .fwsc firmware to run natively in fm1-live' });
			if (chosen) await nativeFm1.toggle(chosen.id);
		}),
		vscode.commands.registerCommand('strdltn.stopNativeFm1', () => nativeFm1.stopAll()),
		vscode.commands.registerCommand('strdltn.manageFirmwareRepos', () => market.manageRepos()),
		vscode.commands.registerCommand('strdltn.installAllFirmwares', () => market.installAll()),
		vscode.commands.registerCommand('strdltn.flashFm1Hardware', (id?: string) => fm1Flasher.flash(typeof id === 'string' ? id : undefined)),
		vscode.commands.registerCommand('strdltn.openSynthsGallery', () => gallery.open('all')),
		vscode.commands.registerCommand('strdltn.openWelcome', () => welcome.open()),
		vscode.workspace.onDidChangeConfiguration((event) => {
			if (event.affectsConfiguration('strdltn.experimental.fm1Flash')) {
				const on = vscode.workspace.getConfiguration('strdltn').get<boolean>('experimental.fm1Flash', false);
				browser.setFlashEnabled(on);
				gallery.setFlashEnabled(on);
			}
		}),
		vscode.commands.registerCommand('strdltn.showVersion', () => vscode.window.showInformationMessage(identity)),
	);

	watchFolders();

	/**
	 * The status bar item says what the song in front does: loading, stopped, playing,
	 * waiting for a click, or an error in the code. It is hidden in a tab that is not a
	 * Strudel file, unless a song still plays in the background. Then it names that song.
	 */
	/**
	 * `strdltn.showPanels`, the `when` of the Faders, Devices, Arrangement and Visuals views (UX-12): shown while a
	 * `.strudel` file is in front (Strudel editor or native) or a song plays, hidden on other code, unless
	 * `strdltn.panels.autoHide` is off. The Strudel editor is a custom editor, so `activeTextEditor` is
	 * undefined there: the active tab says which file is in front.
	 */
	let panelsShown = true;
	function updatePanels(): void {
		const autoHide = vscode.workspace.getConfiguration('strdltn').get<boolean>('panels.autoHide', true);
		const tab = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
		const uri = tab instanceof vscode.TabInputCustom || tab instanceof vscode.TabInputText ? tab.uri : undefined;
		const strudelInFront = !!uri && uri.path.endsWith('.strudel');
		const show = !autoHide || strudelInFront || playing.size > 0;
		panelsShown = show;
		void vscode.commands.executeCommand('setContext', 'strdltn.showPanels', show);
	}

	function updateStatus(): void {
		const native = vscode.window.activeTextEditor;
		const front = frontSession();
		const session = front ?? (isStrudel(native) ? undefined : playingElsewhere());
		if (!session) {
			// A Strudel file in the native editor that has not played yet has no stage.
			if (!isStrudel(native)) return showStatus(false);
			status.text = '$(debug-stop) strdltn: stopped';
			status.tooltip = 'Click to play. A stage opens beside the code.';
			status.backgroundColor = undefined;
			return showStatus(true);
		}
		const name = session.document.uri.path.split('/').pop();
		const where = session === front ? '' : `${name} `;
		const { started, audio, needsClick } = session.state;
		let icon = started ? 'play' : 'debug-stop';
		let text = started ? 'playing' : 'stopped';
		if (!session.ready) [icon, text] = ['loading~spin', 'loading'];
		else if (needsClick) [icon, text] = ['mute', `click in the ${session.mode === 'stage' ? 'stage' : 'editor'} for sound`];
		else if (session.error) [icon, text] = ['error', started ? 'playing, error in the code' : 'error in the code'];
		status.text = `$(${icon}) strdltn: ${where}${text}`;
		status.tooltip = [
			`${name}: ${started ? 'playing' : 'stopped'}, audio ${audio}`,
			...(session.error ? [`Error: ${session.error}`] : []),
			...(needsClick ? ['A browser starts no sound without a click inside the page.'] : []),
			`Click to ${started ? 'stop' : 'play'}.`,
		].join('\n');
		status.backgroundColor = session.error ? new vscode.ThemeColor('statusBarItem.errorBackground') : undefined;
		showStatus(true);
	}

	// ---- the sound list between starts ----------------------------------------------
	//
	// The list lives in an engine, and an engine exists only while a .strudel file is
	// open. So the last list is kept in a file and shown at the next start, before any
	// file is open. The workspace keeps the whole list. A second copy without the
	// sounds that belong to one workspace (its own samples, the packs of its songs) is
	// for a workspace that has no list yet.

	const soundFiles = () => ({
		workspace: context.storageUri && vscode.Uri.joinPath(context.storageUri, 'sounds.json'),
		global: vscode.Uri.joinPath(context.globalStorageUri, 'sounds.json'),
	});
	let rememberTimer: ReturnType<typeof setTimeout> | undefined;
	let remembering: Promise<unknown> = Promise.resolve();
	function rememberSoundsSoon(list: SoundInfo[]): void {
		clearTimeout(rememberTimer);
		rememberTimer = setTimeout(() => {
			const write = async (file: vscode.Uri | undefined, kept: SoundInfo[]) => {
				if (!file) return;
				await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(file, '..'));
				await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(JSON.stringify(kept)));
			};
			const files = soundFiles();
			const shared = list.filter((sound) => sound.tag !== 'local' && !/^(github:|https:)/.test(sound.tag ?? ''));
			remembering = Promise.all([write(files.workspace, list), write(files.global, shared)]).catch((error: Error) =>
				output.appendLine(`sound list not kept: ${error.message}`),
			);
		}, 2000);
	}
	async function readSounds(): Promise<SoundInfo[]> {
		const files = soundFiles();
		for (const file of [files.workspace, files.global]) {
			if (!file) continue;
			try {
				const list = JSON.parse(new TextDecoder().decode(await vscode.workspace.fs.readFile(file)));
				if (Array.isArray(list)) return list;
			} catch {
				// Never written, or not readable. Try the next one.
			}
		}
		return [];
	}
	async function recallSounds(): Promise<void> {
		const list = await readSounds();
		// An engine may have answered while the file was read. Its list is the newer one.
		if (list.length && !browser.allSounds().length) browser.setSounds(list);
	}

	// ---- the cache of remote samples ------------------------------------------------

	const workspaceUris = () => (vscode.workspace.workspaceFolders ?? []).map((folder) => folder.uri);
	const describe = (usage: CacheUsage) =>
		`${formatBytes(usage.bytes)} in ${usage.files} files${usage.packs.length ? ` (${usage.packs.join(', ')})` : ''}`;

	async function showPackCache(): Promise<void> {
		const usage = await packs.usage(workspaceUris());
		if (!usage.files) return void vscode.window.showInformationMessage('The sample pack cache is empty.');
		const answer = await vscode.window.showInformationMessage(`Sample pack cache (.strdltn/cache): ${describe(usage)}.`, 'Clear cache');
		if (answer) await clearPackCache();
	}

	async function clearPackCache(): Promise<void> {
		if (packs.busy) return void vscode.window.showWarningMessage('A sample pack is being downloaded. Clear the cache when it is done.');
		const usage = await packs.usage(workspaceUris());
		if (!usage.files) return void vscode.window.showInformationMessage('The sample pack cache is empty.');
		const answer = await vscode.window.showWarningMessage(
			'Delete the sample pack cache?',
			{
				modal: true,
				detail: `${describe(usage)}, in .strdltn/cache. A song that loads a pack downloads it again the next time it is opened or edited. To stop that, turn off the setting strdltn.remoteSamples.cache.`,
			},
			'Delete',
		);
		if (answer !== 'Delete') return;
		await packs.clear(workspaceUris());
		void vscode.window.showInformationMessage(`Sample pack cache deleted: ${formatBytes(usage.bytes)}.`);
	}

	/**
	 * Empties the global firmware cache (the hub downloads, the pictures, the fm1-live runner, the flash files) after a
	 * confirmation. Firmwares installed in a project and the copies of `.strdltn/cache/firmware/` stay. fm1-live stops
	 * first, so its runner can be deleted on Windows.
	 */
	async function clearFirmwareCache(ask: boolean): Promise<{ before: { files: number; bytes: number }; after: { files: number; bytes: number }; kept: string[] }> {
		const before = await market.previews.usage();
		if (!before.files) {
			if (ask) void vscode.window.showInformationMessage('The firmware cache is empty.');
			return { before, after: before, kept: [] };
		}
		if (ask) {
			const answer = await vscode.window.showWarningMessage(
				'Delete the firmware cache?',
				{
					modal: true,
					detail: `${formatBytes(before.bytes)} in ${before.files} files: firmwares downloaded from the repositories, their pictures, the fm1-live runner and the flash files, in the extension's global storage. Firmwares installed in a project (firmware/) and the copies in .strdltn/cache/firmware/ stay. What is deleted is downloaded again when it is needed.`,
				},
				'Delete',
			);
			if (answer !== 'Delete') return { before, after: before, kept: [] };
		}
		nativeFm1.stopAll();
		const { kept } = await market.clearCache();
		const after = await market.previews.usage();
		output.appendLine(`firmware cache: ${formatBytes(before.bytes)} deleted${kept.length ? `, kept ${kept.join(', ')}` : ''}`);
		if (ask) void vscode.window.showInformationMessage(`Firmware cache deleted: ${formatBytes(before.bytes - after.bytes)}.${kept.length ? ` Not deleted: ${kept.join(', ')}.` : ''}`);
		return { before, after, kept };
	}

	/** Converts a VS Code line/character position into a `\n`-normalized character offset. */
	function textOffset(lfText: string, position: vscode.Position): number {
		let offset = 0;
		for (let line = 0; line < position.line && offset < lfText.length; line++) {
			const next = lfText.indexOf('\n', offset);
			if (next < 0) return lfText.length;
			offset = next + 1;
		}
		return Math.min(lfText.length, offset + position.character);
	}

	/** Expands a dragged Browser item into a full playable line at `offset` in the Strudel editor, installing Available firmwares automatically. */
	async function dropOntoDocument(document: vscode.TextDocument, offset: number, info: { id?: string; index?: number; text?: string }): Promise<void> {
		const resolved = browser.resolveDrop(info.id, info.index);
		const text = lf(document.getText());
		if (!resolved) {
			if (!info.text) return;
			const p = lineColumn(text, Math.max(0, Math.min(text.length, offset)));
			const edit = new vscode.WorkspaceEdit();
			edit.insert(document.uri, new vscode.Position(p.line, p.character), info.text);
			await vscode.workspace.applyEdit(edit);
			return;
		}
		const { item } = resolved;
		if (item.kind === 'firmware' && item.available) {
			await market.install(item.id.slice('firmware:'.length));
			await Promise.all([...sessions].map((s) => s.refreshFirmware()));
		}
		const fresh = lf(document.getText());
		const midiPort = item.kind === 'firmware' && item.runtime === 'hardware' ? midi.findOutput('fm-1') : undefined;
		const changes = dropEdits(item, fresh, offset, resolved.index, { midiPort, trim: resolved.trim });
		const edit = new vscode.WorkspaceEdit();
		if (item.kind === 'firmware' && item.runtime === 'hardware') {
			const profile = HARDWARE_FM1_PROFILES.find((p) => p.id === item.id.slice('firmware:'.length));
			const mapLoad = profile ? midimapLoadEdit(fresh, profile) : undefined;
			if (mapLoad) {
				const p = lineColumn(fresh, mapLoad.offset);
				edit.insert(document.uri, new vscode.Position(p.line, p.character), mapLoad.text);
			}
		} else if (item.kind === 'firmware' && !item.available && item.runtime !== 'fwsc' && item.url) {
			const load = firmwareLoadEdit(fresh, item.url);
			if (load) {
				const p = lineColumn(fresh, load.offset);
				edit.insert(document.uri, new vscode.Position(p.line, p.character), load.text);
			}
		}
		for (const change of changes) {
			const from = lineColumn(fresh, change.from);
			const to = lineColumn(fresh, change.to);
			edit.replace(document.uri, new vscode.Range(from.line, from.character, to.line, to.character), change.insert);
		}
		if (await vscode.workspace.applyEdit(edit)) {
			evaluateIfPlaying(document);
		}
	}

	/** Inserts a real FM-1 hardware MIDI profile line plus its `midimaps(...)` header when missing. */
	async function insertHardware(id: string): Promise<void> {
		const profile = HARDWARE_FM1_PROFILES.find((p) => p.id === id);
		if (!profile) return;
		const port = midi.findOutput('fm-1') ?? profile.defaultPort;
		const snippet = hardwareFirmwareCode(profile, port);
		const native = vscode.window.activeTextEditor;
		const target = activeEditorSession()?.document ?? (isStrudel(native) ? native.document : lastSession()?.document);
		if (target) {
			const text = lf(target.getText());
			const mapLoad = midimapLoadEdit(text, profile);
			if (mapLoad) {
				const p = lineColumn(text, mapLoad.offset);
				const edit = new vscode.WorkspaceEdit();
				edit.insert(target.uri, new vscode.Position(p.line, p.character), mapLoad.text);
				await vscode.workspace.applyEdit(edit);
			}
		}
		await insertText(snippet.code, snippet.name);
	}

	function previewSound(name: string, index: number): void {
		const session = activeEditorSession() ?? lastSession();
		// Samples and plain waves play in the Browser without this. What is left needs the
		// engine: soundfonts, supersaw, firmwares.
		if (!session) return void vscode.window.showInformationMessage(`"${name}" is played by the Strudel engine: open a .strudel file first.`);
		session.preview(name, index);
	}

	/**
	 * Inserts at the cursor of whichever editor the user is working in. The Strudel
	 * editor is a webview, so `activeTextEditor` is undefined while it is the active tab.
	 */
	async function insertText(text: string, bare?: string, argument?: InsertArgument, bank?: string): Promise<void> {
		const strudel = activeEditorSession();
		const native = vscode.window.activeTextEditor;
		if (strudel) return strudel.insert(text, bare, argument, bank);
		const applyNative = async (editor: vscode.TextEditor, selections: readonly vscode.Selection[]) => {
			const code = lf(editor.document.getText());
			const seen = new Set<string>();
			const edits = selections
				.flatMap((selection) => chooseInsertEdits(code, textOffset(code, selection.start), textOffset(code, selection.end), text, bare, argument, bank))
				.filter((e) => {
					const key = `${e.from}:${e.to}:${e.insert}`;
					if (seen.has(key)) return false;
					seen.add(key);
					return true;
				});
			await editor.edit((builder) => {
				for (const e of edits) {
					const from = lineColumn(code, e.from);
					const to = lineColumn(code, e.to);
					builder.replace(new vscode.Range(from.line, from.character, to.line, to.character), e.insert);
				}
			});
		};
		// Only into a Strudel file. A click in the Sounds view (before the Browser) while a
		// markdown file had the focus typed sound names into it, and nobody saw it happen.
		if (isStrudel(native)) return applyNative(native, native.selections);
		const last = lastSession('editor');
		if (last) return last.insert(text, bare, argument, bank);
		// A tab of ours is in front (the firmware screen), and the song is in the native editor beside it.
		const visible = vscode.window.visibleTextEditors.find(isStrudel);
		if (visible) return applyNative(visible, [visible.selection]);
		void vscode.window.showInformationMessage('Open a .strudel file to insert into.');
	}

	/** The song an insert goes into, picked as insertText picks it. */
	function insertTarget(): vscode.TextDocument | undefined {
		const native = vscode.window.activeTextEditor;
		return (activeEditorSession() ?? (isStrudel(native) ? undefined : lastSession('editor')))?.document ?? (isStrudel(native) ? native.document : vscode.window.visibleTextEditors.find(isStrudel)?.document);
	}

	/**
	 * A firmware's line at the cursor. A cached firmware plays only in a song that loads it, so when the song has no
	 * `firmware('<url>')` for it, that line goes in first, at the top (firmwareLoadEdit). Both editors follow a
	 * WorkspaceEdit, and the cursor moves with the text above it, so the line at the cursor still lands where it was.
	 */
	async function insertFirmware(text: string, bare: string, url?: string): Promise<void> {
		const document = insertTarget();
		if (url && document) {
			const code = lf(document.getText());
			const load = firmwareLoadEdit(code, url);
			if (load) {
				const at = lineColumn(code, load.offset);
				const eol = document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
				const edit = new vscode.WorkspaceEdit();
				edit.insert(document.uri, new vscode.Position(at.line, at.character), load.text.replace(/\n/g, eol));
				await vscode.workspace.applyEdit(edit);
			}
		}
		return insertText(text, bare);
	}

	/**
	 * Puts the cursor at an offset of a song: in its Strudel editor when it has one,
	 * else in the native editor, opened where the song already shows.
	 */
	async function revealOffset(document: vscode.TextDocument, offset: number): Promise<void> {
		const strudel = find(document.uri, 'editor');
		if (strudel) {
			strudel.panel.reveal(undefined, false);
			return strudel.select(offset);
		}
		const shown = vscode.window.visibleTextEditors.find((e) => e.document === document);
		const at = lineColumn(lf(document.getText()), offset);
		const position = new vscode.Position(at.line, at.character);
		await vscode.window.showTextDocument(document, { viewColumn: shown?.viewColumn, selection: new vscode.Range(position, position) });
	}

	/** New samples, snippets and songs show up without a reload. */
	function watchFolders(): void {
		// The Songs of the Browser are every .strudel file of the workspace, so it follows all
		// of them. Not changes: it shows names, and a save does not change a name.
		const songFiles = vscode.workspace.createFileSystemWatcher('**/*.strudel', false, true, false);
		// Renders and recordings show under Render in the Library, so a new .wav or .mp3 is looked at too.
		const audioFiles = vscode.workspace.createFileSystemWatcher('**/*.{wav,mp3}', false, true, false);
		let filesTimer: ReturnType<typeof setTimeout> | undefined;
		const filesChanged = () => {
			// A checkout or a copied folder fires one event per file.
			clearTimeout(filesTimer);
			filesTimer = setTimeout(() => void songs.refresh(), 300);
		};
		// The colors and tags of the project, when git or a hand edit changes the file.
		const indexFile = vscode.workspace.createFileSystemWatcher(`**/${INDEX_FILE}`);
		let indexTimer: ReturnType<typeof setTimeout> | undefined;
		const indexChanged = () => {
			clearTimeout(indexTimer);
			indexTimer = setTimeout(() => void browser.refresh(), 300);
		};
		context.subscriptions.push(
			songFiles,
			songFiles.onDidCreate(filesChanged),
			songFiles.onDidDelete(filesChanged),
			audioFiles,
			audioFiles.onDidCreate(filesChanged),
			audioFiles.onDidDelete(filesChanged),
			indexFile,
			indexFile.onDidCreate(indexChanged),
			indexFile.onDidChange(indexChanged),
		);
		let watchers: vscode.Disposable[] = [];
		let samplesTimer: ReturnType<typeof setTimeout> | undefined;
		const samplesChanged = () => {
			// Copying a folder of samples fires one event per file.
			clearTimeout(samplesTimer);
			samplesTimer = setTimeout(() => sessions.forEach((s) => void s.refreshSamples()), 500);
		};
		let firmwareTimer: ReturnType<typeof setTimeout> | undefined;
		const firmwareChanged = () => {
			clearTimeout(firmwareTimer);
			firmwareTimer = setTimeout(() => sessions.forEach((s) => void s.refreshFirmware()), 500);
		};
		const create = () => {
			watchers.forEach((w) => w.dispose());
			const configuration = vscode.workspace.getConfiguration('strdltn');
			const samplesWatcher = vscode.workspace.createFileSystemWatcher(`**/${configuration.get('samplesFolder', 'samples')}/**`);
			const libWatcher = vscode.workspace.createFileSystemWatcher(`**/${SnippetLibrary.folderName()}/**/*.strudel`);
			const firmwareWatcher = vscode.workspace.createFileSystemWatcher(`**/${configuration.get('firmwareFolder', 'firmware')}/**`);
			watchers = [
				samplesWatcher,
				libWatcher,
				firmwareWatcher,
				firmwareWatcher.onDidCreate(firmwareChanged),
				firmwareWatcher.onDidDelete(firmwareChanged),
				firmwareWatcher.onDidChange(firmwareChanged),
				samplesWatcher.onDidCreate(samplesChanged),
				samplesWatcher.onDidDelete(samplesChanged),
				libWatcher.onDidCreate(() => snippets.refresh()),
				libWatcher.onDidDelete(() => snippets.refresh()),
				// A saved edit can change the header, which the Browser shows.
				libWatcher.onDidChange(() => snippets.refresh()),
			];
		};
		create();
		context.subscriptions.push(
			{ dispose: () => watchers.forEach((w) => w.dispose()) },
			vscode.workspace.onDidChangeConfiguration((event) => {
				if (!event.affectsConfiguration('strdltn')) return;
				create();
				samplesChanged();
				void snippets.refresh();
			}),
		);
	}

	/** Play, Stop, Record or Render on one engine. A render takes the song's `// @length`, else the setting. */
	function transportOn(session: Session, action: 'play' | 'stop' | 'record' | 'render'): void {
		if (action === 'play') return session.play();
		if (action === 'stop') return session.stop();
		if (action === 'record') return session.record();
		const fallback = vscode.workspace.getConfiguration('strdltn.render').get<number>('cycles', DEFAULT_RENDER_CYCLES);
		session.render(renderCycles(session.document.getText(), fallback));
	}

	/** The engine a command acts on, once its page is loaded: a record or render sent before then would be lost. */
	async function readySession(): Promise<Session | undefined> {
		const session = activeEditorSession() ?? (await stageForActiveTextEditor()) ?? onlySession();
		for (let i = 0; session && !session.ready && i < 100; i++) await new Promise((resolve) => setTimeout(resolve, 100));
		return session?.ready ? session : undefined;
	}

	/** The song a Render to .mid is for: the one named, else the song in front, else the song the user was in last. */
	async function songForMidi(uri?: vscode.Uri | string): Promise<vscode.TextDocument | undefined> {
		if (uri) return vscode.workspace.openTextDocument(typeof uri === 'string' ? vscode.Uri.parse(uri) : uri);
		const native = vscode.window.activeTextEditor;
		return frontSession()?.document ?? (native?.document.languageId === 'strudel' ? native.document : undefined) ?? lastSession()?.document;
	}

	function onlySession(): Session | undefined {
		return sessions.size === 1 ? [...sessions][0] : undefined;
	}

	/** A stage that is being opened. A second play in the meantime waits for it instead of opening another. */
	let openingStage: Promise<Session> | undefined;

	async function stageForActiveTextEditor(): Promise<Session | undefined> {
		const editor = vscode.window.activeTextEditor;
		if (!editor || editor.document.languageId !== 'strudel') return undefined;
		const existing = find(editor.document.uri, 'stage');
		if (existing) return existing;
		return (openingStage ??= openStage(editor).finally(() => (openingStage = undefined)));
	}

	/**
	 * Opens the stage of a file in strdltn::Visuals, the view in the panel next to the Mixer.
	 * The stage of another file that had the view stops. The focus goes back to the code.
	 */
	async function openStage(editor: vscode.TextEditor): Promise<Session> {
		const surface = await visuals.take();
		const session = new Session(context, editor.document, surface, 'stage', host);
		sessions.add(session);
		updateStatus();
		await vscode.window.showTextDocument(editor.document, { viewColumn: editor.viewColumn, preserveFocus: false });
		return session;
	}

	async function toggleMode(): Promise<void> {
		const strudel = activeEditorSession();
		const native = vscode.window.activeTextEditor;
		let uri: vscode.Uri;
		let target: string;
		let column: vscode.ViewColumn | undefined;
		if (strudel) {
			uri = strudel.document.uri;
			target = 'default';
			column = strudel.panel.viewColumn;
		} else if (native?.document.languageId === 'strudel') {
			uri = native.document.uri;
			target = EDITOR_VIEW_TYPE;
			column = native.viewColumn;
		} else {
			return;
		}
		await vscode.commands.executeCommand('vscode.openWith', uri, target, column);
		// openWith swaps the tab in place (measured in 1.130). If a build leaves the old
		// tab open, close it so the file is never shown twice.
		for (const group of vscode.window.tabGroups.all) {
			for (const tab of group.tabs) {
				const input = tab.input;
				const stale =
					target === 'default'
						? input instanceof vscode.TabInputCustom && input.viewType === EDITOR_VIEW_TYPE && input.uri.toString() === uri.toString()
						: input instanceof vscode.TabInputText && input.uri.toString() === uri.toString();
				if (stale) await vscode.window.tabGroups.close(tab, true);
			}
		}
	}

	const findDemoUri = async (): Promise<vscode.Uri | undefined> => {
		const listed = songs.all();
		const exact = listed.find((p) => /(^|\/)demo\.strudel$/i.test(p));
		if (exact) return songs.uri(exact);
		if (listed.length) return songs.uri(listed[0]);
		const found = await vscode.workspace.findFiles('**/demo.strudel', '**/.strdltn/**', 1);
		if (found.length) return found[0];
		const anySong = await vscode.workspace.findFiles('**/*.strudel', '**/.strdltn/**', 1);
		return anySong[0];
	};

	const playDemoSong = async (): Promise<void> => {
		const uri = await findDemoUri();
		if (uri) {
			await vscode.commands.executeCommand('vscode.openWith', uri, EDITOR_VIEW_TYPE);
			for (let i = 0; i < 40; i++) {
				const session = find(uri, 'editor');
				if (session?.ready) {
					session.play();
					return;
				}
				await new Promise((resolve) => setTimeout(resolve, 120));
			}
			await vscode.commands.executeCommand('strdltn.play');
			return;
		}
		const starter = [
			'// @title Welcome Beat',
			'setcpm(124/4)',
			'',
			'// @color rose',
			'$kick: s("bd*4").bank("RolandTR909").gain(slider(0.85, 0, 1))',
			'',
			'// @color cyan',
			'$hats: s("hh*8").bank("RolandTR909").gain(slider(0.45, 0, 1))',
			'',
			'// @color violet',
			'$bass: note("c2 c2 eb2 g1").s("sawtooth").lpf(slider(720, 120, 4000)).gain(slider(0.6, 0, 1))',
			'',
		].join('\n');
		const doc = await vscode.workspace.openTextDocument({ language: 'strudel', content: starter });
		await vscode.window.showTextDocument(doc, vscode.ViewColumn.Active);
		await vscode.commands.executeCommand('strdltn.play');
	};

	const welcome = new WelcomeScreen(context, {
		hasDemo: () => songs.all().some((p) => /(^|\/)demo\.strudel$/i.test(p)),
		hasProfile: () => Boolean(vscode.workspace.workspaceFolders?.length),
		runAction: async (action) => {
			switch (action) {
				case 'playDemo':
					return playDemoSong();
				case 'playTutorial':
					return void (await tutorial.open(tutorial.firstOpen().id));
				case 'tryFind':
					return browser.focusSearch();
				case 'tryMix':
					return mixerPlace.reveal();
				case 'tryDevices':
					return gallery.open('all');
				case 'tryMidi':
					await vscode.commands.executeCommand(`${BROWSER_VIEW}.focus`);
					browser.show({ category: 'midi' });
					return;
				case 'tryRender': {
					const session = frontSession() ?? lastSession();
					if (session) return transportOn(session, 'render');
					await playDemoSong();
					void vscode.window.showInformationMessage('Click Render in Browser Controls (or run "strdltn: Render audio") to export .wav and .mp3 files.');
					return;
				}
				case 'importProfile': {
					try {
						await vscode.commands.executeCommand('workbench.profiles.actions.importProfile');
					} catch {
						void vscode.window.showInformationMessage('Open Settings > Profiles > Import Profile... and select strdltn.code-profile.');
					}
					return;
				}
				case 'openManual':
					void vscode.env.openExternal(vscode.Uri.parse('https://github.com/alienmind/strdltn/releases/latest/download/strdltn-manual.pdf'));
					return;
			}
		},
	});
	context.subscriptions.push(welcome);

	// Last, when everything they use exists.
	void Promise.all([snippets.refresh(), songs.refresh()]).then(() => browser.start());
	void recallSounds();
	updateStatus();
	updatePanels();
	context.subscriptions.push(
		vscode.window.tabGroups.onDidChangeTabGroups(() => updatePanels()),
		vscode.window.tabGroups.onDidChangeTabs(() => updatePanels()),
		vscode.window.onDidChangeActiveTextEditor(() => updatePanels()),
		vscode.workspace.onDidChangeConfiguration((event) => {
			if (event.affectsConfiguration('strdltn.panels.autoHide')) updatePanels();
		}),
	);
	welcome.maybeShowOnStartup();

	return {
		sessions: () =>
			[...sessions].map((s) => ({ mode: s.mode, uri: s.document.uri.toString(), started: s.started, error: s.error, logs: [...s.logs] })),
		status: () => (statusVisible ? { text: status.text, tooltip: String(status.tooltip ?? '') } : undefined),
		packCache: () => packs.usage(workspaceUris()),
		midi: async () => ({ ports: await midi.listPorts(), stats: await midi.stats() }),
		rememberedSounds: async () => {
			await remembering;
			return (await readSounds()).length;
		},
		sounds: () => browser.allSounds(),
		snippets: () => snippets.all().map((snippet) => snippet.name),
		files: () => songs.all(),
		identity,
		snippetDetails: () =>
			snippets.all().map((s) => ({ name: s.name, folder: s.folder, title: s.title, category: s.category, fields: s.fields.length, codeStartsWith: s.code.slice(0, 40) })),
		browserCounts: () => Object.fromEntries(CATEGORIES.map(({ id }) => [id, browser.find({ category: id }).length])),
		browserFind: (filter) => browser.find(filter).map((item) => item.id),
		browserGroups: (category) => [...new Set(browser.find({ category }).map((item) => item.group))].sort(),
		browserShow: async (filter) => {
			await vscode.commands.executeCommand(`${BROWSER_VIEW}.focus`);
			// A view opened for the first time needs a moment before it takes messages.
			for (let i = 0; i < 20 && !browser.state(); i++) await new Promise((resolve) => setTimeout(resolve, 250));
			browser.show({ group: undefined, ...filter });
			// The webview reports what it shows after it has drawn.
			await new Promise((resolve) => setTimeout(resolve, 600));
			return browser.state();
		},
		browserMessage: (message) => browser.handle(message),
		browserState: () => browser.state(),
		browserStage: async (panes, select, menu) => {
			browser.stage({ panes, select, menu });
			await new Promise((resolve) => setTimeout(resolve, 600));
			return browser.state();
		},
		browserFilterPopup: async (open) => {
			browser.stage({ filterOpen: open });
			await new Promise((resolve) => setTimeout(resolve, 600));
			return browser.state();
		},
		editorMessage: async (uri, message) => {
			const session = [...sessions].find((s) => s.mode === 'editor' && s.document.uri.toString() === uri.toString());
			if (!session) return false;
			await session.receive(message);
			return true;
		},
		mixerMessage: (message) => mixer.receive(message),
		controls: () => mixer.lastControls,
		welcome: () => ({ dismissed: welcome.dismissed, shown: welcome.shown, wouldAutoShow: welcome.wouldAutoShow() }),
		welcomeStartup: () => welcome.startup(false),
		panelsShown: () => panelsShown,
		browserPreviews: () => [...browser.previews],
		mixer: () => mixer.current(),
		devices: () => devices.current(),
		arrangement: () => arrangement.current(),
		arrangementShow: (mode) => arrangement.show(mode),
		arrangementMessage: (message) => arrangement.receive(message),
		clipOpen: async (uri, label, from) => {
			const document = await vscode.workspace.openTextDocument(uri);
			const model = readChains(lf(document.getText()));
			if ('error' in model) return undefined;
			const chain = model.chains.findIndex((c) => c.label === label);
			if (chain < 0 || !clips.open(document, chain, from)) return undefined;
			return clips.show(label);
		},
		clipShow: (label) => clips.show(label),
		clips: () => clips.current(),
		clipMessage: (label, message) => clips.receive(label, message),
		clipCloseAll: () => clips.closeAll(),
		midiRender: async (uri, part, cycles) => midiExport.render(await vscode.workspace.openTextDocument(uri), { part, cycles, overwrite: true, quiet: true }),
		midiInject: (port, bytes) => midi.inject(port, bytes),
		automationRecord: (on) => automation.setArmed(on ?? !automation.armed),
		automation: async (uri) => {
			const document = await vscode.workspace.openTextDocument(uri);
			await automation.settled(document);
			return automation.current(document);
		},
		firmware: () => ({
			installed: firmwareLibrary.all(),
			hub: market.hub.all().length,
			hubError: market.hub.error,
			available: market.availableIds(),
			pictures: Object.keys(market.previews.all()),
			picturesMade: [...market.previews.made],
			picturesFailed: [...market.previews.failed],
			installs: [...market.installed],
			screen: screen.current(),
		}),
		firmwareScreen: (id) => (id ? void screen.show(id) : screen.close()),
		mixerShow: async (unfold) => {
			if (!mixerPlace.floating) await vscode.commands.executeCommand('strdltn.mixer.focus');
			return mixer.show(unfold);
		},
		mixerSlider: (index, value) => mixer.moveSlider(index, value),
		mixerToggle: (chain, button) => mixer.toggle(chain, button),
		mixerTempo: (bpm) => mixer.setTempo(bpm),
		mixerCable: (from, drop) => mixer.cable(from, drop),
		mixerReveal: (chain) => mixer.revealChain(chain),
		mixerView: async (view) => {
			if (!mixerPlace.floating) await vscode.commands.executeCommand('strdltn.mixer.focus');
			return mixer.showView(view);
		},
		mixerRouting: () => mixer.routingState(),
		mixerMidiRoute: (chain, to) => mixer.edit(to ? { type: 'midiRoute', chain, port: to.port, channel: to.channel } : { type: 'unmidi', chain }),
		mixerMidiDevice: (port, channel, remove) => mixer.device(port, channel, remove),
		mixerLfo: (target, lfo) => {
			if ('slider' in target) return lfo ? mixer.edit({ type: 'lfo', slider: target.slider, chain: target.chain, lfo }) : Promise.resolve();
			return mixer.edit({ type: 'lfoEdit', index: target.lfo, lfo });
		},
		mixerMacro: (macro, action) => {
			if ('map' in action) mixer.mapMacro(macro, action.map);
			else if ('value' in action) mixer.turnMacro(macro, action.value);
			else mixer.editMacro(macro, action);
		},
		mixerSnapshot: (slot, action) => mixer.snapshot(slot, action),
		mixerMorph: (slot, amount) => mixer.morph(slot, amount),
		mixerPerformance: () => mixer.performanceState(),
		mixerPerformanceClear: () => mixer.forgetPerformance(),
		rack: () => rack.current(),
		rackSelect: async (song, part) => {
			// A uri string (file:///..., vscode-remote://...) or a plain path.
			const uri = typeof song === 'string' ? (/^[a-z][\w+.-]+:/i.test(song) && !/^[a-z]:[\\/]/i.test(song) ? vscode.Uri.parse(song) : vscode.Uri.file(song)) : song;
			const document = vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString()) ?? (await vscode.workspace.openTextDocument(uri));
			rack.select(document, part);
			rack.refresh();
			return rack.current();
		},
		rackKnob: (card, param, value, phase) => rack.handle({ type: 'rackKnob', changes: [{ card, param, value }], phase: phase ?? 'end' }),
		rackKnobs: (changes, phase) => rack.handle({ type: 'rackKnob', changes, phase: phase ?? 'end' }),
		rackPin: (card, param) => rack.handle({ type: 'rackPin', card, param }),
		rackBypass: (card) => rack.handle({ type: 'rackBypass', card }),
		rackOrder: (order) => rack.handle({ type: 'rackOrder', order }),
		rackAdd: (kind, values) => rack.handle({ type: 'rackAdd', kind, values }),
		rackSlope: (slope) => rack.handle({ type: 'rackSlope', slope }),
		rackCurve: () => rack.curve(),
		rackSpectrum: (on) => {
			void rack.handle({ type: 'rackSpectrum', on });
			return rack.current().spectrum;
		},
		rackMessage: (message) => rack.handle(message),
		rackPage: () => rack.current().page,
		mixerStacks: () => mixer.stacksState(),
		mixerMember: (member, button) => mixer.toggleMember(member, button),
		mixerGroups: async (open) => {
			await mixer.showGroups(open);
			return mixer.stacksState();
		},
		revealText: async (text) => {
			const session = frontEditor() ?? [...sessions].find((s) => s.panel.visible);
			if (!session) return false;
			const offset = lf(session.document.getText()).indexOf(text);
			if (offset < 0) return false;
			await revealOffset(session.document, offset);
			return true;
		},
		midiSend: (port, bytes) => midi.sendNow(port, bytes),
		mixerPlace: async (where) => {
			if (where === 'dock') await mixerPlace.dock();
			else await mixerPlace.float(where === 'float');
			return { floating: mixerPlace.floating, pages: mixer.pages };
		},
		packs: () => packs.list(),
		hotSwap: async (uri, offset) => {
			if (uri && offset !== undefined) await hotSwap.start(await vscode.workspace.openTextDocument(uri), offset);
			else await hotSwapAtCursor();
			return hotSwap.state();
		},
		hotSwapStep: async (delta) => {
			await hotSwap.step(delta);
			return hotSwap.state();
		},
		hotSwapEnd: async (keep) => {
			await hotSwap.end(keep);
			return hotSwap.state();
		},
		hotSwapState: () => hotSwap.state(),
		newTrack: async (group) => {
			const made = await browser.newTrack(group, false);
			if (!made) return undefined;
			return { uri: made.uri.toString(), path: made.path, id: made.id, text: new TextDecoder().decode(await vscode.workspace.fs.readFile(made.uri)) };
		},
		songRename: async (id, name) => {
			const result = await browser.renameFile(id, name);
			return 'error' in result ? result : { uri: result.uri.toString(), path: result.path };
		},
		songDelete: (id) => browser.deleteFile(id, false),
		songPlaces: () => songs.places().map((place) => ({ label: place.label, uri: place.uri.toString(), setting: place.setting })),
		firmwareParam: (id, param) => devices.param(id, param),
		firmwareInsertSlider: async (id, param, value) => {
			const found = devices.param(id, param);
			if (!found || found.index < 0) return { error: 'no such device or parameter' };
			return devices.insertSlider(found.engine, found.key, found.index, value);
		},
		firmwareStore: () => ({ reads: [...firmwareStore.reads], writes: [...firmwareStore.writes] }),
		firmwareCacheUsage: () => market.previews.usage(),
		firmwareCacheClear: () => clearFirmwareCache(false),
		tutorialOpen: async (id, reset) => {
			const uri = await tutorial.open(id, { reset });
			if (!uri) return undefined;
			for (let i = 0; i < 300 && ![...sessions].some((s) => s.document.uri.toString() === uri.toString() && s.ready); i++) await new Promise((resolve) => setTimeout(resolve, 100));
			return { uri: uri.toString(), text: lf((await vscode.workspace.openTextDocument(uri)).getText()) };
		},
		tutorialVerify: async (uri) => tutorial.verify(await vscode.workspace.openTextDocument(uri)),
		tutorialAction: async (uri, action) => {
			const document = await vscode.workspace.openTextDocument(uri);
			await tutorial.action(document, action);
			return tutorial.state(document);
		},
		tutorialHardcore: (on, parSeconds, uri) => {
			const document = uri && vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString());
			const stage = document && tutorial.stageOf(document);
			tutorial.setHardcore(on, stage, parSeconds ?? 0);
			return tutorial.state(document);
		},
		tutorialState: (uri) => tutorial.state(uri && vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString())),
		tutorialReset: () => tutorial.resetProgress(),
		previewSounds:() => context.globalState.get('strdltn.previewSounds', true),
	};
}

export function deactivate(): void {}
