// The central viewport of the Strudel editor's page: the code, the Arrangement or the Session.
// The Arrangement and the Session are one `ArrangementPanel` (src/arrangement/panel.ts), fed by the host through this
// page's channel. A clip opens in a window over all of them (clipWindow.ts).
import type { EditorView } from '@codemirror/view';
import { ArrangementPanel } from '../arrangement/panel';
import type { ArrangementMode, FromArrangement, ToArrangement } from '../shared/arrangement';
import type { SongKey } from '../shared/songKeys';
import type { ToClipPopup } from '../shared/clipView';
import type { FromWebview } from '../shared/protocol';
import { nextSongView, type PageMode } from '../shared/viewHistory';
import { PlayedCode } from '../shared/playedCode';
import type { FromStrip } from '../shared/strip';
import { Strip } from '../strip/strip';
import { el } from '../ui/dom';
import { isTouch } from '../ui/touch';
import { ClipWindow } from './clipWindow';
import { type Places, SongPanes } from './songPanes';

export interface ViewportOptions {
	/** The element of the code, hidden while the Arrangement or the Session shows. */
	code: HTMLElement;
	/** Where the Arrangement and the popup go: the code's parent. */
	host: HTMLElement;
	post(message: FromWebview): void;
	/** Shows the user what went wrong. */
	say(problem: string): void;
	/** Plays a sound once. */
	preview(sound: string): void;
	editor(): EditorView | undefined;
	/** The saved view state of the panel (zoom, follow, folds). */
	state: { get(): unknown; set(value: unknown): void };
	/** The code was covered or shown again: nothing needs to draw under the Arrangement or the Session. */
	onMode?(mode: PageMode): void;
}

/** The views as the place line calls them. */
const VIEW_NAMES: Record<PageMode, string> = { strudel: 'Code', arrangement: 'Arrange', session: 'Clips' };

export class Viewport {
	mode: PageMode = 'strudel';
	/** The row of controls on top of the song. */
	readonly strip: Strip;
	private stripPlaced = false;
	private panel?: ArrangementPanel;
	private readonly box = el('div', 'viewport-song');
	private readonly clip: ClipWindow;
	private panes: SongPanes | undefined;
	private played = new PlayedCode();
	private compare: ReturnType<typeof setTimeout> | undefined;

	constructor(private readonly options: ViewportOptions) {
		this.strip = new Strip((ask) => {
			// The view the clip lies over: its button goes back to it.
			if (ask.type === 'view' && ask.mode === this.mode) this.clip.close();
			options.post({ type: 'strip', ask });
		});
		this.strip.setMode(this.mode);
		this.box.hidden = true;
		options.host.appendChild(this.box);
		this.clip = new ClipWindow({
			host: options.host,
			state: () => options.editor()?.state,
			toHost: options.post,
			toArrangement: (message) => options.post({ type: 'arrangement', message }),
			onSongKey: (key) => this.fromPanel({ type: 'songKey', key }, this.mode === 'session' ? 'session' : 'arrangement'),
			go: (offset) => this.goTo(offset),
			preview: options.preview,
			say: options.say,
			playing: () => this.strip.playing,
			view: () => VIEW_NAMES[this.mode],
			left: () => this.mode !== 'strudel' && this.panel?.focus(),
		});
	}

	show(mode: PageMode): void {
		// The clip covers the whole view: another one would come unseen behind it.
		if (mode !== this.mode) this.clip.close();
		this.mode = mode;
		const song = mode !== 'strudel';
		this.options.code.hidden = song;
		this.box.hidden = !song;
		this.options.onMode?.(mode);
		if (!song) {
			this.strip.setMode(mode);
			// On a touch screen the focus opens the keyboard over the code: there the first tap does.
			if (!isTouch()) this.options.editor()?.focus();
			return;
		}
		if (!this.panel) {
			this.panel = new ArrangementPanel({ root: this.box, post: (message) => this.fromPanel(message, this.mode === 'session' ? 'session' : 'arrangement'), state: this.options.state, mode, tools: this.strip.tools, back: this.strip.back });
			this.fromPanel({ type: 'ready' }, mode);
		} else this.panel.setMode(mode);
		this.strip.setMode(mode);
		this.panel.focus();
	}

