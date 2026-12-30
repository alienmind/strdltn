// The probes of the corpus run (src/test/m0/corpus.ts): what each view shows for one song, and one edit through each
// view with the text before and after it. They record; src/test/m0/corpusVerdicts.ts sorts the records.
import { execFileSync } from 'node:child_process';
import * as vscode from 'vscode';
import { type AstNode, parseSong } from '../../shared/ast';
import { singleEdit } from '../../shared/clipEdit';
import { walk } from '../../shared/chains';
import { type Ctx, sleep } from './context';
import type { SongRecord } from './corpusVerdicts';
import { placeOf } from '../../host/vscode/places';

/** How many parts of a song get a Rack and a clip editor opened: the first ones, so a song of 30 parts stays bounded. */
const MAX_PARTS = 3;

const level = (value?: [number | null, number | null]) => (value ? Math.max(value[0] ?? -200, value[1] ?? -200) : -200);

/** The loudest reading of each strip's meter over about 2 s, with the Faders view shown. */
export async function loudest(t: Ctx): Promise<Record<string, number>> {
	const out: Record<string, number> = {};
	for (let i = 0; i < 8; i++) {
		for (const [key, value] of Object.entries(t.api.mixer().meterPeaks)) out[key] = Math.max(out[key] ?? -200, level(value));
		// A measurement over time: meters move with the music, nothing reports a "loudest".
		await sleep(250);
	}
	return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, Math.round(v)]));
}

/** The Arrangement of the song in front, once the engine sampled it (or after 12 s). */
export async function arrangementOf(t: Ctx, uri: vscode.Uri) {
	const name = uri.path.split('/').pop() ?? '';
	await t.api.arrangementShow('arrangement');
	await t.until(() => {
		const now = t.api.arrangement();
		return now.song?.endsWith(name) === true && now.sampled;
	}, 12000);
	return t.api.arrangement();
}

/** The Session grid, and a launch of the second section when there is one. */
export async function sessionOf(t: Ctx, sections: number): Promise<SongRecord['session']> {
	const state = await t.api.arrangementShow('session');
	if (sections < 2) return { drawn: !!state };
	t.api.arrangementMessage({ type: 'launch', section: 1 });
	const launched = await t.until(() => t.api.arrangement().jumps.some((j) => j.section === 1), 4000);
	const landed = launched && (await t.until(() => t.api.arrangement().jumps.some((j) => j.state === 'landed' && j.section === 1), 8000));
	return { drawn: !!state, launched, landed };
}

/** The Rack of the first parts. */
export async function racksOf(t: Ctx, uri: vscode.Uri, parts: number): Promise<SongRecord['rack']> {
	const out: SongRecord['rack'] = [];
	for (let part = 0; part < Math.min(parts, MAX_PARTS); part++) {
		try {
			await t.api.rackSelect(placeOf(uri), part);
			await t.until(() => (t.api.rack().rack?.cards.length ?? 0) > 0, 3000);
			const cards = t.api.rack().rack?.cards ?? [];
			out.push({ part: String(part), cards: cards.length, generic: cards.filter((c) => /^o\d/.test(c.id)).length });
		} catch (error) {
			out.push({ part: String(part), cards: 0, generic: 0, error: String(error) });
		}
	}
	return out;
}

/** The clip editor of the first parts with a label: editable, or the reason it is read-only. */
export async function clipEditorsOf(t: Ctx, uri: vscode.Uri, labels: string[]): Promise<SongRecord['clipEditors']> {
	const out: SongRecord['clipEditors'] = [];
	for (const label of [...new Set(labels)].slice(0, MAX_PARTS)) {
		try {
			const state = await t.api.clipOpen(placeOf(uri), label);
			const tab = t.api.clips().find((c) => c.label === label);
			out.push({ part: label, editable: state?.editable ?? tab?.model?.editable, reason: tab?.model?.reason, kind: tab?.model?.kind });
		} catch (error) {
			out.push({ part: label, error: String(error) });
		}
		t.api.clipCloseAll();
	}
	return out;
}

/** Whether `span` lies inside one string literal of `code`: the edit of a clip's string or a selector. */
function insideString(code: string, span: { from: number; to: number }): boolean {
	let program: AstNode;
	try {
		program = parseSong(code);
	} catch {
		// Code that does not parse has no strings to read; the edit is then judged by the part's statement alone.
		return false;
	}
	let inside = false;
	walk(program, [], (node: AstNode) => {
		const string = (node.type === 'Literal' && typeof node.value === 'string') || node.type === 'TemplateLiteral';
		if (string && node.start < span.from && span.to < node.end) inside = true;
	});
	return inside;
}

type Gesture = { view: string; act: () => Promise<unknown>; allowed: { from: number; to: number } };

/**
 * One gesture: the text before and after it, the changed span and whether it lies outside what the gesture may touch
 * (the part's statement, or one string), whether the song still plays, then the text put back.
 */
export async function roundTrip(t: Ctx, uri: vscode.Uri, gesture: Gesture): Promise<SongRecord['roundTrip'][number]> {
	const before = await t.textLf(uri);
	try {
		await gesture.act();
		const after = await t.changedFrom(() => t.textLf(uri), before, 3000);
		if (after === before) return { view: gesture.view, ok: false, refused: 'nothing was written' };
		const edit = singleEdit(before, after);
		const span = { from: edit.from, to: edit.to };
		const outside = !(span.from >= gesture.allowed.from && span.to <= gesture.allowed.to) && !insideString(before, span);
		await vscode.commands.executeCommand('strdltn.play');
		await sleep(1200);
		const health = t.healthy(uri);
		const changed = `${before.slice(span.from, span.to).slice(0, 80)} -> ${edit.insert.slice(0, 80)}`;
		return { view: gesture.view, ok: !outside && !health.error, outsideChanged: outside, stillPlays: !health.error, changed };
	} catch (error) {
		return { view: gesture.view, ok: false, error: String(error) };
	} finally {
		if ((await t.textLf(uri)) !== before) await t.restore(uri, before);
	}
}

/** CPU of the engine's renderer over 4 s, percent of one core; undefined when the renderer is not known. */
export async function engineCpu(t: Ctx): Promise<number | undefined> {
	const pid = t.api.audioThreads().find((thread) => thread.kind === 'audio')?.pid;
	if (!pid || process.platform !== 'win32') return undefined;
	const read = () => Number(execFileSync('powershell', ['-NoProfile', '-Command', `[math]::Round((Get-Process -Id ${pid}).TotalProcessorTime.TotalMilliseconds)`], { encoding: 'utf8' }).trim());
	try {
		const first = read();
		const at = Date.now();
		// A measurement over time: CPU time is read twice, some seconds apart.
		await sleep(4000);
		const percent = Math.round(((read() - first) / (Date.now() - at)) * 100);
		return Number.isFinite(percent) ? percent : undefined;
	} catch {
		// The renderer went away (the page reloaded): no reading for this song.
		return undefined;
	}
}
