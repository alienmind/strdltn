// The cursor's paths, as a hand moves a mouse (doc/VIDEO.md, "Cursor"): an aim inside the target, a curved path,
// slow start and slow end, a small overshoot on long moves, a slow wobble. Seeded, so a retake of a scene moves
// the same way. Pure functions: the runner (capture.mjs) sends the points as real mouse moves and logs them.

/** A seeded random source (mulberry32), from a string. */
export function rng(seed) {
	let h = 1779033703 ^ seed.length;
	for (let i = 0; i < seed.length; i++) {
		h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
		h = (h << 13) | (h >>> 19);
	}
	let a = h >>> 0;
	const next = () => {
		a = (a + 0x6d2b79f5) >>> 0;
		let t = a;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
	next.between = (lo, hi) => lo + next() * (hi - lo);
	return next;
}

/** Minimum jerk: slow start, slow end. */
const minJerk = (t) => 10 * t ** 3 - 15 * t ** 4 + 6 * t ** 5;

/** Not the centre of the target: a random point in the middle 40% of its box. */
export function aimAt(box, random) {
	if (!box.w || !box.h) return { x: box.x, y: box.y };
	return { x: box.x + box.w * random.between(0.3, 0.7), y: box.y + box.h * random.between(0.3, 0.7) };
}

/** Fitts' law, kept between 0.25 and 1.2 s. */
export function fittsSeconds(distance, width) {
	const s = 0.15 + 0.12 * Math.log2(1 + distance / Math.max(8, width || 24));
	return Math.min(1.2, Math.max(0.25, s));
}

/**
 * The points of a move from `from` to `to` (an aim, already picked), one every `step` seconds, each with its time
 * offset. `slow` stretches the duration (a drag is 1.4 times slower).
 */
export function path(from, to, { width = 24, random, slow = 1, step = 1 / 60 }) {
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const d = Math.hypot(dx, dy);
	if (d < 1) return [{ t: 0, x: to.x, y: to.y }];
	const seconds = fittsSeconds(d, width) * slow;
	// The end of the main move: past the aim on long moves, then a short move back.
	const over = d > 300 ? random.between(4, 10) : 0;
	const ux = dx / d;
	const uy = dy / d;
	const end = { x: to.x + ux * over, y: to.y + uy * over };
	// Control points pushed sideways by 5 to 15% of the distance, the side chosen at random.
	const side = random() < 0.5 ? -1 : 1;
	const push = d * random.between(0.05, 0.15) * side;
	const nx = -uy;
	const ny = ux;
	const c1 = { x: from.x + dx * 0.3 + nx * push, y: from.y + dy * 0.3 + ny * push };
	const c2 = { x: from.x + dx * 0.7 + nx * push * random.between(0.5, 0.9), y: from.y + dy * 0.7 + ny * push * random.between(0.5, 0.9) };
	// A slow wobble of 1 to 2 px across the path: two low sines with random phases, zero at both ends.
	const wa = random.between(1, 2);
	const p1 = random() * Math.PI * 2;
	const p2 = random() * Math.PI * 2;
	const points = [];
	const n = Math.max(2, Math.round(seconds / step));
	for (let i = 0; i <= n; i++) {
		const u = minJerk(i / n);
		const v = 1 - u;
		const bx = v ** 3 * from.x + 3 * v * v * u * c1.x + 3 * v * u * u * c2.x + u ** 3 * end.x;
		const by = v ** 3 * from.y + 3 * v * v * u * c1.y + 3 * v * u * u * c2.y + u ** 3 * end.y;
		const env = Math.sin(Math.PI * (i / n));
		const w = env * wa * (0.6 * Math.sin(p1 + (i / n) * Math.PI * 1.3) + 0.4 * Math.sin(p2 + (i / n) * Math.PI * 2.1));
		points.push({ t: (i / n) * seconds, x: bx + nx * w, y: by + ny * w });
	}
	if (over) {
		const back = 0.12;
		const m = Math.round(back / step);
		for (let i = 1; i <= m; i++) {
			const u = minJerk(i / m);
			points.push({ t: seconds + (i / m) * back, x: end.x + (to.x - end.x) * u, y: end.y + (to.y - end.y) * u });
		}
	}
	return points;
}

/** The timings of a click, a drag and a key, per the spec. */
export const timing = {
	rest: (random) => random.between(0.12, 0.25),
	hold: (random) => random.between(0.06, 0.11),
	dragWait: 0.15,
	dragSettle: 0.1,
	dragSlow: 1.4,
	key: (random) => random.between(0.07, 0.16) + (random() < 0.06 ? 0.3 : 0),
};
