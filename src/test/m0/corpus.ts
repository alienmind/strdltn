// Step `corpus` of the integration test (pnpm test:corpus, not part of the other runs): every song of
// src/test/corpus/ and, as a control group, the template's songs of the test workspace, one after the other in the
// test window. Per song it records evaluation errors, sound, parts, clips, sections, the Session, the Rack, the
// Faders, the clip editors, one edit through each view with the text around it, and the engine's CPU; a JSON per
// song under STRDLTN_CORPUS_OUT. It records, it does not assert.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as vscode from 'vscode';
import { readChains } from '../../shared/chains';
import { songParts } from '../../shared/songParts';
import { type Ctx, EDITOR } from './context';
import { arrangementOf, clipEditorsOf, engineCpu, loudest, racksOf, roundTrip, sessionOf } from './corpusProbes';
import { type SongRecord, verdicts } from './corpusVerdicts';
import { placeOf } from '../../host/vscode/places';

interface Song {
	slug: string;
	group: SongRecord['group'];
	/** The file the test plays: a copy for the corpus, the workspace's own for the control group. */
	uri: vscode.Uri;
	source?: string;
}

export async function runCorpus(t: Ctx): Promise<void> {
	const root = vscode.Uri.joinPath(t.folder, '..', '..', '..').fsPath;
	const out = process.env.STRDLTN_CORPUS_OUT ?? join(root, '.strdltn', 'tmp', 'corpus', 'run');
	mkdirSync(out, { recursive: true });
	const songs = corpusSongs(t, root);
	const results: Record<string, unknown> = { out, songs: songs.length, done: [] as string[] };
	t.steps.corpus = results;
	for (const song of songs) {
		const file = join(out, `${song.slug}.json`);
		if (existsSync(file)) continue;
		const record = await runSong(t, song).catch((error: unknown) => failed(song, error));
		record.verdicts = verdicts(record);
		writeFileSync(file, JSON.stringify(record, null, 2));
		(results.done as string[]).push(song.slug);
		t.save();
	}
}

/** The songs of this window: corpus and control group, filtered by STRDLTN_CORPUS_ONLY / _FROM, cut by _SHARD (i/n). */
function corpusSongs(t: Ctx, root: string): Song[] {
	const corpusDir = join(root, 'src', 'test', 'corpus');
	const copies = vscode.Uri.joinPath(t.folder, 'corpus');
	const corpus: Song[] = readdirSync(corpusDir)
		.filter((f) => f.endsWith('.strudel'))
		.sort()
		.map((f) => ({ slug: f.replace(/\.strudel$/, ''), group: 'corpus', uri: vscode.Uri.joinPath(copies, f), source: join(corpusDir, f) }));
	const examples = readdirSync(join(t.folder.fsPath, 'examples')).filter((f) => f.endsWith('.strudel')).sort();
	const control: Song[] = [
		{ slug: 'control-demo', group: 'control', uri: t.demo },
		...examples.map((f): Song => ({ slug: `control-${f.replace(/\.strudel$/, '')}`, group: 'control', uri: vscode.Uri.joinPath(t.folder, 'examples', f) })),
	];
	const proposalsDir = join(corpusDir, 'proposals');
	const proposals: Song[] = (existsSync(proposalsDir) ? readdirSync(proposalsDir) : [])
		.filter((f) => f.endsWith('.strudel'))
		.sort()
		.map((f) => ({ slug: `proposal-${f.replace(/.strudel$/, '')}`, group: 'proposal', uri: vscode.Uri.joinPath(copies, `proposal-${f}`), source: join(proposalsDir, f) }));
	let songs = [...control, ...proposals, ...corpus];
	const only = process.env.STRDLTN_CORPUS_ONLY?.split(',').map((s) => s.trim()).filter(Boolean);
	if (only?.length) songs = songs.filter((s) => only.includes(s.slug));
	const from = process.env.STRDLTN_CORPUS_FROM;
	if (from) songs = songs.slice(Math.max(0, songs.findIndex((s) => s.slug === from)));
	const shard = /^(\d+)\/(\d+)$/.exec(process.env.STRDLTN_CORPUS_SHARD ?? '');
	if (shard) songs = songs.filter((_, i) => i % Number(shard[2]) === Number(shard[1]));
	return songs;
}

