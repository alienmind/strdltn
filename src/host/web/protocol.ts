// What the page of the web editor (src/web/) and the worker with the extension's host code say to each other.
import type { FromMidiWorker, ToMidiWorker } from '../../extension/midi-worker';

export interface TabInfo {
	id: number;
	title: string;
	/** `song`: the Strudel editor. `panel`: a page of the extension. `file`: a file that is only shown. */
	kind: 'song' | 'panel' | 'file';
	/** The path of the file, from the folder of the project. */
	path?: string;
	viewType?: string;
	webview?: number;
}

export interface FileInfo {
	path: string;
	folder: boolean;
	size: number;
	/** The user made or changed it. */
	own: boolean;
	page: boolean;
}

export interface PickItem {
	/** Of the host only: a line between the choices is never sent to the page. */
	kind?: number;
	label: string;
	description?: string;
	detail?: string;
	picked?: boolean;
}

/** A question to the user. Every one can be left without an answer. */
export type Question =
	| { kind: 'message'; level: 'info' | 'warning' | 'error'; text: string; detail?: string; modal: boolean; buttons: string[] }
	| { kind: 'pick'; items: PickItem[]; many: boolean; title?: string; placeHolder?: string }
	| { kind: 'input'; title?: string; prompt?: string; value?: string; placeHolder?: string; problem?: string }
	| { kind: 'open'; accept: string[]; many: boolean };

export interface Upload {
	name: string;
	data: Uint8Array;
}

/** What a file that is only shown holds: a text, or the address of a picture or a sound. */
export type Shown = { text: string } | { url: string };

export type ToShell =
	| { type: 'ready' }
	| { type: 'failed'; message: string }
	| { type: 'mount'; webview: number; place: 'view' | 'panel' | 'song'; view: string; script: string; body: string }
	| { type: 'post'; webview: number; message: unknown }
	| { type: 'dispose'; webview: number }
	| { type: 'tabs'; tabs: TabInfo[]; active?: number }
	| { type: 'shown'; tab: number; content: Shown }
	| { type: 'context'; key: string; value: unknown }
	| { type: 'settings'; values: Record<string, unknown> }
	| { type: 'reveal'; view: string; focus: boolean }
	| { type: 'focusEditor' }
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
	| { type: 'midi'; message: ToMidiWorker };

export type FileAction =
	| { action: 'open'; path: string }
	| { action: 'newFile' | 'newFolder'; folder: string }
	| { action: 'upload'; folder: string; files: Upload[] }
	| { action: 'rename' | 'delete' | 'download' | 'restore'; path: string }
	| { action: 'downloadAll' };

export type FromShell =
	| { type: 'start'; base: string; songs: { text: string; folder: string }[] }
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
	| { type: 'flush' };
