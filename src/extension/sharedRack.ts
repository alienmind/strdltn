// The functions of the song in front as devices of their own (src/shared/songFunctions.ts): what the Devices show for
// them, the ones of the library a song can take, and the edits. See "Shared devices" in doc/ARCHITECTURE.md.
import { type Choice, notices, type Song } from '#host';
import type { CatalogItem, FunctionDoc } from '../shared/catalog';
import { type Edits, readChains } from '../shared/chains';
import type { SharedMessage, SharedView } from '../shared/devices';
import { callEdits, declaredFunctions, declareEdits, functionSignatures, READY_FUNCTIONS, type ReadyFunction, readyFunctions, removeEdits, SONG_FUNCTIONS } from '../shared/songFunctions';
import type { Parts } from './parts';

export class SharedRack {
	private library?: { items: readonly CatalogItem[]; ready: ReadyFunction[] };
	private known?: { text: string | undefined; docs: readonly FunctionDoc[]; ready: ReadyFunction[]; signatures: readonly FunctionDoc[] };

	constructor(private readonly p: Pick<Parts, 'browser' | 'edits' | 'mixer' | 'output' | 'partsShown' | 'rack' | 'sessions'>) {}

	/** The functions of the library, the user's over ours of the same name. Read again when the Browser's list changed. */
	private ready(): ReadyFunction[] {
		const items = this.p.browser.all();
		if (this.library?.items === items) return this.library.ready;
		const files = items.filter((item) => item.kind === 'snippet').sort((a, b) => Number(a.place === 'builtin') - Number(b.place === 'builtin'));
		const byName = new Map<string, ReadyFunction>();
		for (const one of files.flatMap(readyFunctions)) if (!byName.has(one.name)) byName.set(one.name, one);
		this.library = { items, ready: [...byName.values()].sort((a, b) => a.name.localeCompare(b.name)) };
		return this.library.ready;
	}

	/** Upstream's reference with the functions of the song first and those it can take last. The same list as long as nothing changed: the Rack keeps an index per list. */
	signatures(): readonly FunctionDoc[] {
		const text = this.p.mixer.front()?.text;
		const docs = this.p.browser.functionDocs();
		const ready = this.ready();
		if (this.known?.text === text && this.known?.docs === docs && this.known.ready === ready) return this.known.signatures;
		const own = declaredFunctions(text ?? '');
		const signatures = [...functionSignatures(own, SONG_FUNCTIONS), ...docs, ...functionSignatures(this.missing(own), READY_FUNCTIONS)];
		this.known = { text, docs, ready, signatures };
		return signatures;
	}

	private missing(own: readonly { name: string }[]): ReadyFunction[] {
		return this.ready().filter(({ name }) => !own.some((one) => one.name === name));
	}

	/** What the Devices show: always where Shared is chosen, and after all the parts when the song has a function. */
	view(): SharedView | undefined {
		const mode = this.p.partsShown.mode('devices');
		const song = this.p.mixer.front();
		if (!song || (mode !== 'shared' && mode !== 'all')) return undefined;
		const own = declaredFunctions(song.text);
		if (mode === 'all' && !own.length) return undefined;
		return {
			functions: own.map(({ name, args, users, body }) => ({ name, users, inside: !!body, open: this.p.rack.bodies.isOpen(song, name), args: args.map((arg) => ({ name: arg.name, about: arg.description })) })),
			ready: this.missing(own).map(({ name, title }) => ({ name, title })),
		};
	}

	callEdits(text: string, chain: number, kind: string): Edits | undefined {
		return kind.endsWith('()') ? callEdits(text, chain, kind.slice(0, -2), this.ready()) : undefined;
	}

	async handle({ type, name }: SharedMessage): Promise<void> {
		const song = this.p.mixer.front();
		if (!song) return;
		switch (type) {
			case 'sharedAdd': {
				const found = this.ready().find((one) => one.name === name);
				return found && this.write(song, `declare ${name}`, declareEdits(song.text, found));
			}
			case 'sharedUse':
				return this.use(song, name);
			case 'sharedRemove':
				return this.write(song, `remove ${name}`, removeEdits(song.text, name));
			case 'sharedShow': {
				const found = declaredFunctions(song.text).find((one) => one.name === name);
				return void (found && this.p.edits.revealOffset(song, found.from));
			}
		}
	}

	/** "Add to...": asks for a part and writes the call at its end. */
	private async use(song: Song, name: string): Promise<void> {
		const model = readChains(song.text);
		if ('error' in model) return this.write(song, `use ${name}`, { refused: 'The code does not parse right now' });
		const picked = await notices.pick<Choice & { chain: number }>(
			model.chains.map((part, chain) => ({ label: part.name || song.name, chain })),
			{ title: `Add ${name}() to`, hint: 'The part that calls it' },
		);
		if (!picked) return;
		// The list waits for the hand: the song may have changed under it.
		const now = readChains(song.text);
		const chain = 'error' in now ? -1 : now.chains.findIndex((part, i) => part.name === model.chains[picked.chain]?.name && (part.name !== '' || i === picked.chain));
		await this.write(song, `use ${name}`, callEdits(song.text, chain, name, this.ready()));
	}

	/** One edit, one undo step; then the song plays the change where it plays. */
	private async write(song: Song, action: string, result: Edits): Promise<void> {
		if ('refused' in result) return void notices.hint(`strdltn: ${result.refused}`, 5000);
		if (!(await song.edit(result.edits))) return void this.p.output.line(`shared devices: the edit "${action}" was not taken`);
		this.p.sessions.evaluateIfPlaying(song);
		this.p.rack.refresh();
	}
}
