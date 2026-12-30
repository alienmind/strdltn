// The host's side of the strip on top of a song (src/strip/strip.ts). There is one state of the controls, of the song the
// Faders show; the strip of any other open song says only whether that song plays. A button acts on the song it is over.
import { actions, views } from '#host';
import { type ControlsState, isMachineControl } from '../shared/controls';
import type { FromStrip } from '../shared/strip';
import { viewMessageProblem } from '../shared/viewMessages';
import type { Parts } from './parts';
import type { Session } from './session';

const PAGE_MODES: readonly unknown[] = ['strudel', 'arrangement', 'session'];
const OPENS = { sections: 'strdltn.view.sections', settings: 'strdltn.openSettings', clip: 'strdltn.clip.open', browser: 'strdltn.focusSearch' };
const PANELS: Record<string, string> = { faders: 'strdltn.mixer', devices: 'strdltn.devices' };

export class StripHost {
	private state: ControlsState | undefined;
	/** The song that has the full state. */
	private front: string | undefined;

	constructor(private readonly p: Parts) {}

	/** The state of the song in front changed, or another song came to the front. */
	show(state: ControlsState): void {
		this.state = state;
		// The first state comes while the Faders are being made.
		const front = (this.p.mixer as Parts['mixer'] | undefined)?.front()?.key;
		const moved = front !== this.front;
		this.front = front;
		for (const session of this.p.sessions.all) if (moved || session.document.key === front) this.send(session);
	}

	/** The engine of a song started, stopped or has an error: the song in front hears of it from the Faders. */
	changed(session: Session): void {
		if (session.document.key !== this.front) this.send(session);
	}

	send(session: Session): void {
		if (session.mode !== 'editor' || !session.ready) return;
		const { document, started, recording, rendering } = session;
		const own = document.key === this.front && this.state;
		session.post({ type: 'controls', state: own || { song: document.name, known: false, playing: started, recording, rendering } });
	}

	take(session: Session, ask: FromStrip): void {
		switch (ask.type) {
			case 'view':
				if (PAGE_MODES.includes(ask.mode)) session.showMode(ask.mode);
				return;
			case 'foldParts':
				return void session.foldParts(!!ask.fold);
			case 'open':
				return this.open(ask.what);
			default:
				return this.control(session, ask);
		}
	}

	private open(what: Extract<FromStrip, { type: 'open' }>['what']): void {
		const panel = PANELS[what];
		if (panel) void views.reveal(panel);
		else void actions.run(OPENS[what as keyof typeof OPENS] ?? OPENS.settings);
	}

	private control(session: Session, ask: Exclude<FromStrip, { type: 'view' | 'foldParts' | 'open' }>): void {
		const { machine, mixer, output } = this.p;
		if (isMachineControl(ask)) {
			const problem = viewMessageProblem('controls', ask);
			return problem ? output.line(`strip: message dropped: ${problem}`) : machine.control(ask);
		}
		// A press in a tab beside the one in front comes before VS Code says that the tab changed.
		if (mixer.front() !== session.document) mixer.use(session.document);
		mixer.control(ask);
	}
}
