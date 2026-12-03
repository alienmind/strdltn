// Counts the techniques of doc/CORPUS.md "Techniques found" over the corpus and over the template songs, by pattern
// match on the code with comments taken out (as INDEX.md's tags were found; not by evaluating). Groups: the stored and
// adapted tracks (`corpus`), the `tech-*` songs written to give a rare technique 3 songs (`fillers`), and the songs of
// the test workspace (`template`). `node scripts/corpus-techniques.mjs` prints a Markdown table and the majority per
// question.
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const strip = (code) => code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
const files = (dir, filter = () => true) => readdirSync(dir).filter((f) => f.endsWith('.strudel') && filter(f)).map((f) => strip(readFileSync(join(dir, f), 'utf8')));
const corpusDir = join(root, 'src', 'test', 'corpus');
const groups = {
	corpus: files(corpusDir, (f) => !f.startsWith('tech-')),
	fillers: files(corpusDir, (f) => f.startsWith('tech-')),
	template: [...files(join(root, 'src', 'test', 'workspace')), ...files(join(root, 'src', 'test', 'workspace', 'examples'))],
};

const has = (re) => (code) => re.test(code);
const noLabel = (code) => !/^\s*[_S]?\$[A-Za-z0-9_]*\s*:/m.test(code) && !/^\s*[A-Za-z_][A-Za-z0-9_]*\s*:\s*[a-z"$`]/m.test(code);

/** Each technique: question, name, test. The questions are the four the brief asks a majority for, plus the rest. */
const TECHNIQUES = [
	['parts', 'no label: one expression, mostly a top-level stack(...)', noLabel],
	['parts', 'anonymous `$:` parts', has(/^\s*_?\$\s*:/m)],
	['parts', 'named `$name:` parts', has(/^\s*[_S]?\$[A-Za-z][A-Za-z0-9_]*\s*:/m)],
	['parts', 'plain JavaScript labels (`c:`, `drums:`)', has(/^[ \t]*[a-z][A-Za-z0-9_]*[ \t]*:[ \t]*(note|n|s|sound|stack|chord|arrange|cat|seq|"|\w+\.)/m)],
	['parts', 'muted `_$:` parts', has(/^\s*_\$[A-Za-z0-9_]*\s*:/m)],
	['parts', 'solo `S$:`', has(/^\s*S\$[A-Za-z0-9_]*\s*:/m)],
	['parts', '`.p("name")`', has(/\.p\(\s*['"`]/)],
	['parts', 'const blocks `const X = stack(...)`', has(/(const|let|var)\s+\w+\s*=\s*stack\(/)],
	['clips', "strdltn's form, object selector `\"<A@4 B@8>\".pickRestart({...}|NAME)`", has(/"<[^"]*>"\s*\.pickRestart\(\s*(\{|[A-Z_][A-Z0-9_]*\s*\))/)],
	['clips', 'array selector `"<0@8 1@4>".pickRestart([...])`', has(/\.(pickRestart|pickReset|pick|inhabit|squeeze)\(\s*\[/)],
	['clips', 'selector string as a const shared by parts (`song.pickRestart`)', has(/\b[a-z]\w*\s*\.pickRestart\(/)],
	['clips', 'selector slowed with `/N`', has(/"<[^"]*>\/\d+"\s*\.pick/)],
	['clips', 'several clips at once in a selector `[0,1]@n`', has(/"<[^"]*\[\d+\s*,\s*\d+[^\]]*\][@!]?[^"]*>[^"]*"\s*\.pick/)],
	['clips', 'own `register(\'pickRestart\')`', has(/register\(\s*['"]pickRestart['"]/)],
	['clips', 'mask string per part `.mask("<0!3 1>")`', has(/\.mask\(\s*["`]<[^"`]*[01x~]/)],
	['clips', 'phrases joined with `cat(...)` / `seq(...)`', has(/\b(cat|seq|fastcat|slowcat|timeCat|stepcat)\(/)],
	['clips', 'generated notes (`irand`, `perlin`, `rand`, `chooseCycles`)', has(/\b(irand|perlin|rand|chooseCycles|choose|degradeBy)\b/)],
	['sections', '`arrange()` anywhere', has(/\barrange\(/)],
	['sections', '`arrange()` with named constants as bar counts', has(/arrange\([\s\S]*?\[\s*[A-Za-z_]\w*\s*,/)],
	['sections', '`arrange()` nested in a const', has(/(const|let|var)\s+\w+\s*=\s*arrange\(/)],
	['sections', 'mask strings per part as the form', has(/\.mask\(\s*["`]<[^"`]*[!@]\d/)],
	['sections', '`every`, `when`, `whenmod`, `chunk`, `iter`, `lastOf`, `firstOf`', has(/\.(every|when|whenmod|chunk|iter|lastOf|firstOf)\(/)],
	['sections', 'no form: no arrange, no selector, no mask run', (c) => !/\barrange\(|\.pick\w*\(|\.mask\(/.test(c)],
	['effects', '`all(x => ...)` on every part', has(/\ball\(/)],
	['effects', 'effects after the `)` of a whole-song `stack(...)`', has(/^\s*\)\s*\.(room|cpm|gain|lpf|delay|size|shape|postgain|hpf|slow|fast|velocity|orbit|pianoroll|_pianoroll|punchcard|_punchcard|scope|_scope|compressor|distort)\b/m)],
	['effects', '`.orbit()` / `.duck()` sends', has(/\.(orbit|duck|duckorbit)\(/)],
	['effects', 'layering with functions `jux`, `off`, `superimpose`, `layer`, `echoWith`', has(/\.(jux|off|superimpose|layer|echoWith|echo|stut)\(/)],
	['effects', 'effects only per part (no `all`, nothing after a stack)', (c) => !/\ball\(/.test(c) && !/^\s*\)\s*\.\w+\(/m.test(c)],
	['mini', '`@` inside `< >`', has(/"[^"]*<[^">]*@[^">]*>[^"]*"/)],
	['mini', '`/` slow in mini-notation', has(/"[^"\n]*[\]>a-z0-9]\/\d[^"]*"/)],
	['mini', '`|` random choice', has(/"[^"\n]*\|[^"\n]*"/)],
	['mini', '`..` range', has(/"[^"\n]*\d\s*\.\.\s*\d[^"\n]*"/)],
	['mini', '`{ }` polymeter', has(/"[^"\n]*\{[^"\n]*\}[^"\n]*"/)],
	['mini', 'Euclid `(3,8)`', has(/"[^"\n]*\(\s*\d+\s*,\s*\d+[^"\n]*"/)],
	['sound', '`.scale()`', has(/\.scale\(/)],
	['sound', '`chord()` / `voicing()` / `.arp()`', has(/\b(chord|voicing|rootNotes)\(|\.arp\(/)],
	['sound', 'signals on controls (`sine.range`, `perlin`, `saw.slow`)', has(/\b(sine|cosine|saw|isaw|tri|square|perlin)\b\s*\./)],
	['sound', '`register(...)` of the song\'s own functions', has(/\bregister\(/)],
	['sound', '`slider()`', has(/\bslider\(/)],
	['sound', '`.midi()`', has(/\.midi\(/)],
	['samples', '`samples(...)`', has(/\bsamples\(/)],
	['samples', 'visuals `.pianoroll()` `.scope()` `.punchcard()` `.spiral()`', has(/\._?(pianoroll|scope|punchcard|spiral)\(/)],
	['samples', 'Hydra', has(/initHydra|\bH\(|\.out\(\)/)],
	['samples', 'early-Strudel APIs (`.piano()`, `.tone()`, `Tone.`)', has(/\.piano\(\)|\.tone\(|\bTone\./)],
	['samples', 'Csound', has(/csound|loadOrc/i)],
];

const table = ['| Question | Technique | Corpus | Fillers | Template |', '|---|---|---|---|---|'];
const byQuestion = {};
for (const [question, name, test] of TECHNIQUES) {
	const counts = Object.fromEntries(Object.entries(groups).map(([g, list]) => [g, list.filter(test).length]));
	table.push(`| ${question} | ${name} | ${counts.corpus} | ${counts.fillers} | ${counts.template} |`);
	(byQuestion[question] ??= []).push({ name, ...counts });
}
console.log(`Songs: corpus ${groups.corpus.length}, fillers ${groups.fillers.length}, template ${groups.template.length}.\n`);
console.log(table.join('\n'));
console.log('\nMost used per question (corpus):');
for (const [question, rows] of Object.entries(byQuestion)) {
	const top = [...rows].sort((a, b) => b.corpus - a.corpus)[0];
	console.log(`- ${question}: ${top.name} (${top.corpus} of ${groups.corpus.length})`);
}
