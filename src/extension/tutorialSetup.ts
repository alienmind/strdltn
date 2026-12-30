// The tutorial game and the guided tour made and wired together: the game asks the tour which chapters are open, the
// tour opens the views its steps need, and their commands. Kept out of activate(), which only calls this.
import * as vscode from 'vscode';
import { Answers } from '../shared/answers';
import { STAGES } from '../shared/levels';
import type { FromWebview } from '../shared/protocol';
import { lf } from '../shared/sync';
import type { TourOpen } from '../shared/tour';
import type { SongProbe } from '../shared/tutorial';
import type { BrowserView } from './browser';
import type { DevicesView } from './devices';
import type { RackHost } from './rack';
import type { Session } from './session';
import type { Place } from './surface';
import type { FadersSight } from './fadersSight';
import { GuidedTour } from './tour';
import { tourPages } from './tourPages';
import { TutorialGame } from './tutorial';

export interface TutorialDeps {
	context: vscode.ExtensionContext;
	output: vscode.OutputChannel;
	sessions: Set<Session>;
	/** The engine of a song, opened in the Strudel editor when no tab has it. */
	engineFor(document: vscode.TextDocument): Promise<Session | undefined>;
	/** The Strudel editor in front. */
	frontEditor(): Session | undefined;
	browser: BrowserView;
	rack: RackHost;
	devices: DevicesView;
	mixerPlace: Place;
	fadersSight: FadersSight;
}

export interface Tutorials {
	tutorial: TutorialGame;
	tour: GuidedTour;
	/** Answers of the engines to `tutorialQuery`, by id. */
	answers: Answers<Extract<FromWebview, { type: 'tutorialHaps' }>>;
}

export function setupTutorials(d: TutorialDeps): Tutorials {
	const answers = new Answers<Extract<FromWebview, { type: 'tutorialHaps' }>>();
	const rows = () => d.browser.setTutorial([tour.item(), ...tutorial.items()]);
	const probe = async (document: vscode.TextDocument, cycles: number): Promise<SongProbe | undefined> => {
		const session = await d.engineFor(document);
		// A first evaluation loads the default sound packs first; 20 s is the wait of a slow network.
		const answer = await answers.ask((id) => !!session?.tutorialQuery(id, cycles), 20000);
		if (!answer) return undefined;
		return { code: lf(document.getText()), cycles, cps: answer.cps, parts: answer.parts ?? [], ...(answer.error ? { error: answer.error } : {}), ...(answer.errorFrom !== undefined ? { errorFrom: answer.errorFrom } : {}) };
	};
	const tutorial: TutorialGame = new TutorialGame(d.context, d.output, {
		probe,
		sendHud: (document, hud) => {
			for (const session of d.sessions) if (session.document === document && session.mode === 'editor') session.tutorialHud(hud);
		},
		itemsChanged: rows,
		hasPage: (uri) => [...d.sessions].some((s) => s.mode === 'editor' && s.document.uri.toString() === uri.toString()),
		lockOf: (chapter) => (tour.unlocked(chapter) ? undefined : tour.sectionFor(chapter)),
	});
	const tour: GuidedTour = new GuidedTour(d.context, d.output, tourPages, {
		open: (view) => openView(d, view),
		// The Rack and the Faders also follow the editor's cursor: the cursor goes to the part too, or the next caret
		// report would take them back to the part the cursor was on.
		showPart: (document, part) => {
			d.fadersSight.selectPart(document, part);
			if (d.rack.select(document, part)) void d.rack.handle({ type: 'rackReveal' });
		},
		unlocksChanged: rows,
		playGame: async () => {
			const stage = tutorial.firstOpen();
			if (stage) await tutorial.open(stage.id);
		},
		probe,
		transport: async (document, play) => {
			const session = await d.engineFor(document);
			if (play) session?.play();
			else session?.stop();
		},
	});
	d.context.subscriptions.push(tutorial, tour, ...registerCommands(d, tutorial, tour));
	rows();
	return { tutorial, tour, answers };
}

/** A view a step of the tour needs, shown only when it is not on screen, without taking the keyboard from the song. */
async function openView(d: TutorialDeps, view: TourOpen): Promise<void> {
	try {
		if (view === 'devices' && !d.devices.visible) await d.devices.place.reveal();
		if (view === 'mixer' && !d.mixerPlace.visible) await d.mixerPlace.reveal();
		// The song's tab may be on its code, after a Skip of the step that switches it.
		if (view === 'session') await vscode.commands.executeCommand('strdltn.view.session');
		if (view !== 'browser') return;
		await vscode.commands.executeCommand('strdltn.browser.focus');
		// The step is about sounds: the Library shows them, as a click on Sounds in its tree would.
		d.browser.show({ category: 'sounds', group: undefined });
	} catch (error) {
		// The panels can be hidden by the user (strdltn.showPanels): the bubble then says where in words.
		d.output.appendLine(`tour: could not show ${view}: ${String(error)}`);
	}
}

function registerCommands(d: TutorialDeps, tutorial: TutorialGame, tour: GuidedTour): vscode.Disposable[] {
	return [
		vscode.commands.registerCommand('strdltn.tutorial.open', async (arg?: string | { id?: string }) => {
			let id = typeof arg === 'string' ? arg : arg?.id;
			if (!id) {
				const progress = tutorial.state().progress.stages;
				const pick = await vscode.window.showQuickPick(
					STAGES.map((s) => ({ label: `${s.chapter}.${s.index} ${s.title}`, description: progress[s.id] ? '*'.repeat(progress[s.id]?.stars ?? 0) : tour.unlocked(s.chapter) ? '' : 'locked', detail: s.brief, id: s.id })),
					{ title: 'strdltn: Play a tutorial stage', matchOnDetail: true },
				);
				id = pick?.id;
			}
			if (id) await tutorial.open(id);
		}),
		// Ctrl+Alt+V. In the Strudel editor its page plays the code first, as the HUD's Verify button does.
		vscode.commands.registerCommand('strdltn.tutorial.verify', async () => {
			const front = d.frontEditor();
			if (front && tutorial.stageOf(front.document)) return front.tutorialVerify();
			const native = vscode.window.activeTextEditor;
			if (native && tutorial.stageOf(native.document)) return void (await tutorial.verify(native.document));
			void vscode.window.showInformationMessage('strdltn: Verify works in a tutorial stage. Run "strdltn: Play a tutorial stage" to start one.');
		}),
		vscode.commands.registerCommand('strdltn.tour.start', () => tour.start()),
	];
}
