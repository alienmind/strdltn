// The engines of the open songs, one per Strudel editor tab or stage, and the questions every part asks about them:
// which one is in front, which one plays, which one has a song.
import { actions, type Place, type Song, tabs, texts } from '#host';
import { type EngineSeat, rivalsOf, stagesWithoutTab, stopTargets } from '../shared/oneEngine';
import { evalTiming } from '../shared/quantize';
import type { Session } from './session';

export class SongSessions {
	readonly all = new Set<Session>();
	/** A song tab shows the Arrangement or the Session: the engines sample their parts after each evaluation. */
	activityWanted = false;

	wantActivity(on: boolean): void {
		this.activityWanted = on;
		for (const session of this.all) session.wantActivity(on);
	}

	find(uri: Place, mode: Session['mode']): Session | undefined {
		return [...this.all].find((s) => s.mode === mode && s.document.key === uri.key);
	}

	/** The Strudel editor tab that is active. */
	activeEditor(): Session | undefined {
		return [...this.all].find((s) => s.mode === 'editor' && s.panel.active);
	}

	/** The session the user was in last. Focus is in a side bar view when this is asked. */
	last(mode?: Session['mode']): Session | undefined {
		return [...this.all].filter((s) => !mode || s.mode === mode).sort((a, b) => b.lastActiveAt - a.lastActiveAt)[0];
	}

	/**
	 * The session of the tab in front: the Strudel editor or the stage that is active, or
	 * the stage of the native editor that is active. Undefined in any other tab.
	 */
	front(): Session | undefined {
		const native = texts.front;
		return [...this.all].find((s) => s.panel.active) ?? (native && this.find(native.song.place, 'stage'));
	}

	/** The Strudel editor in front, not a stage. */
	frontEditor(): Session | undefined {
		return [...this.all].find((s) => s.panel.active && s.mode === 'editor');
	}

	/** A song that still plays in a tab that is not in front. The one the user was in last. */
	playingElsewhere(): Session | undefined {
		return [...this.all].filter((s) => s.started).sort((a, b) => b.lastActiveAt - a.lastActiveAt)[0];
	}

	/** The engines that play the song of `session` too, which stop because it plays now: one song, one engine. */
	rivals(session: Session): Session[] {
		return rivalsOf(this.seats(), session);
	}

	/** The engines Stop reaches: every one that plays the song in front, or else the song heard where the user was last. */
	stopTargets(): Session[] {
		const native = texts.front;
		const front = this.front()?.document ?? native?.song;
		return stopTargets(this.seats(), front?.key);
	}

	/** The stages whose song has no tab left: VS Code's text editor they play for was closed. */
	stagesWithoutTab(): Session[] {
		const shown = new Set(tabs.all.flatMap(({ place }) => place?.key ?? []));
		const stages = [...this.all].filter((s) => s.mode === 'stage').map((s) => ({ id: s, song: s.document.key }));
		return stagesWithoutTab(stages, shown);
	}

	private seats(): EngineSeat<Session>[] {
		return [...this.all].map((s) => ({ id: s, song: s.document.key, started: s.started, lastActiveAt: s.lastActiveAt }));
	}

	only(): Session | undefined {
		return this.all.size === 1 ? [...this.all][0] : undefined;
	}

	/** The engine of a song whose page is loaded. */
	ready(document: Song): Session | undefined {
		return [...this.all].find((s) => s.document === document && s.ready);
	}

	/** The engine of a song that is loaded and plays: a launch needs the clock running. */
	readyAndPlaying(document: Song): Session | undefined {
		return [...this.all].find((s) => s.document === document && s.ready && s.started);
	}

	isPlaying(document: Song): boolean {
		return [...this.all].some((s) => s.document === document && s.started);
	}

	/**
	 * Evaluates the song again where it plays, so a mute, a solo or a new knob is heard at once: an edit a view wrote,
	 * which does not wait for the song's launch quantization, as Live's mute does not (`evalTiming`).
	 */
	evaluateIfPlaying(document: Song): void {
		for (const session of this.all) if (session.document === document && session.ready && session.started) session.play(evalTiming('view'));
	}

	/** Plays a song in its engine, or opens it and plays it there, as Play in its title would. */
	play(document: Song): void {
		const session = this.ready(document);
		if (session) return session.play();
		void tabs.show(document.place).then(() => actions.run('strdltn.play'));
	}
}
