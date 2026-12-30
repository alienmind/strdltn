// The status bar item of the song in front, and `strdltn.showPanels`, the `when` of the panel views.
import { type Disposable, notices, settings, tabs, texts, views } from '#host';
import { isSong } from './workspace';
import type { Session } from './session';
import type { SongSessions } from './songSessions';

export class SongStatus {
	private readonly line = notices.status('strdltn.togglePlay');
	/** What it says, or undefined while it is hidden. */
	shown: { text: string; tooltip: string } | undefined;
	panelsShown = true;
	/** The context key `strdltn.playing` as last set: a song's state comes far more often than it changes. */
	private flagged = false;
	/** The sessions that played at the last state report, to see a song start. */
	private readonly playing = new Set<Session>();

	constructor(private readonly sessions: SongSessions) {}

	/** A song reported its state. True when it has just started. */
	stateChanged(session: Session): boolean {
		let started = false;
		if (session.started && !this.playing.has(session)) {
			this.playing.add(session);
			started = true;
		} else if (!session.started) this.playing.delete(session);
		this.update();
		this.updatePanels();
		return started;
	}

	/**
	 * The status bar item says what the song in front does: loading, stopped, playing,
	 * waiting for a click, or an error in the code. It is hidden in a tab that is not a
	 * Strudel file, unless a song still plays in the background. Then it names that song.
	 */
	update(): void {
		const native = texts.front;
		const front = this.sessions.front();
		const session = front ?? (native ? undefined : this.sessions.playingElsewhere());
		if (!session) {
			// A Strudel file in the native editor that has not played yet has no stage.
			if (!native) return this.show(undefined);
			return this.show({ text: '$(debug-stop) strdltn: stopped', tooltip: 'Click to play. A stage opens beside the code.' });
		}
		const name = session.document.name;
		const where = session === front ? '' : `${name} `;
		const { started, audio, needsClick } = session.state;
		let icon = started ? 'play' : 'debug-stop';
		let text = started ? 'playing' : 'stopped';
		if (!session.ready) [icon, text] = ['loading~spin', 'loading'];
		else if (needsClick) [icon, text] = ['mute', `click in the ${session.mode === 'stage' ? 'stage' : 'editor'} for sound`];
		else if (session.error) [icon, text] = ['error', started ? 'playing, error in the code' : 'error in the code'];
		const line = `$(${icon}) strdltn: ${where}${text}`;
		const tooltip = [
			`${name}: ${started ? 'playing' : 'stopped'}, audio ${audio}`,
			...(session.error ? [`Error: ${session.error}`] : []),
			...(needsClick ? ['A browser starts no sound without a click inside the page.'] : []),
			`Click to ${started ? 'stop' : 'play'}.`,
		].join('\n');
		this.show({ text: line, tooltip }, !!session.error, started);
	}

	private show(what: SongStatus['shown'], bad = false, playing = false): void {
		this.shown = what;
		if (playing !== this.flagged) views.flag('strdltn.playing', (this.flagged = playing));
		if (what) this.line.show({ text: what.text, hint: what.tooltip, bad });
		else this.line.hide();
	}

	/**
	 * `strdltn.showPanels`, the `when` of the Faders, Devices and Visuals views: shown while a
	 * `.strudel` file is in front (Strudel editor or native) or a song plays, hidden on other code, unless
	 * `strdltn.panels.autoHide` is off. The Strudel editor is a custom editor, so `texts.front` is
	 * undefined there: the tab in front says which file is in front.
	 */
	updatePanels(): void {
		const autoHide = settings.get<boolean>('strdltn.panels.autoHide', true);
		const strudelInFront = isSong(tabs.front?.place);
		const show = !autoHide || strudelInFront || this.playing.size > 0;
		this.panelsShown = show;
		views.flag('strdltn.showPanels', show);
	}

	/** The item, and both kept current as tabs, editors and the setting change. */
	register(): Disposable[] {
		this.update();
		this.updatePanels();
		return [
			this.line,
			texts.onFront(() => this.update()),
			tabs.onChange(() => this.updatePanels()),
			settings.onChange((touches) => {
				if (touches('strdltn.panels.autoHide')) this.updatePanels();
			}),
		];
	}
}
