// superdough 1.3.0's `duck()` logs "duck target orbit N does not exist" and ducks nothing when no note has played on
// that orbit yet: a song whose kick ducks a part that comes in later logs an error on every kick until then. The
// orbit is made by `getOrbit` on its first note anyway; the wrap makes it when the duck first asks for it, so the
// part pumps from its first note and the log stays quiet. Upstream is not patched: the controller's method is wrapped.

/** The part of superdough's audio controller that the wrap reads. */
export interface DuckController {
	nodes: Record<string, unknown>;
	getOrbit(orbit: number | string): unknown;
	duck(targets: unknown, ...rest: unknown[]): unknown;
	strdltnDuck?: boolean;
}

/** Wraps `duck` of the controller once, so each target orbit exists before it is ducked. */
export function wrapDuckTargets(controller: DuckController | undefined): void {
	if (!controller || controller.strdltnDuck) return;
	controller.strdltnDuck = true;
	const duck = controller.duck.bind(controller);
	controller.duck = (targets: unknown, ...rest: unknown[]) => {
		for (const target of [targets].flat()) {
			const orbit = typeof target === 'string' ? Number(target) : target;
			if (typeof orbit === 'number' && Number.isFinite(orbit) && controller.nodes[orbit] == null) controller.getOrbit(orbit);
		}
		return duck(targets, ...rest);
	};
}
