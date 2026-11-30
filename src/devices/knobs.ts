// The SVG rotary knob of the Devices view, shared by the firmware panels and the Rack: a 270 degree arc from 7:30 to
// 4:30, the track color for the value, a needle on a cap.

export const KNOB_CX = 22;
export const KNOB_CY = 22;
export const KNOB_R = 17;
export const START_DEG = 135;
export const SWEEP_DEG = 270;

export const svgEl = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) => {
	const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
	for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
	return node;
};

export function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
	const rad = (deg * Math.PI) / 180;
	return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

export function arcPath(startDeg: number, endDeg: number): string {
	const span = endDeg - startDeg;
	if (Math.abs(span) < 0.5) return '';
	const from = span >= 0 ? startDeg : endDeg;
	const to = span >= 0 ? endDeg : startDeg;
	const [x1, y1] = polar(KNOB_CX, KNOB_CY, KNOB_R, from);
	const [x2, y2] = polar(KNOB_CX, KNOB_CY, KNOB_R, to);
	const large = to - from > 180 ? 1 : 0;
	return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${KNOB_R} ${KNOB_R} 0 ${large} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export const TRACK_ARC = arcPath(START_DEG, START_DEG + SWEEP_DEG);

/** The arc and the needle for a value at `norm` (0 to 1) of the range, bipolar from `origin` (0 to 1). */
export function drawKnob(arc: SVGPathElement, needle: SVGLineElement, norm: number, origin = 0): void {
	const angle = START_DEG + Math.max(0, Math.min(1, norm)) * SWEEP_DEG;
	arc.setAttribute('d', arcPath(START_DEG + origin * SWEEP_DEG, angle));
	const [nx1, ny1] = polar(KNOB_CX, KNOB_CY, 5, angle);
	const [nx2, ny2] = polar(KNOB_CX, KNOB_CY, 12.5, angle);
	needle.setAttribute('x1', nx1.toFixed(2));
	needle.setAttribute('y1', ny1.toFixed(2));
	needle.setAttribute('x2', nx2.toFixed(2));
	needle.setAttribute('y2', ny2.toFixed(2));
}

/** The knob's SVG: track, arc, cap and needle. */
export function knobSvg(): { svg: SVGSVGElement; arc: SVGPathElement; needle: SVGLineElement } {
	const svg = svgEl('svg', { viewBox: '0 0 44 44', width: 42, height: 42, class: 'knob-svg' });
	svg.appendChild(svgEl('path', { d: TRACK_ARC, class: 'knob-track' }));
	const arc = svg.appendChild(svgEl('path', { d: '', class: 'knob-arc' }));
	svg.appendChild(svgEl('circle', { cx: KNOB_CX, cy: KNOB_CY, r: 12.5, class: 'knob-cap' }));
	const needle = svg.appendChild(svgEl('line', { class: 'knob-needle' }));
	return { svg, arc, needle };
}
