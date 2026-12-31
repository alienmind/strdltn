// Cables between jacks, drawn as one SVG path each: a cubic curve from plug to plug that
// sags under its own weight. Only the sag moves, on a damped spring, so a cable swings
// when one of its ends moves and comes to rest.
//
// @credits ableton-rackutils
//
// The physics and the constants are those of the cables that stay plugged in there.
// Written again without React.
// A cable being dragged is one more cable whose loose end is a marker under the pointer
// (see main.ts), so it swings like the others.
//
// The jack centers are measured when something may have moved them (`wake`), not on every frame: a layout read in
// every frame of the loop forces a layout each time. A strip that changes size, the container that changes size and the
// late fonts are the things that move a jack without a new `set`, so each of them wakes the loop.
import { el } from '../ui/dom.ts';

export interface CableSpec {
	/** Stable across redraws, so a spring keeps its motion when the model is sent again. */
	key: string;
	from: HTMLElement;
	to: HTMLElement;
	/** `drag`: the cable in the hand, from a jack to the pointer. */
	kind: 'sidechain' | 'drag';
	/** Source chain index (for ducking pulse animation when that chain triggers). */
	fromChain?: number;
	label?: string;
	/** The track color of the strip the cable plugs into, so each ducked orbit has its own cable color. */
	color?: string;
}

interface Point {
	x: number;
	y: number;
}

interface Cable extends CableSpec {
	sag: number;
	velocity: number;
	last?: { from: Point; to: Point };
	/** It has not hung yet: it comes from above, as the strips have just been turned over. */
	falls: boolean;
	group: SVGGElement;
	halo: SVGPathElement;
	path: SVGPathElement;
	plugs: SVGCircleElement[];
	pill?: SVGRectElement;
	text?: SVGTextElement;
	/** Ends the pulse; set while the cable pulses. */
	pulseTimer?: ReturnType<typeof setTimeout>;
}

const SAG_RATIO = 0.18;
const SAG_MAX = 90;
/** A cable that falls starts this much of its sag above its jacks. */
const FALL = 1.6;
const STIFFNESS = 120;
const DAMPING = 9;
/** An end that moved by n pixels adds n times this to the velocity: the swing. */
const SWING = 6;
/** The loop sleeps after this many frames with every spring at rest. */
const REST_FRAMES = 30;
/** How long a duck cable stays lit after its ducker fired. The look of the pulse is a CSS transition (mixer.css). */
const PULSE_MS = 140;

const SVG = 'http://www.w3.org/2000/svg';

export class CableLayer {
	readonly svg: SVGSVGElement;
	private cables = new Map<string, Cable>();
	private frame = 0;
	private restFrames = 0;
	private lastTime = 0;
	private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
	/** The jack centers of each cable, measured on the first frame after a wake. */
	private readonly ends = new Map<string, { from: Point; to: Point }>();
	/** The strips the jacks sit in: a strip that changes size can move a jack. */
	private readonly strips = new ResizeObserver(() => this.wake());
	/** The strips `strips` observes now. A drag sets the cables on every pointer move, so only a change is observed. */
	private watched = new Set<Element>();
	/** The strips show their back. Else no cable is built and no frame loop runs; the specs wait for it to come back on. */
	private visible = false;
	private specs: CableSpec[] = [];
	/** The cables made now fall into place. */
	private falling = false;

	/** `container` is the scrolling element the jacks live in. The layer scrolls with it and is clipped by it. */
	constructor(private readonly container: HTMLElement) {
		this.svg = document.createElementNS(SVG, 'svg');
		this.svg.classList.add('cables');
		container.appendChild(this.svg);
		new ResizeObserver(() => this.wake()).observe(container);
		window.addEventListener('resize', () => this.wake());
		document.fonts.ready.then(
			() => this.wake(),
			(error: unknown) => console.warn('strdltn: the fonts did not load, the cables keep their first places', error),
		);
	}

	get shown(): boolean {
		return this.visible;
	}

	/** The cables are drawn or not. Hidden, the layer is emptied, not hidden by CSS: nothing is measured or animated. */
	setShown(on: boolean): void {
		if (on === this.visible) return;
		this.visible = on;
		this.falling = on;
		this.set(this.specs);
		this.falling = false;
	}

	/** Replaces the cables. Ones with a key that was there before keep their spring. */
	set(all: CableSpec[]): void {
		this.specs = all;
		const specs = this.visible ? all : [];
		const next = new Map<string, Cable>();
		for (const spec of specs) {
			const old = this.cables.get(spec.key);
			// The same object, not a copy: a pulse's timer holds it and clears its `pulseTimer`.
			const cable: Cable = old ? Object.assign(old, spec) : this.create(spec);
			if (spec.color) cable.group.style.setProperty('--cable', spec.color);
			else cable.group.style.removeProperty('--cable');
			next.set(spec.key, cable);
		}
		for (const [key, cable] of this.cables) if (!next.has(key)) this.remove(cable);
		this.cables = next;
		this.observeStrips();
		if (this.cables.size) this.wake();
	}

