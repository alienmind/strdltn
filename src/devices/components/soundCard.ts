// The card of the sound a part plays (`.s("sawtooth")`). A synth is an Oscillator: its wave, its harmonics, and a button
// per wave that writes its name in the code. A sample shows the start of its file. A sound with neither (a soundfont, a
// firmware) shows its name alone.
import { oneSound } from '../../shared/rack/sampler.ts';
import { SYNTHS, type Synth, synthsOf, wavePoints } from '../../shared/rack/soundWave.ts';
import { pulseWave } from '../../shared/rack/soundPictures.ts';
import type { RackCard } from '../../shared/rack/types.ts';
import { samplePeaks } from '../../shared/waveform.ts';
import { el, svgEl } from '../../ui/dom.ts';
import { beginPlot, faded, gridAt, label, type PlotBox, plotBox } from '../../ui/plot.ts';
import { decodeSample } from '../../ui/sampleBuffer.ts';
import { drawSynths } from '../../ui/synthPlots.ts';
import { headLine } from '../../shared/rack/headLine.ts';
import { callsLine } from './generatorCard.ts';
import { machineBox } from './machineBox.ts';
import { besideKnobs } from './picture.ts';
import type { RackContext } from './types.ts';

/** How much of a sample is drawn: a piano note rings for ten seconds, and its start is what tells it apart. */
const SECONDS = 1.5;

function drawFile(canvas: HTMLCanvasElement, buffer: AudioBuffer | undefined): void {
	const plot = beginPlot(canvas);
	const { g, width, height } = plot;
	const middle = height / 2;
	gridAt(plot, [0.25, 0.5, 0.75].map((q) => q * width));
	gridAt(plot, [], [middle], faded(plot.text, 0.5));
	if (!buffer) return;
	const samples = buffer.getChannelData(0).subarray(0, Math.round(buffer.sampleRate * SECONDS));
	const bars = Math.floor(width / 3);
	const peaks = samplePeaks(samples, bars, 0, 1);
	const most = Math.max(0.01, ...peaks);
	peaks.forEach((peak, i) => {
		const tall = Math.max(1, (peak / most) * (middle - 6));
		g.fillStyle = faded(plot.line, 0.45 + 0.55 * (peak / most));
		g.fillRect(i * 3 + 1, middle - tall, 2, 2 * tall);
	});
	label(plot, `${buffer.duration.toFixed(1)} s`, width - 5, 4, { align: 'right', bold: true });
}

/** A small picture of one turn of `wave`, for its button. */
function waveIcon(wave: string): SVGSVGElement {
	const svg = svgEl('svg', { class: 'wave-icon', viewBox: '0 0 24 14' });
	// A pulse is a square until its width moves: a narrow one here tells their buttons apart.
	const points = (wave === 'pulse' ? pulseWave(0.2, 65) : wavePoints(wave, 65)).slice(0, 33);
	svg.appendChild(svgEl('polyline', { points: points.map((v, i) => `${(2 + (i / 32) * 20).toFixed(1)},${(7 - v * 5).toFixed(1)}`).join(' ') }));
	return svg;
}

/** The waves to pick from, the one that plays lit. */
function waveButtons(card: RackCard, now: string, ctx: RackContext): HTMLElement {
	const box = el('div', 'wave-buttons');
	const param = card.params[0]?.name;
	for (const wave of SYNTHS) {
		const button = box.appendChild(el('button', `wave-button${wave === now ? ' on' : ''}`));
		button.dataset.wave = wave;
		button.title = wave === now ? `${wave} plays` : `Play ${wave}: written in the code`;
		button.disabled = card.bypassed || !param;
		button.appendChild(waveIcon(wave));
		button.addEventListener('click', () => param && wave !== now && ctx.post({ type: 'rackText', card: card.id, param, value: wave }));
	}
	return box;
}

function oscillator(node: HTMLElement, card: RackCard, synths: readonly Synth[], ctx: RackContext): PlotBox {
	node.classList.add('oscillator-device');
	const plot = plotBox('oscillator-box', 'Two turns of the wave, and under it the level of each harmonic, the first at the left', (canvas) => drawSynths(canvas, synths));
	const [only] = synths;
	// The buttons say the name the text of the code would; a pattern of synths keeps its text and gets no buttons.
	if (only && synths.length === 1) node.querySelector(':scope > .card-knobs')?.replaceChildren(waveButtons(card, only.wave, ctx));
	return plot;
}

function sampleStart(url: string, sound: string, ctx: RackContext): PlotBox {
	let buffer: AudioBuffer | undefined;
	const plot = plotBox('wave-box', `The start of the sample ${sound}`, (canvas) => drawFile(canvas, buffer));
	decodeSample(url, new OfflineAudioContext(1, 1, 44100))
		.then((decoded) => {
			buffer = decoded;
			plot.redraw();
		})
		.catch((error: unknown) => ctx.post({ type: 'log', message: `Sound card: ${url}: ${String(error)}` }));
	return plot;
}

export function soundCard(card: RackCard, text: string | undefined, ctx: RackContext): HTMLElement {
	const node = ctx.card(card);
	const synths = synthsOf(text);
	const title = node.querySelector(':scope > .card-head > .title');
	const name = synths.length ? 'Oscillator' : 'Sound';
	if (title) title.textContent = name;
	callsLine(node, headLine({ ...card, title: name }));
	// `RolandTR909_bd`: the sound of a machine, named whole.
	const machine = machineBox(oneSound(text ?? '')?.name.split('_')[0], ctx);
	const { sample } = ctx.view;
	const url = sample && 'url' in sample ? sample.url : undefined;
	const plot = synths.length ? oscillator(node, card, synths, ctx) : url ? sampleStart(url, sample?.sound ?? '', ctx) : undefined;
	if (plot) {
		besideKnobs(node, plot.root);
		ctx.onDispose(() => plot.dispose());
	}
	if (machine && plot) plot.root.before(machine);
	else if (machine) besideKnobs(node, machine);
	return node;
}
