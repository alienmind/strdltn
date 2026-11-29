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
		const dir = join(tmpdir(), 'strdltn-upstream-test');
		mkdirSync(dir, { recursive: true });
		const stub = join(dir, 'kabelsalat-stub.mjs');
		writeFileSync(stub, 'export class SalatRepl {}\n');
		const entry = join(dir, 'entry.mjs');
		writeFileSync(entry, "export { mini } from '@strudel/mini';\nexport * as core from '@strudel/core';\n");
		const out = join(dir, `bundle-${process.pid}.mjs`);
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
