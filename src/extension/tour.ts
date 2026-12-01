// The guided tour (src/shared/tour.ts): its song as a file under `tutorial/`, the step shown, the callout sent to the
// page that holds the target, and the progress in globalState. A step is met by an edit of the song or by a message a
// page sends anyway (tourPages.ts hears every page). See "Guided tour" in doc/ARCHITECTURE.md.
import * as vscode from 'vscode';
import type { CatalogItem } from '../shared/catalog';
import { lf } from '../shared/sync';
import {
	codeMet,
	fixCode,
	flatSteps,
	lineOffset,
	messageMet,
	passStep,
	readTour,
	readTourMessage,
	sectionOfChapter,
	stepBack,
	TOUR_KEY,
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
	private checkTimer: ReturnType<typeof setTimeout> | undefined;
	/** The song is looked at once a second while the tour runs: a change event can be missed. */
	private poll: ReturnType<typeof setInterval> | undefined;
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
		this.disposables.push(
			pages.onMessage((page, message) => this.heard(page, message)),
			vscode.workspace.onDidChangeTextDocument((event) => {
				if (this.active && event.contentChanges.length && this.isSong(event.document.uri)) this.checkSoon(event.document);
			}),
		);
	}

	dispose(): void {
		clearInterval(this.poll);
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
		clearInterval(this.poll);
		this.poll = setInterval(() => {
			const document = this.songDocument();
			if (document) this.check(document);
		}, 1000);
		await vscode.commands.executeCommand('vscode.openWith', uri, 'strdltn.editor');
		this.output.appendLine(`tour: started at step ${this.progress.step + 1}`);
		await this.show(true);
		return uri;
	}

	stop(): void {
		this.active = false;
		clearInterval(this.poll);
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
		if (messageMet(here.step.until, page.view, message)) this.met();
	}

	/** A button of the bubble, or the same through the API. */
	async action(action: 'skip' | 'back' | 'stop'): Promise<void> {
		if (action === 'stop') return this.stop();
		if (action === 'back') {
			this.clearTimers();
			this.save(stepBack(this.progress));
			return this.show(false);
		}
		await this.pass('skip');
	}

	private checkSoon(document: vscode.TextDocument): void {
		clearTimeout(this.checkTimer);
		this.checkTimer = setTimeout(() => this.check(document), 300);
	}

	private check(document: vscode.TextDocument): void {
		const here = this.current();
		if (this.active && here && !this.meeting && codeMet(here.step.until, lf(document.getText()))) this.met();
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
		if (how === 'skip') await this.writeFix(here.step);
		const before = this.progress;
		this.save(passStep(before, TOUR_SECTIONS, how));
		const opened = this.progress.sections.filter((s) => !before.sections.includes(s));
		if (opened.length) this.sectionDone(opened);
		if (this.progress.finished && !before.finished) return this.finish();
		await this.show(true);
	}

	/** Skip of a code step writes what it asked for, through the open document so the editors follow. */
	private async writeFix(step: TourStep): Promise<void> {
		const uri = this.uri();
		const document = uri && vscode.workspace.textDocuments.find((d) => d.uri.toString() === uri.toString());
		const fixed = document && fixCode(step, lf(document.getText()));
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
		if (step.open) await this.actions.open(step.open);
		const document = this.songDocument();
		if (step.part && document) this.actions.showPart(document, step.part);
		this.send(step);
		if (forward && document) this.check(document);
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

	private dockUnlessFound(step: TourStep, callout: TourCallout): void {
		if (Object.values(this.shown).some((s) => s?.step === step.id && s.found)) return;
		this.output.appendLine(`tour: ${step.id}: no page shows ${step.target.selector ?? 'the line'}, the bubble docks in the song's tab`);
		const docked = { ...callout, docked: true, where: step.target.where ?? `strdltn::${step.target.view}` };
		// The pages of the target's view keep a ring on it: the bubble went to the song's tab, as it would have covered it.
		const ring = { ...callout, ringOnly: true };
		for (const page of this.pages.all()) this.pages.post(page, { type: 'tourCallout', callout: this.wants(page, 'editor') ? docked : this.wants(page, step.target.view) ? ring : null });
	}

	/** A page that was not ready, or drew again from scratch, gets the step shown now. */
	private sendTo(page: TourPage): void {
		const here = this.current();
		if (!here) return;
		const callout = this.callout(here.step);
		const view = callout.docked ? 'editor' : here.step.target.view;
		if (this.wants(page, view)) this.pages.post(page, { type: 'tourCallout', callout });
	}

	private drawn(page: TourPage, shown: { step: string; found: boolean; docked: boolean }): void {
		this.shown[page.view] = shown;
		// The page of the target could not place the bubble (it would cover the target, or the target went): dock it
		// now rather than wait for the timer, which only looks once.
		const here = this.current();
		if (here && shown.step === here.step.id && !shown.found && !shown.docked && page.view === here.step.target.view) {
			clearTimeout(this.dockTimer);
			this.dockUnlessFound(here.step, this.callout(here.step));
		}
	}

	private clearTimers(): void {
		clearTimeout(this.meeting);
		clearTimeout(this.dockTimer);
		clearTimeout(this.checkTimer);
		this.meeting = this.dockTimer = this.checkTimer = undefined;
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
	state(): { active: boolean; progress: TourProgress; step?: string; shown: GuidedTour['shown']; unlocked: number[] } {
		return { active: this.active, progress: this.progress, step: this.current()?.step.id, shown: { ...this.shown }, unlocked: unlockedChapters(this.progress, TOUR_SECTIONS) };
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
