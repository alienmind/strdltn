// Standalone Browser preview engine for when no song is actively playing (including with no .strudel window open).
// Handles samples, wavetables, plain waves, noise, ALL Strudel synths/soundfonts (via lazily initialized superdough),
// and VIBE FM-1 firmwares (in a temporary AudioWorkletNode). Every preview is time-limited to one loop (120 BPM = 2 s
// by default), fades out smoothly over 0.5 s, and disposes its nodes cleanly.
import * as strudelSoundfonts from '@strudel/soundfonts';
import * as strudelWebaudio from '@strudel/webaudio';
import { DEFAULT_PREVIEW_LEVEL, PREVIEW_FADE, type PreviewPlan, previewCycleSeconds } from '../shared/preview.ts';
import type { FromFm1Worklet, ToFm1Worklet } from '../webview/fm1/worklet.ts';
import type { ToVibeWorklet } from '../webview/vibe/worklet.ts';
import { decodeSample } from '../ui/sampleBuffer.ts';
import { PreviewAssets } from './previewLoad.ts';
import { type PlainSource, sampleSource, synthSource } from './previewSources.ts';

export interface ActiveSamplePlay {
	url: string;
	startedAt: number;
	playDuration: number;
	begin: number;
	end: number;
	ctx: AudioContext;
}

type Log = (message: string) => void;
type Plan<K extends PreviewPlan['kind']> = Extract<PreviewPlan, { kind: K }>;

/** Fades `gain` to silence over 30 ms from now: a preview cut short, without a click. */
function fadeNow(ctx: AudioContext, gain: AudioParam): void {
	const t = ctx.currentTime;
	gain.cancelScheduledValues(t);
	gain.setValueAtTime(gain.value, t);
	gain.linearRampToValueAtTime(0, t + 0.03);
}

/** `level` from `startAt` for `duration`, then the preview's fade. */
function holdThenFade(gain: AudioParam, startAt: number, duration: number, level: number): void {
	gain.setValueAtTime(level, startAt);
	gain.setValueAtTime(level, startAt + duration);
	gain.linearRampToValueAtTime(0, startAt + duration + PREVIEW_FADE);
}

/** A worklet node into a gain on the speakers, for a firmware preview. */
function workletVoice(ctx: AudioContext, name: string, options: AudioWorkletNodeOptions): { node: AudioWorkletNode; gain: GainNode } {
	const node = new AudioWorkletNode(ctx, name, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], ...options });
	const gain = ctx.createGain();
	node.connect(gain);
	gain.connect(ctx.destination);
	return { node, gain };
}

/**
 * Boots an FM-1 firmware in its worklet and resolves when it plays. A firmware boots over many audio blocks after
 * `ready` (up to about 4 s), and a note sent before its first audio is lost, so the note waits for `playing`.
 */
function bootFm1(node: AudioWorkletNode, emu: ArrayBuffer, pkg: ArrayBuffer, failed: (message: string) => void): Promise<void> {
	return new Promise<void>((resolve, reject) => {
		node.port.onmessage = (event: MessageEvent<FromFm1Worklet>) => {
			const msg = event.data;
			if (msg.t === 'playing') resolve();
			else if (msg.t === 'overload' || msg.t === 'error') {
				reject(new Error(msg.message));
				failed(`${msg.t}: ${msg.message}`);
			}
		};
		node.port.postMessage({ t: 'boot', wasm: emu.slice(0), pkg: pkg.slice(0) } satisfies ToFm1Worklet);
	});
}

/** The Browser's one preview at a time: its AudioContext, what it loaded, and the sample playing for the waveforms. */
class PreviewPlayer {
	/** How loud every preview is, 0 to 1. It counts from the next one on. */
	level = DEFAULT_PREVIEW_LEVEL;
	private audio: AudioContext | undefined;
	private readonly assets = new PreviewAssets();
	private vibeWorklet: Promise<void> | undefined;
	private fm1Worklet: Promise<void> | undefined;
	private superdoughReady: Promise<void> | undefined;
	/** How the preview playing now stops; a preview that ended clears it only when it is still its own. */
	private activeStop: (() => void) | undefined;
	private seq = 0;
	private sample: ActiveSamplePlay | undefined;
	private readonly listeners = new Set<(active: ActiveSamplePlay | undefined) => void>();

