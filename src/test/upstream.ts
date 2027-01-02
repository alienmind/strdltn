// Upstream Strudel in Node, for unit tests that check our mini-notation reader and writers against what upstream
// really plays. @strudel/core 1.2.6 does not load in plain Node (its import of @kabelsalat/web names an export the
// package's Node build lacks), so the test bundles it with esbuild once, with that one import stubbed, into the
// system's temp folder. Nothing of this goes into the extension.
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let loaded: Promise<{ mini: (text: string) => Any; core: Any }> | undefined;

/** `mini` of @strudel/mini and the module of @strudel/core, as the engine has them. */
export function upstream(): Promise<{ mini: (text: string) => Any; core: Any }> {
	loaded ??= (async () => {
		const { build } = await import('esbuild');
		// A folder per process: the test files run side by side, and one must not read a file another is writing.
		const dir = join(tmpdir(), `strdltn-upstream-test-${process.pid}`);
		mkdirSync(dir, { recursive: true });
		const stub = join(dir, 'kabelsalat-stub.mjs');
		writeFileSync(stub, 'export class SalatRepl {}\n');
		const entry = join(dir, 'entry.mjs');
		writeFileSync(entry, "export { mini } from '@strudel/mini';\nexport * as core from '@strudel/core';\n");
		const out = join(dir, 'bundle.mjs');
		await build({
			entryPoints: [entry],
			bundle: true,
			platform: 'node',
			format: 'esm',
			outfile: out,
			nodePaths: [join(process.cwd(), 'node_modules')],
			alias: { '@kabelsalat/web': stub },
			logLevel: 'silent',
		});
		// Upstream greets on load and warns that there is no window; the test output does not need it.
		const { log, warn } = console;
		console.log = console.warn = () => {};
		try {
			return await import(pathToFileURL(out).href);
		} finally {
			Object.assign(console, { log, warn });
		}
	})();
	return loaded;
}

/** What upstream plays for a mini-notation string over `cycles` cycles: `begin-end:value` per onset, sorted. */
export async function upstreamEvents(text: string, cycles = 1): Promise<string[]> {
	const { mini } = await upstream();
	return (mini(text).queryArc(0, cycles) as Any[])
		.filter((hap) => hap.hasOnset())
		.map((hap) => `${round(hap.whole.begin.valueOf())}-${round(hap.whole.end.valueOf())}:${Array.isArray(hap.value) ? hap.value.join(':') : hap.value}`)
		.sort();
}

export function round(x: number): number {
	return Math.round(x * 1e6) / 1e6;
}

let songLoaded: Promise<Any> | undefined;

/**
 * What upstream plays for a whole song, as the engine evaluates it: core, mini, tonal and the transpiler (so `$name:`
 * parts and `slider(...)` work), each part's haps in [0, cycles), the tempo, or the error. `slider` is a value read
 * at each query, as the engine has it, without the widget that moves it. The parts are taken as `tagChains` in src/webview/main.ts takes them, by wrapping `.p`.
 */
export async function upstreamSong(code: string, cycles: number): Promise<{ cps: number; parts: { chain: string; haps: { begin: number; end: number; value: Any }[] }[]; error?: string }> {
	songLoaded ??= (async () => {
		const { build } = await import('esbuild');
		const dir = join(tmpdir(), `strdltn-upstream-song-${process.pid}`);
		mkdirSync(dir, { recursive: true });
		const stub = join(dir, 'kabelsalat-stub.mjs');
		writeFileSync(stub, 'export class SalatRepl {}\n');
		const entry = join(dir, 'entry.mjs');
		writeFileSync(entry, "export * as mini from '@strudel/mini';\nexport * as core from '@strudel/core';\nexport * as tonal from '@strudel/tonal';\nexport { transpiler } from '@strudel/transpiler';\n");
		const out = join(dir, 'bundle.mjs');
		await build({ entryPoints: [entry], bundle: true, platform: 'node', format: 'esm', outfile: out, nodePaths: [join(process.cwd(), 'node_modules')], alias: { '@kabelsalat/web': stub }, logLevel: 'silent' });
		const { log, warn, error } = console;
		console.log = console.warn = console.error = () => {};
		try {
			const m = await import(pathToFileURL(out).href);
			await m.core.evalScope(m.core, m.mini, m.tonal, { slider: (value: number) => m.core.ref(() => value), sliderWithID: (_id: string, value: number) => m.core.ref(() => value) });
			return m;
		} finally {
			Object.assign(console, { log, warn, error });
		}
	})();
	const { core, transpiler } = await songLoaded;
	const collected = new Map<string, Any>();
	let anonymous = 0;
	let failure: string | undefined;
	const wrap = () => {
		const prototype = core.Pattern.prototype;
		const original = prototype.p;
		if (original.strdltnTest) return;
		const wrapped = function (this: Any, id: Any) {
			collected.set(id === '$' ? `$#${anonymous++}` : String(id), this);
			return original.call(this, id);
		};
		(wrapped as Any).strdltnTest = true;
		prototype.p = wrapped;
	};
	const repl = core.repl({ defaultOutput: () => undefined, getTime: () => 0, transpiler, beforeEval: wrap, onEvalError: (e: Error) => (failure = e.message) });
	const { log, warn, error } = console;
	console.log = console.warn = console.error = () => {};
	let pattern: Any;
	try {
		pattern = await repl.evaluate(code, false);
	} finally {
		Object.assign(console, { log, warn, error });
	}
	const cps = Number(repl.scheduler.cps);
	if (failure) return { cps, parts: [], error: failure };
	const patterns: [string, Any][] = collected.size ? [...collected] : pattern ? [['', pattern]] : [];
	const parts = patterns.map(([chain, p]) => ({
		chain,
		haps: (p.queryArc(0, cycles) as Any[])
			.filter((hap) => hap.hasOnset())
			.map((hap) => ({ begin: Number(hap.whole.begin), end: Number(hap.whole.end), value: hap.value })),
	}));
	return { cps, parts };
}
