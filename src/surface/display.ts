// The display of the virtual Push: the picture the device gets, pixel for pixel.
import { HEIGHT, ScreenPainter, WIDTH } from '../shared/controlSurface/screen/draw.ts';
import type { ScreenView } from '../shared/controlSurface/screen/view.ts';
import { el } from '../ui/dom.ts';

export function display(): { canvas: HTMLCanvasElement; show(view: ScreenView): void } {
	const canvas = el('canvas', 'display');
	canvas.width = WIDTH;
	canvas.height = HEIGHT;
	const context = canvas.getContext('2d');
	const painter = new ScreenPainter();
	return { canvas, show: (view) => context?.putImageData(new ImageData(painter.image(view), WIDTH, HEIGHT), 0, 0) };
}
