// What the Browser asks of the rest of the extension. Made in browserSetup.ts.
import type { Place } from '#host';
import type { FromBrowser } from '../shared/browser';
import type { InsertArgument } from '../shared/context';
import type { FromControls } from '../shared/controls';
import type { GalleryTab } from '../shared/gallery';

export interface BrowserActions {
	/** Plays a sound through the engine of a song. */
	preview(name: string, index: number): void;
	/** True while a song plays: then the engine plays previews, on its beat. */
	playing(): boolean;
	/** Play, Stop, BPM, Bars and the rest of Music Controls, for the song the Mixer shows. */
	control(message: FromControls): void;
	/** `bare` goes in instead when the cursor is inside a string. `bank` adds/updates `.bank("...")` inside `s("...")`. */
	insert(text: string, bare?: string, argument?: InsertArgument, bank?: string): Promise<void>;
	/** As insert, and a cached firmware's `firmware('<url>')` line at the top of the song when it has none. */
	insertFirmware(text: string, bare: string, url?: string): Promise<void>;
	/** Inserts a real FM-1 hardware MIDI profile line plus its `midimaps(...)` definition. */
	insertHardware(id: string): Promise<void>;
	/** Opens the popup with a firmware's screen. */
	showScreen(id: string): void;
	/** Opens a firmware's companion web editor (e.g. SHRUB editor). */
	openEditor(id: string): void;
	/** Starts or stops native `fm1-live` (240 MHz JIT) for SHRUB or any `.fwsc` firmware. */
	runNative(id: string): Promise<void>;
	/** Opens the firmware repository manager (built-in Hub, shrub.audio, and custom URLs). */
	manageRepos(): Promise<void>;
	/** Flashes a `.fwsc` firmware directly onto connected M-VAVE FM-1 hardware over USB-MIDI SysEx. */
	flashHardware(id: string): Promise<void>;
	/** Installs a firmware of the hub into the project. */
	install(id: string): Promise<void>;
	/** Batch-installs multiple Available firmwares into the project. */
	installAll(ids: string[]): Promise<void>;
	/** Local file of a firmware (installed or cached from the hub) for standalone Browser preview. */
	firmwareFile(id: string): Promise<Place | undefined>;
	/** Cached `fm1_web.wasm` for standalone `.fwsc` Browser preview. */
	emuWasmFile(): Promise<Place | undefined>;
	/** Sends a 1-loop preview note to a real FM-1 hardware MIDI device, returning the matched port name if connected. */
	previewMidi(portHint: string, durationMs: number): Promise<string | undefined>;
	/** Installs a plugin of the catalog on this computer. */
	installPlugin(id: string): Promise<void>;
	/** Puts an installed plugin on the master of the song in front and opens its window. */
	usePlugin(id: string): Promise<void>;
	uninstallPlugin(id: string): Promise<void>;
	uninstallFirmware(id: string): Promise<void>;
	copyFirmwareToProject(id: string): Promise<void>;
	addPlugin(): Promise<void>;
	/** Plugins is in sight: read the lists of firmwares and plugins and make the pictures that are missing. */
	wantFirmware(): void;
	/** Opens the optional Full-Screen Synths Gallery editor tab. */
	openGallery?(tab?: GalleryTab): void;
	/** The hot-swap: lock at the cursor of the song in front, step, pick, end (src/extension/hotSwap.ts). */
	hotSwap?(message: Extract<FromBrowser, { type: 'hotSwap' | 'hotSwapStep' | 'hotSwapPick' | 'hotSwapEnd' }>): Promise<void>;
	/** The song in front, or the one last there. */
	song(): { name: string; text: string } | undefined;
	/** Stops a song that plays, before its file is deleted. */
	stopSong?(uri: Place): void;
	/** Plays a stage of the tutorial game: its file in the Strudel editor, with the HUD (src/extension/tutorial.ts). */
	openTutorial?(id: string): Promise<void>;
}
