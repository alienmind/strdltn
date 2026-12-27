// The cards of superdough's smaller devices, each a picture left of its knobs that follows them in the hand: what the
// device does to a wave, a hit or the frequencies. The numbers come from src/shared/rack/ (soundPictures.ts, movers.ts,
// warp.ts), which has superdough's own.
import { playedValue } from '../../shared/rack/played.ts';
import { distortCurve, type DistortType } from '../../shared/rack/distortion.ts';
import { DISTORTIONS } from '../../shared/rack/calls.ts';
import { byteBeatBytes } from '../../shared/rack/byteBeat.ts';
import { moverAt, moverOf, moverWave, tremoloWave } from '../../shared/rack/movers.ts';
import * as sound from '../../shared/rack/soundPictures.ts';
import { depthsOf, wiresOf } from '../../shared/rack/operators.ts';
import type { RackCard } from '../../shared/rack/types.ts';
import { warpCurve, warpedSine, warpMode } from '../../shared/rack/warp.ts';
import { zzfxPitch } from '../../shared/rack/zzfx.ts';
import { drawNote } from '../../ui/lensPlots.ts';
import { drawTable } from '../../ui/tablePlot.ts';
import { drawOperators, drawRaster, drawResponse, drawRoute } from '../../ui/soundPlots.ts';
import { drawTransfer } from '../../ui/transfer.ts';
import { drawWave } from '../../ui/wave.ts';
import { pictureCard } from './picture.ts';
import { type RackComponent, type RackContext, songCps } from './types.ts';

interface Picture {
	title: string;
	/** A square box, for a curve with the same scale on both axes. */
	square?: boolean;
	/** `seconds` run while the song plays, for a sound that moves by itself; undefined when it rests. */
	draw(canvas: HTMLCanvasElement, card: RackCard, ctx: RackContext, seconds?: number): void;
	/** Whether the card's sound moves by itself now: only then is it drawn again and again. */
	moves?(card: RackCard): boolean;
}

/** A card's number by its call, whichever way the card names its knob. */
const read = (card: RackCard, name: string, fallback: number) => playedValue(card, name) ?? playedValue(card, `${name}#0`) ?? fallback;
const textOf = (card: RackCard, name: string) => card.params.find((p) => p.name === name && p.kind !== 'missing')?.text;
const SOUND = { range: [-1.1, 1.1], grid: [0] } as const;

function drawWavetable(canvas: HTMLCanvasElement, card: RackCard, ctx: RackContext, seconds?: number): void {
	const at = read(card, 'wt', 0);
	const mover = moverOf(card, 'wt', songCps(ctx.view), { depth: 0.5, offset: 0 });
	const moved = mover ? moverWave(mover, 1 / Math.max(0.01, mover.rate), 33) : [0];
	const env = textOf(card, 'wtenv') ? read(card, 'wtenv', 0) : 0;
	const reach = [at + Math.min(...moved, 0, env), at + Math.max(...moved, 0) + Math.max(0, env)] as const;
	const now = mover && seconds !== undefined ? at + (moverAt(mover.shape, seconds * mover.rate, mover.skew) + mover.offset) * mover.depth : at;
	drawTable(canvas, { at: Math.min(1, Math.max(0, now)), reach });
}

function drawWarp(canvas: HTMLCanvasElement, card: RackCard): void {
	const mode = warpMode(textOf(card, 'warpmode'));
	const amount = read(card, 'warp', 0);
	const n = Math.max(65, Math.round(canvas.clientWidth));
	drawWave(canvas, { values: warpedSine(mode, amount, n), ghost: warpCurve(mode, amount, n).map((p) => p * 2 - 1), ...SOUND });
}

/** Operator 1 is on the FM card of the same part. */
function drawFm(canvas: HTMLCanvasElement, card: RackCard, ctx: RackContext): void {
	const fm = ctx.view.cards.find((c) => c.kind === 'fmi' && !c.bypassed);
	const written = card.params.filter((p) => p.kind !== 'missing').map((p) => [p.name, read(card, p.name, 1)] as const);
	const wires = wiresOf(written, fm ? read(fm, 'fmi', 0) : 0);
	drawOperators(canvas, wires, depthsOf(wires));
}

