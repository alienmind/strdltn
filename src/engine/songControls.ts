// What changes the page's playing song without an evaluation (src/shared/engineRelay.ts): a seek, a scene launch, a
// clip launch, a slider's live value, the limiter, a preview, MIDI in, a firmware's knob; and which streams a view reads. The handlers are the song's webview's own
// modules, given this page's scheduler; what they report (a jump, the clip launches, MIDI out) goes up to the host,
// which routes it as the webview's. The page decides the bar of a launch, and a silent webview follows its clock.
import * as strudelCore from '@strudel/core';
import type { FromPage, ToPage } from '../shared/engineRelay';
import type { FromWebview } from '../shared/protocol';
import type { EvalTiming } from '../shared/quantize';
import { setMasterLimiter, syncMasterLimiter } from '../webview/limiter';
import { initMidi, midiMessage, midiStopped } from '../webview/midi';
import { Launches, type LaunchesScheduler } from '../webview/launches';
import { labelNotes, type TaggedPattern, tagParts } from '../webview/partTags';
import { previewFirmwares } from '../webview/songFirmware';
import { PadPlayer } from '../webview/padTap';
import { playPreview, type PreviewScheduler } from '../webview/songPreview';
import type { Sliders } from './stage';

export type ControlledScheduler = LaunchesScheduler & PreviewScheduler;

export interface SongControlsDeps {
	scheduler(): ControlledScheduler | undefined;
	/** The code the page plays. */
	code(): string;
	post(message: FromPage): void;
	sliders: Sliders;
	/** The scheduler moved: the page's clock goes out at once. */
	moved(): void;
	/** A firmware's knob, or which of the sound's streams a view reads (src/engine/pageAudio.ts). */
	audio(message: Extract<ToPage, { type: 'device' | 'meters' | 'spectrum' }>): unknown;
	/** The master plugins: true when the message was for them. */
	plugins(message: ToPage): boolean;
	warn(message: string): void;
	/** Takes of a microphone (src/engine/engine.ts). */
	take(message: Extract<ToPage, { type: 'take' }>): void;
}

/** The messages of the webview's MIDI module that the host takes from the page; the rest stay here. */
const MIDI_UP = new Set(['midiOut', 'midiPing', 'midiListen', 'midiPanic', 'log']);

export class SongControls {
	private readonly launches: Launches;
	private readonly deps: SongControlsDeps;
	private readonly pads: PadPlayer;
	/** The last message of each kind and what it did here, for the state the page reports (the integration test reads it). */
	readonly seen: Record<string, unknown> = {};

	constructor(deps: SongControlsDeps) {
		this.deps = deps;
		this.pads = new PadPlayer({ scheduler: deps.scheduler, log: (line) => console.info(line), loading: (load) => deps.post({ type: 'padLoad', load }) });
		const post = (message: FromWebview) => {
			if (message.type !== 'clipLaunches' && message.type !== 'jump') return;
			this.seen[message.type] = message;
			deps.post(message);
		};
		const tag = (label: string, pattern: Parameters<Launches['clips']['wrap']>[1]) => labelNotes(label, pattern as unknown as TaggedPattern) as unknown as typeof pattern;
		this.launches = new Launches({ scheduler: deps.scheduler, code: deps.code, post, tag, log: deps.warn, moved: deps.moved });
		initMidi(
			(message) => {
				if (MIDI_UP.has(message.type)) deps.post(message as FromPage);
			},
			(level, message) => (level === 'info' ? console.info(message) : deps.warn(message)),
		);
	}

	get sections(): Launches['sections'] {
		return this.launches.sections;
	}

	/** Before an evaluation of `code`: each part goes through the clip launcher, and the new pattern waits for the song's boundary, as in the webview. */
	beforeEval(code: string): void {
		this.launches.evaluating(code);
		tagParts<TaggedPattern>(strudelCore.Pattern.prototype as { p?: never }, { wrap: (label, pattern) => this.launches.clips.wrap(label, pattern as never) as unknown as TaggedPattern });
	}

	/** The evaluation went well: a scene that stays goes on in the new song. */
	evaluated(): void {
		this.launches.evaluated();
		this.sync();
	}

	/** The next evaluation lands at once for an edit from a view (`at: 'now'`), else on the song's boundary. */
	next(at: EvalTiming | undefined): void {
		this.launches.next(at);
	}

	/** The cycle the first change that waits lands on, after `now`. */
	landsAt(now: number): number | undefined {
		return this.launches.landsAt(now);
	}

	/** The song started, was evaluated, or a clock went out: the limiter is put where superdough's output is now. */
	sync(): void {
		syncMasterLimiter();
	}

	stopped(): void {
		this.launches.drop();
		midiStopped();
	}

	async handle(message: ToPage): Promise<unknown> {
		if (this.deps.plugins(message)) return true;
		const result = await this.apply(message);
		this.seen[message.type] = message.type === 'midiIn' || message.type === 'midiPong' ? ((this.seen[message.type] as number | undefined) ?? 0) + 1 : { ...message, result };
		return result;
	}

	private apply(message: ToPage): Promise<unknown> | unknown {
		switch (message.type) {
			case 'seek':
			case 'launch':
			case 'launchClip':
			case 'release':
			case 'loop':
				return this.launches.handle(message);
			case 'slider':
				return this.deps.sliders.set(message.id, message.value);
			case 'limiter':
				return setMasterLimiter(message.on);
			case 'preview':
				return playPreview(message.name, message.index, message.level, { scheduler: this.deps.scheduler, log: (line) => console.info(line), firmware: previewFirmwares });
			case 'tap':
				return this.pads.tap(message);
			case 'loadPads':
				return this.pads.load(message);
			case 'take':
				return this.deps.take(message);
			case 'device':
			case 'meters':
			case 'spectrum':
				return this.deps.audio(message);
			default:
				return midiMessage(message);
		}
	}
}
