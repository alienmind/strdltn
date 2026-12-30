// What the Browser, the Mixer and the gutter write into a song: an insert at the cursor, a drop at a place, a mute or a
// solo, and the cursor put at an offset. Each goes into the Strudel editor's page when the song has one in front, else
// into VS Code's text editor of it.
import { actions, type Disposable, notices, type Song, type SongEdit, texts, type TextSelection, type TextView } from '#host';
import type { CatalogItem } from '../shared/catalog';
import { labelEdit } from '../shared/chains';
import type { InsertArgument } from '../shared/context';
import { insertPlan } from '../shared/newPart';
import { dropEdits } from '../shared/drop';
import { firmwareLoadEdit, HARDWARE_FM1_PROFILES, hardwareFirmwareCode, midimapLoadEdit } from '../shared/firmware';
import type { Parts } from './parts';

/** What a drop names: a Browser item by id, or plain text. */
export interface DropInfo {
	id?: string;
	index?: number;
	text?: string;
}

/** The line that loads a firmware or a MIDI map, when the song has none yet for the dropped item. */
function loadEdit(item: CatalogItem, text: string): { offset: number; text: string } | undefined {
	if (item.kind !== 'firmware') return undefined;
	if (item.runtime === 'hardware') {
		const profile = HARDWARE_FM1_PROFILES.find((p) => p.id === item.id.slice('firmware:'.length));
		return profile ? midimapLoadEdit(text, profile) : undefined;
	}
	if (!item.available && item.runtime !== 'fwsc' && item.url) return firmwareLoadEdit(text, item.url);
	return undefined;
}

const insertion = ({ offset, text }: { offset: number; text: string }): SongEdit => ({ from: offset, to: offset, insert: text });

export class SongEdits {
	constructor(private readonly p: Parts) {}

	/** Mute or solo of a part, written into the song and heard at once. */
	async toggleChain(document: Song, chain: number, button: 'mute' | 'solo'): Promise<void> {
		const text = document.text;
		const change = labelEdit(text, chain, button);
		if (!change) return;
		if (await document.edit([change])) this.p.sessions.evaluateIfPlaying(document);
	}

	previewSound(name: string, index: number): void {
		const session = this.p.sessions.activeEditor() ?? this.p.sessions.last();
		// Samples and plain waves play in the Browser without this. What is left needs the
		// engine: soundfonts, supersaw, firmwares.
		if (!session) return void notices.tell(`"${name}" is played by the Strudel engine: open a .strudel file first.`);
		session.preview(name, index);
	}

	/**
	 * Inserts at the cursor of whichever editor the user is working in. The Strudel
	 * editor is a webview, so `texts.front` is undefined while it is the active tab.
	 */
	async insertText(text: string, bare?: string, argument?: InsertArgument, bank?: string): Promise<void> {
		const strudel = this.p.sessions.activeEditor();
		const native = texts.front;
		if (strudel) return strudel.insert(text, bare, argument, bank);
		const applyNative = async ({ song, edit }: TextView, selections: readonly TextSelection[]) => {
			const seen = new Set<string>();
			const plans = selections.map(({ anchor, head }) => insertPlan(song.text, Math.min(anchor, head), Math.max(anchor, head), { text, bare, argument, bank }));
			const edits = plans
				.flatMap((plan) => plan.edits)
				.filter((e) => {
					const key = `${e.from}:${e.to}:${e.insert}`;
					if (seen.has(key)) return false;
					seen.add(key);
					return true;
				});
			await edit(edits);
			this.sayInserted(song, plans[0]?.part);
		};
		// Only into a Strudel file. A click in the Sounds view (before the Browser) while a
		// markdown file had the focus typed sound names into it, and nobody saw it happen.
		if (native) return applyNative(native, native.selections);
		const last = this.p.sessions.last('editor');
		if (last) return last.insert(text, bare, argument, bank);
		// A tab of ours is in front (the firmware screen), and the song is in the native editor beside it.
		const visible = texts.shown[0];
		if (visible) return applyNative(visible, visible.selections.slice(0, 1));
		void notices.tell('Open a .strudel file to insert into.');
	}

	/** The song may be out of sight behind the Browser, and what went in is not heard before the next Play. */
	sayInserted(song: Song, part?: string): void {
		const next = this.p.sessions.isPlaying(song) ? ' Press Play to hear it.' : '';
		const name = song.name.replace(/\.strudel$/, '');
		void notices.hint(part ? `Added to ${name} as ${part}.${next}` : `Inserted at the cursor of ${name}.${next}`, 6000);
	}

	/** The song an insert goes into, picked as insertText picks it. */
	insertTarget(): Song | undefined {
		const native = texts.front;
		const session = this.p.sessions.activeEditor() ?? (native ? undefined : this.p.sessions.last('editor'));
		return session?.document ?? (native ?? texts.shown[0])?.song;
	}

