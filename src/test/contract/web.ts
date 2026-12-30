// The contract of the hosts on the web page's side of it, in Node: the worker's files, songs, settings and commands with
// a store in memory in place of the browser's. scripts/host-contract.test.mjs bundles it, as the page's build does.
import { actions } from '../../host/web/commands';
import { songs } from '../../host/web/documents';
import { files, ROOT } from '../../host/web/files';
import { disk, here, project } from '../../host/web/project';
import { openValues, settings, stores } from '../../host/web/settings';
import { opened, type Store, type StoreName } from '../../host/web/store';
import { runContract } from './cases';

class MemoryStore implements Pick<Store, 'all' | 'put'> {
	private readonly kept: Record<StoreName, Map<string, unknown>> = { files: new Map(), values: new Map() };

	async all<T>(name: StoreName): Promise<Map<string, T>> {
		return new Map(this.kept[name]) as Map<string, T>;
	}

	async put(name: StoreName, entries: Iterable<[string, unknown]>): Promise<void> {
		for (const [key, value] of entries) {
			if (value === undefined) this.kept[name].delete(key);
			else this.kept[name].set(key, value);
		}
	}
}

export async function contractOfTheWeb(check: (label: string, actual: unknown, expected: unknown) => void): Promise<void> {
	opened.store = new MemoryStore() as Pick<Store, 'all' | 'put'> as Store;
	files.open(new Map(), new Map(), 'http://localhost/');
	openValues(new Map(), { 'strdltn.faders.cables': true });
	const folder = here(ROOT).at('contract');
	await disk.makeFolder(folder);
	await runContract({ host: { actions, disk, project, settings, songs, stores }, folder, check });
}