	/** A message of the host for the Arrangement. */
	handle(message: ToArrangement): void {
		this.panel?.handle(message);
		this.panes?.handle(message);
	}

	/** The editor of a song: the strip is on top of the code, unless the web page has given it another place. */
	showStrip(): void {
		if (!this.stripPlaced) this.strip.moveTo(this.options.host, false);
		this.stripPlaced = true;
	}

	/** The places the web page gives: for the strip, and for the Arrangement and the Session beside the code. */
	place({ strip, panes }: Places): void {
		if (strip) {
			this.stripPlaced = true;
			this.strip.moveTo(strip.root, strip.phone);
		}
		if (!panes) return;
		this.panes ??= new SongPanes({ post: (message, mode) => this.fromPanel(message, mode), state: this.options.state, onShown: (shown) => this.options.post({ type: 'songPanes', shown }) });
		this.panes.set(panes);
	}

	/** The page has another song. */
	songChanged(): void {
		// Its clip is of the song before: its places in the code are not those of this one.
		this.clip.close();
		this.played = new PlayedCode();
		this.strip.setChanged(false);
		this.panes?.sync();
	}

	/** A message of the host for the clip window. */
	clipEditor(message: ToClipPopup): void {
		this.clip.handle(message);
	}

	/** The text of the song changed. */
	changed(): void {
		this.clip.changed();
		clearTimeout(this.compare);
		this.compare = setTimeout(() => this.markChanged(), 200);
	}

	/** The engine reads `code`; `evaluated` follows when it plays. */
	evaluating(code: string): void {
		this.played.reads(code);
	}

	evaluated(): void {
		this.played.good();
		this.markChanged();
	}

	private markChanged(): void {
		this.strip.setChanged(this.played.differs(this.options.editor()?.state.doc.toString() ?? ''));
	}

	/** The code at `offset`, shown in place of the Arrangement or the Session when one of them shows. */
	goTo(offset: number): void {
		const editor = this.options.editor();
		if (!editor) return;
		const away = this.mode !== 'strudel';
		if (away) this.show('strudel');
		editor.dispatch({ selection: { anchor: Math.min(offset, editor.state.doc.length) }, scrollIntoView: true });
		editor.focus();
		// The host keeps which view the page shows.
		if (away) this.options.post({ type: 'viewJump', offset });
	}

	private fromPanel(message: FromArrangement, mode: ArrangementMode): void {
		if (message.type === 'openClip') {
			// The window opens over the code: the web page brings that into sight.
			this.options.host.dispatchEvent(new CustomEvent('strdltn-clip', { bubbles: true }));
			return this.clip.open(message.chain, { clip: message.clip, bar: message.bar, generated: message.generated, scenes: mode === 'session' });
		}
		if (message.type === 'songKey') {
			const ask = this.keyed(message.key, mode);
			if (ask) this.options.post({ type: 'strip', ask });
			return;
		}
		this.options.post({ type: 'arrangement', message });
	}

	/** What the panel does not answer itself (src/arrangement/panel.ts). */
	private keyed(key: SongKey, mode: ArrangementMode): FromStrip | undefined {
		switch (key.do) {
			case 'clip':
				return { type: 'open', what: 'clip' };
			case 'open':
				return { type: 'open', what: key.view };
			case 'view':
				return { type: 'view', mode: nextSongView(mode) };
			case 'quantize':
				return { type: 'quantize', value: key.value };
			case 'play':
				return { type: 'transport', action: this.strip.playing ? 'stop' : 'play' };
			default:
				return undefined;
		}
	}
}
