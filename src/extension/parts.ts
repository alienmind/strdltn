// The long-lived parts of the extension, made by activate() one setup step after the other (extension.ts). The parts
// hand each other callbacks that read this bag when the user acts, after activate() has filled it, so a part may name
// one made after it: the views and the engines call each other both ways (the Browser inserts into a song, a song's
// engine reports to the Browser).
import type { Disposable, Log } from '#host';
import type { Answers } from '../shared/answers';
import type { ClipHap, FromWebview } from '../shared/protocol';
import type { Switch } from '../shared/switch';
import type { ArrangementView } from './arrangement';
import type { Automation } from './automation';
import type { BrowserView } from './browser';
import type { ClipMidi } from './clipMidi';
import type { ClipOpener } from './clipOpener';
import type { ClipEditors } from './clips';
import type { ClipSlot } from './clipSlot';
import type { ControlSurfaces } from './controlSurfaces';
import type { DevicesView } from './devices';
import type { AudioThread } from './audioThread';
import type { LinuxPerformance } from '../desktop/linuxPerformance';
import type { PerformanceCheck } from './performanceCheck';
import type { FadersExtras } from './fadersExtras';
import type { SongList } from './files';
import type { FirmwareCache, FirmwareLibrary } from './firmware';
import type { FirmwareStore } from './firmwareStore';
import type { Fm1Flasher } from '../desktop/fm1Flasher';
import type { SynthsGallery } from './gallery';
import type { HotSwap } from './hotSwap';
import type { KnobLearn } from './knobs';
import type { MachineControls } from './machine';
import type { MeasureAudio } from './measureAudio';
import type { RemoteEngine } from './remoteEngine';
import type { StageCodeHost } from './stageCode';
import type { FirmwareMarket } from './market';
import type { MidiBridge } from './midi';
import type { MidiExport } from './midiExport';
import type { MixerView } from './mixer';
import type { FadersSight } from './fadersSight';
import type { NativeFm1Host } from '../desktop/nativeFm1';
import type { PackCache } from './packs';
import type { MasterPlugins } from './plugins/host';
import type { PluginLibrary } from './plugins/library';
import type { PluginMarket } from './plugins/market';
import type { PluginCommands } from './plugins/setup';
import type { PluginWindows } from './plugins/windows';
import type { RackHost } from './rack';
import type { FirmwareScreen } from './screen';
import type { SessionHost } from './session';
import type { BuiltInContent } from './builtInContent';
import type { SnippetLibrary } from './snippets';
import type { AudioTakes } from './audioTakes';
import type { SampleDrops } from './sampleDrops';
import type { SongEdits } from './songEdits';
import type { SongSessions } from './songSessions';
import type { SoundMemory } from './soundMemory';
import type { SongSplit } from './songSplit';
import type { SongStatus } from './statusBar';
import type { StripHost } from './strip';
import type { Mount } from './surface';
import type { SurfaceDevices } from './surfaceDevices';
import type { GuidedTour } from './tour';
import type { PackImport } from './packImport';
import type { PadTaps } from './padTaps';
import type { SharedRack } from './sharedRack';
import type { Transport } from './transport';
import type { TutorialGame } from './tutorial';
import type { PartsShown } from './partChoice';
import type { ViewModes } from './viewModes';
import type { VisualsView } from './visuals';
import type { WelcomeScreen } from './welcome';

export interface Parts {
	/** What ends with the tool, in this order. */
	ends: Disposable[];
	output: Log;
	/** Version, build and mode, for the log and for Show Version. */
	identity: string;
	sessions: SongSessions;
	sampleDrops: SampleDrops;
	/** Writes a sample pack the Browser's page imports. */
	packImport: PackImport;
	audioTakes: AudioTakes;
	/** The audio thread of a playing engine at real-time priority (strdltn.engine.highPriority). */
	audioThread: AudioThread;
	/** The master plugins of the open songs, the installed ones, and their windows. */
	plugins: MasterPlugins;
	pluginLibrary: PluginLibrary;
	pluginMarket: PluginMarket;
	pluginCommands: PluginCommands;
	pluginWindows: PluginWindows;
	/** `strdltn: Performance check`: its dialog, Copy and Diagnostics block, on every OS. */
	check: PerformanceCheck;
	/** The Linux part of the check: its facts, action buttons, notification and Welcome row. Linux in a local window only. */
	linux?: LinuxPerformance;
	/** The engine page in the integrated browser, which plays the songs when `strdltn.experimental.engineHost` is `browser`. */
	remoteEngine: RemoteEngine;
	stageCode: StageCodeHost;
	packs: PackCache;
	firmwareCache: FirmwareCache;
	firmwareLibrary: FirmwareLibrary;
	midi: MidiBridge;
	snippets: SnippetLibrary;
	/** The demos, examples and snippets that come with strdltn. */
	builtIn: BuiltInContent;
	visuals: VisualsView;
	songs: SongList;
	firmwareStore: FirmwareStore;
	machine: MachineControls;
	edits: SongEdits;
	transport: Transport;
	status: SongStatus;
	sounds: SoundMemory;
	/** What every engine reports to, the same for all. */
	host: SessionHost;
	browser: BrowserView;
	/** The strip of controls on top of each open song. */
	strip: StripHost;
	market: FirmwareMarket;
	/** On a computer only, as the flasher. */
	nativeFm1?: NativeFm1Host;
	fm1Flasher?: Fm1Flasher;
	gallery: SynthsGallery;
	screen: FirmwareScreen;
	knobs: KnobLearn;
	limiter: Switch;
	/** What the strips of the Faders show on demand: jacks with cables, scopes. */
	fadersExtras: FadersExtras;
	automation: Automation;
	mixer: MixerView;
	mixerPlace: Mount;
	/** Which strips the Faders show: the parts the editor's cursor or selection touches. */
	fadersSight: FadersSight;
	devices: DevicesView;
	rack: RackHost;
	/** The pads of the drum parts played by hand. */
	padTaps: PadTaps;
	sharedRack: SharedRack;
	hotSwap: HotSwap;
	clipSlot: ClipSlot;
	/** Answers of the engines to `clipQuery`, by id. */
	clipAnswers: Answers<ClipHap[]>;
	clips: ClipEditors;
	clipOpener: ClipOpener;
	midiExport: MidiExport;
	clipMidi: ClipMidi;
	/** `strdltn: Measure audio`, and the answers of the engines to it. */
	measureAudio: MeasureAudio;
	tutorial: TutorialGame;
	tour: GuidedTour;
	/** Answers of the engines to `tutorialQuery`, by id. */
	tutorialAnswers: Answers<Extract<FromWebview, { type: 'tutorialHaps' }>>;
	arrangement: ArrangementView;
	/** The connected pad controllers, while `strdltn.experimental.controlSurfaces` is on. */
	controlSurfaces: ControlSurfaces;
	/** The Rack for their encoders and pads. */
	surfaceDevices: SurfaceDevices;
	viewModes: ViewModes;
	partsShown: PartsShown;
	songSplit: SongSplit;
	welcome: WelcomeScreen;
}
