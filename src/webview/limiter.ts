// The speaker guard: a brickwall limiter (`DynamicsCompressorNode`) between superdough's `destinationGain` and the
// speakers. Not part of the song: Record and Render tap `destinationGain`, before it, and strudel.cc has none.
import * as strudelWebaudio from '@strudel/webaudio';

let rendering: () => boolean = () => false;

/** `isRendering`: while a render plays the song with the speakers off, the limiter is not put in. */
export function initLimiter(isRendering: () => boolean): void {
	rendering = isRendering;
}

let limiterWanted = false;
let limiterNode: DynamicsCompressorNode | undefined;
let limiterSource: AudioNode | undefined;

export function setMasterLimiter(on: boolean): void {
	limiterWanted = on;
	syncMasterLimiter();
}

export function syncMasterLimiter(): void {
	// A render keeps the speakers off; the limiter is put back when it ends (renderSong's finally).
	if (rendering()) return;
	const context = strudelWebaudio.getAudioContext();
	if (context instanceof OfflineAudioContext) return;
	const tap = (strudelWebaudio.getSuperdoughAudioController() as { output?: { destinationGain?: AudioNode } } | undefined)?.output?.destinationGain;
	if (!tap) return;
	if (limiterWanted) {
		if (limiterSource === tap && limiterNode && limiterNode.context === context) return;
		try {
			tap.disconnect(context.destination);
		} catch {
			// Not directly connected.
		}
		let limiter: DynamicsCompressorNode;
		if (!limiterNode || limiterNode.context !== context) {
			limiter = (context as AudioContext).createDynamicsCompressor();
			limiter.threshold.value = -1.5;
			limiter.knee.value = 3;
			limiter.ratio.value = 20;
			limiter.attack.value = 0.002;
			limiter.release.value = 0.06;
			limiterNode = limiter;
		} else {
			limiter = limiterNode;
		}
		try {
			tap.connect(limiter);
			limiter.connect((context as AudioContext).destination);
			limiterSource = tap;
		} catch {
			// Context closed or mid-render.
		}
	} else if (limiterSource === tap && limiterNode) {
		try {
			tap.disconnect(limiterNode);
			limiterNode.disconnect();
		} catch {
			// Already disconnected.
		}
		try {
			tap.connect(context.destination);
		} catch {
			// Already connected.
		}
		limiterSource = undefined;
	}
}

/** A render starts: the tap leaves the limiter (the speakers go off). */
export function detachLimiter(tap: AudioNode): void {
	if (limiterNode) {
		try {
			tap.disconnect(limiterNode);
		} catch {
			// Not connected there.
		}
	}
	limiterSource = undefined;
}

/** A render ended: the tap goes back to the limiter when it is wanted. False: the caller connects the speakers. */
export function reattachLimiter(): boolean {
	if (!limiterWanted || !limiterNode) return false;
	limiterSource = undefined;
	syncMasterLimiter();
	return true;
}