function failed(song: Song, error: unknown): SongRecord {
	return { ...emptyRecord(song), error: `the run threw: ${String((error as Error)?.message ?? error)}` };
}

function emptyRecord(song: Song): SongRecord {
	return { slug: song.slug, group: song.group, evaluated: false, problems: [], levels: {}, expectedParts: 0, lanes: [], strips: 0, members: 0, sections: [], codeHasArrange: false, rack: [], clipEditors: [], roundTrip: [], seconds: 0 };
}

/** Opens and plays the song, then reads every view and edits through each. */
async function runSong(t: Ctx, song: Song): Promise<SongRecord> {
	const started = Date.now();
	const record = emptyRecord(song);
	if (song.source) await vscode.workspace.fs.writeFile(song.uri, readFileSync(song.source));
	const original = await t.textLf(song.uri);
	await vscode.commands.executeCommand('strdltn.stop');
	await vscode.commands.executeCommand('vscode.openWith', song.uri, EDITOR);
	await t.until(() => t.has('editor', song.uri, 'local samples'), 30000);
	await vscode.commands.executeCommand('strdltn.play');
	await t.until(() => !!t.session('editor', song.uri)?.started || !!t.session('editor', song.uri)?.error, 15000);
	// What the first bars of the song log (a missing sample, an unknown sound) comes in this time.
	await t.until(() => !!t.session('editor', song.uri)?.error, 3000);
	const health = t.healthy(song.uri);
	record.evaluated = !!health.started && !health.error;
	if (health.error) record.error = health.error;
	// The overlay click of the runner comes a moment after the first Play: that warning is the test's, not the song's.
	record.problems = health.problems.filter((line) => !line.includes('a click inside the webview is needed'));
	record.codeHasArrange = /\barrange\s*\(/.test(original);
	if (record.evaluated) await readViews(t, song, record);
	await vscode.commands.executeCommand('strdltn.stop');
	await t.closeTabs(song.uri);
	if (song.group === 'control' && (await t.textLf(song.uri)) !== original) await t.restore(song.uri, original);
	record.seconds = Math.round((Date.now() - started) / 1000);
	return record;
}

async function readViews(t: Ctx, song: Song, record: SongRecord): Promise<void> {
	const model = readChains(await t.textLf(song.uri));
	const chains = 'error' in model ? [] : model.chains;
	const members = 'error' in model ? [] : model.members;
	const stackedChains = new Set(members.map((m) => m.chain));
	record.expectedParts = chains.length - stackedChains.size + members.filter((m) => m.stack === undefined).length;
	t.allStrips();
	const state = await t.api.mixerShow([]);
	record.strips = state?.strips.length ?? 0;
	record.members = members.length;
	const keys = engineKeys(chains.map((c) => c.label));
	record.levels = Object.fromEntries(Object.entries(await loudest(t)).filter(([key]) => keys.has(key)));
	const arrangement = await arrangementOf(t, song.uri);
	record.lanes = arrangement.lanes.map((lane) => ({ chain: lane.chain, clips: lane.clips, form: lane.form, generated: lane.generated, reason: lane.reason }));
	record.sections = arrangement.sections;
	record.sampleMs = arrangement.ms;
	record.session = await sessionOf(t, arrangement.sections.length);
	await vscode.commands.executeCommand('strdltn.play');
	record.rack = await racksOf(t, song.uri, chains.length);
	record.clipEditors = await clipEditorsOf(t, song.uri, chains.map((c) => c.label));
	record.roundTrip = await roundTrips(t, song.uri, arrangement.lanes);
	// The engine's renderer is known once the priority helper has raised its audio thread, about 1 s after Play.
	await t.until(() => t.api.audioThreads().some((thread) => thread.kind === 'audio'), 6000);
	record.cpu = await engineCpu(t);
}

/** The keys the meters use for the song's strips: labels, `$#n` for the n-th `$:`, `@master`. Others are older songs'. */
function engineKeys(labels: string[]): Set<string> {
	let anonymous = 0;
	return new Set(['@master', ...labels.map((label) => (label === '$' ? `$#${anonymous++}` : label))]);
}

type Lanes = ReturnType<Ctx['api']['arrangement']>['lanes'];

/** One edit through each view: a Rack knob, a Faders mute, an Arrangement clip delete, a clip editor note. */
async function roundTrips(t: Ctx, uri: vscode.Uri, lanes: Lanes): Promise<SongRecord['roundTrip']> {
	const text = await t.textLf(uri);
	const model = readChains(text);
	if ('error' in model || !model.chains.length) return [];
	const chain = model.chains[0]!;
	const part = { from: chain.from, to: chain.to };
	const out: SongRecord['roundTrip'] = [];
	await t.api.rackSelect(placeOf(uri), 0);
	const card = t.api.rack().rack?.cards.find((c) => c.params.some((p) => p.kind === 'literal' && typeof p.value === 'number'));
	const param = card?.params.find((p) => p.kind === 'literal' && typeof p.value === 'number');
	if (card && param) out.push(await roundTrip(t, uri, { view: 'rack', allowed: part, act: () => t.api.rackKnob(card.id, param.name, (param.value || 0.5) * 1.25, 'end') }));
	else out.push({ view: 'rack', ok: false, refused: 'no card with a plain number' });
	const member = model.members.find((m) => m.mutable);
	const mute = chain.bare && member ? () => t.api.mixerMember(member.index, 'mute') : () => t.api.mixerToggle(0, 'mute');
	out.push(await roundTrip(t, uri, { view: 'faders', allowed: part, act: mute }));
	const laneIndex = lanes.findIndex((l) => l.spans.length > 0);
	const span = /^(\d+)\+(\d+)$/.exec(lanes[laneIndex]?.spans[0] ?? '');
	if (span) {
		const owner = model.chains[songParts(text)[laneIndex]?.chain ?? 0] ?? chain;
		const gesture = { op: 'delete' as const, start: Number(span[1]), bars: Number(span[2]) };
		out.push(await roundTrip(t, uri, { view: 'arrangement', allowed: { from: owner.from, to: owner.to }, act: async () => t.api.arrangementMessage({ type: 'clipEdit', chain: laneIndex, gesture }) }));
	} else out.push({ view: 'arrangement', ok: false, refused: 'no clip drawn' });
	out.push(await clipNoteTrip(t, uri, chain.label, part));
	return out;
}

/** The clip editor of the first part: its first note one step up, or its first drum step toggled. */
async function clipNoteTrip(t: Ctx, uri: vscode.Uri, label: string, part: { from: number; to: number }): Promise<SongRecord['roundTrip'][number]> {
	await t.api.clipOpen(placeOf(uri), label);
	const model = t.api.clips().find((c) => c.label === label)?.model;
	try {
		if (!model?.editable) return { view: 'clipEditor', ok: false, refused: model?.reason ?? 'no clip editor' };
		const notes = model.melody?.notes ?? [];
		const drums = model.drums;
		const row = drums?.rows[0];
		if (notes.length) {
			const moved = notes.map((n, i) => (i === 0 ? { ...n, pitch: n.pitch + 1 } : n));
			return await roundTrip(t, uri, { view: 'clipEditor', allowed: part, act: () => t.api.clipMessage(label, { type: 'notes', notes: moved, velocity: false }) });
		}
		if (drums && row) {
			const flipped = { ...drums, rows: [{ ...row, hits: row.hits.map((h, i) => (i === 0 ? (h ? 0 : 1) : h)) }, ...drums.rows.slice(1)] };
			return await roundTrip(t, uri, { view: 'clipEditor', allowed: part, act: () => t.api.clipMessage(label, { type: 'drums', drums: flipped }) });
		}
		return { view: 'clipEditor', ok: false, refused: 'the clip has no notes or steps' };
	} finally {
		t.api.clipCloseAll();
	}
}
