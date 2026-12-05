// The song plays in the engine page (src/engine/) instead of its webview: the pure decisions of
// src/extension/remoteEngine.ts, and the address a launcher may give for an engine page it opens itself.

/** The variable the standalone launcher sets for the Code-OSS server, and so for the extension host. */
export const ENGINE_URL_VARIABLE = 'STRDLTN_ENGINE_URL';

/**
 * An engine page that a launcher opens itself (standalone/app/): `http://127.0.0.1:<port>/<token>/`, the address the
 * extension's engine server then takes. Anything else is ignored, so a stray value cannot move the server off the
 * loopback address or give it a guessable token.
 */
export function externalEngine(env: Record<string, string | undefined>): { port: number; token: string } | undefined {
	const value = env[ENGINE_URL_VARIABLE]?.trim();
	if (!value) return undefined;
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		// Not an address: the same as no variable.
		return undefined;
	}
	const token = /^\/([A-Za-z0-9_-]{16,})\/?$/.exec(url.pathname)?.[1];
	const port = Number(url.port);
	if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || !token || !Number.isInteger(port) || port <= 0) return undefined;
	return { port, token };
}

import type { EvalTiming } from './quantize.ts';

export type RemoteSend = { type: 'play'; code: string; at?: EvalTiming } | { type: 'stop' };

/**
 * One report of a song's webview: whether its scheduler runs, and the code it evaluated without an error since the
 * last report (undefined when there was no new evaluation).
 */
export interface PageReport<Id> {
	id: Id;
	started: boolean;
	fresh?: string;
	/** `now`: the evaluation was an edit from a view, heard at once. */
	at?: EvalTiming;
}

/**
 * What the engine page gets for a report, and which song it plays after it. The page plays one song: the one whose
 * webview evaluated last while playing. A playing webview that did not evaluate again (an old report of another song)
 * changes nothing; a stop counts only from the song that plays there. Another song takes over with a stop first: the
 * page's scheduler then starts at cycle 0 as the new song's webview does, and the highlight follows what is heard.
 */
export function remoteStep<Id>(owner: Id | undefined, report: PageReport<Id>): { send: RemoteSend[]; owner: Id | undefined } {
	if (report.started && report.fresh !== undefined) {
		const play: RemoteSend = { type: 'play', code: report.fresh, ...(report.at === 'now' ? { at: report.at } : {}) };
		return { send: owner !== undefined && owner !== report.id ? [{ type: 'stop' }, play] : [play], owner: report.id };
	}
	if (!report.started && owner !== undefined && owner === report.id) return { send: [{ type: 'stop' }], owner: undefined };
	return { send: [], owner };
}
