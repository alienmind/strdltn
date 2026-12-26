// The modulators `.lfo({...})`, `.env({...})` and `.bmod({...})`: the wave or the envelope that moves a control, as
// Live's LFO and Envelope devices show it. The head names the control it is mapped to.
import { envelopeCorners } from '../../shared/envelope.ts';
import { keyValue } from '../../shared/rack/modulators.ts';
import { moverShape, moverWave } from '../../shared/rack/movers.ts';
import type { RackCard } from '../../shared/rack/types.ts';
import { drawEnvelope } from '../../ui/envelope.ts';
import { drawRoute } from '../../ui/soundPlots.ts';
import { drawWave } from '../../ui/wave.ts';
import { pictureCard } from './picture.ts';
import { type RackComponent, songCps } from './types.ts';

const written = (card: RackCard, name: string) => card.params.some((p) => p.name === name && p.kind !== 'missing');

function drawLfo(canvas: HTMLCanvasElement, card: RackCard, cps: number): void {
	const rate = written(card, 'sync') ? keyValue(card, 'sync') * cps : keyValue(card, 'rate');
	const shape = moverShape(card.params.find((p) => p.name === 'shape')?.text);
	const offset = written(card, 'dcoffset') ? keyValue(card, 'dcoffset') : -0.5;
	const depth = keyValue(card, 'depth');
	// Two seconds, or two turns of a slow one.
	const wave = moverWave({ shape, rate, depth, skew: keyValue(card, 'skew'), offset }, Math.max(2, 2 / Math.max(0.01, rate)), Math.max(129, Math.round(canvas.clientWidth)));
	const reach = Math.max(0.5, ...wave.map(Math.abs)) * 1.1;
	drawWave(canvas, { values: wave, range: [-reach, reach], grid: [0] });
}

function drawEnv(canvas: HTMLCanvasElement, card: RackCard): void {
	const [attack, decay, sustain, release] = ['attack', 'decay', 'sustain', 'release'].map((name) => keyValue(card, name)) as [number, number, number, number];
	drawEnvelope(canvas, { corners: envelopeCorners({ attack, decay, sustain, release }, { attack: 2, decay: 2, release: 2 }), inverted: keyValue(card, 'depth') < 0 });
}

const TITLES: Readonly<Record<string, string>> = {
	lfo: 'What the LFO adds to its control over the time, as a share of its value: the line is no change',
	env: 'The envelope that moves the control over each note, upside down when the depth is negative',
	bmod: 'The control follows the sound another part sends to this bus with .bus()',
};

export const lfo: RackComponent = {
	method: 'lfo',
	claims: Object.keys(TITLES),
	draw: (card, ctx) => [
		pictureCard(card, ctx, 'sound', TITLES[card.kind] ?? '', (canvas, shown) => {
			if (shown.kind === 'lfo') drawLfo(canvas, shown, songCps(ctx.view));
			else if (shown.kind === 'env') drawEnv(canvas, shown);
			else drawRoute(canvas, [{ to: card.target ?? 'control', level: Math.min(1.4, Math.abs(keyValue(shown, 'depth'))) }]);
		}).node,
	],
};
