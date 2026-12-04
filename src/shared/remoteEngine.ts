// The engine page of the standalone app (standalone/engine/) plays the song in place of the webviews when the launcher
// says so: these are the pure decisions of src/extension/remoteEngine.ts.

/** The variable the standalone launcher sets for the Code-OSS server, and so for the extension host. */
export const ENGINE_URL_VARIABLE = 'STRDLTN_ENGINE_URL';

/**
 * The engine page's server from the environment: an http address on this machine, without a trailing slash.
 * Anything else is ignored, so a stray value cannot send songs off the machine.
 */
export function engineUrl(env: Record<string, string | undefined>): string | undefined {
	const value = env[ENGINE_URL_VARIABLE]?.trim();
	if (!value) return undefined;
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		// Not an address: the same as no variable.
		return undefined;
	}
	if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(url.hostname)) return undefined;
	return url.origin;
}

export type RemoteSend = { type: 'play'; code: string } | { type: 'stop' };

/**
 * One report of a song's webview: whether its scheduler runs, and the code it evaluated without an error since the
 * last report (undefined when there was no new evaluation).
 */
export interface PageReport<Id> {
	id: Id;
	started: boolean;
	fresh?: string;
}

/**
 * What the engine page gets for a report, and which song it plays after it. The page plays one song: the one whose
 * webview evaluated last while playing. A playing webview that did not evaluate again (an old report of another song)
 * changes nothing; a stop counts only from the song that plays there. Another song takes over with a stop first: the
 * page's scheduler then starts at cycle 0 as the new song's webview does, and the highlight follows what is heard.
 */
export function remoteStep<Id>(owner: Id | undefined, report: PageReport<Id>): { send: RemoteSend[]; owner: Id | undefined } {
	if (report.started && report.fresh !== undefined) {
		const play: RemoteSend = { type: 'play', code: report.fresh };
		return { send: owner !== undefined && owner !== report.id ? [{ type: 'stop' }, play] : [play], owner: report.id };
	}
	if (!report.started && owner !== undefined && owner === report.id) return { send: [{ type: 'stop' }], owner: undefined };
	return { send: [], owner };
}
