// Renders a long one-take recording in pieces (doc/VIDEO.md, "The functions video").
//
//   node scripts/render_long.mjs functions OneTake ../tmp/functions/out/name.mp4 [from piece] [--tight] [--language=de]
//
// --tight: the take without its holes, as scripts/tighten.py left it. --language: a script's `translations`.
//
// Remotion takes each frame of a large take out of its video for each place that shows it, about 3 a second at 2560 by
// 1600. From picture files it draws 16 a second, but half an hour of pictures is over 20 GB. So a piece's pictures are
// written over those of the piece before it. The pieces keep their sound uncompressed, so joining them leaves no gap.
import { takeFrames } from './length.mjs';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const options = process.argv.slice(2).filter((arg) => arg.startsWith('--'));
const [recording, composition, out, first = '0'] = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const language = options.find((o) => o.startsWith('--language='))?.split('=')[1];
const PIECE = 6000;
const video = resolve(import.meta.dirname, '..');
const assets = resolve(video, '..', 'tmp', recording);
const work = resolve(video, '..', '.strdltn', 'tmp', 'render', recording);
const bundle = join(work, 'bundle');
const pub = join(bundle, 'public');

const store = join(video, 'node_modules', '.pnpm');
const pack = readdirSync(store).find((name) => name.startsWith(`@remotion+compositor-${process.platform}-${process.arch}`));
if (!pack) throw new Error('no compositor of Remotion for this system');
const compositor = join(store, pack, 'node_modules', '@remotion', pack.replace(/^@remotion\+/, '').replace(/@.*$/, ''));
const ffmpeg = (...args) => execFileSync(join(compositor, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'), ['-loglevel', 'error', '-y', ...args], { stdio: 'inherit', cwd: compositor });
const remotion = (...args) => execFileSync(process.execPath, [join(video, 'node_modules', '@remotion', 'cli', 'remotion-cli.js'), ...args], { cwd: video, stdio: ['ignore', 'ignore', 'inherit'] });

const manifest = JSON.parse(readFileSync(join(assets, 'captures', options.includes('--tight') ? 'manifest-tight.json' : 'manifest.json'), 'utf8'));
const { fps, voice } = JSON.parse(readFileSync(join(video, 'video.config.json'), 'utf8'));
const { take } = manifest;
const recorded = take.video;
// As long as src/Root.tsx makes it.
const [script, words] = ['script.json', join('voice', voice, 'words.json')].map((name) => (existsSync(join(assets, name)) ? JSON.parse(readFileSync(join(assets, name), 'utf8')) : {}));
const total = takeFrames(manifest, words, { fps, endSeconds: script.endSeconds ?? 5 });
delete take.video;
take.frames = take.frames.map((_, i) => `f${i % PIECE}.jpg`);

/** Writes the pictures of the frames `from` to `to`, out of the ranges of its videos that the take keeps. */
function pictures(from, to) {
	let start = 0;
	for (const [a, b, name = recorded] of take.keep ?? [[0, total]]) {
		const [first, last] = [Math.max(from, start), Math.min(to, start + b - a)];
		if (first < last) {
			const at = a + first - start;
			ffmpeg(...(at ? ['-ss', String((at - 0.5) / fps)] : []), '-i', join(assets, 'captures', 'take', name), '-frames:v', String(last - first), '-q:v', '2', '-start_number', String(first - from), join(pub, 'captures', 'take', 'f%d.jpg'));
		}
		start += b - a;
	}
}

mkdirSync(join(work, 'empty'), { recursive: true });
remotion('bundle', 'src/index.ts', `--public-dir=${join(work, 'empty')}`, `--out-dir=${bundle}`);
mkdirSync(join(pub, 'captures', 'take'), { recursive: true });
for (const name of ['script.json', 'logo.jpg', 'voice', 'audio']) if (existsSync(join(assets, name))) cpSync(join(assets, name), join(pub, name), { recursive: true });
writeFileSync(join(pub, 'captures', 'manifest.json'), JSON.stringify(manifest));

const pieces = [];
for (let at = 0; at < total; at += PIECE) {
	const n = at / PIECE;
	const file = join(work, `piece-${n}.mkv`);
	pieces.push(file);
	if (n < Number(first)) continue;
	const last = Math.min(total, at + PIECE) - 1;
	const began = Date.now();
	pictures(at, last + 1);
	remotion('render', bundle, composition, file, '--codec=h264-mkv', '--audio-codec=pcm-16', `--frames=${at}-${last}`, '--concurrency=8', '--crf=18', ...(language ? [`--props=${JSON.stringify({ language })}`] : []));
	console.log(`piece ${n + 1} of ${Math.ceil(total / PIECE)}: ${Math.round((Date.now() - began) / 1000)} s`);
}
writeFileSync(join(work, 'pieces.txt'), pieces.map((file) => `file '${file.replaceAll('\\', '/')}'\n`).join(''));
ffmpeg('-f', 'concat', '-safe', '0', '-i', join(work, 'pieces.txt'), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', resolve(out));
console.log(`${out}: ${(total / fps / 60).toFixed(1)} minutes`);
