// The status bar item of the song in front, and `strdltn.showPanels`, the `when` of the panel views.
import * as vscode from 'vscode';
import type { Session } from './session';
import { isStrudel, type SongSessions } from './songSessions';

export class SongStatus {
	readonly item: vscode.StatusBarItem;
	/** The item cannot be asked whether it shows. The test wants to know. */
	visible = false;
	panelsShown = true;
	/** The sessions that played at the last state report, to see a song start. */
	private readonly playing = new Set<Session>();

	constructor(private readonly sessions: SongSessions) {
		// Right side, beside the language of the file: it is about the file in front.
		this.item = vscode.window.createStatusBarItem('strdltn.status', vscode.StatusBarAlignment.Right, 101);
		this.item.name = 'strdltn';
		this.item.command = 'strdltn.togglePlay';
	}

	/** A song reported its state. True when it has just started. */
	stateChanged(session: Session): boolean {
		let started = false;
		if (session.started && !this.playing.has(session)) {
			this.playing.add(session);
			started = true;
		} else if (!session.started) this.playing.delete(session);
		this.update();
		this.updatePanels();
		return started;
	}

	/**
	 * The status bar item says what the song in front does: loading, stopped, playing,
	 * waiting for a click, or an error in the code. It is hidden in a tab that is not a
	 * Strudel file, unless a song still plays in the background. Then it names that song.
	 */
	update(): void {
		const native = vscode.window.activeTextEditor;
		const front = this.sessions.front();
		const session = front ?? (isStrudel(native) ? undefined : this.sessions.playingElsewhere());
		const status = this.item;
		if (!session) {
			// A Strudel file in the native editor that has not played yet has no stage.
			if (!isStrudel(native)) return this.show(false);
			status.text = '$(debug-stop) strdltn: stopped';
			status.tooltip = 'Click to play. A stage opens beside the code.';
			status.backgroundColor = undefined;
			return this.show(true);
		}
		const name = session.document.uri.path.split('/').pop();
		const where = session === front ? '' : `${name} `;
		const { started, audio, needsClick } = session.state;
		let icon = started ? 'play' : 'debug-stop';
		let text = started ? 'playing' : 'stopped';
		if (!session.ready) [icon, text] = ['loading~spin', 'loading'];
		else if (needsClick) [icon, text] = ['mute', `click in the ${session.mode === 'stage' ? 'stage' : 'editor'} for sound`];
		else if (session.error) [icon, text] = ['error', started ? 'playing, error in the code' : 'error in the code'];
		status.text = `$(${icon}) strdltn: ${where}${text}`;
		status.tooltip = [
			`${name}: ${started ? 'playing' : 'stopped'}, audio ${audio}`,
			...(session.error ? [`Error: ${session.error}`] : []),
			...(needsClick ? ['A browser starts no sound without a click inside the page.'] : []),
			`Click to ${started ? 'stop' : 'play'}.`,
		].join('\n');
		status.backgroundColor = session.error ? new vscode.ThemeColor('statusBarItem.errorBackground') : undefined;
		this.show(true);
	}

	private show(visible: boolean): void {
		this.visible = visible;
		if (visible) this.item.show();
		else this.item.hide();
	}

	/**
	 * `strdltn.showPanels`, the `when` of the Faders, Devices and Visuals views (UX-12): shown while a
	 * `.strudel` file is in front (Strudel editor or native) or a song plays, hidden on other code, unless
	 * `strdltn.panels.autoHide` is off. The Strudel editor is a custom editor, so `activeTextEditor` is
	 * undefined there: the active tab says which file is in front.
	 */
	updatePanels(): void {
		const autoHide = vscode.workspace.getConfiguration('strdltn').get<boolean>('panels.autoHide', true);
		const tab = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
		const uri = tab instanceof vscode.TabInputCustom || tab instanceof vscode.TabInputText ? tab.uri : undefined;
		const strudelInFront = !!uri && uri.path.endsWith('.strudel');
		const show = !autoHide || strudelInFront || this.playing.size > 0;
		this.panelsShown = show;
		void vscode.commands.executeCommand('setContext', 'strdltn.showPanels', show);
	}

	/** The item, and both kept current as tabs, editors and the setting change. */
	register(): vscode.Disposable[] {
		this.update();
		this.updatePanels();
		return [
			this.item,
			vscode.window.onDidChangeActiveTextEditor(() => this.update()),
			vscode.window.tabGroups.onDidChangeTabGroups(() => this.updatePanels()),
			vscode.window.tabGroups.onDidChangeTabs(() => this.updatePanels()),
			vscode.window.onDidChangeActiveTextEditor(() => this.updatePanels()),
			vscode.workspace.onDidChangeConfiguration((event) => {
				if (event.affectsConfiguration('strdltn.panels.autoHide')) this.updatePanels();
			}),
		];
	}
}
