// The window of one clip, in the place of the view it was opened from: the way back to that view, its name and its length, and the clip as notes, as steps, as
// the shape of its sample, or as code. A double click on a clip, its menu, the Rack's Expand and the gutter of the code all
// open this one. The notes and the steps are the clip editor (src/clip/editor.ts), which the host opens and feeds
// (src/extension/clipSlot.ts); the rest is read from the text here (src/shared/clipFacts.ts), again after every edit.
import type { EditorState } from '@codemirror/state';
import { type ClipEditor, mountClipEditor } from '../clip/editor';
import type { FromArrangement } from '../shared/arrangement';
import { type ClipAsked, type ClipFacts, clipFacts, type ClipLook, laneOfChain } from '../shared/clipFacts';
import type { FromClipPopup, ToClipPopup } from '../shared/clipView';
import { type SongKey, songKeyOf } from '../shared/songKeys';
import type { SampleFile } from '../shared/sampleClip';
import { takeAudioDrop } from '../ui/audioFiles';
import { el } from '../ui/dom';
import { layerNamed, layerOpened } from '../ui/layer';
import { backButton, placeSteps } from '../ui/placeLine';
import { isTouch } from '../ui/touch';
import { type ClipCode, showClipCode } from './clipCode';
import { showClipSample } from './clipSample';
import './clipWindow.css';

export interface ClipWindowOptions {
	host: HTMLElement;
	/** The editor's state now: its text and extensions. */
	state(): EditorState | undefined;
	toHost(message: FromClipPopup): void;
	toArrangement(message: FromArrangement): void;
	/** A key of the whole song, pressed in the window. */
	onSongKey(key: SongKey): void;
	/** A click in the code: that place in the song. */
	go(offset: number): void;
	/** Plays a sound once. */
	preview(sound: string): void;
	say(problem: string): void;
	/** The song plays. */
	playing(): boolean;
	/** The name of the view it lies over. */
	view(): string;
	/** The window closed with the keys in it: they go back to the view behind it. */
	left(): void;
}

const LOOKS: Record<ClipLook, string> = { notes: 'Notes', steps: 'Steps', pads: 'Pads', keys: 'Piano', sample: 'Sample', code: 'Code' };

/** Shown by the clip editor, which the host feeds. */
const isEdited = (look: ClipLook): boolean => look === 'notes' || look === 'steps' || isPlayed(look);

/** The instrument of the part, to play. */
const isPlayed = (look: ClipLook): boolean => look === 'pads' || look === 'keys';
const instrumentOf = (editor: 'notes' | 'steps'): ClipLook => (editor === 'steps' ? 'pads' : 'keys');

const TITLES: Partial<Record<ClipLook, string>> = { pads: 'Play the drums of the part with your fingers', keys: 'Play the part on a keyboard' };

/** The host answers within this long that the editor of a clip is open. */
const ANSWER_MS = 3000;

export class ClipWindow {
	private readonly root = el('div', 'clip-window');
	private readonly box = this.root.appendChild(el('div', 'clip-window-box'));
	private readonly head = this.box.appendChild(el('div', 'clip-window-head'));
	private readonly editorPlace = this.box.appendChild(el('div', 'clip-window-body editor'));
	private readonly otherPlace = this.box.appendChild(el('div', 'clip-window-body'));
	private asked: ClipAsked = {};
	private facts: ClipFacts | undefined;
	private look: ClipLook = 'code';
	private editor: ClipEditor | undefined;
	private other: ClipCode | undefined;
	private timer: ReturnType<typeof setTimeout> | undefined;
	/** A clip that was closed before the host had opened its editor. */
	private left: { chain: number; at: number } | undefined;
	/** Says to the page that the window went. */
	private gone: (() => void) | undefined;
	private readonly onKey = (event: KeyboardEvent) => {
		const typing = event.target instanceof Element && event.target.closest('input, select, textarea, [contenteditable]');
		const key = typing || event.key === 'Tab' ? undefined : songKeyOf(event);
		if (event.key !== 'Escape' && key?.do !== 'play') return;
		event.stopPropagation();
		event.preventDefault();
		// Space plays the song over the clip too; Escape leaves the picked notes first.
		if (key) this.options.onSongKey(key);
		else if (!this.editor?.unpick()) this.close();
	};

	constructor(private readonly options: ClipWindowOptions) {
		this.root.hidden = true;
		options.host.appendChild(this.root);
		// The Back button of a mouse, which nothing else answers in a page of VS Code.
		this.root.addEventListener('mouseup', (event) => {
			if (event.button !== 3) return;
			event.preventDefault();
			this.close();
		});
		takeAudioDrop(this.root, (samples) => this.takeSample(samples), options.say);
	}

