// Serves the control surface page (page.ts) on this computer: a browser gives WebMIDI to https and to localhost only.
//   pnpm surface:page          then open the address in Chrome or Edge
import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const here = (name) => fileURLToPath(new URL(name, import.meta.url));
const PORT = Number(process.env.PORT ?? 4189);

const result = await build({ entryPoints: [here('page.ts')], bundle: true, write: false, outdir: here('.'), format: 'iife', target: 'chrome120', loader: { '.ttf': 'dataurl' } });
const files = new Map(result.outputFiles.map((file) => [file.path.endsWith('.css') ? '/page.css' : '/page.js', file.contents]));
const types = { '/page.css': 'text/css', '/page.js': 'text/javascript' };

createServer(async (request, response) => {
	const path = new URL(request.url, 'http://localhost').pathname;
	const body = path === '/' ? await readFile(here('index.html')) : files.get(path);
	response.writeHead(body ? 200 : 404, { 'content-type': types[path] ?? 'text/html' });
	response.end(body ?? 'not found');
}).listen(PORT, '127.0.0.1', () => console.log(`Open http://localhost:${PORT} in Chrome or Edge, then press Connect MIDI. Ctrl+C ends the server.`));
