// Record and Render while the songs sound in the engine page (src/engine/pageTakes.ts). The session asks its webview as
// always; the silent webview only plays the song, and this class turns the request into the page's command: Record
// once the page plays that song, Render in place of the play the webview's evaluation would send. Every take gets a
// number that maps it to its song, so a recording that ends because another song took the page over still lands
// next to the song it was made of.
import type * as vscode from 'vscode';
import type { EngineCommandBody } from '../shared/engineControl';
import type { EvalTiming } from '../shared/quantize';
import type { ToWebview } from '../shared/protocol';
import type { TakeResult } from '../shared/takeAssembly';
import type { Session } from './session';

/** What the page gets for a song that starts. */
export type PlayCommand = Extract<EngineCommandBody, { type: 'play' | 'render' }>;

export interface PageTakesDeps {
	/** Sends a command to the page after those already on their way. */
	send(command: EngineCommandBody): void;
	owner(): Session | undefined;
	output: vscode.OutputChannel;
}

export class PageTakes {
	/** Take numbers start at the clock, so a page still sending a take of the window before a reload cannot be taken for a new one. */
	private next = Date.now();
	/** The takes the page makes or made, by number, until their file or error came back. */
	private readonly songs = new Map<number, { session: Session; kind: 'record' | 'render' }>();
	/** A render asked for: it starts with the evaluation the webview sends next. */
	private renderAsked: { session: Session; cycles: number } | undefined;
	/** A recording asked for before the page played the song: it starts once it does. */
	private recordAsked: Session | undefined;

	private readonly deps: PageTakesDeps;

	// No parameter property: Node runs this file as it is for its unit test, and strips only erasable TypeScript.
	constructor(deps: PageTakesDeps) {
		this.deps = deps;
	}

	/** A message to a song's webview: Record and Render are the page's to make. True when it was one of them. */
	forward(session: Session, message: ToWebview): boolean {
		if (message.type === 'render') {
			this.renderAsked = { session, cycles: message.cycles };
			return true;
		}
		if (message.type !== 'record') return false;
		if (!message.on) {
			if (this.recordAsked === session) this.recordAsked = undefined;
			const take = this.open(session, 'record');
			if (take !== undefined) this.deps.send({ type: 'record', take, on: false });
		} else if (this.deps.owner() === session && session.state.started) this.startRecord(session);
		else this.recordAsked = session;
		return true;
	}

	/** What the page gets for an evaluation of `session` that plays: the render that waits for it, else the play. */
	play(session: Session, code: string, at?: EvalTiming): PlayCommand {
		const asked = this.renderAsked;
		if (asked?.session !== session) return { type: 'play', code, ...(at === 'now' ? { at } : {}) };
		this.renderAsked = undefined;
		const take = this.number(session, 'render');
		return { type: 'render', take, code, cycles: asked.cycles };
	}

	/** The page plays `session` now: a recording that waited starts. */
	played(session: Session): void {
		if (this.recordAsked !== session) return;
		this.recordAsked = undefined;
		this.startRecord(session);
	}

	/** An evaluation of `session` failed: a take that waited for its play does not start, and the song hears why. */
	evaluationFailed(session: Session): void {
		const why = 'the song did not evaluate: see the error in the editor';
		if (this.renderAsked?.session === session) {
			this.renderAsked = undefined;
			void session.receive({ type: 'audioError', kind: 'render', message: why });
		}
		if (this.recordAsked === session) {
			this.recordAsked = undefined;
			void session.receive({ type: 'audioError', kind: 'record', message: why });
		}
	}

	/** A take came back: its file, or why there is none, for the song it was made of. */
	ended(take: number, result: TakeResult): void {
		const song = this.songs.get(take);
		this.songs.delete(take);
		if (!song) return void this.deps.output.appendLine(`engine page: take ${take} came back for no song`);
		const { session } = song;
		// The silent webview played the render along: it stops with the page, which stopped at the song's end.
		if (result.kind === 'render' && session.state.started) session.stop();
		if (result.ok) void session.receive({ type: 'audio', kind: result.kind, wav: result.wav, seconds: result.seconds, peak: result.peak });
		else void session.receive({ type: 'audioError', kind: result.kind, message: result.error });
	}

	/** The page went away: no take of it comes back, and the songs hear so. */
	lost(): void {
		for (const [take, song] of [...this.songs]) this.ended(take, { ok: false, kind: song.kind, error: 'the engine page closed' });
		this.renderAsked = undefined;
		this.recordAsked = undefined;
	}

	private startRecord(session: Session): void {
		this.deps.send({ type: 'record', take: this.number(session, 'record'), on: true });
	}

	private number(session: Session, kind: 'record' | 'render'): number {
		const take = this.next++;
		this.songs.set(take, { session, kind });
		return take;
	}

	/** The take of `kind` of `session` still open, if any. */
	private open(session: Session, kind: 'record' | 'render'): number | undefined {
		return [...this.songs].find(([, song]) => song.session === session && song.kind === kind)?.[0];
	}
}
