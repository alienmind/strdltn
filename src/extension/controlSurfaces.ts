// Control surfaces on the song in front: pads launch and stop through the same calls as a click in the Session, faders
// move the gains as a drag in the Faders view does. On with `strdltn.experimental.controlSurfaces`. What a device's
// messages mean and what its lights show is in src/shared/controlSurface/.
import * as vscode from 'vscode';
import type { SurfaceHost } from '../shared/controlSurface/controller';
import type { Level } from '../shared/controlSurface/levels';
import type { SurfaceMidi } from '../shared/controlSurface/midiPort';
import type { RingView } from '../shared/controlSurface/ring';
import type { SurfaceSession } from '../shared/controlSurface/sessionPads';
import { SimulatedLaunchkey, SimulatedMidi, SimulatedPush, type SimulatedSurface } from '../shared/controlSurface/simulator';
import { type PartLevel, type SongLevels, songLevels } from '../shared/controlSurface/songSession';
import { Surfaces } from '../shared/controlSurface/surfaces';
import { sliderText } from '../shared/macros';
import type { CellPress } from '../shared/sessionGrid';
import { lf } from '../shared/sync';
import type { Parts } from './parts';
import { BridgeSurfaceMidi } from './surfaceMidi';

const SETTING = 'experimental.controlSurfaces';
/** For this long a moved slider's live value counts more than its number in the code, which is written after the move. */
const LIVE_MS = 1000;
/** The longest wait for the engine to know a slider that was just written. */
const EVALUATE_MS = 2000;

/** What the integration test does with a simulated device in place of the hardware. */
export interface SurfaceApi {
	/** Plugs a simulated device in and connects it, whatever the setting says. Undefined takes it out again. */
	surfaceSimulate(kind: 'launchkey' | 'push' | undefined): SimulatedSurface | undefined;
	/** Messages as the hand on the simulated device sends them. */
	surfaceHand(messages: number[][]): void;
	/** The connected surfaces, their frames in the Session, and the level each column has. */
	surfaceState(): { names: string[]; rings: RingView[]; levels: (Level | undefined)[]; session?: { playing: boolean; scene: number; launched: number[] } };
}

export class ControlSurfaces implements SurfaceHost, vscode.Disposable {
	private surfaces?: Surfaces;
	private simulated?: { midi: SimulatedMidi; device: SimulatedSurface; surfaces: Surfaces };
	private read?: { document: vscode.TextDocument; version: number; levels: SongLevels };
	private readonly recent = new Map<number, { value: number; at: number }>();
	/** Parts whose slider is being written, with the last value their fader sent meanwhile. */
	private readonly creating = new Map<number, number>();
	private readonly evaluations = new Set<(document: vscode.TextDocument) => void>();
	private readonly listening: vscode.Disposable;

	constructor(private readonly p: Pick<Parts, 'arrangement' | 'mixer' | 'midi' | 'output' | 'sessions'>) {
		this.listening = vscode.workspace.onDidChangeConfiguration((event) => {
			if (event.affectsConfiguration(`strdltn.${SETTING}`)) this.follow();
		});
		this.follow();
	}

	/** Connects or lets go as the setting says. In a remote window the devices are at another computer. */
	private follow(): void {
		const on = vscode.workspace.getConfiguration('strdltn').get<boolean>(SETTING, false) && !vscode.env.remoteName;
		if (on === !!this.surfaces) return;
		this.surfaces?.dispose();
		this.surfaces = on ? this.connect(new BridgeSurfaceMidi(this.p.midi)) : undefined;
		this.ringMoved();
	}

	private connect(midi: SurfaceMidi): Surfaces {
		return new Surfaces({ midi, host: this, log: (message) => this.p.output.appendLine(`control surface: ${message}`) });
	}

	private rings(): RingView[] {
		return [...(this.surfaces?.rings() ?? []), ...(this.simulated?.surfaces.rings() ?? [])].map((ring, color) => ({ ...ring, color }));
	}

	session(): SurfaceSession | undefined {
		return this.p.arrangement.session();
	}

	launchScene(section: number): void {
		this.p.arrangement.fromPage({ type: 'launch', section });
	}

	launchPart(column: number, press: Exclude<CellPress, 'code' | 'empty'>, row: number): void {
		this.p.arrangement.fromPage({ type: 'launchClip', chain: column, row, ...(press === 'stop' ? {} : press) });
	}

	transport(action: 'play' | 'stop'): void {
		this.p.mixer.control({ type: 'transport', action });
	}

