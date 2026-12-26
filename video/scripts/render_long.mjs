// Renders a long one-take recording in pieces (doc/VIDEO.md, "The functions video").
//
//   node scripts/render_long.mjs functions OneTake ../tmp/functions/out/name.mp4 [from piece]
//
// Remotion takes each frame of a large take out of its video for each place that shows it, about 3 a second at 2560 by
// 1600. From picture files it draws 16 a second, but half an hour of pictures is over 20 GB. So a piece's pictures are
// written over those of the piece before it. The pieces keep their sound uncompressed, so joining them leaves no gap.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const [recording, composition, out, first = '0'] = process.argv.slice(2);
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

const manifest = JSON.parse(readFileSync(join(assets, 'captures', 'manifest.json'), 'utf8'));
const { fps } = JSON.parse(readFileSync(join(video, 'video.config.json'), 'utf8'));
const { take } = manifest;
const source = join(assets, 'captures', 'take', take.video);
// As long as src/Root.tsx makes it.
const total = Math.min(take.frames.length, Math.ceil(Math.max(...take.audio.map((a) => a.offset + a.seconds)) * fps));
delete take.video;
take.frames = take.frames.map((_, i) => `f${i % PIECE}.jpg`);

mkdirSync(join(work, 'empty'), { recursive: true });
remotion('bundle', 'src/index.ts', `--public-dir=${join(work, 'empty')}`, `--out-dir=${bundle}`);
mkdirSync(join(pub, 'captures', 'take'), { recursive: true });
for (const name of ['script.json', 'logo.jpg', 'voice', 'audio']) cpSync(join(assets, name), join(pub, name), { recursive: true });
writeFileSync(join(pub, 'captures', 'manifest.json'), JSON.stringify(manifest));

const pieces = [];
for (let at = 0; at < total; at += PIECE) {
	const n = at / PIECE;
	const file = join(work, `piece-${n}.mkv`);
	pieces.push(file);
	if (n < Number(first)) continue;
	const last = Math.min(total, at + PIECE) - 1;
	const began = Date.now();
	ffmpeg(...(at ? ['-ss', String((at - 0.5) / fps)] : []), '-i', source, '-frames:v', String(last - at + 1), '-q:v', '2', '-start_number', '0', join(pub, 'captures', 'take', 'f%d.jpg'));
	remotion('render', bundle, composition, file, '--codec=h264-mkv', '--audio-codec=pcm-16', `--frames=${at}-${last}`, '--concurrency=8', '--crf=18');
	console.log(`piece ${n + 1} of ${Math.ceil(total / PIECE)}: ${Math.round((Date.now() - began) / 1000)} s`);
}
writeFileSync(join(work, 'pieces.txt'), pieces.map((file) => `file '${file.replaceAll('\\', '/')}'\n`).join(''));
ffmpeg('-f', 'concat', '-safe', '0', '-i', join(work, 'pieces.txt'), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', resolve(out));
console.log(`${out}: ${(total / fps / 60).toFixed(1)} minutes`);
