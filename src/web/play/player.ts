// The song on the page: upstream's StrudelMirror (editor, scheduler and visuals together, as on strudel.cc) with the
// sounds and the scope our other pages set up. It is a top-level page, so Chromium gives its audio thread real-time
// priority.
import { EditorState, StateEffect } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import * as strudelCodemirror from '@strudel/codemirror';
import * as strudelDraw from '@strudel/draw';
import * as strudelHydra from '@strudel/hydra';
import * as strudelMidi from '@strudel/midi';
import { transpiler } from '@strudel/transpiler';
import * as strudelWebaudio from '@strudel/webaudio';
import { playNote, prebakeEngine } from '../../webview/engineScope';
import { SongSounds } from '../../webview/songSounds';

export interface PlayerEvents {
	ready(): void;
	toggled(playing: boolean): void;
	/** Undefined: the song was evaluated and has no error. */
	error(message: string | undefined): void;
	warn(message: string): void;
}

/** The part of upstream's StrudelMirror this page calls. */
interface Mirror {
	code: string;
	prebaked: Promise<void>;
	repl: { scheduler: { started: boolean; cps: number; now(): number } };
	editor: EditorView;
	evaluate(): Promise<void>;
	stop(): Promise<void>;
	setCode(code: string): void;
}

const FONT = 'ui-monospace, Menlo, Consolas, monospace';

export class Player {
	private readonly mirror: Mirror;
	/** Counts the Stops: a Play that was still loading when Stop came must not start the song after it. */
	private stops = 0;

	constructor(
		root: HTMLElement,
		text: string,
		private readonly events: PlayerEvents,
	) {
		const { codemirrorSettings, StrudelMirror } = strudelCodemirror;
		codemirrorSettings.set({ ...codemirrorSettings.get(), fontFamily: FONT, fontSize: 15, isAutoCompletionEnabled: false, isLineWrappingEnabled: true });
		this.mirror = new StrudelMirror({
			id: 'strdltn',
			root,
			initialCode: text,
			defaultOutput: playNote,
			getTime: () => strudelWebaudio.getAudioContext().currentTime,
			transpiler,
			drawContext: strudelDraw.getDrawContext(),
			drawTime: [-2, 2],
			// The visuals are drawn behind the code: the editor must not paint over them.
			bgFill: false,
			prebake: () => this.loadSounds(),
			afterEval: () => events.error(undefined),
			onEvalError: (error: Error) => events.error(String(error.message)),
			onToggle: (playing: boolean) => events.toggled(playing),
		}) as Mirror;
		// To read only: no cursor and no typing. page.css does the same for the sliders in the code.
		this.mirror.editor.dispatch({ effects: StateEffect.appendConfig.of([EditorState.readOnly.of(true), EditorView.editable.of(false)]) });
		strudelCodemirror.activateTheme('strudelTheme');
		this.mirror.prebaked.then(events.ready, (error: Error) => events.error(`the sounds did not load: ${error.message}`));
	}

	get text(): string {
		return this.mirror.code;
	}

	get playing(): boolean {
		return this.mirror.repl.scheduler.started;
	}

	get clock(): { cycle: number; cps: number } {
		const { scheduler } = this.mirror.repl;
		return { cycle: Number(scheduler.now()), cps: Number(scheduler.cps) };
	}

	/** Another song in the editor. It never plays by itself: a song is a program. */
	open(text: string): void {
		void this.stop();
		this.mirror.setCode(text);
	}

	async play(): Promise<void> {
		const stops = this.stops;
		// Asked for while the click still counts, before anything is awaited.
		const audio = strudelWebaudio.initAudio();
		await this.mirror.prebaked;
		await audio;
		if (stops === this.stops) await this.mirror.evaluate();
	}

	async stop(): Promise<void> {
		this.stops++;
		await this.mirror.stop();
	}

	private async loadSounds(): Promise<void> {
		const log = (level: 'info' | 'warn', message: string) => (level === 'warn' ? this.events.warn(message) : console.info(message));
		// Nothing is cached outside the browser's own cache.
		const sounds = new SongSounds(log, () => Promise.resolve(undefined));
		const scope = {
			initHydra: strudelHydra.initHydra,
			firmware: () => this.events.warn('This song plays a firmware, which this page cannot load: that part is silent.'),
		};
		await prebakeEngine(sounds, { modules: [strudelCodemirror, strudelMidi], scope });
		await sounds.loadDefaultSoundsCapped();
	}
}
