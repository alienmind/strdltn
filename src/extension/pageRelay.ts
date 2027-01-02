// The engine page as the engine of the song it plays (src/shared/engineRelay.ts): what the host sends that song's
// webview and changes the playing song goes to the page too, and what the page answers for the views (a jump, its
// firmwares and their screens, the meters, the spectrum) comes back as if the webview had sent it. MIDI: the page is a client of the MIDI bridge of its own, so its `.midi()` notes leave on
// the clock that is heard and `midin()`, `midikeys()` and `.midiin()` reach the notes it plays.
import type { Song } from '#host';
import type { Log } from '#host';
import { type FromPage, pageMessageFor, readToPage, type ToPage } from '../shared/engineRelay';
import { metersMessage } from '../shared/engineWants';
import type { ToWebview } from '../shared/protocol';
import type { ToPlugins } from '../shared/plugins';
import { TakeJoin } from '../shared/takeParts';
import type { MidiBridge } from './midi';
import type { Session } from './session';

/** The page's name at the MIDI bridge: one page per window. */
const MIDI_ID = 'strdltn-engine-page';

export interface PageRelayDeps {
	relay(message: ToPage): Promise<unknown>;
	owner(): Session | undefined;
	midi(): MidiBridge | undefined;
	limiterOn(): boolean;
	/** The master plugins of the song (src/extension/plugins/host.ts). */
	plugins(session: Session): ToPlugins;
	/** The key on the stage that hides or shows the code (`strdltn.stage.showCode`). */
	showCode(on: boolean): void;
	output: Log;
}

export class PageRelay {
	private readonly take = new TakeJoin();

	constructor(private readonly deps: PageRelayDeps) {}

	/** A message the host sent a song's webview. */
	forward(session: Session, message: ToWebview): void {
		if (session !== this.deps.owner()) return;
		const down = pageMessageFor(message);
		if (!down) return;
		void this.deps.relay(down).then((answer) => {
			// The page chose the bar of a clip launch: the webview draws the launch from that bar too.
			if (down.type === 'launchClip' && typeof answer === 'number' && this.deps.owner() === session) session.post({ ...down, at: answer });
		});
	}

	/** The live value of a slider of `document`, while the page plays it. */
	slider(document: Song, id: string, value: number): void {
		if (this.deps.owner()?.document === document) void this.deps.relay({ type: 'slider', id, value });
	}

	/** The page started a song: it gets what is not in the song's code, and which of its streams a view reads. */
	started(): void {
		void this.deps.relay({ type: 'limiter', on: this.deps.limiterOn() });
		const owner = this.deps.owner();
		const plugins = owner && pageMessageFor(this.deps.plugins(owner));
		if (plugins) void this.deps.relay(plugins);
		const streams = owner?.streams;
		if (!streams) return;
		void this.deps.relay(metersMessage(streams.meters));
		void this.deps.relay({ type: 'spectrum', chains: streams.spectrum });
	}

	/** A message of the page for the views or for the MIDI bridge. */
	fromPage(message: FromPage): void {
		switch (message.type) {
			case 'clipLaunches':
				this.deps.owner()?.post({ type: 'clipsMoved', launches: message.launches });
				void this.deps.owner()?.receive(message);
				return;
			case 'jump':
			case 'devices':
			case 'frame':
			case 'scopes':
			case 'spectrum':
			case 'hits':
			case 'padLoad':
			case 'firmwareStore':
			case 'pluginMessages':
			case 'pluginState':
			case 'pluginStatus':
				void this.deps.owner()?.receive(message);
				return;
			case 'take':
				void this.deps.owner()?.receive(message);
				return;
			case 'takePart': {
				const file = this.take.add(message.part);
				if (file) void this.deps.owner()?.receive({ type: 'take', take: { do: 'taken', ...file } });
				return;
			}
			case 'showCode':
				this.deps.showCode(message.on);
				return;
			case 'log':
				this.deps.output.line(`engine page: ${message.level}: ${message.message}`);
				return;
			default:
				this.deps.midi()?.receive(MIDI_ID, (reply) => this.midiReply(reply), message);
		}
	}

	/** The page went away: its notes stop and the bridge forgets it. */
	gone(): void {
		this.take.drop();
		this.deps.midi()?.forget(MIDI_ID);
	}

	private midiReply(reply: ToWebview): void {
		const down = readToPage(reply);
		if (down) void this.deps.relay(down);
	}
}
