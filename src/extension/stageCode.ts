// "Code on stage" (`strdltn.stage.showCode`), the host's side: what the engine page's copy of the code shows (src/engine/
// stageCode.ts). The active song's text, its cursor and selection (from the Strudel editor's `caret`, or the native
// editor's selection), the editor's look, whether the page plays that song, and its error. Sent whole, at most every
// 50 ms: a song is a few KB, and the page diffs it against what it shows so that the marks of its notes move with the text.
import { type Disposable, settings, type Song, songs, texts } from '#host';
import { SHOW_CODE_SETTING, type StageCodeView } from '../shared/stageCode';
import { editorSettings } from './editorSettings';

const SEND_MS = 50;

export interface StageCodeDeps {
	/** The song in front: the one the Faders and the Rack follow. */
	front(): Song | undefined;
	/** The song the engine page plays. */
	playing(): Song | undefined;
	/** The error of the song's last evaluation. */
	error(document: Song): string | undefined;
	/** True while the songs sound in the engine page and a page is connected. */
	connected(): boolean;
	send(view: StageCodeView): void;
}

export class StageCodeHost implements Disposable {
	private readonly disposables: Disposable[] = [];
	/** The last selection of each song, as offsets of its `\n` text. */
	private readonly selections = new WeakMap<Song, { anchor: number; head: number }>();
	private timer: ReturnType<typeof setTimeout> | undefined;
	private shownOff = false;

	constructor(private readonly deps: StageCodeDeps) {
		this.disposables.push(
			settings.onChange((touches) => {
				if (touches(`strdltn.${SHOW_CODE_SETTING}`) || touches('strdltn.editor') || touches('editor.fontSize') || touches('editor.fontFamily')) this.follow();
			}),
			songs.onChange((event) => {
				if (event.song === this.document()) this.follow();
			}),
			texts.onSelect(({ song, selections: [main] }) => main && this.caret(song, main.head, main.anchor)),
		);
	}

	/** The cursor of the Strudel editor of `document` moved (its `caret`, offsets of the `\n` text). */
	caret(document: Song, head: number, anchor: number): void {
		this.selections.set(document, { anchor, head });
		if (document === this.document()) this.follow();
	}

	/** Something the copy shows changed: the song in front, what plays, an error, the page. */
	follow(): void {
		this.timer ??= setTimeout(() => {
			this.timer = undefined;
			this.send();
		}, SEND_MS);
	}

	/** The page (re)connected: it shows nothing until it is told. */
	resend(): void {
		this.shownOff = false;
		this.follow();
	}

	dispose(): void {
		clearTimeout(this.timer);
		this.disposables.forEach((d) => d.dispose());
	}

	private document(): Song | undefined {
		return this.deps.front() ?? this.deps.playing();
	}

	private send(): void {
		if (!this.deps.connected()) return;
		const show = settings.get<boolean>(`strdltn.${SHOW_CODE_SETTING}`, false);
		const document = this.document();
		const { theme, fontFamily, fontSize } = editorSettings();
		const look = { theme, fontFamily, fontSize };
		if (!show || !document) {
			// Once is enough: the page keeps nothing of the code while it is off.
			if (!this.shownOff) this.deps.send({ show: false, text: '', anchor: 0, head: 0, playing: false, ...look });
			this.shownOff = true;
			return;
		}
		this.shownOff = false;
		const selection = this.selections.get(document) ?? { anchor: 0, head: 0 };
		const error = this.deps.error(document);
		this.deps.send({ show, text: document.text, ...selection, playing: document === this.deps.playing(), ...look, ...(error ? { error } : {}) });
	}
}
