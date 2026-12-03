// The summary of a corpus run (scripts/test-corpus.mjs): one row per song with its verdicts, then per check and song
// group the count of each verdict, the reasons a lane or a clip editor gave for being read-only, and what the edits
// through the views did. `node scripts/corpus-summary.mjs <run folder> [<run folder to compare>]` writes summary.md
// into the first folder; with a second folder it adds a column per check with the change.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const CHECKS = ['evaluates', 'sounds', 'parts', 'clips', 'sections', 'session', 'rack', 'faders', 'clipEditors', 'roundTrip', 'cpu'];
const VERDICTS = ['P', 'p', 'F', '-'];
const ORDER = ['control', 'proposal', 'corpus'];

const read = (dir) =>
	readdirSync(dir)
		.filter((f) => f.endsWith('.json'))
		.map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')))
		.sort((a, b) => (a.group === b.group ? a.slug.localeCompare(b.slug) : ORDER.indexOf(a.group) - ORDER.indexOf(b.group)));

const tally = (songs) => Object.fromEntries(CHECKS.map((c) => [c, Object.fromEntries(VERDICTS.map((v) => [v, songs.filter((s) => s.verdicts?.[c] === v).length]))]));

function counted(list) {
	const counts = new Map();
	for (const item of list) counts.set(item, (counts.get(item) ?? 0) + 1);
	return [...counts].sort((a, b) => b[1] - a[1]);
}

function groupTable(title, songs, before) {
	const now = tally(songs);
	// Before and after are compared on the songs both runs have.
	const both = before && new Set(before.map((s) => s.slug).filter((slug) => songs.some((s) => s.slug === slug)));
	const old = before && tally(before.filter((s) => both.has(s.slug)));
	const same = before && tally(songs.filter((s) => both.has(s.slug)));
	const head = old ? ` Pass before | Pass after (the ${both.size} songs of both runs) |` : '';
	const lines = [`### ${title} (${songs.length} songs)`, '', `| Check | ${VERDICTS.join(' | ')} |${head}`, `|---|${VERDICTS.map(() => '---|').join('')}${old ? '---|---|' : ''}`];
	for (const c of CHECKS) lines.push(`| ${c} | ${VERDICTS.map((v) => now[c][v]).join(' | ')} |${old ? ` ${old[c].P} | ${same[c].P} |` : ''}`);
	return lines.join('\n');
}

function reasons(songs) {
	const lane = counted(songs.flatMap((s) => s.lanes.filter((l) => l.reason).map((l) => l.reason.replace(/\(.*?\)/g, '(...)'))));
	const editor = counted(songs.flatMap((s) => s.clipEditors.filter((c) => c.reason).map((c) => c.reason.replace(/\(.*?\)/g, '(...)'))));
	const trips = counted(songs.flatMap((s) => s.roundTrip.map((r) => `${r.view}: ${r.outsideChanged ? 'changed text outside the part' : r.stillPlays === false ? 'the song stopped evaluating' : r.ok ? 'ok' : (r.refused ?? r.error ?? 'failed').slice(0, 90)}`)));
	const errors = counted(songs.filter((s) => s.error).map((s) => s.error.split('\n')[0].slice(0, 90)));
	const show = (title, rows) => [`#### ${title}`, '', '| Count | What |', '|---|---|', ...rows.slice(0, 25).map(([what, n]) => `| ${n} | ${String(what).replace(/\|/g, '\|')} |`)].join('\n');
	return [show('Why a lane is read-only', lane), show('Why a clip editor is read-only', editor), show('Edits through the views', trips), show('Evaluation errors', errors)].join('\n\n');
}

const [dir, compare] = process.argv.slice(2);
const songs = read(dir);
const before = compare ? read(compare) : undefined;
const pick = (list, group) => list?.filter((s) => s.group === group);
const rows = songs.map((s) => `| ${s.slug} | ${s.group} | ${CHECKS.map((c) => s.verdicts?.[c] ?? '-').join(' | ')} | ${s.lanes.length} | ${s.cpu ?? ''} | ${s.seconds} |`);
const md = [
	`# Corpus run ${dir.split(/[\/]/).pop()}`,
	'',
	`${songs.length} songs. P pass, p partial, F fail, - not run. Rules in src/test/m0/corpusVerdicts.ts.${compare ? ` Compared with ${compare.split(/[\/]/).pop()}.` : ''}`,
	'',
	'## Per check',
	'',
	groupTable('Corpus', pick(songs, 'corpus'), pick(before, 'corpus')),
	'',
	groupTable('Control group (the template songs)', pick(songs, 'control'), pick(before, 'control')),
	'',
	groupTable('Proposals (template songs in the majority forms, src/test/corpus/proposals/)', pick(songs, 'proposal'), pick(before, 'proposal')),
	'',
	'## Reasons',
	'',
	'### Corpus',
	'',
	reasons(pick(songs, 'corpus')),
	'',
	'### Control group',
	'',
	reasons(pick(songs, 'control')),
	'',
	'## Per song',
	'',
	`| Song | Group | ${CHECKS.join(' | ')} | Lanes | CPU % | Seconds |`,
	`|---|---|${CHECKS.map(() => '---|').join('')}---|---|---|`,
	...rows,
	'',
].join('\n');
writeFileSync(join(dir, 'summary.md'), md);
console.log(`corpus: summary of ${songs.length} songs in ${join(dir, 'summary.md')}`);
