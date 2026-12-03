// The experiment of one engine per song that outlives the Strudel editor tab (`strdltn.experimental.sharedEngine`,
// off by default; doc/NEW_FEATURES.md section 11). With it on, the stage in strdltn::Visuals plays every song, also a
// song shown in the Strudel editor, whose page becomes a mirror: it draws and highlights in the engine's time and
// plays nothing. A switch between the Strudel editor and VS Code's text editor then only swaps the mirror, and the
// sound goes on. The engine page is the only one that needs the click that starts audio.
import * as vscode from 'vscode';
import { lf } from '../shared/sync';
import type { EngineClock } from '../shared/engineEvents';
import type { Parts } from './parts';
import type { Session } from './session';

export const sharedEngineOn = (): boolean => vscode.workspace.getConfiguration('strdltn.experimental').get<boolean>('sharedEngine', false);

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class SharedEngine {
	/** The last clock of each song's engine, for a mirror that opens while the song plays. */
	private readonly clocks = new Map<string, EngineClock>();
	/** Whether each song's engine played at its last report, to tell its mirrors only of a change. */
	private readonly playing = new Map<string, boolean>();

	constructor(private readonly p: Parts) {}

	/** The engine of a song: its stage, opened in strdltn::Visuals when it has none. */
	async engineFor(document: vscode.TextDocument): Promise<Session> {
		return this.p.sessions.find(document.uri, 'stage') ?? this.p.transport.openStageFor(document);
	}

	/** Play from a mirror: the engine plays the text the mirror shows. */
	async play(mirror: Session): Promise<void> {
		const engine = await this.engineFor(mirror.document);
		if (mirror.panel.active === false) mirror.panel.reveal(mirror.panel.viewColumn, false);
		// An edit typed just before the key is on its way into the document: the engine gets it from there.
		for (let i = 0; i < 50 && lf(mirror.document.getText()) !== mirror.text; i++) await pause(20);
		// The mirror starts drawing when the engine reports that it plays (stateChanged). Started here, its state would
		// bring the Faders to the front while the stage's page is still loading, and a view hidden before its page loads
		// does not load it. A song that already plays is evaluated again in both.
		const playing = engine.started;
		engine.play();
		if (playing) mirror.play();
	}

	stop(document: vscode.TextDocument): void {
		for (const session of this.p.sessions.all) if (session.document === document && session.role === 'engine') session.stop();
	}

	asked(session: Session, action: 'play' | 'stop'): void {
		if (action === 'play') void this.play(session);
		else this.stop(session.document);
	}

	/** The clock of an engine goes on to the mirrors of its song. */
	clock(document: vscode.TextDocument, clock: EngineClock): void {
		this.clocks.set(document.uri.toString(), clock);
		for (const mirror of this.mirrorsOf(document)) mirror.post({ type: 'engineClock', clock });
	}

	/** An engine started or stopped: its mirrors start or stop drawing. */
	stateChanged(session: Session): void {
		if (session.role !== 'engine') return;
		const key = session.document.uri.toString();
		// A page that loads reports itself stopped: that is no change for a mirror that is about to draw.
		if ((this.playing.get(key) ?? false) === session.started) return;
		this.playing.set(key, session.started);
		for (const mirror of this.mirrorsOf(session.document)) mirror.post({ type: 'engineTransport', started: session.started });
	}

	/** An engine page went away (its stage was closed or taken by another song): its mirrors stop drawing. */
	forget(session: Session): void {
		if (session.role === 'mirror') this.drawing(session.document);
		if (session.role !== 'engine' || session.mode !== 'stage') return;
		const key = session.document.uri.toString();
		if (!this.playing.get(key)) return;
		this.playing.set(key, false);
		for (const mirror of this.mirrorsOf(session.document)) mirror.post({ type: 'engineTransport', started: false });
	}

	/** A mirror opened while its song plays: it starts drawing at the engine's time. */
	ready(session: Session): void {
		this.drawing(session.document);
		if (session.role !== 'mirror' || !this.playing.get(session.document.uri.toString())) return;
		const clock = this.clocks.get(session.document.uri.toString());
		if (clock) session.post({ type: 'engineClock', clock });
		session.post({ type: 'engineTransport', started: true });
	}

	/** The engine of a song draws only while no mirror draws the song: the song is drawn once, in the page that shows it. */
	private drawing(document: vscode.TextDocument): void {
		const engine = this.p.sessions.find(document.uri, 'stage');
		if (engine?.ready && engine.role === 'engine') engine.post({ type: 'engineDraws', on: this.mirrorsOf(document).length === 0 });
	}

	private mirrorsOf(document: vscode.TextDocument): Session[] {
		return [...this.p.sessions.all].filter((s) => s.document === document && s.role === 'mirror' && s.ready);
	}
}
