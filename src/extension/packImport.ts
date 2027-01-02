// The part of a sample pack's import that touches the disk: what the pack has, each file as the page sends it, the list in
// strudel.json. The page sorts, reads and hashes (src/browser/importRun.ts); what goes where is src/shared/packImport.ts.
import { disk, type Log, type Page, type Place, project, type Song, type View, views } from '#host';
import type { ToBrowser } from '../shared/browser';
import { messageProblem } from '../shared/messageCheck';
import { isPackPath, type PackFile, packFolders, packNameProblem } from '../shared/packImport';
import { type FromPackImport, PACK_CHECKS, type PackAnswer } from '../shared/packMessages';
import { AUDIO_FILE, withSamplesListed } from '../shared/sampleClip';
import { digestHex } from '../shared/sha256';
import { samplesFolder } from './pageResources';
import { listed } from './workspace';

export interface PackImportHost {
	/** The song the user works on: the pack goes into its samples folder. */
	song(): Song | undefined;
	/** The songs read the samples folder again. */
	refresh(): Promise<void>;
}

/** What the browser throws when the storage of the page is full. */
const isFull = (error: unknown): boolean => error instanceof Error && error.name === 'QuotaExceededError';

export class PackImport {
	private page: Page | undefined;
	/** One question after the other: an undo must not run beside the last write. */
	private last: Promise<unknown> = Promise.resolve();
	private folder: Place | undefined;
	/** What this import wrote, and the folders it made, until it is done. */
	private written: Place[] = [];
	private made: Place[] = [];

	constructor(
		private readonly output: Log,
		private readonly host: PackImportHost,
	) {}

	serve(view: View): void {
		this.page = view.page;
		view.page.hear((message: { type?: unknown }) => {
			if (typeof message?.type === 'string' && Object.hasOwn(PACK_CHECKS, message.type)) void this.reply(view.page, message);
		});
		view.onClose(() => void this.inTurn(() => this.undo()));
	}

	async open(): Promise<void> {
		await views.reveal('strdltn.browser');
		await this.page?.post({ type: 'packOpen' } satisfies ToBrowser);
	}

	private async reply(page: Page, message: unknown): Promise<void> {
		const answer = await this.answer(message);
		const { id } = message as { id?: unknown };
		if (typeof id === 'number') await page.post({ type: 'packAnswer', id, answer } satisfies ToBrowser);
	}

	/** Public for the integration test, which has no page with files. */
	answer(message: unknown): Promise<PackAnswer> {
		const problem = messageProblem(message, PACK_CHECKS);
		if (problem) return Promise.resolve({ error: problem });
		return this.inTurn(() => this.run(message as FromPackImport)).catch((error: unknown) => {
			const text = error instanceof Error ? error.message : String(error);
			this.output.line(`import: ${text}`);
			return { error: isFull(error) ? 'The storage of the browser is full. Delete files you do not need, or import a part of the pack.' : text };
		});
	}

	private inTurn<T>(run: () => Promise<T>): Promise<T> {
		const turn = this.last.then(run);
		// The one who asked gets the error; the next question runs all the same.
		this.last = turn.catch(() => undefined);
		return turn;
	}

	private async run(message: FromPackImport): Promise<PackAnswer> {
		if (message.type === 'packUndo') return this.undo();
		const problem = packNameProblem(message.pack);
		if (problem) return { error: problem };
		if (message.type === 'packLook') return this.look(message.pack, new Set(message.sizes));
		if (!this.folder) return { error: 'The import was not started.' };
		if (message.type === 'packWrite') return this.write(this.folder, message);
		return this.done(this.folder, message.pack);
	}

	private async look(pack: string, sizes: ReadonlySet<number>): Promise<PackAnswer> {
		// A page that was closed in the middle of an import left its files.
		if (this.written.length) await this.undo();
		this.folder = await samplesFolder(this.host.song());
		const there: PackFile[] = [];
		for (const { path, place } of await this.filesOf(this.folder, pack)) {
			const size = (await disk.facts(place))?.size ?? 0;
			there.push({ path, size, ...(sizes.has(size) ? { hash: await digestHex(new Uint8Array(await disk.read(place))) } : {}) });
		}
		return { there, folder: project.label(this.folder) };
	}

	/** The sounds of a pack, in the order its variations have. */
	private async filesOf(folder: Place, pack: string): Promise<{ path: string; place: Place }[]> {
		const files: { path: string; place: Place }[] = [];
		for (const name of packFolders(pack)) {
			for (const entry of await listed(folder.at(name))) if (!entry.folder && AUDIO_FILE.test(entry.name)) files.push({ path: `${name}/${entry.name}`, place: folder.at(name, entry.name) });
		}
		return files;
	}

	private async write(folder: Place, { pack, to, data }: Extract<FromPackImport, { type: 'packWrite' }>): Promise<PackAnswer> {
		if (!isPackPath(pack, to)) return { error: `${to} is not a file of the pack` };
		const place = folder.at(...to.split('/'));
		if (await disk.facts(place)) return { error: `${to} is there already` };
		if (!(await disk.facts(place.folder))) this.made.push(place.folder);
		// Kept before the write: one that fails half way may leave a part of the file.
		this.written.push(place);
		await disk.write(place, data);
		return {};
	}

	private async done(folder: Place, pack: string): Promise<PackAnswer> {
		const lists: Record<string, string[]> = {};
		for (const { path } of await this.filesOf(folder, pack)) (lists[path.slice(0, path.indexOf('/'))] ??= []).push(path);
		const list = folder.at('strudel.json');
		const before = (await disk.facts(list)) ? await disk.text(list) : undefined;
		const after = withSamplesListed(before, lists);
		if (after === undefined) this.output.line('import: strudel.json is not a map of samples, so the pack is not listed in it');
		else if (after !== before) await disk.write(list, after);
		this.output.line(`import: ${this.written.length} files added to ${pack} in ${project.label(folder)}`);
		this.written = [];
		this.made = [];
		await this.host.refresh();
		return { folder: project.label(folder) };
	}

	private async undo(): Promise<PackAnswer> {
		const { written, made } = this;
		this.written = [];
		this.made = [];
		for (const place of written) await disk.remove(place);
		// Only the folders of this import, and only when nobody put something else into them.
		for (const place of made) if (!(await listed(place)).length) await disk.remove(place);
		if (written.length) this.output.line(`import: cancelled, ${written.length} files removed again`);
		return {};
	}
}

export interface PackImportApi {
	/** Answers a question of the import as if the Browser's page had asked it. */
	packImport(message: unknown): Promise<PackAnswer>;
}

export const packImportApi = (d: { packImport: PackImport }): PackImportApi => ({ packImport: (message) => d.packImport.answer(message) });
