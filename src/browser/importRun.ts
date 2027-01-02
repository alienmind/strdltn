// The import of a sample pack as the page goes through it: look at what the pack has, compare, copy file by file, and take
// it all back when it is cancelled or fails. No DOM: importSheet.ts shows it, src/extension/packImport.ts answers.
import { packNameProblem, type PackFile, type PackPlan, planImport, sameSizes, type SortedFile, type Sorting } from '../shared/packImport.ts';
import type { PackAnswer, PackQuestion } from '../shared/packMessages.ts';
import type { PackCategory } from '../shared/packRules.ts';
import { digestHex } from '../shared/sha256.ts';
import type { SourceFile } from '../ui/givenFiles.ts';

export type Sound = SortedFile<SourceFile>;
export type Phase = 'looking' | 'ready' | 'copying' | 'done';

export interface RunHooks {
	ask(question: PackQuestion): Promise<PackAnswer>;
	/** Bytes the page may still keep; undefined where the disk is the limit. */
	room(): Promise<number | undefined>;
	changed(): void;
}

const NOTHING: PackPlan<SourceFile> = { writes: [], twice: [], bytes: 0 };
const mega = (bytes: number): string => `${Math.ceil(bytes / 2 ** 20)} MB`;

export class ImportRun {
	phase: Phase = 'looking';
	plan: PackPlan<SourceFile> = NOTHING;
	/** What is wrong: with the name, or what ended the last try. */
	problem: string | undefined;
	/** Where the pack goes, as the user reads it. */
	folder = '';
	/** Files compared or copied so far, of how many. */
	progress = { done: 0, all: 0 };
	pack: string;
	readonly sorting: Sorting<SourceFile>;
	private readonly hooks: RunHooks;
	private there: PackFile[] = [];
	private readonly hashes = new Map<SourceFile, string>();
	/** What goes on is of the newest turn: a new name, or a cancel, ends the one before. */
	private turn = 0;

	constructor(pack: string, sorting: Sorting<SourceFile>, hooks: RunHooks) {
		this.pack = pack;
		this.sorting = sorting;
		this.hooks = hooks;
	}

	get sounds(): readonly Sound[] {
		return this.sorting.sounds;
	}

	/** The name is being typed: what was planned for the one before does not hold. */
	hold(): void {
		this.turn++;
		this.phase = 'looking';
		this.problem = undefined;
		this.progress = { done: 0, all: 0 };
	}

	rename(pack: string): Promise<void> {
		this.pack = pack;
		return this.look();
	}

	/** Undefined leaves them out. */
	move(sounds: readonly Sound[], category: PackCategory | undefined): void {
		for (const sound of sounds) sound.category = category;
		if (this.phase === 'ready') this.replan();
		this.hooks.changed();
	}

	private replan(): void {
		this.plan = planImport(this.pack, this.sounds, this.there, this.hashes);
	}

	/** Reads what the pack has, and compares the files that could be the same. `after`: what ended the try before. */
	async look(after?: string): Promise<void> {
		const turn = ++this.turn;
		this.phase = 'looking';
		this.plan = NOTHING;
		this.progress = { done: 0, all: 0 };
		this.problem = packNameProblem(this.pack);
		this.hooks.changed();
		if (this.problem) return;
		try {
			const { error, there = [], folder = '' } = await this.hooks.ask({ type: 'packLook', pack: this.pack, sizes: [...new Set(this.sounds.map(({ file }) => file.size))] });
			if (error) throw new Error(error);
			if (turn !== this.turn) return;
			this.there = there;
			this.folder = folder;
			await this.compare(turn);
		} catch (error) {
			if (turn !== this.turn) return;
			this.problem = (error as Error).message;
			return this.hooks.changed();
		}
		if (turn !== this.turn) return;
		this.problem = after;
		this.replan();
		this.phase = 'ready';
		this.hooks.changed();
	}

	private async compare(turn: number): Promise<void> {
		const files = sameSizes(this.sounds, this.there).map(({ file }) => file).filter((file) => !this.hashes.has(file));
		for (const [index, file] of files.entries()) {
			if (turn !== this.turn) return;
			this.progress = { done: index, all: files.length };
			this.hooks.changed();
			this.hashes.set(file, await digestHex(await file.read()));
		}
	}

	async start(): Promise<void> {
		if (this.phase !== 'ready' || !this.plan.writes.length) return;
		const turn = ++this.turn;
		this.phase = 'copying';
		this.problem = undefined;
		this.progress = { done: 0, all: this.plan.writes.length };
		this.hooks.changed();
		const problem = await this.copy(turn).catch((error: Error) => error.message);
		// Cancelled: `cancel` takes the files back.
		if (turn !== this.turn) return;
		if (problem) return this.takeBack(problem);
		this.phase = 'done';
		this.hooks.changed();
	}

	/** What went wrong, or nothing. */
	private async copy(turn: number): Promise<string | undefined> {
		const room = await this.hooks.room();
		if (room !== undefined && room < this.plan.bytes) return `The pack needs ${mega(this.plan.bytes)}, and the browser has ${mega(room)} left for this page. Delete files you do not need, or leave some categories out.`;
		for (const { sound, to } of this.plan.writes) {
			const data = await sound.file.read();
			if (turn !== this.turn) return undefined;
			const { error } = await this.hooks.ask({ type: 'packWrite', pack: this.pack, to, data });
			if (error || turn !== this.turn) return error;
			this.progress.done++;
			this.hooks.changed();
		}
		return (await this.hooks.ask({ type: 'packDone', pack: this.pack })).error;
	}

	private async takeBack(problem?: string): Promise<void> {
		const { error } = await this.hooks.ask({ type: 'packUndo' });
		await this.look([problem, error && `Some files could not be removed again: ${error}`].filter(Boolean).join(' ') || undefined);
	}

	/** Ends what goes on. A copy leaves nothing behind. */
	async cancel(): Promise<void> {
		const copying = this.phase === 'copying';
		this.turn++;
		if (copying) await this.takeBack();
	}
}