	/**
	 * Briefly brightens and thickens the sidechain cables from `chainIndex` when that chain fires. A class and a timer:
	 * the pulse moves no jack, so it does not wake the spring loop.
	 */
	pulseFrom(chainIndex: number): void {
		for (const cable of this.cables.values()) {
			if (cable.kind !== 'sidechain' || cable.fromChain !== chainIndex) continue;
			if (cable.pulseTimer === undefined) cable.group.classList.add('pulsing');
			clearTimeout(cable.pulseTimer);
			cable.pulseTimer = setTimeout(() => {
				cable.pulseTimer = undefined;
				cable.group.classList.remove('pulsing');
			}, PULSE_MS);
		}
	}

	count(): number {
		return this.cables.size;
	}

	/** Something moved: a fold, a resize. The loop runs until the springs rest again. */
	wake(): void {
		this.restFrames = 0;
		this.ends.clear();
		if (!this.frame) {
			this.lastTime = performance.now();
			this.frame = requestAnimationFrame((time) => this.step(time));
		}
	}

	private create(spec: CableSpec): Cable {
		const group = this.svg.appendChild(document.createElementNS(SVG, 'g'));
		group.classList.add('cable', spec.kind);
		// Dark under-stroke halo so crossing cables separate cleanly on dark and light themes.
		const halo = group.appendChild(document.createElementNS(SVG, 'path'));
		halo.classList.add('cable-halo');
		const path = group.appendChild(document.createElementNS(SVG, 'path'));
		path.classList.add('cable-wire');
		const plugs = [0, 1].map(() => {
			const plug = group.appendChild(document.createElementNS(SVG, 'circle'));
			plug.setAttribute('r', '3.2');
			return plug;
		});
		let pill: SVGRectElement | undefined;
		let text: SVGTextElement | undefined;
		if (spec.label) {
			pill = group.appendChild(document.createElementNS(SVG, 'rect'));
			pill.classList.add('cable-pill');
			pill.setAttribute('rx', '3');
			pill.setAttribute('ry', '3');
			text = group.appendChild(document.createElementNS(SVG, 'text'));
			text.textContent = spec.label;
		}
		return { ...spec, sag: 0, velocity: 0, falls: this.falling, group, halo, path, plugs, pill, text };
	}

	private remove(cable: Cable): void {
		clearTimeout(cable.pulseTimer);
		cable.group.remove();
	}

	/** Watches the strips the cables plug into, and no others. */
	private observeStrips(): void {
		const next = new Set<Element>();
		for (const cable of this.cables.values()) for (const jack of [cable.from, cable.to]) next.add(jack.closest('.strip') ?? jack);
		for (const strip of this.watched) if (!next.has(strip)) this.strips.unobserve(strip);
		for (const strip of next) if (!this.watched.has(strip)) this.strips.observe(strip);
		this.watched = next;
	}

	/**
	 * The center of a jack in the coordinates of the container's content. By offsets and not by the rectangle on the
	 * screen, which is another one while the strips turn around (turn.ts).
	 */
	private center(element: HTMLElement): Point {
		const point = { x: element.offsetWidth / 2, y: element.offsetHeight / 2 };
		let at: HTMLElement | null = element;
		while (at && at !== this.container) {
			point.x += at.offsetLeft;
			point.y += at.offsetTop;
			at = at.offsetParent as HTMLElement | null;
			if (!at || at === this.container) break;
			point.x += at.clientLeft;
			point.y += at.clientTop;
		}
		return point;
	}

	/** The jack centers of a cable, as measured after the last wake. */
	private endsOf(cable: Cable): { from: Point; to: Point } {
		let ends = this.ends.get(cable.key);
		if (!ends) this.ends.set(cable.key, (ends = { from: this.center(cable.from), to: this.center(cable.to) }));
		return ends;
	}

