// What the page's browser can do, written to the log once: it is the first thing to read in a report of a bug.
import { probeBrowser } from './browserProbes';

const CODECS = {
	wav: 'audio/wav',
	mp3: 'audio/mpeg',
	ogg: 'audio/ogg; codecs="vorbis"',
	opus: 'audio/ogg; codecs="opus"',
	flac: 'audio/flac',
	aac: 'audio/mp4; codecs="mp4a.40.2"',
};

/** Records the platform facts (codecs, isolation, audio state) in the log. `changed`: the audio started or stopped. */
export function reportEnvironment(log: (level: 'info', message: string) => void, context: AudioContext, changed: (running: boolean) => void): void {
	const audio = document.createElement('audio');
	const support = Object.entries(CODECS)
		.map(([name, type]) => `${name}=${audio.canPlayType(type) || 'no'}`)
		.join(' ');
	log('info', `userAgent: ${navigator.userAgent}`);
	log('info', `codecs: ${support}`);
	log('info', `crossOriginIsolated=${crossOriginIsolated} audioWorklet=${'audioWorklet' in context} sampleRate=${context.sampleRate} state=${context.state}`);
	context.addEventListener('statechange', () => {
		log('info', `AudioContext state -> ${context.state}`);
		changed(context.state === 'running');
	});
	probeBrowser(log);
}
