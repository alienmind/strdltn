// `.vp(id, value)` in a song's scope, registered on import. The firmware runtime (./index.ts) reads it; the engine
// page (src/engine/), which runs no firmware yet, registers it too so that a song that uses it still evaluates.
import { register } from '@strudel/core';

interface ValuePattern {
	withValue(map: (value: unknown) => unknown): unknown;
}

/**
 * `.vp(id, value)`: a firmware parameter at each hap, so code (and a slider in it) moves a knob of the firmware. `id`
 * is the parameter's index, id or name. Patterned like any control: `.vp("a_cutoff", "<20 90>")`. Only a `vibefm1`
 * part reads it; on another sound it does nothing.
 */
register('vp', (id: unknown, value: unknown, pat: ValuePattern) =>
	pat.withValue((v) => {
		const base = v !== null && typeof v === 'object' ? (v as Record<string, unknown>) : { value: v };
		const vp = base.vp && typeof base.vp === 'object' ? base.vp : {};
		return { ...base, vp: { ...vp, [String(id)]: value } };
	}),
);
