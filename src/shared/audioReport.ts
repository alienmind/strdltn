// The report of the audio probe: what the page measured (src/shared/audioProbe.ts), where it ran, and the text table
// that `strdltn: Measure audio` writes to the output channel and the browser probe prints in the console.
import type { AudioSummary, BarRow, ProbeSources } from './audioProbe.ts';

/** What the page knows about its own audio, sent with the measurement. */
export interface PageAudioFacts {
	userAgent: string;
	sampleRate: number;
	baseLatency: number | null;
	outputLatency: number | null;
	/** The `latencyHint` the page made its AudioContext with (`strdltn.engine.latency`); missing on upstream's page. */
	latencyHint?: string;
	/** Where the bars come from: upstream's scheduler, or the audio clock and a tempo given by hand. */
	barSource: 'scheduler' | 'clock';
	cps: number;
	sources: ProbeSources;
	/** `stopped`: the song stopped, or the measurement was cut short, before the last bar. */
	ended: 'done' | 'stopped';
	/** What the probe could not do, as it happened: a source that failed to start, a start it did not count. */
	notes?: string[];
}

export interface AudioMeasurement {
	page: PageAudioFacts;
	/** The cycles measured, the warm-up bar before them left out. */
	window: { warmUp: number; first: number; last: number };
	summary: AudioSummary;
	rows: BarRow[];
}

/** Where `strdltn: Measure audio` ran. */
export interface HostAudioFacts {
	at: string;
	identity: string;
	vscode: string;
	electron?: string;
	chrome?: string;
	platform: string;
	cpus: number;
	cpuModel: string;
	song: string;
	/** The strdltn views in sight while it measured: each one draws while the song plays. */
	views: string[];
	/** `engineHost`: where the song sounded, its webview or the engine page (missing in reports before it). */
	settings: { highPriority: unknown; frameRate: unknown; visualsInEditor?: unknown; engineHost?: string; latency?: unknown };
}

export interface AudioReport {
	host?: HostAudioFacts;
	measurement: AudioMeasurement;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The measurement a page sent, or undefined when it is not one. Only the parts the report reads are checked. */
export function checkMeasurement(value: unknown): AudioMeasurement | undefined {
	if (!isRecord(value) || !isRecord(value.page) || !isRecord(value.summary) || !isRecord(value.window) || !Array.isArray(value.rows)) return undefined;
	const { page, summary } = value;
	if (typeof page.userAgent !== 'string' || !isRecord(page.sources) || typeof summary.bars !== 'number' || !isRecord(summary.leadMs)) return undefined;
	if (!value.rows.every((row) => isRecord(row) && typeof row.bar === 'number')) return undefined;
	return value as unknown as AudioMeasurement;
}

const show = (value: number | null) => (value === null ? '-' : String(value));
const percent = (value: number | null) => (value === null ? '-' : `${Math.round(value * 100)}%`);

const COLUMNS = ['bar', 'notes', 'late', 'worst', '<20ms', 'min lead', 'skipped', 'slots', 'load', 'late quanta', 'underruns', 'long task', ''];

function cells(row: BarRow): string[] {
	return [
		String(row.bar),
		String(row.starts),
		String(row.late),
		row.late ? `${row.worstLateMs} ms` : '-',
		String(row.lowLead),
		row.minLeadMs === null ? '-' : `${row.minLeadMs} ms`,
		String(row.skipped),
		show(row.slotsDropped),
		percent(row.peakLoad),
		percent(row.underrunRatio),
		show(row.underrunEvents),
		row.longTaskMaxMs === null ? '-' : row.longTaskMaxMs ? `${row.longTaskMaxMs} ms` : '0',
		row.glitch ? 'GLITCH' : '',
	];
}

/** Rows of cells as text in aligned columns. */
function table(rows: string[][]): string[] {
	const widths = rows[0]?.map((_, column) => Math.max(...rows.map((row) => row[column]?.length ?? 0))) ?? [];
	return rows.map((row) => row.map((cell, column) => cell.padStart(widths[column] ?? 0)).join('  ').trimEnd());
}

function summaryLines(summary: AudioSummary): string[] {
	const glitched = summary.glitched.length ? ` (bars ${summary.glitched.join(', ')})` : '';
	return [
		`glitch bars: ${summary.glitchBars} of ${summary.bars}${glitched}`,
		`notes: ${summary.starts}, late ${summary.late} (worst ${summary.worstLateMs} ms), lead under 20 ms ${summary.lowLead}, skipped by superdough ${summary.skipped}`,
		`lead: 5th percentile ${show(summary.leadMs.p5)} ms, median ${show(summary.leadMs.p50)} ms, smallest ${show(summary.leadMs.min)} ms`,
		`audio thread: peak load ${percent(summary.peakLoad)}, late render quanta ${percent(summary.underrunRatio)}, output underruns ${show(summary.underrunEvents)} (${show(summary.underrunMs)} ms)`,
		`main thread: long tasks ${show(summary.longTasks)}, longest ${show(summary.longTaskMaxMs)} ms, scheduler slots dropped ${show(summary.slotsDropped)}`,
	];
}

function hostLines(host: HostAudioFacts): string[] {
	return [
		`${host.identity}, VS Code ${host.vscode}, Electron ${host.electron ?? '?'}, Chromium ${host.chrome ?? '?'}`,
		`${host.platform}, ${host.cpus} x ${host.cpuModel}`,
		`song ${host.song}, views in sight: ${host.views.join(', ') || 'none'}`,
		`strdltn.engine.highPriority ${String(host.settings.highPriority)}, strdltn.visuals.frameRate ${String(host.settings.frameRate)}, strdltn.experimental.engineHost ${host.settings.engineHost ?? 'webview'}, strdltn.engine.latency ${String(host.settings.latency ?? 'interactive')}`,
	];
}

/** The report as text: where it ran, the summary, then one line per bar. */
export function audioReportLines(report: AudioReport): string[] {
	const { page, summary, rows, window } = report.measurement;
	const ms = (seconds: number | null) => (seconds === null ? '?' : `${Math.round(seconds * 1000)} ms`);
	return [
		`audio measurement ${report.host?.at ?? new Date().toISOString()}`,
		...(report.host ? hostLines(report.host) : []),
		`page: ${page.userAgent}`,
		`audio: ${page.sampleRate} Hz, latency hint ${page.latencyHint ?? 'interactive (superdough\'s)'}, base latency ${ms(page.baseLatency)}, output latency ${ms(page.outputLatency)}, bars from the ${page.barSource} at ${Math.round(page.cps * 240 * 10) / 10} bpm (4/4)${page.ended === 'stopped' ? ', STOPPED EARLY' : ''}`,
		`bars ${window.first + 1} to ${window.last + 1}, bar ${window.warmUp + 1} left out as warm-up`,
		...summaryLines(summary),
		...(page.notes ?? []).map((note) => `probe: ${note}`),
		'',
		...table([COLUMNS, ...rows.map(cells)]),
	];
}
