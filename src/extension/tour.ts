// The guided tour (src/shared/tour.ts): its song as a file under `tutorial/`, the step shown, the callout sent to the
// page that holds the target, and the progress in globalState. A code step is met when the song is evaluated (Play on
// the bubble, Ctrl+Enter) and the engine's probe passes; a view step by a message a page sends anyway (tourPages.ts
// hears every page). See "Guided tour" in doc/ARCHITECTURE.md.
import * as vscode from 'vscode';
import type { CatalogItem } from '../shared/catalog';
import type { SongProbe } from '../shared/tutorial';
import { lf } from '../shared/sync';
import {
	codeMet,
	fixCode,
	flatSteps,
	judgeCode,
	lineOffset,
	messageMet,
	passStep,
	readTour,
	readTourMessage,
	sectionOfChapter,
	solveCode,
	stepBack,
	TOUR_KEY,
	type TourButton,
	type TourCallout,
	type TourOpen,
	type TourProgress,
	type TourStep,
	type TourView,
	unlockedChapters,
} from '../shared/tour';
import { TOUR_FILE, TOUR_SECTIONS, TOUR_SONG } from '../shared/tourSteps';
import { TUTORIAL_FOLDER } from './tutorial';
import type { TourPage, TourPages } from './tourPages';

export interface TourActions {
	/** Shows a view a step needs, when it is not on screen. */
	open(view: TourOpen): Promise<void>;
	/** The Rack shows this part of the song. */
	showPart(document: vscode.TextDocument, part: string): void;
	/** A section finished: the game's rows open a chapter. */
	unlocksChanged(): void;
	/** Opens the first stage of the game not passed yet. */
	playGame(): Promise<void>;
	/** What the engine plays for the song now, as the game's Verify reads it. */
	probe(document: vscode.TextDocument, cycles: number): Promise<SongProbe | undefined>;
	/** Plays (evaluates, as Ctrl+Enter) or stops the song. */
	transport(document: vscode.TextDocument, play: boolean): Promise<void>;
}

/** How long the green "Done." stays before the next step. */
const MET_MS = 1200;
/** How long the pages of the target have to find it before the bubble docks in the song's tab. */
const DOCK_MS = 1500;
const STEPS = flatSteps(TOUR_SECTIONS);

export class GuidedTour implements vscode.Disposable {
	private progress: TourProgress;
	private active = false;
	/** A code step is checked on entry when the tour comes forward to it, not when it comes Back. */
	private meeting: ReturnType<typeof setTimeout> | undefined;
	private dockTimer: ReturnType<typeof setTimeout> | undefined;
	/** A probe of the engine is running for the step of this id. */
	private judging: string | undefined;
	/** Why the last check of the step shown did not pass, drawn in the bubble until the next check. */
	private note: string | undefined;
	/** The step whose bubble went to another page: reports of the target's page are not acted on again. */
	private dockedStep: string | undefined;
	/** What each page drew for the step shown, by view. For the integration test. */
	private shown: Partial<Record<TourView, { step: string; found: boolean; docked: boolean }>> = {};
	private readonly disposables: vscode.Disposable[] = [];

	constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly output: vscode.OutputChannel,
		private readonly pages: TourPages,
		private readonly actions: TourActions,
	) {
		this.progress = readTour(context.globalState.get(TOUR_KEY), STEPS.length);
		this.disposables.push(pages.onMessage((page, message) => this.heard(page, message)));
	}

	dispose(): void {
		this.clearTimers();
		for (const d of this.disposables) d.dispose();
	}

	/** The song of the tour: `tutorial/tour.strudel` of the first workspace folder. */
	uri(): vscode.Uri | undefined {
		const root = vscode.workspace.workspaceFolders?.[0]?.uri;
		return root && vscode.Uri.joinPath(root, TUTORIAL_FOLDER, TOUR_FILE);
	}

	private isSong(uri: vscode.Uri | string | undefined): boolean {
		return !!uri && uri.toString() === this.uri()?.toString();
	}

	/** Chapters of the game the finished sections opened. */
	unlocked(chapter: number): boolean {
		return unlockedChapters(this.progress, TOUR_SECTIONS).includes(chapter);
	}

	/** The section that opens `chapter`, for the message on a locked stage. */
	sectionFor(chapter: number): string | undefined {
		return sectionOfChapter(chapter, TOUR_SECTIONS)?.title;
	}

	/** Opens the song (written from the start when it is missing) and shows the step where the tour was left. */
	async start(options: { restart?: boolean } = {}): Promise<vscode.Uri | undefined> {
		const uri = this.uri();
		if (!uri) {
			void vscode.window.showInformationMessage('strdltn: open a folder first. The tour writes its song into a tutorial/ folder there.');
			return undefined;
		}
		const exists = await vscode.workspace.fs.stat(uri).then(
			() => true,
			() => false,
		);
		if (!exists) {
			await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(uri, '..'));
			await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(TOUR_SONG));
		}
		if (options.restart || this.progress.finished) this.save({ ...this.progress, step: 0, finished: false });
		this.active = true;
		await vscode.commands.executeCommand('vscode.openWith', uri, 'strdltn.editor');
		this.output.appendLine(`tour: started at step ${this.progress.step + 1}`);
		await this.show(true);
		return uri;
	}

	stop(): void {
		this.active = false;
		this.clearTimers();
		for (const page of this.pages.all()) this.pages.post(page, { type: 'tourCallout', callout: null });
	}

	/** The song tab switched to the code, the Arrangement or the Session: the editor's page hears it from the host. */
	viewMode(document: vscode.TextDocument, mode: string): void {
		const page = this.pages.all().find((p) => p.view === 'editor' && this.isSong(p.uri) && p.uri === document.uri.toString());
		if (page) this.heard(page, { type: 'viewMode', mode });
	}

	private current(): { step: TourStep; section: { title: string } } | undefined {
		return STEPS[this.progress.step];
	}

	private heard(page: TourPage, message: unknown): void {
		if (!this.active) return;
		const tour = readTourMessage(message);
		if (tour?.type === 'tourAction') return void this.action(tour.action);
		if (tour?.type === 'tourShown') return this.drawn(page, tour);
		const type = (message as { type?: unknown } | null)?.type;
		if (type === 'ready') return this.sendTo(page);
		const here = this.current();
		if (!here || this.meeting || (page.view === 'editor' && !this.isSong(page.uri))) return;
		if (messageMet(here.step.until, page.view, message)) return this.met();
		const document = this.songDocument();
		if (type === 'evaluated' && page.view === 'editor' && here.step.until.kind === 'code' && document) void this.judge(document);
	}

	/** A button of the bubble, or the same through the API. */
	async action(action: TourButton): Promise<void> {
		if (action === 'stop') return this.stop();
		const document = this.songDocument();
		if (action === 'play' || action === 'halt') return document && this.actions.transport(document, action === 'play');
		if (action === 'solution') return this.writeCode((step, code) => solveCode(step, code));
		if (action === 'back') {
			this.clearTimers();
			this.save(stepBack(this.progress));
			return this.show(false);
		}
		await this.pass('skip');
	}

	/**
	 * A code step checked against what the engine makes of the song: the text, an evaluation without error, sound, and
	 * the step's `hears`. Not on every edit: a half typed line is not a mistake, and the step asks for the song to play.
	 */
	private async judge(document: vscode.TextDocument): Promise<void> {
		const here = this.current();
		if (!here || here.step.until.kind !== 'code' || this.judging === here.step.id) return;
		this.judging = here.step.id;
		const probe = await this.actions
			.probe(document, 2)
			.catch((error: unknown) => {
				this.output.appendLine(`tour: the probe of ${here.step.id} failed: ${String(error)}`);
				return undefined;
			})
			.finally(() => (this.judging = undefined));
		if (!this.active || this.meeting || this.current()?.step.id !== here.step.id) return;
		const result = probe ? judgeCode(here.step.until, probe) : { ok: false, note: 'The engine did not answer. Press Play again.' };
		this.output.appendLine(`tour: ${here.step.id} checked: ${result.ok ? 'met' : result.note}`);
		if (result.ok) return this.met();
		this.note = result.note;
		this.send(here.step);
	}

	/** The step is met: the bubble says so, then the next step. */
	private met(): void {
		const here = this.current();
		if (!here) return;
		this.output.appendLine(`tour: ${here.step.id} met`);
		this.send(here.step, { met: true });
		this.meeting = setTimeout(() => {
			this.meeting = undefined;
			void this.pass('met');
		}, MET_MS);
	}

	private async pass(how: 'met' | 'skip'): Promise<void> {
		const here = this.current();
		if (!here) return;
		this.clearTimers();
		if (how === 'skip') await this.writeCode(fixCode);
		const before = this.progress;
		this.save(passStep(before, TOUR_SECTIONS, how));
		const opened = this.progress.sections.filter((s) => !before.sections.includes(s));
		if (opened.length) this.sectionDone(opened);
		if (this.progress.finished && !before.finished) return this.finish();
		await this.show(true);
	}

	/** Skip (the fix) or Solution of a code step writes what it asks for, through the open document so the editors follow. */
	private async writeCode(write: (step: TourStep, code: string) => string | undefined): Promise<void> {
		const here = this.current();
		const document = this.songDocument();
		const fixed = here && document && write(here.step, lf(document.getText()));
		if (!document || fixed === undefined) return;
		const edit = new vscode.WorkspaceEdit();
		edit.replace(document.uri, new vscode.Range(0, 0, document.lineCount, 0), fixed);
		await vscode.workspace.applyEdit(edit);
	}

	private sectionDone(ids: string[]): void {
		this.actions.unlocksChanged();
		for (const id of ids) {
			const section = TOUR_SECTIONS.find((s) => s.id === id);
			this.output.appendLine(`tour: section ${id} done`);
			if (section?.chapter !== undefined) void vscode.window.showInformationMessage(`strdltn: chapter ${section.chapter} of the tutorial game is open: practice ${section.title} there as often as you like.`);
		}
	}

	private finish(): void {
		this.stop();
		this.output.appendLine('tour: finished');
		void vscode.window.showInformationMessage('strdltn: that was the tour. Every chapter of the tutorial game is open now.', 'Play the game').then((pick) => {
			if (pick) void this.actions.playGame();
		});
	}

	/** Shows the step: the view it needs, then the callout in the page of its target. `forward`: a code step met already passes. */
	private async show(forward: boolean): Promise<void> {
		const here = this.current();
		if (!this.active || !here) return;
		const { step } = here;
		this.shown = {};
		this.note = undefined;
		this.dockedStep = undefined;
		if (step.open) await this.actions.open(step.open);
		const document = this.songDocument();
		if (step.part && document) this.actions.showPart(document, step.part);
		this.send(step);
		// Code written ahead of the step (or kept after Back) is checked by the engine at once.
		if (forward && document && codeMet(step.until, lf(document.getText()))) void this.judge(document);
	}

	private songDocument(): vscode.TextDocument | undefined {
		return vscode.workspace.textDocuments.find((d) => this.isSong(d.uri));
	}

	private callout(step: TourStep, more: Partial<TourCallout> = {}): TourCallout {
		const section = STEPS[this.progress.step]?.section;
		const document = this.songDocument();
		const offset = step.target.line && document ? lineOffset(lf(document.getText()), step.target.line) : undefined;
		const hasTarget = offset !== undefined || !!step.target.selector;
		return {
			step: step.id,
			number: this.progress.step + 1,
			count: STEPS.length,
			section: section?.title ?? '',
			say: step.say,
			watch: step.watch,
			...(step.target.selector ? { selector: step.target.selector } : {}),
			...(offset !== undefined ? { offset } : {}),
			...(step.target.where ? { where: step.target.where } : {}),
			...(hasTarget ? {} : { docked: true }),
			canBack: this.progress.step > 0,
			...(step.until.kind === 'code' ? { code: true } : {}),
			...(step.solution ? { solution: step.solution.text } : {}),
			...(this.note ? { note: this.note } : {}),
			...more,
		};
	}

	/** The callout to the pages of the target's view, nothing to the others; docked in the song's tab when none finds it. */
	private send(step: TourStep, more: Partial<TourCallout> = {}): void {
		const callout = this.callout(step, more);
		const view = callout.docked ? 'editor' : step.target.view;
		for (const page of this.pages.all()) this.pages.post(page, { type: 'tourCallout', callout: this.wants(page, view) ? callout : null });
		clearTimeout(this.dockTimer);
		if (!callout.docked) this.dockTimer = setTimeout(() => this.dockUnlessFound(step, callout), DOCK_MS);
	}

	private wants(page: TourPage, view: TourView): boolean {
		return page.view === view && (view !== 'editor' || this.isSong(page.uri));
	}

	/**
	 * No page placed the bubble at the target: it docks in the song's tab, or, for a line of the code, in the Browser, as
	 * a bubble in the editor would cover the code. The target's page keeps a ring on it.
	 */
	private dockUnlessFound(step: TourStep, callout: TourCallout): void {
		if (Object.values(this.shown).some((s) => s?.step === step.id && s.found)) return;
		this.dock(step, callout, step.target.view === 'editor' ? 'browser' : 'editor');
	}

	/** The bubble docked in the pages of `wanted` (the song's tab when the Browser has no page); the target's page keeps a ring. */
	private dock(step: TourStep, callout: TourCallout, wanted: TourView): void {
		const into: TourView = wanted === 'browser' && !this.hasPage('browser') ? 'editor' : wanted;
		this.output.appendLine(`tour: ${step.id}: no page shows ${step.target.selector ?? 'the line'}, the bubble docks in ${into === 'editor' ? "the song's tab" : 'the Browser'}`);
		this.dockedStep = step.id;
		const docked = { ...callout, docked: true, where: step.target.where ?? (step.target.view === 'editor' ? 'the code of the song' : `strdltn::${step.target.view}`) };
		const ring = { ...callout, ringOnly: true };
		const ringed = (page: TourPage) => step.target.view !== into && this.wants(page, step.target.view);
		for (const page of this.pages.all()) this.pages.post(page, { type: 'tourCallout', callout: this.wants(page, into) ? docked : ringed(page) ? ring : null });
	}

	private hasPage(view: TourView): boolean {
		return this.pages.all().some((page) => page.view === view);
	}

	/** A page that was not ready, or drew again from scratch, gets the step shown now. */
	private sendTo(page: TourPage): void {
		const here = this.current();
		if (!here) return;
		if (this.dockedStep === here.step.id) return this.dockUnlessFound(here.step, this.callout(here.step));
		const callout = this.callout(here.step);
		const view = callout.docked ? 'editor' : here.step.target.view;
		if (this.wants(page, view)) this.pages.post(page, { type: 'tourCallout', callout });
	}

	private drawn(page: TourPage, shown: { step: string; found: boolean; docked: boolean }): void {
		this.shown[page.view] = shown;
		// The page of the target could not place the bubble (it would cover the target, or the target went): dock it
		// now rather than wait for the timer, which only looks once.
		const here = this.current();
		if (!here || shown.step !== here.step.id || shown.found || this.dockedStep === here.step.id) return;
		// The target's page could not place it; or the song's tab could not dock it beside the code.
		if (!shown.docked && page.view === here.step.target.view) {
			clearTimeout(this.dockTimer);
			this.dockUnlessFound(here.step, this.callout(here.step));
		} else if (shown.docked && page.view === 'editor') this.dock(here.step, this.callout(here.step), 'browser');
	}

	private clearTimers(): void {
		clearTimeout(this.meeting);
		clearTimeout(this.dockTimer);
		this.meeting = this.dockTimer = undefined;
	}

	private save(progress: TourProgress): void {
		this.progress = progress;
		void this.context.globalState.update(TOUR_KEY, progress);
	}

	/** The row of the tour in Reference > Tutorial, before the game's stages. */
	item(): CatalogItem {
		const done = this.progress.sections.length;
		return {
			id: 'tutorial:tour',
			kind: 'tutorial',
			label: 'Guided tour',
			detail: this.progress.finished ? 'done' : `${done} of ${TOUR_SECTIONS.length}`,
			category: 'tutorial',
			place: 'builtin',
			group: '0 Guided tour',
			groupRank: 0,
			tags: ['Tutorial/Tour'],
			text: ['guided tour', ...TOUR_SECTIONS.map((s) => s.title), 'tutorial'].join(' ').toLowerCase(),
			description: 'A walk through Strudel code and the views, one step at a time. Each section opens a chapter of the game.',
			fields: [
				{ name: 'Sections', value: TOUR_SECTIONS.map((s) => `${progressMark(this.progress, s.id)} ${s.title}`).join(', ') },
				{ name: 'File', value: `${TUTORIAL_FOLDER}/${TOUR_FILE}` },
			],
		};
	}

	/** Plain data for the integration test. */
	state(): { active: boolean; progress: TourProgress; step?: string; shown: GuidedTour['shown']; unlocked: number[]; note?: string } {
		const { active, progress, note } = this;
		return { active, progress, step: this.current()?.step.id, shown: { ...this.shown }, unlocked: unlockedChapters(progress, TOUR_SECTIONS), ...(note ? { note } : {}) };
	}

	/** Forgets the progress. For the integration test's clean-up. */
	async reset(): Promise<void> {
		this.stop();
		this.progress = readTour(undefined, STEPS.length);
		await this.context.globalState.update(TOUR_KEY, undefined);
		this.actions.unlocksChanged();
	}
}

const progressMark = (progress: TourProgress, section: string) => (progress.sections.includes(section) ? '[x]' : '[ ]');
