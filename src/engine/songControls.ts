// What changes the page's playing song without an evaluation (src/shared/engineRelay.ts): a seek, a scene launch, a
// clip launch, a slider's live value, the limiter, a preview, MIDI in, a firmware's knob; and which streams a view reads. The handlers are the song's webview's own
// modules, given this page's scheduler; what they report (a jump, the clip launches, MIDI out) goes up to the host,
// which routes it as the webview's. The page decides the bar of a launch, and a silent webview follows its clock.
import * as strudelCore from '@strudel/core';
import type { FromPage, ToPage } from '../shared/engineRelay';
import type { FromWebview } from '../shared/protocol';
import { ClipLauncher, type LaunchScheduler } from '../webview/clipLauncher';
import { initLimiter, setMasterLimiter, syncMasterLimiter } from '../webview/limiter';
import { initMidi, midiMessage, midiStopped } from '../webview/midi';
import { labelNotes, type TaggedPattern, tagParts } from '../webview/partTags';
import { type MovableScheduler, SectionLaunch } from '../webview/sectionLaunch';
import { previewFirmwares } from '../webview/songFirmware';
import { playPreview, type PreviewScheduler } from '../webview/songPreview';
import type { Sliders } from './stage';

export type ControlledScheduler = LaunchScheduler & MovableScheduler & PreviewScheduler;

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
	warn(message: string): void;
}

/** The messages of the webview's MIDI module that the host takes from the page; the rest stay here. */
const MIDI_UP = new Set(['midiOut', 'midiPing', 'midiListen', 'midiPanic', 'log']);

export class SongControls {
	private readonly clips: ClipLauncher;
	private readonly sections: SectionLaunch;
	private readonly deps: SongControlsDeps;
	/** The last message of each kind and what it did here, for the state the page reports (the integration test reads it). */
	readonly seen: Record<string, unknown> = {};

	constructor(deps: SongControlsDeps) {
		this.deps = deps;
		const post = (message: FromWebview) => {
			if (message.type !== 'clipLaunches' && message.type !== 'jump') return;
			this.seen[message.type] = message;
			deps.post(message);
		};
		this.clips = new ClipLauncher({ scheduler: deps.scheduler, code: deps.code, post, tag: (label, pattern) => labelNotes(label, pattern as unknown as TaggedPattern) as unknown as typeof pattern, log: deps.warn });
		this.sections = new SectionLaunch({ scheduler: deps.scheduler, code: deps.code, post, clearClips: () => this.clips.clear(), moved: deps.moved });
		initLimiter(() => false);
		initMidi(
			(message) => {
				if (MIDI_UP.has(message.type)) deps.post(message as FromPage);
			},
			(level, message) => (level === 'info' ? console.info(message) : deps.warn(message)),
		);
	}

	/** Before an evaluation: each part goes through the clip launcher, as in the webview. */
	beforeEval(): void {
		tagParts<TaggedPattern>(strudelCore.Pattern.prototype as { p?: never }, { wrap: (label, pattern) => this.clips.wrap(label, pattern as never) as unknown as TaggedPattern });
	}

	/** The song started, was evaluated, or a clock went out: the limiter is put where superdough's output is now. */
	sync(): void {
		syncMasterLimiter();
	}

	stopped(): void {
		this.clips.clear();
		this.sections.drop();
		midiStopped();
	}

	async handle(message: ToPage): Promise<unknown> {
		const result = await this.apply(message);
		this.seen[message.type] = message.type === 'midiIn' || message.type === 'midiPong' ? ((this.seen[message.type] as number | undefined) ?? 0) + 1 : { ...message, result };
		return result;
	}

	private apply(message: ToPage): Promise<unknown> | unknown {
		switch (message.type) {
			case 'seek':
				return this.sections.seek(message.cycle);
			case 'launch':
				return this.sections.launch(message.section);
			case 'launchClip':
				return this.clips.launch(message);
			case 'slider':
				return this.deps.sliders.set(message.id, message.value);
			case 'limiter':
				return setMasterLimiter(message.on);
			case 'preview':
				return playPreview(message.name, message.index, { scheduler: this.deps.scheduler, log: (line) => console.info(line), firmware: previewFirmwares });
			case 'device':
			case 'meters':
			case 'spectrum':
				return this.deps.audio(message);
			default:
				return midiMessage(message);
		}
	}
}
