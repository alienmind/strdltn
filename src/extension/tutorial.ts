// The tutorial game (#6d): stages as files under `tutorial/` of the first workspace folder, a HUD in the Strudel editor
// of those files, Verify against what the engine evaluates, and the progress in globalState. The checks and the
// scoring are pure (src/shared/tutorial.ts); this file keeps the attempts, the Hardcore timers and the files. See
// "Tutorial game" in doc/ARCHITECTURE.md.
import * as vscode from 'vscode';
import type { CatalogItem } from '../shared/catalog';
import { CHAPTERS, chapterOf, nextStage, STAGES, stageById } from '../shared/levels';
import type { TutorialView } from '../shared/protocol';
import { lf } from '../shared/sync';
import {
	applyPass,
	type Attempt,
	breakStreak,
	multiplier,
	PROGRESS_KEY,
	rankOf,
	readProgress,
	runChecks,
	scorePass,
	type SongProbe,
	stageIdOfPath,
	starText,
	type HudPlace,
	type TutorialAction,
	type TutorialHud,
	type TutorialProgress,
	type TutorialStage,
	type VerifyResult,
} from '../shared/tutorial';

export const TUTORIAL_FOLDER = 'tutorial';
const PLACE_KEY = 'strdltn.tutorialHud';

export interface TutorialHost {
	/** What the engine plays for the document now, evaluated as it is (a song that is stopped stays stopped). */
	probe(document: vscode.TextDocument, cycles: number): Promise<SongProbe | undefined>;
	/** The HUD to every engine page of the document. */
	sendHud(document: vscode.TextDocument, hud: TutorialHud | null): void;
	/** The rows of Reference > Tutorial changed (stars). */
	itemsChanged(): void;
	/** Whether a Strudel editor shows the file now. */
	hasPage(uri: vscode.Uri): boolean;
	/** The section of the guided tour that opens `chapter` while it is still locked; undefined once it is open. */
	lockOf(chapter: number): string | undefined;
}

/** What Verify did, for the API and the HUD. */
export interface VerifyOutcome {
	stage: string;
	passed: boolean;
	result: VerifyResult;
	points?: number;
	score: number;
	streak: number;
	error?: string;
}

/** Streak lengths that get the louder fanfare. */
const STREAK_MILESTONES = new Set([3, 5, 10, 15, 20]);

export class TutorialGame implements vscode.Disposable {
	private progress: TutorialProgress;
	private readonly attempts = new Map<string, Attempt>();
	private readonly results = new Map<string, NonNullable<TutorialHud['result']>>();
	private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
	/** What each HUD page reported last, by document URI. For the integration test. */
	private readonly views = new Map<string, TutorialView>();
	private seq = 0;
	private readonly lastEvent = new Map<string, { seq: number; event: NonNullable<TutorialHud['event']> }>();
	/** A par time for every stage, in seconds, instead of the level's: the integration test times out in 1 s. */
	private parOverride: number | undefined;

	constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly output: vscode.OutputChannel,
		private readonly host: TutorialHost,
	) {
		this.progress = readProgress(context.globalState.get(PROGRESS_KEY));
	}

	dispose(): void {
		for (const timer of this.timers.values()) clearTimeout(timer);
		this.timers.clear();
	}

	/** The folder the stage files go into: `tutorial/` of the first workspace folder. */
	private folder(): vscode.Uri | undefined {
		const root = vscode.workspace.workspaceFolders?.[0]?.uri;
		return root && vscode.Uri.joinPath(root, TUTORIAL_FOLDER);
	}

	uriOf(stage: TutorialStage): vscode.Uri | undefined {
		const folder = this.folder();
		return folder && vscode.Uri.joinPath(folder, `${stage.id}.strudel`);
	}

	/** The stage of a document, when it is a stage file: `tutorial/1-2.strudel` of a workspace folder. */
	stageOf(document: vscode.TextDocument | vscode.Uri): TutorialStage | undefined {
		const uri = 'uri' in document ? document.uri : document;
		const id = stageIdOfPath(uri.path);
		if (!id || !vscode.workspace.getWorkspaceFolder(uri)) return undefined;
		return stageById(id);
	}

	/** The first open stage not passed yet, for "Play the tutorial" on the Welcome tab; undefined while every chapter is locked. */
	firstOpen(): TutorialStage | undefined {
		const open = STAGES.filter((s) => !this.host.lockOf(s.chapter));
		return open.find((s) => !this.progress.stages[s.id]) ?? open[0];
	}

	/**
	 * Opens a stage in the Strudel editor: its file, made from the starter when it is missing or `reset` is set. The file
	 * is kept, so the work shows next time. Starts an attempt (and the Hardcore clock when it is on). A chapter the
	 * guided tour has not opened yet says which section opens it; `anyLock` opens it anyway, for the API.
	 */
	async open(id: string, options: { reset?: boolean; anyLock?: boolean } = {}): Promise<vscode.Uri | undefined> {
		const stage = stageById(id);
		const uri = stage && this.uriOf(stage);
		if (!stage || !uri) {
			void vscode.window.showInformationMessage('strdltn: open a folder first. The tutorial writes its stages into a tutorial/ folder there.');
			return undefined;
		}
		const lock = options.anyLock ? undefined : this.host.lockOf(stage.chapter);
		if (lock) {
			// Not awaited: a notification's promise settles only when it is closed, which can be never.
			void vscode.window.showInformationMessage(`strdltn: chapter ${stage.chapter} of the game opens when you finish "${lock}" in the guided tour.`, 'Start the guided tour').then((pick) => {
				if (pick) void vscode.commands.executeCommand('strdltn.tour.start');
			});
			return undefined;
		}
		const exists = await vscode.workspace.fs.stat(uri).then(
			() => true,
			() => false,
		);
		if (!exists) {
			await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(uri, '..'));
			await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(stage.starterCode));
		} else if (options.reset) await this.writeStarter(stage, uri);
		if (options.reset || !this.attempts.get(stage.id) || this.attempts.get(stage.id)!.passed) this.startAttempt(stage);
		await vscode.commands.executeCommand('vscode.openWith', uri, 'strdltn.editor');
		this.send(stage, 'start');
		return uri;
	}

	/** The starter code back into the file, through the open document when there is one, so the editors follow. */
	private async writeStarter(stage: TutorialStage, uri: vscode.Uri): Promise<void> {
		const document = vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString());
		if (!document) return void (await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(stage.starterCode)));
		const edit = new vscode.WorkspaceEdit();
		edit.replace(uri, new vscode.Range(0, 0, document.lineCount, 0), stage.starterCode);
		await vscode.workspace.applyEdit(edit);
		await document.save();
	}

	private startAttempt(stage: TutorialStage): Attempt {
		this.clearTimer(stage.id);
		const now = Date.now();
		const par = this.parOf(stage);
		const attempt: Attempt = { stage: stage.id, startedAt: now, fails: 0, hints: 0, passed: false, ...(this.progress.hardcore ? { deadline: now + par * 1000, parSeconds: par } : {}) };
		this.attempts.set(stage.id, attempt);
		this.results.delete(stage.id);
		if (attempt.deadline) this.arm(stage, attempt);
		return attempt;
	}

	private parOf(stage: TutorialStage): number {
		return this.parOverride ?? stage.parSeconds;
	}

	private attemptOf(stage: TutorialStage): Attempt {
		return this.attempts.get(stage.id) ?? this.startAttempt(stage);
	}

	private arm(stage: TutorialStage, attempt: Attempt): void {
		this.clearTimer(stage.id);
		const left = Math.max(0, (attempt.deadline ?? 0) - Date.now());
		this.timers.set(
			stage.id,
			setTimeout(() => this.timeout(stage), left),
		);
	}

	private clearTimer(id: string): void {
		clearTimeout(this.timers.get(id));
		this.timers.delete(id);
	}

	/** Hardcore's time ran out: the red wash, the streaks break, Retry starts a fresh timed run. */
	private timeout(stage: TutorialStage): void {
		this.timers.delete(stage.id);
		const attempt = this.attempts.get(stage.id);
		if (!attempt || attempt.passed || attempt.timedOut) return;
		// The tab was closed: the clock stops without a penalty, and the stage starts a fresh run when it opens again.
		const uri = this.uriOf(stage);
		if (!uri || !this.host.hasPage(uri)) return void this.attempts.delete(stage.id);
		attempt.timedOut = true;
		this.save(breakStreak(this.progress, true));
		this.output.appendLine(`tutorial: ${stage.id} out of time (par ${attempt.parSeconds} s)`);
		this.send(stage, 'timeout');
	}

	/** Verify: the code against the stage's checks, through the engine of the document. */
	async verify(document: vscode.TextDocument): Promise<VerifyOutcome | undefined> {
		const stage = this.stageOf(document);
		if (!stage) return undefined;
		const attempt = this.attemptOf(stage);
		const cycles = stage.cycles ?? 4;
		const probe = (await this.host.probe(document, cycles)) ?? { code: lf(document.getText()), cycles, parts: [], error: 'the engine did not answer: open the stage in the Strudel editor' };
		// The text the engine evaluated is the text of the checks, so a line number of a failure is one the user sees.
		const result = runChecks(stage, { ...probe, code: probe.code || lf(document.getText()) });
		let points: number | undefined;
		let event: NonNullable<TutorialHud['event']> = 'fail';
		if (result.passed) {
			if (!attempt.passed) {
				const now = Date.now();
				// A pass after the time ran out counts as a pass without Hardcore: no speed bonus, no mark.
				const counted = attempt.timedOut ? { ...attempt, deadline: undefined, parSeconds: undefined } : attempt;
				const score = scorePass(counted, this.progress.streak, now);
				points = score.points;
				attempt.passed = true;
				this.clearTimer(stage.id);
				this.save(applyPass(this.progress, stage.id, score, !!counted.deadline));
				this.results.set(stage.id, { ...result, points, firstTry: score.firstTry, noHint: score.noHint });
				event = STREAK_MILESTONES.has(this.progress.streak) ? 'streak' : 'pass';
			} else {
				this.results.set(stage.id, { ...result, points: this.results.get(stage.id)?.points });
				event = 'pass';
			}
		} else {
			if (!attempt.passed) attempt.fails++;
			this.results.set(stage.id, result);
		}
		this.output.appendLine(`tutorial: ${stage.id} verify ${result.passed ? 'passed' : `failed: ${result.failed?.message}`}`);
		this.send(stage, event);
		return { stage: stage.id, passed: result.passed, result, ...(points !== undefined ? { points } : {}), score: this.progress.score, streak: this.progress.streak, ...(probe.error ? { error: probe.error } : {}) };
	}

	/** A button of the HUD, or the same through the API. */
	async action(document: vscode.TextDocument, action: TutorialAction): Promise<void> {
		const stage = this.stageOf(document);
		if (!stage) return;
		switch (action) {
			case 'verify':
				await this.verify(document);
				return;
			case 'hint':
				return this.hint(stage);
			case 'next': {
				const next = nextStage(stage.id);
				// Next inside the chapter that is open goes on: the lock is on the chapter, and this one was let in.
				if (next) await this.open(next.id, { anyLock: next.chapter === stage.chapter });
				return;
			}
			case 'retry':
				await this.retry(stage);
				return;
			case 'hardcore':
				return this.setHardcore(!this.progress.hardcore, stage);
			case 'sfx':
				this.save({ ...this.progress, sfx: !this.progress.sfx });
				return this.send(stage);
		}
	}

	/** The next hint of the stage, for a penalty at the pass. No more hints than the stage has. */
	hint(stage: TutorialStage): void {
		const attempt = this.attemptOf(stage);
		if (attempt.passed || attempt.hints >= stage.hints.length) return this.send(stage);
		attempt.hints++;
		this.send(stage, 'hint');
	}

	/** The stage from its starter again, with a fresh attempt. Giving up before the pass breaks the streak. */
	async retry(stage: TutorialStage): Promise<void> {
		const attempt = this.attempts.get(stage.id);
		// A timeout broke the streak already.
		if (attempt && !attempt.passed && !attempt.timedOut && (attempt.fails || attempt.hints)) this.save(breakStreak(this.progress, !!attempt.deadline));
		const uri = this.uriOf(stage);
		if (uri) await this.writeStarter(stage, uri);
		this.startAttempt(stage);
		this.send(stage, 'start');
	}

	/** Hardcore on or off, for every stage. On starts the clock of an open stage that is not passed. `par` is for the test. */
	setHardcore(on: boolean, stage?: TutorialStage, par?: number): void {
		if (par !== undefined) this.parOverride = par > 0 ? par : undefined;
		this.save({ ...this.progress, hardcore: on });
		const stages = stage ? [stage] : [...this.attempts.keys()].flatMap((id) => stageById(id) ?? []);
		for (const s of stages) {
			const attempt = this.attemptOf(s);
			if (attempt.passed) {
				this.send(s);
				continue;
			}
			if (on) {
				const now = Date.now();
				attempt.parSeconds = this.parOf(s);
				attempt.deadline = now + attempt.parSeconds * 1000;
				attempt.timedOut = false;
				this.arm(s, attempt);
			} else {
				attempt.deadline = attempt.parSeconds = undefined;
				this.clearTimer(s.id);
			}
			this.send(s, on ? 'start' : undefined);
		}
	}

	/** The HUD was moved or folded: every HUD opens there from now on. */
	setPlace(place: HudPlace): void {
		void this.context.globalState.update(PLACE_KEY, place);
	}

	/** A page of a stage file is ready: it gets its HUD. A page of another file gets none. */
	pageReady(document: vscode.TextDocument): void {
		const stage = this.stageOf(document);
		if (stage) {
			this.attemptOf(stage);
			this.send(stage);
		}
	}

	/** What a HUD page drew. */
	viewReported(document: vscode.TextDocument, view: TutorialView): void {
		this.views.set(document.uri.toString(), view);
	}

	private send(stage: TutorialStage, event?: NonNullable<TutorialHud['event']>): void {
		if (event) this.lastEvent.set(stage.id, { seq: ++this.seq, event });
		const uri = this.uriOf(stage);
		const document = uri && vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString());
		if (document) this.host.sendHud(document, this.hud(stage));
	}

	hud(stage: TutorialStage): TutorialHud {
		const attempt = this.attemptOf(stage);
		const chapter = chapterOf(stage);
		const next = nextStage(stage.id);
		const last = this.lastEvent.get(stage.id);
		const result = this.results.get(stage.id);
		return {
			stage: { id: stage.id, chapter: stage.chapter, chapterTitle: chapter.title, index: stage.index, count: chapter.stages.length, title: stage.title, brief: stage.brief, checks: stage.checks.map((c) => c.label) },
			score: this.progress.score,
			streak: this.progress.streak,
			bestStreak: this.progress.bestStreak,
			multiplier: multiplier(this.progress.streak),
			rank: rankOf(this.progress.score),
			stars: this.progress.stages[stage.id]?.stars ?? 0,
			hints: stage.hints.slice(0, attempt.hints),
			hintsLeft: stage.hints.length - attempt.hints,
			hardcore: { on: this.progress.hardcore, parSeconds: attempt.parSeconds ?? this.parOf(stage), ...(attempt.deadline && !attempt.passed ? { endsAt: attempt.deadline } : {}), ...(attempt.timedOut ? { timedOut: true } : {}) },
			sfx: this.progress.sfx,
			passed: attempt.passed,
			...(result ? { result } : {}),
			...(next ? { next: { id: next.id, title: next.title } } : {}),
			seq: last?.seq ?? 0,
			...(last ? { event: last.event } : {}),
			now: Date.now(),
			place: this.context.globalState.get<HudPlace>(PLACE_KEY) ?? {},
		};
	}

	private save(progress: TutorialProgress): void {
		this.progress = progress;
		void this.context.globalState.update(PROGRESS_KEY, progress);
		this.host.itemsChanged();
	}

	/** The rows of Reference > Tutorial: one per stage, grouped by chapter, with the stars won. */
	items(): CatalogItem[] {
		return STAGES.map((stage) => {
			const chapter = CHAPTERS.find((c) => c.chapter === stage.chapter)!;
			const done = this.progress.stages[stage.id];
			const lock = this.host.lockOf(stage.chapter);
			const fields = [
				...(lock ? [{ name: 'Locked', value: `Opens when you finish "${lock}" in the guided tour` }] : []),
				{ name: 'Stars', value: done ? `${starText(done.stars)} (${done.stars} of 3)` : 'Not played yet' },
				...(done ? [{ name: 'Best', value: `${done.best} points${done.bestSeconds !== undefined ? `, ${done.bestSeconds} s` : ''}${done.hardcore ? ', Hardcore' : ''}` }] : []),
				{ name: 'Hardcore par', value: `${stage.parSeconds} s` },
				{ name: 'File', value: `${TUTORIAL_FOLDER}/${stage.id}.strudel` },
			];
			return {
				id: `tutorial:${stage.id}`,
				kind: 'tutorial',
				label: `${stage.chapter}.${stage.index} ${stage.title}`,
				detail: lock ? 'locked' : done ? starText(done.stars) : undefined,
				category: 'tutorial',
				place: 'builtin',
				group: `${chapter.chapter} ${chapter.title}`,
				groupRank: chapter.chapter,
				tags: ['Tutorial/' + chapter.title],
				text: [stage.title, stage.brief, chapter.title, 'tutorial'].join(' ').toLowerCase(),
				description: stage.brief,
				fields,
			} satisfies CatalogItem;
		});
	}

	/** Plain data for the integration test. */
	state(document?: vscode.TextDocument): {
		progress: TutorialProgress;
		stage?: string;
		attempt?: Attempt;
		hud?: TutorialHud;
		view?: TutorialView;
		files: string[];
		/** Chapters the guided tour has not opened yet. */
		locked: number[];
	} {
		const stage = document && this.stageOf(document);
		return {
			progress: this.progress,
			locked: CHAPTERS.filter((c) => this.host.lockOf(c.chapter)).map((c) => c.chapter),
			...(stage ? { stage: stage.id, attempt: this.attempts.get(stage.id), hud: this.hud(stage), view: this.views.get(document!.uri.toString()) } : {}),
			files: [...this.attempts.keys()].flatMap((id) => {
				const s = stageById(id);
				const uri = s && this.uriOf(s);
				return uri ? [vscode.workspace.asRelativePath(uri)] : [];
			}),
		};
	}

	/** Forgets the progress, the attempts and the par override. For the integration test's clean-up. */
	async resetProgress(): Promise<void> {
		this.dispose();
		this.attempts.clear();
		this.results.clear();
		this.lastEvent.clear();
		this.views.clear();
		this.parOverride = undefined;
		this.progress = readProgress(undefined);
		await this.context.globalState.update(PROGRESS_KEY, undefined);
		this.host.itemsChanged();
	}
}
