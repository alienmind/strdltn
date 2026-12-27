// The front of a drum machine or synth, drawn small from the parts in src/shared/rack/machines.ts, for a machine with
// no photo we may use.
import { FRONT, type FrontPart, type Machine } from '../shared/rack/machines.ts';
import { roundRect } from './canvas.ts';
import { beginPlot, faded, type Plot } from './plot.ts';

type Rect = readonly [x: number, y: number, w: number, h: number];

/** A box with light on its top edge and shade under it: a button, a case. */
function block(plot: Plot, [x, y, w, h]: Rect, color: string, r: number): void {
	const { g } = plot;
	g.fillStyle = color;
	roundRect(g, x, y, w, h, r);
	g.fill();
	const light = g.createLinearGradient(0, y, 0, y + h);
	light.addColorStop(0, faded(plot.key, 0.35));
	light.addColorStop(0.3, faded(plot.key, 0.04));
	light.addColorStop(1, faded(plot.blackKey, 0.4));
	g.fillStyle = light;
	g.fill();
}

function dial(plot: Plot, [x, y, w, h]: Rect, color: string): void {
	const { g } = plot;
	const r = Math.min(w, h) * 0.4;
	const [cx, cy] = [x + w / 2, y + h / 2];
	const light = g.createRadialGradient(cx - r * 0.4, cy - r * 0.5, r * 0.1, cx, cy, r);
	light.addColorStop(0, faded(plot.key, 0.5));
	light.addColorStop(1, faded(plot.key, 0));
	for (const style of [color, light]) {
		g.fillStyle = style;
		g.beginPath();
		g.arc(cx, cy, r, 0, 2 * Math.PI);
		g.fill();
	}
	g.strokeStyle = faded(plot.key, 0.8);
	g.lineWidth = Math.max(0.6, r * 0.18);
	g.beginPath();
	g.moveTo(cx, cy);
	g.lineTo(cx + r * 0.5, cy - r * 0.75);
	g.stroke();
}

function fader(plot: Plot, [x, y, w, h]: Rect, color: string, i: number): void {
	const { g } = plot;
	g.fillStyle = plot.blackKey;
	g.fillRect(x + w / 2 - 0.5, y, 1, h);
	// Caps at different heights, as a machine in use.
	block(plot, [x + w * 0.2, y + h * (0.2 + 0.5 * ((i * 0.37) % 1)), w * 0.6, Math.max(2, h * 0.16)], color, 0.5);
}

/** The place of white key `i` that has a black key at its right: all but E and B. */
const hasBlack = (i: number) => i % 7 !== 2 && i % 7 !== 6;

function keys(plot: Plot, [x, y, w, h]: Rect, octaves: number): void {
	const count = octaves * 7;
	const each = w / count;
	for (let i = 0; i < count; i++) block(plot, [x + i * each, y, each - 0.5, h], plot.key, 0.5);
	for (let i = 0; i < count - 1; i++) if (hasBlack(i)) block(plot, [x + (i + 0.7) * each, y, each * 0.6, h * 0.6], plot.blackKey, 0.5);
}

function drawPart(plot: Plot, part: FrontPart, [x, y, w, h]: Rect, unit: number): void {
	if (part.is === 'keys') return keys(plot, [x, y, w, h], part.octaves);
	if (part.is === 'panel' || part.is === 'screen') {
		plot.g.fillStyle = part.color;
		roundRect(plot.g, x, y, w, h, unit * 0.8);
		plot.g.fill();
		return;
	}
	const [dx, dy] = [w / part.cols, h / part.rows];
	const gap = Math.min(dx, dy) * 0.16;
	for (let i = 0; i < part.cols * part.rows; i++) {
		const [column, row] = [i % part.cols, Math.floor(i / part.cols)];
		// The colors in even groups along the row, as the steps of a TR-808.
		const color = part.colors[Math.floor((column / part.cols) * part.colors.length)] ?? plot.key;
		const at: Rect = [x + column * dx + gap / 2, y + row * dy + gap / 2, dx - gap, dy - gap];
		if (part.is === 'knobs') dial(plot, at, color);
		else if (part.is === 'faders') fader(plot, at, color, i);
		else block(plot, at, color, unit * 0.7);
	}
}

export function drawMachineFront(canvas: HTMLCanvasElement, machine: Machine): void {
	const plot = beginPlot(canvas);
	const { g } = plot;
	const unit = Math.min((plot.width - 12) / FRONT.w, (plot.height - 12) / FRONT.h);
	const [left, top] = [(plot.width - unit * FRONT.w) / 2, (plot.height - unit * FRONT.h) / 2];
	g.fillStyle = faded(plot.blackKey, 0.45);
	roundRect(g, left + 1, top + 3, unit * FRONT.w, unit * FRONT.h, unit * 2);
	g.fill();
	block(plot, [left, top, unit * FRONT.w, unit * FRONT.h], machine.body, unit * 2);
	for (const part of machine.parts) drawPart(plot, part, [left + part.x * unit, top + part.y * unit, part.w * unit, part.h * unit], unit);
}