	private levels(): SongLevels | undefined {
		const document = this.p.mixer.front();
		if (!document) return undefined;
		if (this.read?.document !== document) this.recent.clear();
		if (this.read?.document !== document || this.read.version !== document.version) this.read = { document, version: document.version, levels: songLevels(lf(document.getText())) };
		return this.read.levels;
	}

	private part(column: number): PartLevel | undefined {
		return this.levels()?.of(column, (slider) => {
			const live = this.recent.get(slider);
			return live && Date.now() - live.at < LIVE_MS ? live.value : undefined;
		});
	}

	level(column: number): Level {
		const level = this.part(column)?.level ?? { kind: 'none', reason: 'the code does not parse right now' };
		// While the slider is written the fader goes on from its own last value, not from the number still in the code.
		const sent = this.creating.get(column);
		return sent === undefined || level.kind === 'none' ? level : { ...level, value: sent };
	}

	setLevel(column: number, value: number): void {
		if (this.creating.has(column)) return void this.creating.set(column, value);
		const found = this.part(column);
		if (!found) return;
		if (!found.slider) return void this.giveSlider(column, found.part.chain, value);
		this.recent.set(found.slider.index, { value, at: Date.now() });
		this.p.mixer.moveSlider(found.slider.index, sliderText(value, found.slider));
	}

	/** The first move of a part without a slider writes one, as G of its strip does: one undo step. */
	private async giveSlider(column: number, chain: number, value: number): Promise<void> {
		const document = this.p.mixer.front();
		if (!document) return;
		this.creating.set(column, value);
		// The engine moves only the sliders of its last evaluation.
		const known = this.p.sessions.isPlaying(document) ? this.evaluation(document) : undefined;
		await this.p.mixer.toggle(chain, 'gain');
		await known;
		const last = this.creating.get(column)!;
		this.creating.delete(column);
		if (this.p.mixer.front() === document && this.part(column)?.slider) this.setLevel(column, last);
		else this.p.output.appendLine(`control surface: part ${column + 1} got no slider in its gain`);
	}

	private evaluation(document: vscode.TextDocument): Promise<void> {
		return new Promise((resolve) => {
			const done = () => {
				this.evaluations.delete(heard);
				clearTimeout(late);
				resolve();
			};
			const heard = (evaluated: vscode.TextDocument) => evaluated === document && done();
			const late = setTimeout(done, EVALUATE_MS);
			this.evaluations.add(heard);
		});
	}

	evaluated(document: vscode.TextDocument): void {
		this.evaluations.forEach((heard) => heard(document));
	}

	/** A slider moved, whoever moved it: a fader that is elsewhere has to pick it up again. */
	sliderLive(document: vscode.TextDocument, from: number, value: number): void {
		if (!this.rings().length || document !== this.p.mixer.front()) return;
		const index = this.levels()?.sliderAt(from);
		if (index !== undefined) this.recent.set(index, { value, at: Date.now() });
	}

	waiting(column: number, value: number | undefined): void {
		const document = this.p.mixer.front();
		const slider = this.part(column)?.slider;
		if (document && slider) this.p.mixer.knobGhost(document, slider.from, value);
	}

	say(text: string): void {
		void vscode.window.setStatusBarMessage(`strdltn: ${text}`, 5000);
	}

	ringMoved(): void {
		this.p.arrangement.setRings(this.rings());
	}

	private simulate(kind: 'launchkey' | 'push' | undefined): SimulatedSurface | undefined {
		this.simulated?.surfaces.dispose();
		this.simulated = undefined;
		this.ringMoved();
		if (!kind) return undefined;
		const midi = new SimulatedMidi();
		const device = kind === 'push' ? new SimulatedPush() : new SimulatedLaunchkey();
		this.simulated = { midi, device, surfaces: this.connect(midi) };
		midi.plug(device);
		return device;
	}

	api(): SurfaceApi {
		return {
			surfaceSimulate: (kind) => this.simulate(kind),
			surfaceHand: (messages) => this.simulated?.midi.hand(this.simulated.device, messages),
			surfaceState: () => {
				const session = this.session();
				return {
					names: [...(this.surfaces?.names ?? []), ...(this.simulated?.surfaces.names ?? [])],
					rings: this.rings(),
					levels: (session?.parts ?? []).map((_, column) => this.part(column)?.level),
					...(session ? { session: { playing: session.playing, scene: session.scene, launched: [...session.launches.keys()] } } : {}),
				};
			},
		};
	}

	dispose(): void {
		this.listening.dispose();
		this.surfaces?.dispose();
		this.simulated?.surfaces.dispose();
	}
}
