// The part of the API (api.ts) for the tutorial game and the guided tour. Only the integration test uses it.
import { type Place, uriOf } from '#host';
import * as vscode from 'vscode';
import { lf } from '../shared/sync';
import type { TourButton, TourView } from '../shared/tour';
import type { TutorialAction } from '../shared/tutorial';
import type { Session } from './session';
import type { GuidedTour } from './tour';
import { tourPages } from './tourPages';
import type { TutorialGame, VerifyOutcome } from './tutorial';

export interface TutorialApi {
	/**
	 * The tutorial game (#6d). `tutorialOpen` opens stage `id` (`1-1`) as `tutorial/<id>.strudel` in the Strudel editor,
	 * from its starter when the file is missing or `reset`, and waits until its page is ready: the file's `uri` and `text`.
	 * It opens a stage the guided tour has not unlocked yet too.
	 */
	tutorialOpen(id: string, reset?: boolean): Promise<{ uri: string; text: string } | undefined>;
	/**
	 * Verify of the stage file `uri` without playing it: `stage`, `passed`, `result` (`passed`, `results` of `label`,
	 * `ok`, `message`, `line`, and `failed`), `points` (on the first pass), `score`, `streak`, `error` (the engine's).
	 */
	tutorialVerify(uri: Place): Promise<VerifyOutcome | undefined>;
	/** A HUD button (`hint`, `next`, `retry`, `hardcore`, `sfx`; `verify` as above) on the stage file `uri`; returns `tutorialState(uri)`. */
	tutorialAction(uri: Place, action: TutorialAction): Promise<ReturnType<TutorialGame['state']>>;
	/** Hardcore on or off for every stage; `parSeconds` replaces every stage's par time (0 gives them back). Starts the clock of the open stage `uri`. */
	tutorialHardcore(on: boolean, parSeconds?: number, uri?: Place): ReturnType<TutorialGame['state']>;
	/**
	 * `progress` (what globalState keeps: `score`, `streak`, `bestStreak`, `hardcoreStreak`, `hardcore`, `sfx`, `stages`
	 * by id with `stars`, `best`, `bestSeconds`, `hardcore`, `passes`), and for a stage file `uri`: `stage`, `attempt`
	 * (`fails`, `hints`, `passed`, `deadline`, `parSeconds`, `timedOut`), `hud` (what the host sent the page) and `view`
	 * (what the page drew: `wash` 'fail' | 'pass' | 'none', `message`, `line`, `collapsed`, `secondsLeft`, `sfx`).
	 * `files`: the stage files of this session.
	 */
	tutorialState(uri?: Place): ReturnType<TutorialGame['state']>;
	/** Forgets the progress in globalState and every attempt. The files stay. */
	tutorialReset(): Promise<void>;
	/** `strdltn.tour.start`, and waits until the song's page is ready: the song's `uri` and `text`. `restart` starts at step 1. */
	tourStart(restart?: boolean): Promise<{ uri: string; text: string } | undefined>;
	/** A button of the bubble: `skip`, `back`, `stop` (the tour), `play`, `halt` (the song), `solution`; returns `tourState()`. */
	tourAction(action: TourButton): Promise<ReturnType<GuidedTour['state']>>;
	/**
	 * `active`, `progress` (`step`, `sections` done, `met`, `finished`), `step` (the id shown), `shown` (by view, what its
	 * page drew for the step: `step`, `found`, `docked`), `unlocked` (the game's chapters the tour opened) and `note`
	 * (why the last check of a code step did not pass).
	 */
	tourState(): ReturnType<GuidedTour['state']>;
	/** A message as a page of `view` sends it, to every listener of the tour, for a step that waits on a click. */
	tourHeard(view: TourView, message: unknown): ReturnType<GuidedTour['state']>;
	/** Forgets the tour's progress; the chapters of the game lock again. The song stays. */
	tourReset(): Promise<void>;
}

export interface TutorialApiDeps {
	sessions: Set<Session>;
	tutorial: TutorialGame;
	tour: GuidedTour;
}

/** Until the Strudel editor of `uri` is ready, at most 30 s; then its text. */
async function readyText(d: TutorialApiDeps, uri: Place): Promise<{ uri: string; text: string }> {
	for (let i = 0; i < 300 && ![...d.sessions].some((s) => s.document.uri.toString() === uri.key && s.ready); i++) await new Promise((resolve) => setTimeout(resolve, 100));
	return { uri: uri.key, text: lf((await vscode.workspace.openTextDocument(uriOf(uri))).getText()) };
}

const openDocument = (uri: Place | undefined) => uri && vscode.workspace.textDocuments.find((doc) => doc.uri.toString() === uri.key);

export function tutorialApi(d: TutorialApiDeps): TutorialApi {
	return {
		tutorialOpen: async (id, reset) => {
			const uri = await d.tutorial.open(id, { reset, anyLock: true });
			return uri && readyText(d, uri);
		},
		tutorialVerify: async (uri) => d.tutorial.verify(await vscode.workspace.openTextDocument(uriOf(uri))),
		tutorialAction: async (uri, action) => {
			const document = await vscode.workspace.openTextDocument(uriOf(uri));
			await d.tutorial.action(document, action);
			return d.tutorial.state(document);
		},
		tutorialHardcore: (on, parSeconds, uri) => {
			const document = openDocument(uri);
			d.tutorial.setHardcore(on, document && d.tutorial.stageOf(document), parSeconds ?? 0);
			return d.tutorial.state(document);
		},
		tutorialState: (uri) => d.tutorial.state(openDocument(uri)),
		tutorialReset: () => d.tutorial.resetProgress(),
		tourStart: async (restart) => {
			const uri = await d.tour.start({ restart });
			return uri && readyText(d, uri);
		},
		tourAction: async (action) => {
			await d.tour.action(action);
			return d.tour.state();
		},
		tourState: () => d.tour.state(),
		tourHeard: (view, message) => {
			tourPages.heard(view, message, d.tour.uri());
			return d.tour.state();
		},
		tourReset: () => d.tour.reset(),
	};
}
