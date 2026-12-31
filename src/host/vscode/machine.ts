import * as os from 'node:os';
import { Worker } from 'node:worker_threads';
import type { Machine, Threads } from '../model/machine';
import { Place } from '../model/place';
import { Signal } from '../model/signal';
import { home } from './project';

const versions = process.versions as NodeJS.ProcessVersions & { electron?: string; chrome?: string };

function sandbox(): string | undefined {
	const { FLATPAK_ID, SNAP_NAME } = process.env;
	return FLATPAK_ID ? `Flatpak ${FLATPAK_ID}` : SNAP_NAME ? `Snap ${SNAP_NAME}` : undefined;
}

export const machine: Machine = {
	system: process.platform,
	arch: process.arch,
	release: os.release(),
	name: `${process.platform === 'win32' ? os.version() : os.type()} ${os.release()}`,
	get cpu() {
		const all = os.cpus();
		return { model: all[0]?.model.trim() ?? 'unknown', threads: all.length };
	},
	versions: { electron: versions.electron, chrome: versions.chrome, node: versions.node },
	sandbox: sandbox(),
	program: process.execPath,
	userHome: Place.onDisk(os.homedir()),
	variable: (name) => process.env[name],
};

export const threads: Threads = {
	start(name, { data, variables, memoryMb } = {}) {
		if (name === 'display-worker') throw new Error('its picture needs the web version for now');
		const worker = new Worker(home.tool.at('dist', `${name}.cjs`).disk, {
			workerData: data,
			...(variables ? { env: { ...process.env, ...variables } } : {}),
			...(memoryMb ? { resourceLimits: { maxOldGenerationSizeMb: memoryMb } } : {}),
		});
		const heard = new Signal<unknown>();
		const failed = new Signal<Error>();
		const ended = new Signal<number>();
		worker.on('message', (message) => heard.fire(message));
		worker.on('error', (error) => failed.fire(error as Error));
		worker.on('exit', (code) => ended.fire(code));
		return { post: (message) => worker.postMessage(message), onMessage: heard.on, onFail: failed.on, onEnd: ended.on, end: async () => void (await worker.terminate()) };
	},
};
