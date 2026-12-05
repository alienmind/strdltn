// Each part's notes carry the part's label, and each part's pattern goes through the clip launcher: both done by
// wrapping upstream's `.p(label)` for an evaluation (the repl puts a fresh one in place just before `beforeEval`). The
// song's webview and the engine page wrap it the same way, so a clip launched in the page plays the part the webview
// draws. Anonymous `$:` are numbered in order, as the Mixer numbers its strips. Our key is one more value in the note,
// which superdough ignores. This is spike D1 of doc/DAW-PLAN.md, built.

/** The key of a note's value that holds its part's label. */
export const CHAIN_KEY = 'strdltnChain';

/** The members of upstream's pattern this file uses. The package ships no types. */
export interface TaggedPattern {
	withValue(f: (value: unknown) => unknown): TaggedPattern;
}

export interface PartHooks<P> {
	/** Every part as `.p` gets it, before upstream drops a muted one (`_$kick`): the Arrangement shows it, dimmed. */
	collect?(label: string, pattern: P): void;
	/** The part's pattern, with its notes labeled, as the song plays it: the clip launcher's wrap. */
	wrap(label: string, pattern: P): P;
}

/** The pattern with its notes carrying the part's label, as `CHAIN_KEY`. */
export function labelNotes<P extends TaggedPattern>(label: string, pattern: P): P {
	return pattern.withValue((value: unknown) => (value && typeof value === 'object' ? { ...(value as object), [CHAIN_KEY]: label } : value)) as P;
}

type PFunction<P> = ((this: P, id: unknown) => unknown) & { strdltnWrapped?: boolean };

/** Wraps `prototype.p` for the evaluation about to run; does nothing when it is wrapped already. */
export function tagParts<P extends TaggedPattern>(prototype: { p?: PFunction<P> }, hooks: PartHooks<P>): void {
	const original = prototype.p;
	if (typeof original !== 'function' || original.strdltnWrapped) return;
	let anonymous = 0;
	const wrapped: PFunction<P> = function (this: P, id: unknown) {
		const label = typeof id === 'string' ? (id === '$' ? `$#${anonymous++}` : id) : String(id);
		hooks.collect?.(label, this);
		return original.call(hooks.wrap(label, labelNotes(label, this)), id);
	};
	wrapped.strdltnWrapped = true;
	prototype.p = wrapped;
}