	onSamplePlay(listener: (active: ActiveSamplePlay | undefined) => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	currentSample(): ActiveSamplePlay | undefined {
		return this.sample;
	}

	private setSample(next: ActiveSamplePlay | undefined): void {
		this.sample = next;
		for (const listener of this.listeners) listener(next);
	}

	decode(url: string): Promise<AudioBuffer> {
		return decodeSample(url, this.context());
	}

	stop(): void {
		this.seq++;
		this.activeStop?.();
		this.activeStop = undefined;
		if (this.sample) this.setSample(undefined);
	}

	private context(): AudioContext {
		if (!this.audio || this.audio.state === 'closed') {
			this.audio = new AudioContext();
			this.vibeWorklet = undefined;
			this.fm1Worklet = undefined;
			this.superdoughReady = undefined;
		}
		// Not awaited: without a click in the page (the integration test sends the message from the host) the promise may
		// never settle. With a real click, the context runs immediately.
		if (this.audio.state === 'suspended') void this.audio.resume();
		return this.audio;
	}

	private clearStop(stop: () => void): void {
		if (this.activeStop === stop) this.activeStop = undefined;
	}

	async play(plan: PreviewPlan, log: Log): Promise<void> {
		this.stop();
		const seq = this.seq;
		const ctx = this.context();
		const duration = plan.duration ?? previewCycleSeconds();
		const live = () => seq === this.seq;
		try {
			if (plan.kind === 'firmware') return await this.firmware(ctx, plan, duration, live, log);
			if (plan.kind === 'fm1') return await this.fm1(ctx, plan, duration, live, log);
			if (plan.kind === 'superdough') return await this.superdough(ctx, plan, duration, live, log);
			return await this.plain(ctx, plan, duration, live, log);
		} catch (error) {
			log(`preview: ${(error as Error).message}`);
		}
	}

	/** The worklet module of a firmware kind, added once per AudioContext; a failed add is tried again next time. */
	private addModule(ctx: AudioContext, which: 'vibe' | 'fm1', url: string): Promise<void> {
		const forget = (error: unknown) => {
			if (which === 'vibe') this.vibeWorklet = undefined;
			else this.fm1Worklet = undefined;
			throw error;
		};
		if (which === 'vibe') return (this.vibeWorklet ??= ctx.audioWorklet.addModule(url).catch(forget));
		return (this.fm1Worklet ??= ctx.audioWorklet.addModule(url).catch(forget));
	}

	/** A VIBE FM firmware: one A3 for the preview's length at the plan's tempo, then the fade, then disposed. */
	private async firmware(ctx: AudioContext, plan: Plan<'firmware'>, duration: number, live: () => boolean, log: Log): Promise<void> {
		const [, module] = await Promise.all([this.addModule(ctx, 'vibe', plan.workletUrl), this.assets.firmware(plan.url)]);
		if (!live()) return;
		const { node, gain } = workletVoice(ctx, 'strdltn-vibe', { processorOptions: { module } });
		let disposed = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const disposeNow = () => {
			if (disposed) return;
			disposed = true;
			clearTimeout(timer);
			try {
				node.port.postMessage({ t: 'dispose' } satisfies ToVibeWorklet);
			} catch {
				// Already closed.
			}
			node.disconnect();
			gain.disconnect();
			this.clearStop(stop);
		};
		const stop = () => {
			if (disposed) return;
			clearTimeout(timer);
			fadeNow(ctx, gain.gain);
			timer = setTimeout(disposeNow, 50);
		};
		this.activeStop = stop;
		const startAt = ctx.currentTime + 0.02;
		const onFrame = Math.round(startAt * ctx.sampleRate);
		const offFrame = Math.max(onFrame + 1, Math.round((startAt + duration) * ctx.sampleRate));
		node.port.postMessage({ t: 'clock', frame: onFrame, cycle: 0, cps: plan.bpm / 240, playing: true } satisfies ToVibeWorklet);
		node.port.postMessage({
			t: 'events',
			events: [
				{ frame: onFrame, kind: 'tempo', bpm: plan.bpm },
				{ frame: onFrame, kind: 'play', on: true },
				{ frame: onFrame, kind: 'midi', status: 0x90, d1: 57, d2: 100 },
				{ frame: offFrame, kind: 'midi', status: 0x80, d1: 57, d2: 0 },
				{ frame: offFrame, kind: 'play', on: false },
			],
		} satisfies ToVibeWorklet);
		holdThenFade(gain.gain, startAt, duration, this.level);
		timer = setTimeout(disposeNow, Math.ceil((duration + PREVIEW_FADE) * 1000) + 100);
		log(`preview: vibefm1:${plan.id} (${ctx.state})`);
	}

	/** An FM-1 firmware in the emulator: booted first (`bootFm1`), then one A3, then the fade, then disposed. */
	private async fm1(ctx: AudioContext, plan: Plan<'fm1'>, duration: number, live: () => boolean, log: Log): Promise<void> {
		const [, emu, pkg] = await Promise.all([this.addModule(ctx, 'fm1', plan.workletUrl), this.assets.binary(plan.emuUrl), this.assets.binary(plan.url)]);
		if (!live()) return;
		const { node, gain } = workletVoice(ctx, 'strdltn-fm1', {});
		let disposed = false;
		const timers: ReturnType<typeof setTimeout>[] = [];
		const disposeNow = () => {
			if (disposed) return;
			disposed = true;
			timers.forEach(clearTimeout);
			try {
				node.port.postMessage({ t: 'dispose' } satisfies ToFm1Worklet);
			} catch {
				// Closed.
			}
			node.disconnect();
			gain.disconnect();
			this.clearStop(stop);
		};
		const stop = () => {
			if (disposed) return;
			timers.forEach(clearTimeout);
			fadeNow(ctx, gain.gain);
			timers.push(setTimeout(disposeNow, 50));
		};
		this.activeStop = stop;
		await bootFm1(node, emu, pkg, (message) => {
			log(`preview: fm1:${plan.id} ${message}`);
			disposeNow();
		});
		if (!live() || disposed) return disposeNow();
		const startAt = ctx.currentTime + 0.05;
		const midi = (bytes: number[]) => node.port.postMessage({ t: 'midi', bytes } satisfies ToFm1Worklet);
		timers.push(setTimeout(() => midi([0x90, 57, 100]), 50));
		timers.push(setTimeout(() => midi([0x80, 57, 0]), Math.ceil(duration * 1000) + 50));
		holdThenFade(gain.gain, startAt, duration, this.level);
		timers.push(setTimeout(disposeNow, Math.ceil((duration + PREVIEW_FADE) * 1000) + 140));
		log(`preview: fm1:${plan.id} (${ctx.state})`);
	}

	private async ensureSuperdough(ctx: AudioContext): Promise<void> {
		this.superdoughReady ??= (async () => {
			strudelWebaudio.setAudioContext(ctx);
			strudelWebaudio.setSuperdoughAudioController(undefined as any);
			await strudelWebaudio.initAudio();
			await Promise.all([strudelWebaudio.registerSynthSounds(), strudelWebaudio.registerZZFXSounds(), strudelSoundfonts.registerSoundfonts()]);
		})().catch((error: unknown) => {
			this.superdoughReady = undefined;
			throw error;
		});
		await this.superdoughReady;
	}

	/** Any other Strudel sound, through superdough on orbit 99, whose output gain fades it. */
	private async superdough(ctx: AudioContext, plan: Plan<'superdough'>, duration: number, live: () => boolean, log: Log): Promise<void> {
		await this.ensureSuperdough(ctx);
		if (!live()) return;
		const startAt = ctx.currentTime + 0.03;
		const orbit = strudelWebaudio.getSuperdoughAudioController().getOrbit(99);
		// superdough's Orbit exposes `output` (stereo GainNode) in superdoughoutput.mjs.
		const outGain: GainNode | undefined = (orbit as any)?.output;
		if (outGain?.gain) {
			outGain.gain.cancelScheduledValues(startAt);
			holdThenFade(outGain.gain, startAt, duration, this.level);
		}
		let timer: ReturnType<typeof setTimeout> | undefined;
		const stop = () => {
			clearTimeout(timer);
			if (outGain?.gain) fadeNow(ctx, outGain.gain);
			this.clearStop(stop);
		};
		this.activeStop = stop;
		const value = { s: plan.name, n: plan.index, orbit: 99, gain: 0.7, clip: 1, release: PREVIEW_FADE, ...(plan.pitched ? { note: 'a3' } : {}) };
		await strudelWebaudio.superdough(value, startAt, duration);
		timer = setTimeout(() => this.clearStop(stop), Math.ceil((duration + PREVIEW_FADE) * 1000) + 120);
		log(`preview: ${plan.name}:${plan.index} (${ctx.state})`);
	}

	/** Plain Web Audio: samples, wavetables, oscillators and noise. */
	private async plain(ctx: AudioContext, plan: Plan<'sample' | 'oscillator' | 'noise'>, duration: number, live: () => boolean, log: Log): Promise<void> {
		let made: PlainSource;
		if (plan.kind === 'sample') {
			const decoded = await this.decode(plan.url);
			if (!live()) return;
			made = sampleSource(ctx, plan, decoded, duration);
		} else made = synthSource(ctx, plan, duration);
		this.start(ctx, made);
		log(`preview: ${plan.kind === 'sample' ? plan.url.split('/').pop() : plan.kind === 'oscillator' ? plan.wave : `${plan.color} noise`} (${ctx.state})`);
	}

	/** Starts a plain source through its gain, shows a sample's playhead, and stops and disposes it after its fade. */
	private start(ctx: AudioContext, { source, length, fade, level: own, sample }: PlainSource): void {
		const now = ctx.currentTime + 0.01;
		const level = own * this.level;
		const gain = ctx.createGain();
		gain.connect(ctx.destination);
		const stopAt = now + length + fade;
		gain.gain.setValueAtTime(level, now);
		gain.gain.setValueAtTime(level, now + Math.max(0, length));
		gain.gain.linearRampToValueAtTime(0, stopAt);
		source.connect(gain);
		if (source instanceof AudioBufferSourceNode && sample?.rangeDuration !== undefined) source.start(now, sample.offset, sample.rangeDuration);
		else {
			source.start(now);
			source.stop(stopAt + 0.02);
		}
		const shown = sample && !sample.loop ? sample : undefined;
		if (shown) this.setSample({ url: shown.url, startedAt: now, playDuration: Math.max(0.02, length), begin: shown.begin, end: shown.begin + (shown.end - shown.begin) * shown.playedShare, ctx });
		let disposed = false;
		const cleanup = () => {
			if (disposed) return;
			disposed = true;
			try {
				source.stop();
			} catch {
				// Already stopped.
			}
			source.disconnect();
			gain.disconnect();
			this.clearStop(stop);
			if (shown && this.sample?.url === shown.url && this.sample.startedAt === now) this.setSample(undefined);
		};
		let timer = setTimeout(cleanup, Math.ceil((stopAt - ctx.currentTime) * 1000) + 60);
		const stop = () => {
			if (disposed) return;
			clearTimeout(timer);
			fadeNow(ctx, gain.gain);
			timer = setTimeout(cleanup, 50);
		};
		this.activeStop = stop;
	}
}

const player = new PreviewPlayer();

/** Subscribes to Browser sample playback start/end so waveform canvases can animate their playhead. */
export function onSamplePlay(listener: (active: ActiveSamplePlay | undefined) => void): () => void {
	return player.onSamplePlay(listener);
}

export function currentSamplePlay(): ActiveSamplePlay | undefined {
	return player.currentSample();
}

/** Fetches and decodes a sample URL once, shared by the previews and the waveform. */
export function decodeSampleUrl(url: string): Promise<AudioBuffer> {
	return player.decode(url);
}

/** Smoothly fades out and disposes whatever preview is currently playing in the Browser. */
export function stopPreview(): void {
	player.stop();
}

export function setPreviewLevel(level: number): void {
	player.level = level;
}

export function playPreview(plan: PreviewPlan, log: Log): Promise<void> {
	return player.play(plan, log);
}
