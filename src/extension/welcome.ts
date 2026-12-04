import * as vscode from 'vscode';
import { type FromWelcome, type HelperState, shouldAutoShowWelcome, type ToWelcome, type WelcomeAction, WELCOME_CARDS } from '../shared/welcome';
import { setPage } from './surface';

const WELCOME_DISMISSED_KEY = 'strdltn.welcomeDismissed';

export interface WelcomeHost {
	hasDemo(): boolean;
	hasProfile(): boolean;
	helpers(): { midi: HelperState; audio: HelperState };
	runAction(action: WelcomeAction): Promise<void>;
}

/**
 * The Welcome tab (`Welcome to [str]dltn Live[code]`, UX-5). Opens by itself once per start of the extension (unless
 * dismissed or inside an automated test host) and can be reopened anytime via `strdltn: Open Welcome Screen`. It also
 * offers the downloads the extension does not ship.
 */
export class WelcomeScreen implements vscode.Disposable {
	private panel?: vscode.WebviewPanel;
	/** The tab opened by itself in this start already. */
	private started = false;

	constructor(
		private readonly context: vscode.ExtensionContext,
		private readonly host: WelcomeHost,
	) {}

	get dismissed(): boolean {
		return this.context.globalState.get<boolean>(WELCOME_DISMISSED_KEY, false);
	}

	/** Whether the tab already opened by itself in this start. */
	get shown(): boolean {
		return this.started;
	}

	/** Whether a start outside a test host would open the tab now. For the integration test. */
	wouldAutoShow(): boolean {
		return !this.started && shouldAutoShowWelcome(this.dismissed, false);
	}

	/** Opens once per start, unless dismissed, and never inside an automated test host. */
	maybeShowOnStartup(): void {
		const isTestHost = Boolean(process.env.STRDLTN_TEST_OUT) || this.context.extensionMode === vscode.ExtensionMode.Test;
		this.startup(isTestHost);
	}

	/** The start-up decision; returns whether the tab opened. The integration test calls it as a start outside a test host. */
	startup(isTestHost: boolean): boolean {
		if (this.started || !shouldAutoShowWelcome(this.dismissed, isTestHost)) return false;
		this.started = true;
		this.open();
		return true;
	}

	/** Opens or reveals the Welcome Screen tab. */
	open(): void {
		if (this.panel) {
			this.panel.reveal(vscode.ViewColumn.Active, false);
			this.sendInit();
			return;
		}
		const panel = vscode.window.createWebviewPanel('strdltn.welcome', 'strdltn: Welcome', vscode.ViewColumn.Active, {
			retainContextWhenHidden: false,
		});
		panel.iconPath = vscode.Uri.joinPath(this.context.extensionUri, 'media', 'strdltn.svg');
		setPage(this.context, panel.webview, 'welcome', {
			roots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')],
		});
		panel.webview.onDidReceiveMessage((message: FromWelcome) => void this.handle(message));
		panel.onDidDispose(() => {
			if (this.panel === panel) this.panel = undefined;
		});
		this.panel = panel;
	}

	/** What the setup strip shows changed: an open tab shows it again. */
	refresh(): void {
		this.sendInit();
	}

	dispose(): void {
		this.panel?.dispose();
		this.panel = undefined;
	}

	private sendInit(): void {
		if (!this.panel) return;
		const webview = this.panel.webview;
		const distWelcome = vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'welcome');
		const images: Record<string, string> = {};
		for (const card of WELCOME_CARDS) {
			images[card.id] = webview.asWebviewUri(vscode.Uri.joinPath(distWelcome, card.imageFile)).toString();
		}
		const logoUrl = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'media', 'strdltn.svg')).toString();
		const message: ToWelcome = {
			type: 'init',
			version: String(this.context.extension.packageJSON.version ?? ''),
			dismissed: this.dismissed,
			logoUrl,
			images,
			hasDemo: this.host.hasDemo(),
			hasProfile: this.host.hasProfile(),
			helpers: this.host.helpers(),
		};
		void webview.postMessage(message);
	}

	private async handle(message: FromWelcome): Promise<void> {
		switch (message.type) {
			case 'ready':
				this.sendInit();
				return;
			case 'setDismissed':
				await this.context.globalState.update(WELCOME_DISMISSED_KEY, message.dismissed);
				return;
			case 'action':
				await this.host.runAction(message.action);
				// A download changes what the setup strip shows.
				if (message.action === 'installMidi' || message.action === 'installAudioHelper' || message.action === 'linuxPerformance') this.sendInit();
				return;
		}
	}
}
