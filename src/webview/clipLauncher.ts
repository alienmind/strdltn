// One clip of the Session grid, launched as Live does: from the next boundary of the song's launch quantization
// (`// @quantize`, src/shared/quantize.ts; 1 Bar without it) one part loops a section or a clip, or
// stops, and the other parts go on. The song is not written. Each part's pattern, as `.p` gets it at an evaluation, is
// wrapped by `wrap`, which reads the part's segments (src/shared/clipLaunch.ts) when it is queried: a launch needs no
// evaluation of the song, and an evaluation keeps the launches. A stop of the song and a scene launch clear them.
//
// A clip of a part in clip form (src/shared/partClips.ts) that has a run in the song loops that run. One with no run is
// played from a pattern of its own: the song's declarations and the part with its selector set to `"<X@1024>"`
// (`soloClipCode`), evaluated here next to the song, never written into it.
import * as strudelCore from '@strudel/core';
import { transpiler } from '@strudel/transpiler';
import { songSections } from '../shared/arrangement';
import { type ClipLaunchView, type ClipMode, type ClipSegment, clipPieces, launchSegment } from '../shared/clipLaunch';
import { parseArrangement } from '../shared/controls';
import type { FromWebview, ToWebview } from '../shared/protocol';
import { nextBoundary, songQuantize } from '../shared/quantize';

/** The members of @strudel/core this file uses. The package ships no types. */
interface Pat {
	query(state: QueryState): unknown[];
	early(cycles: number): Pat;
}
interface QueryState {
	span: { begin: unknown; end: unknown };
	setSpan(span: unknown): QueryState;
}
export interface LaunchScheduler {
	started?: boolean;
	now(): number;
	lastEnd: unknown;
}
const core = strudelCore as unknown as {
	Pattern: new (query: (state: QueryState) => unknown[]) => Pat;
	TimeSpan: new (begin: unknown, end: unknown) => unknown;
	Fraction(n: number): unknown;
	evaluate(code: string, transpile: unknown): Promise<{ pattern?: Pat }>;
};

export interface ClipLauncherDeps {
	/** The repl's scheduler, or undefined before the editor is loaded. */
	scheduler(): LaunchScheduler | undefined;
	/** The song's code as the editor has it. */
	code(): string;
	post(message: FromWebview): void;
	/** A part's pattern with its notes carrying the part's label, as `.p` tags them for the levels. */
	tag(label: string, pattern: Pat): Pat;
	log(message: string): void;
	/** True while the song sounds in the engine page: a launch lands here on the boundary the page chose (`at`), not on one of its own. */
	follows?(): boolean;
}

export class ClipLauncher {
	/** Per part, by the label its notes carry: the segments of its launches. */
	private readonly states = new Map<string, ClipSegment[]>();
	private readonly views = new Map<string, ClipLaunchView>();
	/** The patterns of `alt` segments, by id. */
	private readonly alts = new Map<number, Pat>();
	private nextAlt = 1;

	constructor(private readonly deps: ClipLauncherDeps) {}

	/** Part `label`'s pattern, answering each query from its launch segments (the song itself while it has none). */
	wrap(label: string, inner: Pat): Pat {
		const { Pattern, TimeSpan, Fraction } = core;
		return new Pattern((state) => {
			const segments = this.states.get(label);
			if (!segments?.length) return inner.query(state);
			return clipPieces(segments, Number(state.span.begin), Number(state.span.end)).flatMap((piece) => {
				if (piece.offset === undefined) return [];
				const base = piece.alt === undefined ? inner : this.alts.get(piece.alt);
				if (!base) return [];
				// `early(offset)` plays at cycle c what the part plays at c + offset.
				const source = piece.offset ? base.early(piece.offset) : base;
				return source.query(state.setSpan(new TimeSpan(Fraction(piece.begin), Fraction(piece.end))));
			});
		});
	}

