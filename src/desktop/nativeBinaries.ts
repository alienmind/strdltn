// The native binaries of the .vsix (src/shared/nativeBinaries.ts) on this machine: the path of one under dist/native/,
// and the copies that earlier versions downloaded into global storage, removed once.
import { desk, type Log } from '#host';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { bundledNativeFile, NATIVE_DIR, nativeKey } from '../shared/nativeBinaries';

/** musl Linux (Alpine): the binaries are built against glibc and do not load there. */
function isMusl(): boolean {
	if (process.platform !== 'linux') return false;
	const report = process.report?.getReport() as unknown as { header?: { glibcVersionRuntime?: string } } | undefined;
	return !report?.header?.glibcVersionRuntime;
}

/** This machine's key, as the binaries are named. */
export const NATIVE_KEY = nativeKey(process.platform, process.arch, isMusl());

/**
 * The path of binary `name` for this machine, or undefined when the build has none for it (the Output says so).
 * Never in a remote window: the extension host there is on another machine than the user's devices and VS Code.
 */
export function bundledBinary(dist: string, name: string, output: Log): string | undefined {
	if (desk.about.remote) return undefined;
	const file = join(dist, NATIVE_DIR, bundledNativeFile(name, NATIVE_KEY));
	if (existsSync(file)) return file;
	output.line(`[native] this build has no ${name} binary for ${NATIVE_KEY}: it stays off`);
	return undefined;
}

/** MIDI support and Koffi as earlier versions downloaded them. Nothing loads them now. */
export async function removeOldDownloads(storage: string, output: Log): Promise<void> {
	const old = join(storage, 'native');
	if (!existsSync(old)) return;
	try {
		await rm(old, { recursive: true, force: true });
		output.line(`[native] removed ${old}: the binaries come with the extension now`);
	} catch (error) {
		output.line(`[native] could not remove ${old}: ${(error as Error).message}`);
	}
}
