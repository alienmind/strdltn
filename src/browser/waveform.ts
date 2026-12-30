// The Library's waveform in the Details pane: the shared widget (src/ui/waveform.ts) with a line above it that says the
// sample's length and rate and the trim as code, Play, "Insert trimmed" (a click or a drag into the song) and Reset.
// The playhead follows the Library's own preview of this sample.
import { trimSuffix, type TrimRange } from '../shared/waveform.ts';
import { el } from '../ui/dom.ts';
import { WaveformView } from '../ui/waveform.ts';
import { currentSamplePlay, decodeSampleUrl, onSamplePlay, playPreview } from './preview.ts';

export { trimSuffix, type TrimRange };

export interface WaveformOptions {
	url: string;
	trim: TrimRange;
	onTrimChange: (next: TrimRange) => void;
	onInsertTrimmed: (trim: TrimRange) => void;
	/** "Insert trimmed" dragged: fill the drag's data with the trimmed sound. */
	onDragTrimmed?: (event: DragEvent, trim: TrimRange) => void;
	onDragEnd?: (event: DragEvent) => void;
	onPlay: (trim: TrimRange) => void;
}

/** Where the Library's preview of `url` is in the sample now, while it plays. */
function playheadOf(url: string): number | undefined {
	const active = currentSamplePlay();
	if (!active || active.url !== url) return undefined;
	const elapsed = active.ctx.currentTime - active.startedAt;
	if (elapsed < 0 || elapsed > active.playDuration) return undefined;
	return active.begin + (elapsed / active.playDuration) * (active.end - active.begin);
}

/** The line above the waveform: what the sample is, and its buttons. */
function metaLine(box: HTMLElement, options: WaveformOptions) {
	const meta = box.appendChild(el('div', 'waveform-meta'));
	const info = meta.appendChild(el('span', 'waveform-info', 'Loading waveform...'));
	const actions = meta.appendChild(el('span', 'waveform-actions'));
	const play = actions.appendChild(el('button', 'chip', 'Play'));
	play.title = 'Preview sample (respects trim handles)';
	const insert = actions.appendChild(el('button', 'chip on', 'Insert trimmed'));
	insert.title = 'Insert with .begin() / .end() at the cursor, or drag it into the song';
	insert.draggable = !!options.onDragTrimmed;
	const reset = actions.appendChild(el('button', 'chip', 'Reset'));
	reset.title = 'Reset trim and zoom';
	return { info, play, insert, reset };
}

/** What the line says: the sample's length and rate, the trim as code, the zoom; which buttons show. */
function describe(line: ReturnType<typeof metaLine>, view: WaveformView, buffer: AudioBuffer | undefined): void {
	const { begin, end } = view.marks;
	const zoom = view.view.zoom;
	const trimmed = begin > 0.005 || end < 0.995;
	line.insert.hidden = !trimmed;
	line.reset.hidden = !trimmed && zoom <= 1.01;
	if (!buffer) return;
	const dur = `${buffer.duration < 10 ? buffer.duration.toFixed(2) : buffer.duration.toFixed(1)} s`;
	const rate = `${(buffer.sampleRate / 1000).toFixed(1).replace(/\.0$/, '')} kHz`;
	const suffix = trimSuffix({ begin, end });
	const z = zoom > 1.05 ? ` - ${zoom.toFixed(1)}x` : '';
	line.info.textContent = `${dur} - ${rate}${suffix ? ` - ${suffix}` : ''}${z}`;
}

/** Mounts the waveform into `container`; the returned function stops it when Details draws another row. */
export function mountWaveform(container: HTMLElement, options: WaveformOptions): () => void {
	const box = container.appendChild(el('div', 'waveform-box'));
	const line = metaLine(box, options);
	const state: { buffer?: AudioBuffer; disposed: boolean } = { disposed: false };
	const update = () => describe(line, view, state.buffer);
	const view = new WaveformView({
		marks: { ...options.trim },
		handles: ['begin', 'end'],
		title: 'Click to play. Drag handles for .begin() / .end(). Mouse wheel to zoom.',
		onMark: (_which, marks, phase) => {
			options.onTrimChange({ begin: marks.begin, end: marks.end });
			update();
			// The trimmed slice is heard when the handle is let go.
			if (phase === 'end') void playPreview({ kind: 'sample', url: options.url, begin: marks.begin, end: marks.end }, () => undefined);
		},
		onClick: () => options.onPlay(trimOf(view)),
		onView: update,
		playhead: () => playheadOf(options.url),
	});
	box.appendChild(view.root);
	const unsub = onSamplePlay((active) => {
		if (state.disposed) return;
		if (active?.url === options.url) view.animate();
		else view.render();
	});
	line.play.addEventListener('click', () => options.onPlay(trimOf(view)));
	line.insert.addEventListener('click', () => options.onInsertTrimmed(trimOf(view)));
	line.insert.addEventListener('dragstart', (event) => options.onDragTrimmed?.(event, trimOf(view)));
	line.insert.addEventListener('dragend', (event) => options.onDragEnd?.(event));
	line.reset.addEventListener('click', () => {
		view.setMarks({ begin: 0, end: 1 });
		view.resetView();
		options.onTrimChange(trimOf(view));
		update();
	});
	update();
	decodeSampleUrl(options.url)
		.then((decoded) => {
			if (state.disposed) return;
			state.buffer = decoded;
			view.setSamples(decoded.getChannelData(0));
			update();
			view.animate();
		})
		.catch(() => {
			if (!state.disposed) line.info.textContent = 'Waveform unavailable';
		});
	return () => {
		state.disposed = true;
		view.dispose();
		unsub();
	};
}

/** The picture of a sample in the player: no handles, a click plays. */
export function mountSmallWaveform(container: HTMLElement, url: string, onPlay: () => void): () => void {
	const view = new WaveformView({ marks: { begin: 0, end: 1 }, handles: [], title: 'Click to play', onClick: onPlay, playhead: () => playheadOf(url) });
	container.append(view.root);
	const unsub = onSamplePlay((active) => (active?.url === url ? view.animate() : view.render()));
	const state = { disposed: false };
	decodeSampleUrl(url)
		.then((decoded) => {
			if (state.disposed) return;
			view.setSamples(decoded.getChannelData(0));
			view.animate();
		})
		// The details say why; the player stays without a picture.
		.catch(() => undefined);
	return () => {
		state.disposed = true;
		view.dispose();
		unsub();
	};
}

const trimOf = (view: WaveformView): TrimRange => ({ begin: view.marks.begin, end: view.marks.end });