	/** A launch from the host: a section, a run of the song, a clip of its own, or (none of them) a stop. The bar it lands on. */
	async launch(message: Extract<ToWebview, { type: 'launchClip' }>): Promise<number | undefined> {
		const { chain, section, span, solo, clip } = message;
		if (message.refresh) return this.renew(chain, clip, solo);
		if (this.deps.follows?.() && message.at === undefined) return undefined;
		let mode: ClipMode = { kind: 'stop' };
		if (solo !== undefined) {
			const pattern = await this.evaluate(chain, solo);
			if (!pattern) return undefined;
			const id = this.nextAlt++;
			this.alts.set(id, pattern);
			mode = { kind: 'alt', id };
		} else if (span) mode = { kind: 'loop', start: span.start, length: span.length };
		else if (section !== undefined) {
			const target = songSections(parseArrangement(this.deps.code()).sections)[section];
			if (target) mode = { kind: 'loop', start: target.start, length: target.cycles };
		}
		const scheduler = this.deps.scheduler();
		if (!scheduler?.started) return undefined;
		const now = Number(scheduler.now());
		const at = message.at ?? nextBoundary(now, Number(scheduler.lastEnd), songQuantize(this.deps.code()));
		this.states.set(chain, launchSegment(this.states.get(chain) ?? [], at, mode, now));
		const shown = mode.kind === 'stop' ? {} : clip !== undefined ? { clip } : section !== undefined ? { section } : {};
		this.views.set(chain, { chain, at, ...shown });
		this.prune();
		this.deps.post({ type: 'clipLaunches', launches: [...this.views.values()] });
		return at;
	}

	/** The clip that plays from code of its own was edited: its new pattern goes on where the old one is. Every engine does it for itself. */
	private async renew(chain: string, clip: string | undefined, solo: string | undefined): Promise<undefined> {
		const plays = () => {
			const mode = this.views.get(chain)?.clip === clip ? this.states.get(chain)?.at(-1)?.mode : undefined;
			return mode?.kind === 'alt' ? mode.id : undefined;
		};
		const id = plays();
		if (id === undefined || solo === undefined) return undefined;
		const pattern = await this.evaluate(chain, solo);
		// Another launch can have come meanwhile.
		if (pattern && plays() === id) this.alts.set(id, pattern);
		return undefined;
	}

	/** The cycles the launches land on, those that landed too. */
	landings(): number[] {
		return [...this.views.values()].map((view) => view.at);
	}

	/** The song's time line moved by `cycles`: what was launched goes on as it was, on the new one. */
	shift(cycles: number): void {
		if (!cycles || !this.states.size) return;
		for (const [chain, segments] of this.states) this.states.set(chain, segments.map((s) => ({ ...s, from: s.from + cycles })));
		for (const [chain, view] of this.views) this.views.set(chain, { ...view, at: view.at + cycles });
		this.deps.post({ type: 'clipLaunches', launches: [...this.views.values()] });
	}

	/** Where the engine page has the launches now, for a silent webview: its own move to there. */
	follow(launches: readonly ClipLaunchView[]): void {
		for (const { chain, at } of launches) {
			const view = this.views.get(chain);
			if (!view || view.at === at) continue;
			this.states.set(chain, (this.states.get(chain) ?? []).map((s) => ({ ...s, from: s.from + at - view.at })));
			this.views.set(chain, { ...view, at });
		}
	}

	clear(): void {
		if (!this.states.size) return;
		this.states.clear();
		this.views.clear();
		this.alts.clear();
		this.deps.post({ type: 'clipLaunches', launches: [] });
	}

	private async evaluate(chain: string, code: string): Promise<Pat | undefined> {
		try {
			const { pattern } = await core.evaluate(code, transpiler);
			if (pattern && typeof pattern.query === 'function') return this.deps.tag(chain, pattern);
			this.deps.log(`clip launch: the clip of ${chain} gives no pattern`);
		} catch (error) {
			this.deps.log(`clip launch: the clip of ${chain} does not evaluate: ${String((error as Error)?.message ?? error)}`);
		}
		return undefined;
	}

	/** The patterns no segment plays any more. */
	private prune(): void {
		const used = new Set<number>();
		for (const segments of this.states.values()) for (const s of segments) if (s.mode.kind === 'alt') used.add(s.mode.id);
		for (const id of [...this.alts.keys()]) if (!used.has(id)) this.alts.delete(id);
	}
}
