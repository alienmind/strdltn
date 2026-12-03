// The audio probe for upstream Strudel's own page, so its numbers compare with `strdltn: Measure audio`: bundled alone
// into dist/strdltn-audio-probe.js (scripts/build.mjs) and pasted into the DevTools console of strudel.cc or a local
// `pnpm dev` of upstream. It installs `strdltnAudio.start(bars, cps)` and prints the same table as the extension.
//
// Upstream's website keeps its editor in `window.strudelMirror` (website/src/repl/useReplContext.jsx), whose
// `repl.scheduler` is the Cyclist that our page has too. With the website's sync setting on, the scheduler is the
// NeoCyclist in a worker instead: the probe then counts bars from the audio clock and the tempo given, and has no slots.
import { audioReportLines, type AudioReport } from '../shared/audioReport';
import { AudioProbe, type ProbeScheduler } from './audioProbe';

/** The tempo of the stress loop (133 bpm, 4/4), for bars from the audio clock. */
const DEFAULT_CPS = 133 / 60 / 4;

function findScheduler(): ProbeScheduler | undefined {
	const mirror = (window as unknown as { strudelMirror?: { repl?: { scheduler?: ProbeScheduler } } }).strudelMirror;
	return mirror?.repl?.scheduler;
}

function findContext(): AudioContext | undefined {
	// `getAudioContext` is in the song's scope on upstream's page; the first node that starts gives it otherwise.
	const get = (window as unknown as { getAudioContext?: () => unknown }).getAudioContext;
	const context = typeof get === 'function' ? get() : undefined;
	return context instanceof AudioContext ? context : undefined;
}

let probe: AudioProbe | undefined;
let last: AudioReport | undefined;

async function start(bars = 32, cps = DEFAULT_CPS): Promise<AudioReport> {
	if (probe?.running) throw new Error('a measurement is running: strdltnAudio.stop() ends it');
	probe = new AudioProbe({ scheduler: findScheduler, context: findContext, cps });
	console.log(`strdltn audio probe: measuring ${bars} bars after a warm-up bar (scheduler ${findScheduler() ? 'found' : 'not found, bars from the clock'})`);
	const measurement = await probe.measure(bars);
	last = { measurement };
	console.log(audioReportLines(last).join('\n'));
	console.log(JSON.stringify(last));
	return last;
}

(window as unknown as { strdltnAudio: unknown }).strdltnAudio = {
	start,
	stop: () => probe?.stop(),
	/** The last report as JSON, for copy(strdltnAudio.json()). */
	json: () => JSON.stringify(last ?? null, null, 2),
};
console.log('strdltn audio probe ready: play the song, then strdltnAudio.start(32). strdltnAudio.stop() ends early.');
