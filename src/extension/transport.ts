// Where a song plays and the commands that drive it: the Strudel editor (a custom editor), the stage of VS Code's text
// editor (in strdltn::Visuals), and Play, Stop, Record, Render and Render to .mid for the song in front.
import * as vscode from 'vscode';
import { DEFAULT_RENDER_CYCLES, renderCycles } from '../shared/render';
import type { Parts } from './parts';
import { Session } from './session';
import { EDITOR_VIEW_TYPE, isStrudel } from './songSessions';

export type TransportAction = 'play' | 'stop' | 'record' | 'render';

/** Play, Stop, Record or Render on one engine. A render takes the song's `// @length`, else the setting. */
export function transportOn(session: Session, action: TransportAction): void {
	if (action === 'play') return session.play();
	if (action === 'stop') return session.stop();
	if (action === 'record') return session.record();
	const fallback = vscode.workspace.getConfiguration('strdltn.render').get<number>('cycles', DEFAULT_RENDER_CYCLES);
	session.render(renderCycles(session.document.getText(), fallback));
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** How long the tabs must stay as they are before a stage without a tab of its song stops. */
const TABS_SETTLE_MS = 500;

export class Transport {
	/** A stage that is being opened. A second play in the meantime waits for it instead of opening another. */
	private openingStage: Promise<Session> | undefined;
	private tabsTimer: ReturnType<typeof setTimeout> | undefined;

	constructor(private readonly p: Parts) {}

	/** Stops the previews, a clip take (what was heard is written) and the engines given. */
	stopAll(...stopped: (Session | undefined)[]): void {
		this.p.browser.stopPreview();
		this.p.gallery.stopPreview();
		this.p.midi.stopPreview();
		// The song of a take stops with it, also when another song is the one in front.
		const recorded = this.p.clips.stopTakes();
		for (const session of new Set([...stopped, ...[...this.p.sessions.all].filter((s) => recorded.includes(s.document))])) session?.stop();
	}

	/** The engine of a song for Render to .mid: a tab that has it, else the song opened in the Strudel editor. */
	async engineFor(document: vscode.TextDocument): Promise<Session | undefined> {
		const all = [...this.p.sessions.all];
		let session = all.find((s) => s.document === document && s.ready) ?? all.find((s) => s.document === document);
		if (!session) {
			await vscode.commands.executeCommand('vscode.openWith', document.uri, EDITOR_VIEW_TYPE);
			session = [...this.p.sessions.all].find((s) => s.document.uri.toString() === document.uri.toString());
		}
		for (let i = 0; session && !session.ready && i < 300; i++) await pause(100);
		return session?.ready ? session : undefined;
	}

	/** The engine a command acts on, once its page is loaded: a record or render sent before then would be lost. */
	private async readySession(): Promise<Session | undefined> {
		const session = await this.commandSession();
		for (let i = 0; session && !session.ready && i < 100; i++) await pause(100);
		return session?.ready ? session : undefined;
	}

	/** The engine Play acts on: the Strudel editor in front, the stage of the text editor in front, or the only one. */
	private async commandSession(): Promise<Session | undefined> {
		return this.p.sessions.activeEditor() ?? (await this.stageForActiveTextEditor()) ?? this.p.sessions.only();
	}

	/** The song a Render to .mid is for: the one named, else the song in front, else the song the user was in last. */
	private async songForMidi(uri?: vscode.Uri | string): Promise<vscode.TextDocument | undefined> {
		if (uri) return vscode.workspace.openTextDocument(typeof uri === 'string' ? vscode.Uri.parse(uri) : uri);
		const native = vscode.window.activeTextEditor;
		return this.p.sessions.front()?.document ?? (native?.document.languageId === 'strudel' ? native.document : undefined) ?? this.p.sessions.last()?.document;
	}

	async stageForActiveTextEditor(): Promise<Session | undefined> {
		const editor = vscode.window.activeTextEditor;
		if (!editor || editor.document.languageId !== 'strudel') return undefined;
		const existing = this.p.sessions.find(editor.document.uri, 'stage');
		if (existing) return existing;
		return (this.openingStage ??= this.openStage(editor).finally(() => (this.openingStage = undefined)));
	}

	/**
	 * Opens the stage of a file in strdltn::Visuals, the view in the panel next to the Mixer.
	 * The stage of another file that had the view stops. The focus goes back to the code.
	 */
	private async openStage(editor: vscode.TextEditor): Promise<Session> {
		const surface = await this.p.visuals.take();
		const session = new Session(this.p.context, editor.document, surface, 'stage', this.p.host);
		this.p.sessions.all.add(session);
		this.p.status.update();
		await vscode.window.showTextDocument(editor.document, { viewColumn: editor.viewColumn, preserveFocus: false });
		return session;
	}

	/** The song in its Strudel editor: VS Code's text editor of it in front is switched in place, else the song opens. */
	async showStrudel(document: vscode.TextDocument): Promise<void> {
		if (vscode.window.activeTextEditor?.document === document) return this.toggleMode();
		await vscode.commands.executeCommand('vscode.openWith', document.uri, EDITOR_VIEW_TYPE);
	}

	/** The song in front from the Strudel editor to VS Code's text editor, or back. */
	async toggleMode(): Promise<void> {
		const strudel = this.p.sessions.activeEditor();
		const native = vscode.window.activeTextEditor;
		let uri: vscode.Uri;
		let target: string;
		let column: vscode.ViewColumn | undefined;
		if (strudel) {
			uri = strudel.document.uri;
			target = 'default';
			column = strudel.panel.viewColumn;
		} else if (native?.document.languageId === 'strudel') {
			uri = native.document.uri;
			target = EDITOR_VIEW_TYPE;
			column = native.viewColumn;
		} else {
			return;
		}
		await vscode.commands.executeCommand('vscode.openWith', uri, target, column);
		// openWith swaps the tab in place (measured in 1.130). If a build leaves the old
		// tab open, close it so the file is never shown twice.
		for (const group of vscode.window.tabGroups.all) {
			for (const tab of group.tabs) {
				const input = tab.input;
				const stale =
					target === 'default'
						? input instanceof vscode.TabInputCustom && input.viewType === EDITOR_VIEW_TYPE && input.uri.toString() === uri.toString()
						: input instanceof vscode.TabInputText && input.uri.toString() === uri.toString();
				if (stale) await vscode.window.tabGroups.close(tab, true);
			}
		}
	}

	/**
	 * The Strudel editor of a song takes over from the stage of the same song: two engines on one song would play it
	 * twice. The stage ends and its page is emptied, so a song that played there stops; the new tab plays on Ctrl+Enter.
	 */
	private openEditor(document: vscode.TextDocument, panel: vscode.WebviewPanel): void {
		const stage = this.p.sessions.find(document.uri, 'stage');
		if (stage?.started) this.p.output.appendLine(`[engines] ${vscode.workspace.asRelativePath(document.uri)}: opened in the Strudel editor, the stage stops`);
		stage?.panel.dispose();
		this.p.sessions.all.add(new Session(this.p.context, document, panel, 'editor', this.p.host));
		this.p.status.update();
	}

	/** Closing the last tab of a song stops its stage. Read a moment after the tabs change: a mode switch closes and opens the tab. */
	private closeStagesSoon(): void {
		clearTimeout(this.tabsTimer);
		this.tabsTimer = setTimeout(() => {
			for (const stage of this.p.sessions.stagesWithoutTab()) {
				this.p.output.appendLine(`[engines] ${vscode.workspace.asRelativePath(stage.document.uri)}: its last tab closed, the stage stops`);
				stage.panel.dispose();
			}
		}, TABS_SETTLE_MS);
	}

	/** The Strudel editor of a `.strudel` file: a page with its own engine. */
	registerEditor(): vscode.Disposable {
		return vscode.window.registerCustomEditorProvider(
			EDITOR_VIEW_TYPE,
			{
				resolveCustomTextEditor: (document, panel) => this.openEditor(document, panel),
			},
			// Without retainContextWhenHidden the webview is destroyed when its tab is
			// hidden, and the sound stops with it.
			{ webviewOptions: { retainContextWhenHidden: true }, supportsMultipleEditorsPerDocument: false },
		);
	}

	commands(): vscode.Disposable[] {
		const sessions = this.p.sessions;
		return [
			vscode.commands.registerCommand('strdltn.record', async () => {
				const session = await this.readySession();
				if (session) transportOn(session, 'record');
			}),
			vscode.commands.registerCommand('strdltn.render', async () => {
				const session = await this.readySession();
				if (session) transportOn(session, 'render');
			}),
			// The Command Palette, the Faders view's title and the song tab's title in Arrangement or Session: the whole song in front.
			vscode.commands.registerCommand('strdltn.renderMidi', async (arg?: { uri?: vscode.Uri | string; part?: string; cycles?: number }) => {
				const document = await this.songForMidi(arg?.uri);
				if (!document) return void vscode.window.showInformationMessage('strdltn: open a .strudel song to render it to .mid.');
				return this.p.midiExport.render(document, { part: arg?.part, cycles: arg?.cycles });
			}),
			vscode.commands.registerCommand('strdltn.play', async () => (await this.commandSession())?.play()),
			// Stop is for the song in front, in every engine it plays in. With nothing playing there, it is for the song
			// that plays in another tab, so the key always ends a sound you hear.
			vscode.commands.registerCommand('strdltn.stop', () => this.stopAll(...sessions.stopTargets())),
			vscode.commands.registerCommand('strdltn.stopAll', () => this.stopAll(...sessions.all)),
			// The click on the status bar item.
			vscode.commands.registerCommand('strdltn.togglePlay', () => {
				const session = sessions.front() ?? (isStrudel(vscode.window.activeTextEditor) ? undefined : sessions.playingElsewhere());
				if (session?.started) return this.stopAll(...sessions.stopTargets());
				return vscode.commands.executeCommand('strdltn.play');
			}),
			vscode.commands.registerCommand('strdltn.openStage', () => this.stageForActiveTextEditor()),
			vscode.commands.registerCommand('strdltn.toggleMode', () => this.toggleMode()),
			vscode.window.tabGroups.onDidChangeTabs(() => this.closeStagesSoon()),
			{ dispose: () => clearTimeout(this.tabsTimer) },
		];
	}
}
