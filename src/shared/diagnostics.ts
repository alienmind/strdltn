// The report of `strdltn: Diagnostics`, for a tester to paste into an issue. It names the editor, the runtime and
// the state of every open song, because "Play does nothing" has causes in each of them: an old Electron, a sandboxed
// install with no audio device, a page that never loaded, an AudioContext that waits for a click.

/** What the extension host knows about where it runs. */
export interface HostFacts {
	identity: string;
	vscode: string;
	appName: string;
	appHost: string;
	uiKind: string;
	remote?: string;
	electron?: string;
	chrome?: string;
	node: string;
	platform: string;
	arch: string;
	osRelease: string;
	/** Flatpak, Snap or none: a sandbox decides which audio devices and sockets the editor sees. */
	sandbox?: string;
	midi: string;
}

/** One open song, as its host class sees it. */
export interface SongFacts {
	file: string;
	mode: string;
	/** The page sent `ready`. A song whose page never loads takes a Play and does nothing. */
	ready: boolean;
	started: boolean;
	audio: string;
	needsClick: boolean;
	error?: string;
	/** The lines the page wrote about itself, see pageFacts. */
	page: string[];
}

/** What the page knows about its browser. Plain values, so they cross the webview boundary as they are. */
export interface PageFacts {
	userAgent: string;
	audio: string;
	sampleRate?: number;
	baseLatency?: number;
	outputLatency?: number;
	/** The `latencyHint` the page made its AudioContext with (`strdltn.engine.latency`); undefined when not ours. */
	latencyHint?: string;
	audioWorklet: boolean;
	/** The page has had a click or a key since it loaded: the browser lets audio start only after one. */
	activated?: boolean;
	visibility: string;
	sounds: number;
	/** `playbackStats.underrunEvents`: output underruns since the AudioContext was made. Undefined outside Chromium. */
	underruns?: number;
	/** `currentTime`: seconds the AudioContext has run, which stops while it is suspended. */
	playedS?: number;
}

/** What the performance check reads from a page's lines. */
export interface PagePerf {
	baseLatencyMs?: number;
	outputLatencyMs?: number;
	underruns?: number;
	playedS?: number;
}

/** The lines a page logs, each starting with PAGE_PREFIX so the host can pick them out of the log. */
export const PAGE_PREFIX = 'diagnostics: ';

export function pageLines(facts: PageFacts): string[] {
	const ms = (seconds: number | undefined) => (seconds === undefined ? '?' : `${Math.round(seconds * 1000)} ms`);
	return [
		`user agent ${facts.userAgent}`,
		`audio ${facts.audio}, ${facts.sampleRate ?? '?'} Hz, latency hint ${facts.latencyHint ?? 'interactive (superdough\'s)'}, base latency ${ms(facts.baseLatency)}, output latency ${ms(facts.outputLatency)}, AudioWorklet ${facts.audioWorklet ? 'yes' : 'no'}`,
		`clicked ${facts.activated === undefined ? 'unknown' : facts.activated ? 'yes' : 'no'}, ${facts.visibility}, ${facts.sounds} sounds loaded`,
		facts.underruns === undefined ? 'output underruns not reported (no playbackStats)' : `output underruns ${facts.underruns} in ${Math.round(facts.playedS ?? 0)} s of sound`,
	].map((line) => PAGE_PREFIX + line);
}

/** The numbers of pageLines back, from a page's lines with or without PAGE_PREFIX; a missing one stays undefined. */
export function pagePerf(lines: readonly string[]): PagePerf {
	const text = lines.join('\n');
	const number = (pattern: RegExp) => {
		const match = pattern.exec(text);
		return match?.[1] === undefined ? undefined : Number(match[1]);
	};
	const underruns = /output underruns (\d+) in (\d+) s of sound/.exec(text);
	return {
		baseLatencyMs: number(/base latency (\d+) ms/),
		outputLatencyMs: number(/output latency (\d+) ms/),
		...(underruns ? { underruns: Number(underruns[1]), playedS: Number(underruns[2]) } : {}),
	};
}

export function diagnosticsReport(host: HostFacts, songs: readonly SongFacts[], threads: readonly string[] = []): string[] {
	const lines = [
		'--- strdltn diagnostics ---',
		host.identity,
		`${host.appName} ${host.vscode}, host ${host.appHost}, ui ${host.uiKind}${host.remote ? `, remote ${host.remote}` : ''}`,
		`Electron ${host.electron ?? '?'}, Chrome ${host.chrome ?? '?'}, Node ${host.node}`,
		`${host.platform} ${host.arch} ${host.osRelease}${host.sandbox ? `, ${host.sandbox}` : ''}`,
		`MIDI ${host.midi}`,
		`${songs.length} open song${songs.length === 1 ? '' : 's'}`,
	];
	for (const song of songs) {
		const state = song.ready ? `${song.started ? 'playing' : 'stopped'}, audio ${song.audio}${song.needsClick ? ', waits for a click' : ''}` : 'page not loaded';
		lines.push(`* ${song.file} (${song.mode}): ${state}${song.error ? `, error: ${song.error}` : ''}`);
		if (song.ready && !song.page.length) lines.push('  the page did not answer');
		for (const line of song.page) lines.push(`  ${line.startsWith(PAGE_PREFIX) ? line.slice(PAGE_PREFIX.length) : line}`);
	}
	lines.push(...threads);
	lines.push('--- end ---');
	return lines;
}
