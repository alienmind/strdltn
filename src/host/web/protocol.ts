// What the page of the web editor (src/web/) and the worker with the extension's host code say to each other.
import type { FromMidiWorker, ToMidiWorker } from '../../desktop/midi-worker';
import type { FromDisplay, ToDisplay } from '../../shared/controlSurface/screen/messages';
import type { GitState } from './git/protocol';

export interface TabInfo {
	id: number;
	title: string;
	/** `song`: the Strudel editor. `panel`: a page of the extension. `file`: a file that is only shown. */
	kind: 'song' | 'panel' | 'file';
	/** The path of the file, from the folder of the project. */
	path?: string;
	/** A song that is not in the user's files yet. */
	unsaved?: boolean;
	viewType?: string;
	webview?: number;
}

export interface FileInfo {
	path: string;
	folder: boolean;
	size: number;
}

export interface PickItem {
	label: string;
	description?: string;
	detail?: string;
	picked?: boolean;
}

/** A question to the user. Every one can be left without an answer. */
export type Question =
	| { kind: 'message'; level: 'info' | 'warning' | 'error'; text: string; detail?: string; modal: boolean; buttons: string[] }
	| { kind: 'pick'; items: PickItem[]; many: boolean; title?: string; placeHolder?: string }
	| { kind: 'input'; title?: string; prompt?: string; value?: string; placeHolder?: string; problem?: string; quick?: string[] }
	| { kind: 'open'; accept: string[]; many: boolean };

export interface Upload {
	name: string;
	data: Uint8Array;
}

/** What a file that is only shown holds: a text, or the address of a picture or a sound. */
export type Shown = { text: string } | { url: string };

export type ToShell =
	/** `fresh`: nothing was open before, and the page starts with a new track. */
	| { type: 'ready'; fresh: boolean }
	| { type: 'failed'; message: string }
	| { type: 'mount'; webview: number; place: 'view' | 'panel' | 'song'; view: string; script: string; body: string }
	| { type: 'post'; webview: number; message: unknown }
	| { type: 'dispose'; webview: number }
	| { type: 'tabs'; tabs: TabInfo[]; active?: number }
	| { type: 'shown'; tab: number; content: Shown }
	| { type: 'context'; key: string; value: unknown }
	| { type: 'describe'; view: string; text: string }
	| { type: 'settings'; values: Record<string, unknown> }
	| { type: 'reveal'; view: string; focus: boolean }
	| { type: 'openSettings' }
	| { type: 'ask'; id: number; question: Question }
	| { type: 'progress'; id: number; title: string; message?: string; cancellable: boolean; small: boolean; done?: boolean }
	| { type: 'status'; id: string; text: string; tooltip: string; command?: string; error: boolean; visible: boolean }
	| { type: 'say'; text: string; ms: number }
	| { type: 'output'; lines: string }
	| { type: 'result'; id: number; value: unknown }
	| { type: 'clipboard'; text: string }
	| { type: 'external'; url: string }
	| { type: 'files'; files: FileInfo[] }
	| { type: 'download'; name: string; data: Blob }
	| { type: 'git'; state: GitState }
	| { type: 'midi'; message: ToMidiWorker }
	| { type: 'display'; message: ToDisplay };

export type FileAction =
	| { action: 'open'; path: string }
	| { action: 'newFile' | 'newFolder'; folder: string }
	| { action: 'upload'; folder: string; files: Upload[] }
	| { action: 'rename' | 'delete' | 'download'; path: string }
	| { action: 'downloadAll' };

export type FromShell =
	/** `opensIn`: the view a song opens in, when it is not the code. */
	| { type: 'start'; base: string; songs: { text: string; folder: string }[]; opensIn?: 'session' }
	| { type: 'view'; webview: number; message: unknown }
	| { type: 'sight'; view: string; visible: boolean }
	| { type: 'tab'; tab: number; action: 'show' | 'close' }
	| { type: 'command'; command: string; args?: unknown[]; id?: number }
	| { type: 'answer'; id: number; value: unknown }
	| { type: 'cancel'; id: number }
	| { type: 'setting'; key: string; value: unknown }
	| { type: 'file'; request: FileAction }
	| { type: 'song'; text: string; folder: string }
	| { type: 'midi'; message: FromMidiWorker }
	| { type: 'display'; message: FromDisplay }
	| { type: 'flush' };
