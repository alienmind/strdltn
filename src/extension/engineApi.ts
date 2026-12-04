// What the integration test reads of the engine page (src/test/m0/enginePage.ts).
import type { NamedThread } from '../shared/audioThread';
import type { AudioThread } from './audioThread';
import { engineTabs } from './enginePage';
import type { ToWebview } from '../shared/protocol';
import type { RemoteEngine } from './remoteEngine';
import type { Session } from './session';
import type { VisualsView } from './visuals';

export interface EnginePageReading {
	/** The songs sound in the engine page now. */
	active: boolean;
	/** The server's port, 0 before it started. */
	port: number;
	connected: boolean;
	/** The page's last state report (src/shared/engineControl.ts EngineState), as it came. */
	state: unknown;
	/** How old that report is, ms. */
	stateAge: number | undefined;
	/** The tabs of the integrated browser that show the engine page. */
	tabs: number;
	/** The song's sounds as last sent to the page: the samples folder's names, the packs with their cached address. */
	sounds: unknown;
	/** Workspace files the server sent, and those it did not find. */
	files: unknown;
}

export interface EngineApi {
	enginePage(): EnginePageReading;
	/** The page's state now (EngineState), asked of it; undefined without a page. */
	engineState(): Promise<unknown>;
	/** One command to the page and its answer back, ms; undefined without a page. */
	enginePing(): Promise<number | undefined>;
	/** Every thread of VS Code's renderers named for an AudioWorklet, with the thread helper; undefined without it. */
	audioWorkletThreads(): Promise<NamedThread[] | undefined>;
	/** Sends the editor of `uri` a message as the host's views do (a seek, a launch, the limiter, a preview); false without that editor. */
	engineSongMessage(uri: string, message: ToWebview): boolean;
	/** The page in strdltn::Visuals, whoever owns it: a stage owns it, its scheduler runs, how old its last clock is. */
	visualsPage(): ReturnType<VisualsView['page']>;
}

export function engineApi(d: { remoteEngine: RemoteEngine; audioThread: AudioThread; sessions: Iterable<Session>; visuals: VisualsView }): EngineApi {
	return {
		enginePage: () => ({ active: d.remoteEngine.active, ...d.remoteEngine.page.status(), tabs: engineTabs().length }),
		engineState: () => d.remoteEngine.page.state(),
		enginePing: () => d.remoteEngine.page.ping(),
		audioWorkletThreads: () => d.audioThread.workletThreads(),
		engineSongMessage: (uri, message) => {
			const session = [...d.sessions].find((s) => s.mode === 'editor' && s.document.uri.toString() === uri);
			session?.post(message);
			return !!session;
		},
		visualsPage: () => d.visuals.page(),
	};
}