function drawZzfx(canvas: HTMLCanvasElement, card: RackCard): void {
	const pitch = { slide: read(card, 'slide', 0), deltaSlide: read(card, 'deltaSlide', 0), jump: read(card, 'pitchJump', 0), jumpTime: read(card, 'pitchJumpTime', 0) };
	// From middle C, over half a second.
	const hz = zzfxPitch(pitch, 261.6, 0.5, Math.max(65, Math.round(canvas.clientWidth)));
	drawWave(canvas, { values: hz, ghost: hz.map(() => 261.6), range: [0, Math.max(523, ...hz) * 1.05], grid: [] });
}

function drawTremolo(canvas: HTMLCanvasElement, card: RackCard, ctx: RackContext, now?: number): void {
	const cycle = 1 / songCps(ctx.view);
	const gain = tremoloWave(card, songCps(ctx.view), cycle, Math.max(129, Math.round(canvas.clientWidth)));
	drawWave(canvas, { values: gain, ghost: gain.map(() => 1), range: [0, 1.05], grid: [0], ...(now === undefined ? {} : { at: (now / cycle) % 1 }) });
}

function drawPhaser(canvas: HTMLCanvasElement, card: RackCard, _ctx: RackContext, seconds?: number): void {
	const depth = read(card, 'phaserdepth', 0.75);
	const center = read(card, 'phasercenter', 1000);
	const sweep = read(card, 'phasersweep', 2000);
	const moved = seconds === undefined ? 0 : sweep * (2 * moverAt('tri', seconds * read(card, 'phaser', 1)) - 1);
	drawResponse(canvas, { levels: sound.notchCurve(center, depth, moved), ghosts: [-sweep, sweep].map((cents) => sound.notchCurve(center, depth, cents)) });
}

function drawByteBeat(canvas: HTMLCanvasElement, card: RackCard): void {
	const [columns, rows] = [64, 32];
	const bytes = byteBeatBytes(textOf(card, 'byteBeatExpression'), columns * rows, 16, read(card, 'byteBeatStartTime', 0));
	if (bytes) drawRaster(canvas, { bytes, columns });
	else drawNote(canvas, 'a formula this picture cannot read');
}

const before = (pair: { before: number[]; after: number[] }) => ({ values: pair.after, ghost: pair.before });

const isWritten = (card: RackCard, ...names: string[]) => card.params.some((p) => names.includes(p.name) && p.kind !== 'missing');
const sweeps = (card: RackCard) => isWritten(card, 'pwsweep', 'pwrate');

