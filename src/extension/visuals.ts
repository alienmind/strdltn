import * as vscode from 'vscode';
import { sharedEngineOn } from './sharedEngine';

/** What a Session needs of the place its page lives: an editor tab, or the Visuals view of the panel. */
export interface SessionSurface {
	readonly webview: vscode.Webview;
	/** The active editor tab. A view of the panel never is. */
	readonly active: boolean;
	readonly visible: boolean;
	readonly viewColumn?: vscode.ViewColumn;
	/** The surface holds a page that played another song and can load this one (the shared engine). */
	readonly loadedPage?: boolean;
	readonly onDidChangeViewState: vscode.Event<unknown>;
	readonly onDidDispose: vscode.Event<void>;
	reveal(viewColumn?: vscode.ViewColumn, preserveFocus?: boolean): void;
	dispose(): void;
}

export const VISUALS_VIEW = 'strdltn.visuals';

/**
 * strdltn::Visuals, in the panel next to the Mixer and Devices: the stage of the native
 * editor (its visuals, widgets and engine) plays here. It used to open as an editor tab in a
 * group split off under the code, which was out of place. One
 * view, so one stage at a time: the stage of another file takes the view over, and the one
 * before stops.
 */
export class VisualsView implements vscode.WebviewViewProvider {
	private view?: vscode.WebviewView;
	private waiting: ((view: vscode.WebviewView) => void)[] = [];
	private current?: VisualsSurface;
	/** The view holds a stage page that a new song may take over: only with the shared engine. */
	private hasPage = false;

	resolveWebviewView(view: vscode.WebviewView): void {
		this.view = view;
		this.hasPage = false;
		view.onDidDispose(() => {
			this.hasPage = false;
			if (this.view === view) this.view = undefined;
			this.current?.release();
		});
		for (const resolve of this.waiting.splice(0)) resolve(view);
	}

	/** The view for a new stage. The stage that had it is released first. Showing a view the first time takes the focus: the caller gives it back. */
	async take(): Promise<SessionSurface> {
		this.current?.release();
		let view = this.view;
		if (!view) {
			const resolved = new Promise<vscode.WebviewView>((resolve) => this.waiting.push(resolve));
			// A view that was never shown is only made by showing it.
			await vscode.commands.executeCommand(`${VISUALS_VIEW}.focus`);
			view = await resolved;
		}
		view.show(true);
		const surface = new VisualsSurface(view, this.hasPage && sharedEngineOn(), () => {
			if (this.current === surface) this.current = undefined;
		});
		this.hasPage = true;
		this.current = surface;
		return surface;
	}
}

/** One stage's lease of the Visuals view. Disposing it ends the stage, not the view. */
class VisualsSurface implements SessionSurface {
	private readonly disposed = new vscode.EventEmitter<void>();
	private released = false;
	readonly onDidDispose = this.disposed.event;
	readonly onDidChangeViewState: vscode.Event<unknown>;
	private readonly view: vscode.WebviewView;
	private readonly onRelease: () => void;

	constructor(
		view: vscode.WebviewView,
		readonly loadedPage: boolean,
		onRelease: () => void,
	) {
		this.view = view;
		this.onRelease = onRelease;
		this.onDidChangeViewState = view.onDidChangeVisibility;
	}

	get webview(): vscode.Webview {
		return this.view.webview;
	}

	get active(): boolean {
		return false;
	}

	get visible(): boolean {
		return !this.released && this.view.visible;
	}

	get viewColumn(): vscode.ViewColumn | undefined {
		return undefined;
	}

	reveal(_column?: vscode.ViewColumn, preserveFocus = true): void {
		if (!this.released) this.view.show(preserveFocus);
	}

	dispose(): void {
		this.release();
	}

	release(): void {
		if (this.released) return;
		this.released = true;
		this.onRelease();
		this.disposed.fire();
		this.disposed.dispose();
	}
}
