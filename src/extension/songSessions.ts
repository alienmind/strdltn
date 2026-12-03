// The engines of the open songs, one per Strudel editor tab or stage, and the questions every part asks about them:
// which one is in front, which one plays, which one has a song.
import * as vscode from 'vscode';
import type { Session } from './session';

export const EDITOR_VIEW_TYPE = 'strdltn.editor';

export const isStrudel = (editor: vscode.TextEditor | undefined): editor is vscode.TextEditor => editor?.document.languageId === 'strudel';

export class SongSessions {
	readonly all = new Set<Session>();
	/** A song tab shows the Arrangement or the Session: the engines sample their parts after each evaluation. */
	activityWanted = false;

	wantActivity(on: boolean): void {
		this.activityWanted = on;
		for (const session of this.all) session.wantActivity(on);
	}

	find(uri: vscode.Uri, mode: Session['mode']): Session | undefined {
		return [...this.all].find((s) => s.mode === mode && s.document.uri.toString() === uri.toString());
	}

	/** The Strudel editor tab that is active. */
	activeEditor(): Session | undefined {
		return [...this.all].find((s) => s.mode === 'editor' && s.panel.active);
	}

	/** The session the user was in last. Focus is in a side bar view when this is asked. */
	last(mode?: Session['mode']): Session | undefined {
		return [...this.all].filter((s) => !mode || s.mode === mode).sort((a, b) => b.lastActiveAt - a.lastActiveAt)[0];
	}

	/**
	 * The session of the tab in front: the Strudel editor or the stage that is active, or
	 * the stage of the native editor that is active. Undefined in any other tab.
	 */
	front(): Session | undefined {
		const native = vscode.window.activeTextEditor;
		return [...this.all].find((s) => s.panel.active) ?? (isStrudel(native) ? this.find(native.document.uri, 'stage') : undefined);
	}

	/** The Strudel editor in front, not a stage. */
	frontEditor(): Session | undefined {
		return [...this.all].find((s) => s.panel.active && s.mode === 'editor');
	}

	/** A song that still plays in a tab that is not in front. The one the user was in last. */
	playingElsewhere(): Session | undefined {
		return [...this.all].filter((s) => s.started).sort((a, b) => b.lastActiveAt - a.lastActiveAt)[0];
	}

	only(): Session | undefined {
		return this.all.size === 1 ? [...this.all][0] : undefined;
	}

	/** The engine of a song whose page is loaded. A page that only draws the song (a mirror) comes last. */
	ready(document: vscode.TextDocument): Session | undefined {
		return this.enginesFirst().find((s) => s.document === document && s.ready);
	}

	/** The engine of a song that is loaded and plays: a launch needs the clock running. */
	readyAndPlaying(document: vscode.TextDocument): Session | undefined {
		return this.enginesFirst().find((s) => s.document === document && s.ready && s.started);
	}

	private enginesFirst(): Session[] {
		return [...this.all].sort((a, b) => Number(a.role === 'mirror') - Number(b.role === 'mirror'));
	}

	isPlaying(document: vscode.TextDocument): boolean {
		return [...this.all].some((s) => s.document === document && s.started);
	}

	/** Evaluates the song again where it plays, so a mute, a solo or a new knob is heard at once. */
	evaluateIfPlaying(document: vscode.TextDocument): void {
		for (const session of this.all) if (session.document === document && session.ready && session.started) session.play();
	}

	/** Plays a song in its engine, or opens it and plays it there, as Play in its title would. */
	play(document: vscode.TextDocument): void {
		const session = this.ready(document);
		if (session) return session.play();
		void vscode.commands.executeCommand('vscode.open', document.uri).then(() => vscode.commands.executeCommand('strdltn.play'));
	}
}