	/** A clip of the Arrangement or the Session. */
	open(lane: number, asked: ClipAsked): void {
		this.close();
		this.asked = asked;
		this.facts = this.read(lane);
		if (!this.facts) return;
		// A finger that opens a clip of a song that stands still wants to play it; while it plays, to see it.
		const { look, editor } = this.facts;
		this.show(isTouch() && look === editor && !this.options.playing() ? instrumentOf(editor) : look);
	}

	/** The host opened the clip editor, or sends it something. */
	handle(message: ToClipPopup): void {
		if (message.type === 'clipEditorOpen') this.opened(message.chain, message.clip);
		else if (message.type === 'clipEditorClose') this.closed();
		else {
			this.editor?.set(message.message);
			if (message.message.type === 'model') this.follow(message.message.model.clip);
		}
	}

	/** The text of the song changed. */
	changed(): void {
		if (this.root.hidden) return;
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.reread(), 60);
	}

	close(): void {
		const { activeElement } = document;
		const held = !this.root.hidden && (activeElement === document.body || this.root.contains(activeElement));
		if (this.editor) this.options.toHost({ type: 'clipEditorClosed' });
		else if (this.facts && isEdited(this.look)) this.left = { chain: this.facts.chain, at: Date.now() };
		this.closed();
		// Left with no view, the next Ctrl+R is the browser's: it loads the page again and the music stops.
		if (held) this.options.left();
	}

	/** False when another view covers it. */
	private goBack(): boolean {
		const seen = this.root.offsetWidth > 0;
		this.close();
		return seen;
	}

	private closed(): void {
		clearTimeout(this.timer);
		this.gone?.();
		this.gone = undefined;
		this.editor?.dispose();
		this.editor = undefined;
		this.other?.dispose();
		this.other = undefined;
		this.facts = undefined;
		this.look = 'code';
		this.root.hidden = true;
		document.removeEventListener('keydown', this.onKey, true);
	}

	/** The host opened the editor of a clip. One that was left meanwhile does not come back over the view the user went to. */
	private opened(chain: number, clip: string | undefined): void {
		const { left } = this;
		this.left = undefined;
		if (left?.chain === chain && this.root.hidden && Date.now() - left.at < ANSWER_MS) return this.options.toHost({ type: 'clipEditorClosed' });
		this.mount(chain, clip);
	}

	/** Mounts a new editor; it asks the host for its model at once. */
	private mount(chain: number, clip: string | undefined): void {
		const code = this.options.state()?.doc.toString() ?? '';
		// Opened from here: what was asked for stays. Opened by the host: the clip it says.
		if (this.facts?.chain !== chain || this.root.hidden) {
			this.closed();
			this.asked = { clip };
			this.facts = this.read(laneOfChain(code, chain));
		}
		if (!this.facts) return;
		this.editor?.dispose();
		this.editor = mountClipEditor(this.editorPlace, (message) => this.options.toHost({ type: 'clipEditor', message }));
		const { editing } = this;
		const instrument = instrumentOf(editing);
		this.display(this.look === instrument ? instrument : editing);
		this.options.toHost({ type: 'clipEditor', message: { type: 'ready' } });
	}

	/** What the open editor shows. */
	private get editing(): 'notes' | 'steps' {
		return this.facts?.editor ?? 'notes';
	}

	private read(lane: number): ClipFacts | undefined {
		const text = this.options.state()?.doc.toString();
		return text === undefined ? undefined : clipFacts(text, lane, this.asked);
	}

	private show(look: ClipLook): void {
		const facts = this.facts;
		if (!facts) return;
		// The host opens the editor and `mount` shows it.
		if (isEdited(look) && !this.editor) this.options.toArrangement({ type: 'openClip', chain: facts.lane, bar: facts.run?.start ?? 0, ...(facts.key ? { clip: facts.key } : {}) });
		this.display(look);
	}

	private display(look: ClipLook): void {
		const facts = this.facts;
		const state = this.options.state();
		if (!facts || !state) return;
		this.look = look;
		const editing = isEdited(look);
		if (editing) this.editor?.show(isPlayed(look) ? 'play' : 'edit');
		this.root.hidden = false;
		this.gone ??= layerOpened(() => this.goBack(), { title: () => this.title, over: 'song' });
		this.root.dataset.look = look;
		this.editorPlace.hidden = !editing;
		this.otherPlace.hidden = editing;
		this.other?.dispose();
		this.other = undefined;
		this.otherPlace.replaceChildren();
		if (look === 'code') this.other = showClipCode(this.otherPlace, { state, from: facts.text?.from ?? facts.from, to: facts.text?.to ?? facts.to, go: (offset) => (this.close(), this.options.go(offset)) });
		if (look === 'sample' && facts.sound) this.other = showClipSample(this.otherPlace, facts.sound, this.options.preview);
		this.drawHead(facts);
		// Capture: Escape closes the window before the Arrangement or the code under it sees the key.
		document.addEventListener('keydown', this.onKey, true);
	}

	/** What the place line calls it: the part and its clip. */
	private get title(): string {
		const { facts } = this;
		return !facts ? '' : facts.key ? `${facts.name} / ${facts.key}` : facts.name;
	}

	/** The way back and where this is. The web page has a line of its own for that. */
	private placeLine(): HTMLElement {
		const line = el('span', 'clip-window-place');
		const view = this.options.view();
		const back = backButton(() => this.close(), `Back to ${view} (Escape)`);
		back.classList.add('clip-window-close');
		line.append(back, placeSteps([{ label: view, run: () => this.close() }, { label: this.title }]));
		return line;
	}

	private drawHead(facts: ClipFacts): void {
		const { toArrangement } = this.options;
		const button = (text: string, title: string, run: () => void, on = false) => {
			const node = el('button', `tool${on ? ' on' : ''}`, text);
			node.title = title;
			node.addEventListener('click', run);
			return node;
		};
		const { key, run } = facts;
		const parts: HTMLElement[] = [this.placeLine()];
		if (key) parts.push(button('Rename...', 'Give the clip another name', () => toArrangement({ type: 'clipRename', chain: facts.lane, key })));
		if (run) {
			const { start, bars, max } = run;
			const scenes = !!this.asked.scenes;
			parts.push(button(`Length: ${bars} bar${bars === 1 ? '' : 's'}`, `It plays from bar ${start + 1}. Click to make it longer or shorter, up to ${max} bars${scenes ? ', the length of its scene' : ''}`, () => toArrangement({ type: 'clipLength', chain: facts.lane, part: facts.part, start, bars, max, scenes })));
		}
		const views = el('span', 'clip-window-views');
		const looks: ClipLook[] = [...new Set<ClipLook>([facts.look, ...(facts.editor ? [facts.editor] : []), ...(facts.editor ? [instrumentOf(facts.editor)] : []), 'code'])];
		for (const look of looks) views.append(button(LOOKS[look], TITLES[look] ?? `Show the clip as ${LOOKS[look].toLowerCase()}`, () => this.show(look), look === this.look));
		this.head.replaceChildren(...parts, el('span', 'gap'), ...(looks.length > 1 ? [views] : []));
		layerNamed();
	}

	/** A clip tab of the editor, or Follow, went to another clip. */
	private follow(clip: string | undefined): void {
		if (!this.facts || clip === this.facts.key) return;
		this.asked = { clip, scenes: this.asked.scenes };
		// Not `reread`: the other name is another clip here, not a new name of this one.
		const now = this.read(this.facts.lane);
		if (now && now.key === clip) this.take(now);
		else this.reread();
	}

	/** The clip as the text has it now. A clip with a new name is the one that starts at the same bar. */
	private reread(): void {
		const old = this.facts;
		if (!old) return;
		const start = old.run?.start;
		let now = this.read(old.lane);
		if (old.key && now?.key !== old.key && start !== undefined) {
			this.asked = { bar: start, scenes: this.asked.scenes };
			now = this.read(old.lane);
			if (now?.key && this.editor) this.options.toHost({ type: 'clipEditor', message: { type: 'clip', clip: now.key } });
		}
		if (now) this.take(now);
		else this.close();
	}

	private take(now: ClipFacts): void {
		const old = this.facts;
		this.facts = now;
		const wasEditing = isEdited(this.look);
		if (now.look !== old?.look && this.look === old?.look) this.show(now.look);
		else if (wasEditing) this.drawHead(now);
		else this.display(this.look);
	}

	private takeSample(samples: SampleFile[]): void {
		const { facts } = this;
		if (!facts) return;
		if (this.editor) this.options.toHost({ type: 'clipEditor', message: { type: 'samples', samples } });
		else if (facts.key) this.options.toArrangement({ type: 'dropSamples', samples, chain: facts.lane, clip: facts.key });
		else this.options.say('This part has no clip that can take the sample: drop it on the code');
	}
}
