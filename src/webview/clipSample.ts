// The shape of the sample a clip plays, in the clip window. A click plays it once.
import * as strudelWebaudio from '@strudel/webaudio';
import { el } from '../ui/dom';
import { decodeSample } from '../ui/sampleBuffer';
import { WaveformView } from '../ui/waveform';
import type { ClipCode } from './clipCode';

/** The file of `vox:2` in the sounds this page knows; a pitched sound gives its first one. */
function fileOf(sound: string): string | undefined {
	const [name = '', index = '0'] = sound.split(':');
	const samples = (strudelWebaudio.soundMap.get() as Record<string, { data?: { samples?: unknown } }>)[name.toLowerCase()]?.data?.samples;
	const list = Array.isArray(samples) ? samples : samples && typeof samples === 'object' ? Object.values(samples).flat() : [];
	const file = list[Number(index) % Math.max(1, list.length)];
	return typeof file === 'string' ? file : undefined;
}

export function showClipSample(parent: HTMLElement, sound: string, preview: (sound: string) => void): ClipCode {
	const body = parent.appendChild(el('div', 'clip-window-sample'));
	const wave = new WaveformView({ marks: { begin: 0, end: 1 }, handles: [], title: 'Click to hear it', onClick: () => preview(sound) });
	const line = el('div', 'clip-window-note', sound);
	body.append(wave.root, line);
	const url = fileOf(sound);
	if (!url) line.textContent = `${sound}: its file is not loaded. Play the song once`;
	else
		decodeSample(url, new OfflineAudioContext(1, 1, 44100)).then(
			(buffer) => {
				wave.setSamples(buffer.getChannelData(0));
				line.textContent = `${sound}, ${buffer.duration.toFixed(2)} seconds. Click the picture to hear it. Drop an audio file here to change it`;
			},
			(error: Error) => (line.textContent = `${sound}: not loaded: ${error.message}`),
		);
	return { dispose: () => wave.dispose() };
}