	/**
	 * A firmware's line at the cursor. A cached firmware plays only in a song that loads it, so when the song has no
	 * `firmware('<url>')` for it, that line goes in first, at the top (firmwareLoadEdit). Both editors follow a
	 * WorkspaceEdit, and the cursor moves with the text above it, so the line at the cursor still lands where it was.
	 */
	async insertFirmware(text: string, bare: string, url?: string): Promise<void> {
		const document = this.insertTarget();
		if (url && document) {
			const code = document.text;
			const load = firmwareLoadEdit(code, url);
			if (load) await document.edit([insertion(load)]);
		}
		return this.insertText(text, bare);
	}

	/** Inserts a real FM-1 hardware MIDI profile line plus its `midimaps(...)` header when missing. */
	async insertHardware(id: string): Promise<void> {
		const profile = HARDWARE_FM1_PROFILES.find((p) => p.id === id);
		if (!profile) return;
		const port = this.p.midi.findOutput('fm-1') ?? profile.defaultPort;
		const snippet = hardwareFirmwareCode(profile, port);
		const native = texts.front;
		const target = this.p.sessions.activeEditor()?.document ?? (native?.song ?? this.p.sessions.last()?.document);
		if (target) {
			const text = target.text;
			const mapLoad = midimapLoadEdit(text, profile);
			if (mapLoad) await target.edit([insertion(mapLoad)]);
		}
		await this.insertText(snippet.code, snippet.name);
	}

	/** Expands a dragged Browser item into a full playable line at `offset` in the Strudel editor, installing Available firmwares automatically. */
	async dropOntoDocument(document: Song, offset: number, info: DropInfo): Promise<void> {
		const resolved = this.p.browser.resolveDrop(info.id, info.index);
		if (!resolved) {
			if (!info.text) return;
			const text = document.text;
			await document.edit([insertion({ offset: Math.max(0, Math.min(text.length, offset)), text: info.text })]);
			return;
		}
		const { item } = resolved;
		if (item.kind === 'firmware' && item.available) {
			await this.p.market.install(item.id.slice('firmware:'.length));
			await Promise.all([...this.p.sessions.all].map((s) => s.refreshFirmware()));
		}
		const edits = this.dropEdit(document.text, item, offset, resolved.index, resolved.trim);
		if (await document.edit(edits)) this.p.sessions.evaluateIfPlaying(document);
	}

	/** The item's line at `offset` of `text`, and before it the line that loads its firmware or MIDI map. */
	private dropEdit(text: string, item: CatalogItem, offset: number, index?: number, trim?: string): SongEdit[] {
		const midiPort = item.kind === 'firmware' && item.runtime === 'hardware' ? this.p.midi.findOutput('fm-1') : undefined;
		const changes = dropEdits(item, text, offset, index, { midiPort, trim });
		const load = loadEdit(item, text);
		return [...(load ? [insertion(load)] : []), ...changes];
	}

	/** What a synth, firmware, drum or snippet of the Browser writes when it is dropped onto the host's text editor. */
	async dropped(song: Song, offset: number, named: { id?: string; index?: number }): Promise<SongEdit[] | undefined> {
		const resolved = this.p.browser.resolveDrop(named.id, named.index);
		if (!resolved) return undefined;
		const { item } = resolved;
		if (item.kind === 'firmware' && item.available) await this.p.market.install(item.id.slice('firmware:'.length));
		return this.dropEdit(song.text, item, offset, resolved.index);
	}

	/**
	 * Puts the cursor at an offset of a song: in its Strudel editor when it has one,
	 * else in the native editor, opened where the song already shows.
	 */
	async revealOffset(document: Song, offset: number): Promise<void> {
		const strudel = this.p.sessions.find(document.place, 'editor');
		if (strudel) {
			strudel.panel.reveal();
			return strudel.select(offset);
		}
		await texts.open(document, offset);
	}

	/** The Browser calls these itself. They stay commands for keybindings and for the test, with a sound or a snippet given by name. */
	commands(): Disposable[] {
		return [
			actions.register('strdltn.previewSound', (arg: { sound: { name: string }; index?: number }) => this.previewSound(arg.sound.name, arg.index ?? 0)),
			actions.register('strdltn.insertSound', (arg: { sound: { name: string } }) => this.insertText(arg.sound.name)),
			// The header of a snippet describes it. Only the code goes into the song.
			actions.register('strdltn.insertSnippet', (snippet: { name: string }) => {
				const found = this.p.snippets.find(snippet.name);
				if (found) return this.insertText(found.code);
			}),
		];
	}
}
