// What every engine of a song sets up before its first evaluation, the same in the song's webview and in the engine
// page (src/engine/): upstream's modules in the song's scope, the synths and soundfonts, `github:` packs, and the way
// a note reaches superdough.
import * as strudelCore from '@strudel/core';
import * as strudelDraw from '@strudel/draw';
import * as strudelHydra from '@strudel/hydra';
import * as strudelMini from '@strudel/mini';
import * as strudelSoundfonts from '@strudel/soundfonts';
import * as strudelTonal from '@strudel/tonal';
import * as strudelWebaudio from '@strudel/webaudio';
import { wrapDuckTargets } from '../shared/duckTargets';
import type { SongSounds } from './songSounds';

export interface ScopeAdditions {
	/** More upstream modules, after @strudel/webaudio and before Hydra (the webview's @strudel/codemirror). */
	modules: unknown[];
	/** Names of our own, last, so that they replace upstream's of the same name in the song's scope. */
	scope: Record<string, unknown>;
}

export async function prebakeEngine(sounds: SongSounds, more: ScopeAdditions): Promise<void> {
	strudelWebaudio.initAudioOnFirstClick();
	await Promise.all([
		strudelCore.evalScope(strudelCore, strudelDraw, strudelMini, strudelTonal, strudelWebaudio, ...more.modules, strudelHydra, strudelSoundfonts, { samples: sounds.samples, ...more.scope }),
		strudelWebaudio.registerSynthSounds(),
		strudelWebaudio.registerZZFXSounds(),
		strudelSoundfonts.registerSoundfonts(),
	]);
	strudelWebaudio.registerSamplesPrefix('github:', sounds.resolveGithubPack);
}

/**
 * A note to superdough, as upstream's `webaudioOutput`. superdough 1.3.0's `duck()` logs an error on every note for an
 * orbit no note has played yet: the targets are made on first use (src/shared/duckTargets.ts).
 */
export function playNote(hap: unknown, deadline: number, duration: number, cps: number, t: number): unknown {
	wrapDuckTargets(strudelWebaudio.getSuperdoughAudioController());
	return strudelWebaudio.webaudioOutput(hap, deadline, duration, cps, t);
}
