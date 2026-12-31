// The computer the tool runs on, as facts, and the threads a host starts for it.
import type { Place } from './place';
import type { On } from './signal';

export interface Machine {
	/** As Node names them (`win32`, `darwin`, `linux`), `web` on the page. */
	readonly system: string;
	readonly arch: string;
	readonly release: string;
	/** The system with its release, for a person to read. */
	readonly name: string;
	readonly cpu: { model: string; threads: number };
	readonly versions: { electron?: string; chrome?: string; node?: string };
	/** The Flatpak or Snap it runs in. */
	readonly sandbox?: string;
	/** The program the tool runs in. */
	readonly program: string;
	/** The user's own folder. */
	readonly userHome: Place;
	/** What it was started with: the tests set some. */
	variable(name: string): string | undefined;
}

export type ThreadName = 'midi-worker' | 'preview-worker' | 'plugin-worker' | 'fm1-flash-worker' | 'display-worker';

export interface ThreadOptions {
	/** What it finds when it starts. */
	data?: unknown;
	/** Variables beside the ones of the tool. */
	variables?: Record<string, string>;
	/** It ends when it takes more. */
	memoryMb?: number;
}

/** A thread for work that must not hold up the others, or that runs somebody else's code. */
export interface Thread {
	post(message: unknown): void;
	onMessage: On<unknown>;
	onFail: On<Error>;
	/** With the code it ended with. */
	onEnd: On<number>;
	end(): Promise<void>;
}

export interface Threads {
	/** Fails for a thread the host does not have. */
	start(name: ThreadName, options?: ThreadOptions): Thread;
}
