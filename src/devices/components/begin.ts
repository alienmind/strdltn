// The Sampler device, as Live's Simpler in Classic mode: the waveform of the sample the part plays, with begin and end
// handles (and the loop's when it loops) that write the code as the knobs do, left of the knobs for begin, end, speed,
// the loop, clip and cut. A part whose sound is not one sample file shows the knobs and says why there is no waveform.
import { type SamplerMarks, samplerMarks } from '../../shared/rack/sampler.ts';
import type { RackCard } from '../../shared/rack/types.ts';
import type { WaveMark } from '../../shared/waveform.ts';
import { el } from '../../ui/dom.ts';
import { decodeSample } from '../../ui/sampleBuffer.ts';
import { WaveformView } from '../../ui/waveform.ts';
import type { RackComponent, RackContext } from './types.ts';

const MARKS: readonly WaveMark[] = ['begin', 'end', 'loopBegin', 'loopEnd'];

/** A handle in the hand: a slider moves the sound on every step, a plain number is written when it is let go. */
function sendMark(card: RackCard, ctx: RackContext, which: WaveMark, value: number, phase: 'move' | 'end'): void {
	const param = card.params.find((p) => p.name === which);
	if (phase === 'move' && param?.kind !== 'slider') return;
	ctx.post({ type: 'rackKnob', changes: [{ card: card.id, param: which, value: Math.round(value * 1000) / 1000 }], phase });
}

function waveView(card: RackCard, ctx: RackContext, read: SamplerMarks): WaveformView {
	const handles = read.loop ? MARKS : MARKS.slice(0, 2);
	return new WaveformView({
		marks: read.marks,
		handles,
		locked: card.bypassed ? handles : read.locked,
		title: 'The sample this part plays. Drag the handles to write .begin() and .end() (and the loop\'s), as the knobs do',
		onGrab: () => ctx.hold(),
		onMark: (which, marks, phase) => sendMark(card, ctx, which, marks[which] ?? 0, phase),
	});
}

/** Fetches and draws the part's sample, turned around when it plays backwards, or says why there is none to draw. */
function loadSample(ctx: RackContext, box: HTMLElement, note: HTMLElement, view: WaveformView, backwards: boolean): void {
	const ref = ctx.view.sample;
	if (!ref || !('url' in ref)) {
		box.classList.add('no-sample');
		note.textContent = ref && 'reason' in ref ? ref.reason : 'No sample to draw';
		return;
	}
	note.textContent = ref.sound;
	// Decoding needs a context but plays nothing: an offline one starts without a click in the page.
	decodeSample(ref.url, new OfflineAudioContext(1, 1, 44100))
		.then((buffer) => {
			const samples = buffer.getChannelData(0);
			view.setSamples(backwards ? samples.slice().reverse() : samples);
			box.classList.add('drawn');
			note.textContent = `${ref.sound} - ${buffer.duration.toFixed(2)} s${backwards ? ', backwards' : ''}`;
		})
		.catch((error: unknown) => {
			box.classList.add('no-sample');
			note.textContent = `${ref.sound}: the waveform could not be loaded`;
			ctx.post({ type: 'log', message: `Sampler: ${ref.url}: ${String(error)}` });
		});
}

function samplerDevice(card: RackCard, ctx: RackContext): HTMLElement {
	const node = ctx.card(card);
	node.classList.add('sampler-device');
	const read = samplerMarks(card);
	const body = el('div', 'sampler-body');
	const box = body.appendChild(el('div', 'sampler-box'));
	const view = waveView(card, ctx, read);
	box.appendChild(view.root);
	const note = box.appendChild(el('div', 'sampler-note'));
	const knobs = node.querySelector(':scope > .card-knobs');
	if (knobs) {
		knobs.before(body);
		body.appendChild(knobs);
	} else node.appendChild(body);
	loadSample(ctx, box, note, view, read.backwards);
	ctx.onMove((moved, param, value) => {
		if (moved.id !== card.id || !MARKS.includes(param.name as WaveMark)) return;
		view.setMarks({ ...view.marks, [param.name]: value });
	});
	ctx.onDispose(() => view.dispose());
	return node;
}

export const begin: RackComponent = {
	method: 'begin',
	claims: ['begin'],
	draw: (card, ctx) => [samplerDevice(card, ctx)],
};