const PICTURES: Readonly<Record<string, Picture>> = {
	wt: { title: 'The place in the wavetable the oscillator reads, and the stretch its LFO and envelope move it over. The table drawn is an example, not the waves of the sound loaded', draw: drawWavetable, moves: (card) => isWritten(card, 'wtrate', 'wtsync', 'wtdepth', 'wtshape') },
	warp: { title: 'A sine read through the warp. The dashed line is the bend: which place of the wave is read at each moment', draw: drawWarp },
	pw: {
		title: 'Two turns of the pulse at its width; dashed, the widest the sweep makes it',
		moves: sweeps,
		draw: (canvas, card, _ctx, seconds) => {
			const width = read(card, 'pw', 0.5);
			const sweep = sweeps(card) ? read(card, 'pwsweep', 0.3) : 0;
			const now = seconds === undefined ? width : sound.sweptWidth(width, sweep, read(card, 'pwrate', 1), seconds);
			drawWave(canvas, { values: sound.pulseWave(now, 257), ...(sweep ? { ghost: sound.pulseWave(sound.pulseBounds(width, sweep)[1], 257) } : {}), ...SOUND });
		},
	},
	vib: {
		title: 'The pitch over one second, in semitones off the note (the line)',
		moves: (card) => read(card, 'vib', 0) > 0,
		draw: (canvas, card, _ctx, seconds) => {
			const depth = read(card, 'vibmod', 0.5);
			const range = Math.max(1, Math.abs(depth) * 1.15);
			drawWave(canvas, { values: sound.vibratoWave(read(card, 'vib', 0), depth), range: [-range, range], grid: [0], ...(seconds === undefined ? {} : { at: seconds % 1 }) });
		},
	},
	noise: {
		title: 'The synth (dashed) with the noise mixed in',
		draw: (canvas, card) => {
			const wave = sound.noisyWave(read(card, 'noise', 0));
			drawWave(canvas, { values: wave.mixed, ghost: wave.dry, range: [-1.6, 1.6], grid: [0] });
		},
	},
	density: { title: 'The clicks of the crackle: denser, more of them', draw: (canvas, card) => drawWave(canvas, { values: sound.crackleWave(read(card, 'density', 0.03)), ...SOUND }) },
	stretch: { title: 'The sound before (dashed) and after: another pitch in the same time', draw: (canvas, card) => drawWave(canvas, { ...before(sound.stretchedWave(read(card, 'stretch', 1), Math.max(129, Math.round(canvas.clientWidth)))), ...SOUND }) },
	transient: {
		title: 'The level of a drum hit over 300 ms, before (dashed) and after',
		draw: (canvas, card) => {
			const hit = before(sound.shapedHit(read(card, 'transient', 0), read(card, 'transsustain', 0)));
			drawWave(canvas, { ...hit, range: [0, Math.max(1.05, ...hit.values)], grid: [0] });
		},
	},
	coarse: { title: 'What coarse does to a sine (dashed): only every nth sample is taken, and held', draw: (canvas, card) => drawWave(canvas, { ...before(sound.coarseWave(read(card, 'coarse', 1))), stepped: true, ...SOUND }) },
	tremolo: { title: 'The volume over one cycle of the song: the line on top is no change', draw: drawTremolo, moves: () => true },
	phaser: { title: 'The notch of the phaser over the frequencies, 20 Hz to 20 kHz; faint, the ends of its sweep', draw: drawPhaser, moves: () => true },
	djf: { title: 'What the DJ filter lets through, 20 Hz to 20 kHz: a low-pass left of the middle, a high-pass right of it', draw: (canvas, card) => drawResponse(canvas, { levels: sound.djfCurve(read(card, 'djf', 0.5)).levels }) },
	postgain: {
		title: 'The level after the effects: input across, output up. The dashed line is no change',
		square: true,
		draw: (canvas, card) => drawTransfer(canvas, { points: [-1, 0, 1].map((x) => x * read(card, 'postgain', 1)), range: [-1, 1], grid: [0] }),
	},
	fmops: { title: 'How the operators are wired: each into the one a line goes to, a thicker line for a higher index. Out is the sound', draw: drawFm },
	zzfx: { title: 'The pitch of the sound over half a second, from middle C (dashed)', draw: drawZzfx },
	byteBeatExpression: { title: "The formula's bytes, t from left to right and down: bright is a high byte", draw: drawByteBeat },
	bus: { title: 'Where the sound goes besides its orbit', draw: (canvas, card) => drawRoute(canvas, [{ to: 'orbit', level: 1 }, { to: `bus ${textOf(card, 'bus') ?? 1}`, level: read(card, 'busgain', 1) }]) },
	dry: { title: 'How much of the sound goes straight out, beside its reverb, delay and bus', draw: (canvas, card) => drawRoute(canvas, [{ to: 'out', level: read(card, 'dry', 1) }, { to: 'sends', level: 1 }]) },
	channels: {
		title: 'The outputs of the audio interface the orbit plays on',
		draw: (canvas, card) => drawRoute(canvas, ((textOf(card, 'channels') ?? '').match(/\d+/g) ?? ['1', '2']).slice(0, 4).map((n) => ({ to: `out ${n}`, level: 1 }))),
	},
	...Object.fromEntries(
		DISTORTIONS.map((name) => [
			name,
			{
				title: 'What the distortion does to the sound: input level across, output level up. The dashed line is no change',
				square: true,
				draw: (canvas: HTMLCanvasElement, card: RackCard) =>
					drawTransfer(canvas, { points: distortCurve(name as DistortType, read(card, `${name}#0`, 0), read(card, `${name}#1`, 1), Math.max(33, Math.round(canvas.clientWidth))), range: [-1, 1], grid: [0] }),
			},
		]),
	),
};

export const synthPictures: RackComponent = {
	method: 'synthPictures',
	claims: Object.keys(PICTURES),
	draw: (card, ctx) => {
		const picture = PICTURES[card.kind];
		if (!picture) return [ctx.card(card)];
		let seconds: number | undefined;
		const { node, plot } = pictureCard(card, ctx, picture.square ? 'square' : 'sound', picture.title, (canvas, shown) => picture.draw(canvas, shown, ctx, seconds));
		if (picture.moves?.(card) && !card.bypassed) {
			ctx.onMotion(plot.root, (_cycle, now) => {
				seconds = now;
				plot.redraw();
			});
		}
		return [node];
	},
};
