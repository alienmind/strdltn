// A song whose instruments are all inside one `arrange(...)` shows as one track. When such a song comes to the front or
// is pasted in, the user is asked whether to split it into a track per instrument (src/shared/reorganize.ts). Nothing is
// written without a yes, nor when the engine finds that the new code plays one note more, less or different.
import * as vscode from 'vscode';
import { Answers } from '../shared/answers';
import { singleEdit } from '../shared/clipEdit';
import type { FromWebview } from '../shared/protocol';
import { planReorganize, type ReorganizePlan, worthReorganizing } from '../shared/reorganize';
import { lf } from '../shared/sync';
import type { Session } from './session';
import { applyEdits } from './textEdits';

type Compared = Extract<FromWebview, { type: 'songCompared' }>;

export type SplitResult = { tracks: string[]; notes: number } | { refused: string };

export interface SplitActions {
	engineFor(document: vscode.TextDocument): Promise<Session | undefined>;
	front(): vscode.TextDocument | undefined;
	stop(document: vscode.TextDocument): void;
}

/** The songs, by URI, that the user said not to ask about again. */
const NEVER_KEY = 'strdltn.splitSong.never';
/** An insert of this many characters is a pasted song, not typing. */
const PASTED = 400;
/** Both versions are evaluated and every note of them is read. */
const ANSWER_TIME = 60000;

const SPLIT = 'Split into tracks';
const STOP_AND_SPLIT = 'Stop and split';
const NEVER = 'Not for this song';

export class SongSplit {
	/** The answers of the engines to `compareSong`. */
	readonly answers = new Answers<Compared>();
	/** The songs asked about since the window opened: once each, also after an undo. */
	private readonly asked = new Set<string>();

	constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly output: vscode.OutputChannel,
		private readonly actions: SplitActions,
	) {}

	register(): vscode.Disposable[] {
		return [
			vscode.commands.registerCommand('strdltn.splitSong', () => this.command()),
			vscode.workspace.onDidChangeTextDocument((event) => {
				if (event.contentChanges.some((change) => change.text.length >= PASTED) && event.document === this.actions.front()) this.fronted(event.document);
			}),
			vscode.workspace.onDidCloseTextDocument((document) => this.asked.delete(document.uri.toString())),
		];
	}

	/** A song came to the front, or was pasted: asks once whether to split it, when it can be. */
	fronted(document: vscode.TextDocument): void {
		const uri = document.uri.toString();
		if (this.asked.has(uri) || this.never().includes(uri) || !document.uri.path.endsWith('.strudel')) return;
		const plan = worthReorganizing(lf(document.getText()));
		if (!plan) return;
		this.asked.add(uri);
		void this.ask(document, plan);
	}

	private never(): string[] {
		return this.context.workspaceState.get<string[]>(NEVER_KEY, []);
	}

	private async ask(document: vscode.TextDocument, plan: ReorganizePlan): Promise<void> {
		const name = document.uri.path.split('/').pop();
		const choice = await vscode.window.showInformationMessage(`${name} plays ${plan.tracks.length} instruments inside one track. Split it into ${plan.tracks.length} tracks, with their clips in the Arrangement? The notes stay the same, and Undo takes it back.`, SPLIT, NEVER);
		if (choice === SPLIT) await this.split(document);
		else if (choice === NEVER) await this.context.workspaceState.update(NEVER_KEY, [...this.never(), document.uri.toString()]);
	}

	private async command(): Promise<void> {
		const document = this.actions.front() ?? vscode.window.activeTextEditor?.document;
		if (!document?.uri.path.endsWith('.strudel')) return void vscode.window.showInformationMessage('strdltn: open a .strudel song to split it into tracks.');
		await this.split(document);
	}

	/** Writes the song split into tracks, as one undo step, when its notes stay the same. */
	async split(document: vscode.TextDocument): Promise<SplitResult> {
		// Planned again: the song may have changed since the question was shown.
		const text = lf(document.getText());
		const plan = planReorganize(text);
		if ('refused' in plan) return this.refuse(plan.refused);
		const session = await this.actions.engineFor(document);
		if (!session) return this.refuse('the song has no engine to compare the notes with');
		if (session.started && !(await this.stop(document, session))) return { refused: 'the song plays' };
		const compared = await vscode.window.withProgress({ location: vscode.ProgressLocation.Window, title: 'strdltn: comparing the notes' }, () => this.compare(session, plan));
		if (compared?.error) return this.refuse(compared.error);
		if (!compared?.notes || compared.different === undefined) return this.refuse(compared ? 'the song plays no notes to compare' : 'the engine did not answer');
		if (compared.different) return this.refuse(`${compared.different} of its notes would change`);
		if (lf(document.getText()) !== text) return this.refuse('the song was edited in the meantime: try again');
		if (!(await applyEdits(document, text, { edits: [singleEdit(text, plan.code)] }))) return this.refuse('VS Code did not take the edit');
		this.output.appendLine(`split song: ${vscode.workspace.asRelativePath(document.uri)}: ${plan.tracks.length} tracks (${plan.tracks.join(', ')}), ${compared.notes} notes compared over ${plan.bars} bars, none different`);
		void vscode.window.showInformationMessage(`strdltn: split into ${plan.tracks.length} tracks. All ${compared.notes} notes are the same. Undo takes it back.`);
		return { tracks: plan.tracks, notes: compared.notes };
	}

	/** A playing song is stopped only when the user says so. */
	private async stop(document: vscode.TextDocument, session: Session): Promise<boolean> {
		const choice = await vscode.window.showInformationMessage('strdltn: the song must be stopped to compare its notes.', STOP_AND_SPLIT);
		if (choice !== STOP_AND_SPLIT) return false;
		this.actions.stop(document);
		for (let i = 0; session.started && i < 50; i++) await new Promise((resolve) => setTimeout(resolve, 50));
		return true;
	}

	private compare(session: Session, plan: ReorganizePlan): Promise<Compared | undefined> {
		return this.answers.ask((id) => {
			if (session.ready) session.post({ type: 'compareSong', id, code: plan.code, cycles: plan.bars });
			return session.ready;
		}, ANSWER_TIME);
	}

	private refuse(reason: string): SplitResult {
		this.output.appendLine(`split song: not done: ${reason}`);
		void vscode.window.showWarningMessage(`strdltn: the song is not split: ${reason}. Nothing was changed.`);
		return { refused: reason };
	}
}