	private step(time: number): void {
		const dt = Math.min((time - this.lastTime) / 1000, 1 / 30);
		this.lastTime = time;
		let moving = false;
		for (const cable of this.cables.values()) {
			const { from, to } = this.endsOf(cable);
			const distance = Math.hypot(to.x - from.x, to.y - from.y);
			const target = Math.min(distance * SAG_RATIO, SAG_MAX);
			if (cable.last) {
				const moved = Math.hypot(from.x - cable.last.from.x, from.y - cable.last.from.y) + Math.hypot(to.x - cable.last.to.x, to.y - cable.last.to.y);
				cable.velocity += moved * SWING;
			} else {
				cable.sag = cable.falls ? -target * FALL : target;
			}
			cable.last = { from, to };
			if (this.reducedMotion.matches) {
				cable.sag = target;
				cable.velocity = 0;
			} else {
				const acceleration = STIFFNESS * (target - cable.sag) - DAMPING * cable.velocity;
				cable.velocity += acceleration * dt;
				cable.sag += cable.velocity * dt;
			}
			if (Math.abs(cable.velocity) > 0.5 || Math.abs(target - cable.sag) > 0.5) moving = true;
			const d = `M ${from.x} ${from.y} C ${from.x} ${from.y + cable.sag} ${to.x} ${to.y + cable.sag} ${to.x} ${to.y}`;
			cable.halo.setAttribute('d', d);
			cable.path.setAttribute('d', d);
			[from, to].forEach((point, i) => {
				cable.plugs[i]?.setAttribute('cx', String(point.x));
				cable.plugs[i]?.setAttribute('cy', String(point.y));
			});
			if (cable.text) {
				// Near the end it plugs into, at t = 0.85 of the curve. At the middle the labels of
				// cables from one jack lie on top of each other.
				const t = 0.85;
				const u = 1 - t;
				const bezier = (a: number, b: number, c: number, d0: number) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d0;
				const lx = bezier(from.x, from.x, to.x, to.x) - 8;
				const ly = bezier(from.y, from.y + cable.sag, to.y + cable.sag, to.y) + 14;
				cable.text.setAttribute('x', String(lx));
				cable.text.setAttribute('y', String(ly));
				if (cable.pill) {
					const w = Math.max(36, (cable.label?.length ?? 6) * 5.6 + 8);
					cable.pill.setAttribute('x', String(lx - w / 2));
					cable.pill.setAttribute('y', String(ly - 10));
					cable.pill.setAttribute('width', String(w));
					cable.pill.setAttribute('height', '13');
				}
			}
		}
		this.restFrames = moving ? 0 : this.restFrames + 1;
		this.frame = this.restFrames < REST_FRAMES ? requestAnimationFrame((next) => this.step(next)) : 0;
	}
}

/** A jack: the socket of doc/jack.svg, with a plug in it when a cable ends there. */
export function jack(plugged: boolean, title: string): HTMLElement {
	const wrap = el('span', `jack${plugged ? ' plugged' : ''}`);
	wrap.title = title;
	wrap.innerHTML = `<svg viewBox="-12 -12 24 24" width="24" height="24"><use href="#jack-socket"/>${plugged ? '<use href="#jack-plug"/>' : ''}</svg>`;
	return wrap;
}

/** The SVG symbols of a jack and a plug, put once into the page and drawn by `<use>`. */
export function jackSymbols(): string {
	return `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
<linearGradient id="jack-bezel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9aa0a8"/><stop offset="0.5" stop-color="#5c6168"/><stop offset="1" stop-color="#2a2d31"/></linearGradient>
<linearGradient id="jack-bevel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#25282c"/><stop offset="1" stop-color="#7d838b"/></linearGradient>
<radialGradient id="jack-hole" cx="0.62" cy="0.62" r="0.7"><stop offset="0" stop-color="#000"/><stop offset="0.55" stop-color="#050506"/><stop offset="0.85" stop-color="#1b1d20"/><stop offset="1" stop-color="#3a3e44"/></radialGradient>
<radialGradient id="jack-shadow" cx="0.5" cy="0.5" r="0.5"><stop offset="0.7" stop-color="#000" stop-opacity="0.45"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
<radialGradient id="jack-shine" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="#fff" stop-opacity="0.55"/><stop offset="0.35" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.45"/></radialGradient>
<g id="jack-socket"><circle r="11.5" fill="url(#jack-shadow)" transform="translate(1 1.2)"/><circle r="10" fill="url(#jack-bezel)"/><circle r="7.6" fill="url(#jack-bevel)"/><circle r="5.6" fill="url(#jack-hole)"/><circle r="5.6" fill="none" stroke="#000" stroke-opacity="0.6" stroke-width="0.6"/><path d="M -6.6 -3.2 A 7.4 7.4 0 0 1 -1.8 -7.2" fill="none" stroke="#fff" stroke-opacity="0.5" stroke-width="0.8" stroke-linecap="round"/></g>
<g id="jack-plug"><circle r="7.2" fill="currentColor"/><circle r="7.2" fill="url(#jack-shine)"/><circle r="4.6" fill="none" stroke="#000" stroke-opacity="0.35" stroke-width="0.7"/><circle r="2.4" fill="none" stroke="#000" stroke-opacity="0.35" stroke-width="0.7"/></g>
</defs></svg>`;
}
