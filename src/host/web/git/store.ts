// The clones in the browser, in an IndexedDB of their own: what is known of each repository, and the contents of files that are
// in a commit, by their hash. The user's files themselves are with all the others (../store.ts).
import type { Blobs, RepoState } from '../../../shared/git/state';
import { done, finished } from '../store';

const NAME = 'strdltn-git';
const [REPOS, BLOBS, VALUES] = ['repos', 'blobs', 'values'];

/** Every key of one clone: `/` and the character after it. */
const keysOf = (id: string) => IDBKeyRange.bound(`${id}/`, `${id}0`, false, true);

export class CloneStore {
	private db: Promise<IDBDatabase> | undefined;

	/** Opened with the first question: who uses no git has no such database. */
	private open(): Promise<IDBDatabase> {
		this.db ??= (() => {
			const request = indexedDB.open(NAME, 1);
			request.onupgradeneeded = () => {
				for (const name of [REPOS, BLOBS, VALUES]) request.result.createObjectStore(name);
			};
			return done(request);
		})();
		return this.db;
	}

	private async read<T>(name: string, ask: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
		return done(ask((await this.open()).transaction(name).objectStore(name)));
	}

	private async write(name: string, work: (store: IDBObjectStore) => void): Promise<void> {
		const transaction = (await this.open()).transaction(name, 'readwrite');
		work(transaction.objectStore(name));
		await finished(transaction);
	}

	all(): Promise<RepoState[]> {
		return this.read(REPOS, (store) => store.getAll() as IDBRequest<RepoState[]>);
	}

	save(state: RepoState): Promise<void> {
		return this.write(REPOS, (store) => void store.put(state, state.id));
	}

	async drop({ id }: RepoState): Promise<void> {
		await this.write(REPOS, (store) => void store.delete(id));
		await this.write(BLOBS, (store) => void store.delete(keysOf(id)));
	}

	/** The address of the relay that was there at the last visit, so that a start without a network knows it. */
	relay(): Promise<unknown> {
		return this.read(VALUES, (store) => store.get('relay') as IDBRequest<unknown>);
	}

	keepRelay(address: string): Promise<void> {
		return this.write(VALUES, (store) => void store.put(address, 'relay'));
	}

	blobs({ id }: RepoState): Blobs {
		return {
			get: (hash) => this.read(BLOBS, (store) => store.get(`${id}/${hash}`) as IDBRequest<Uint8Array | undefined>),
			put: (hash, bytes) => this.write(BLOBS, (store) => void store.put(bytes, `${id}/${hash}`)),
			keep: (needed, wanted, small) =>
				this.write(BLOBS, (store) => {
					const request = store.openCursor(keysOf(id));
					request.onsuccess = () => {
						const cursor = request.result;
						if (!cursor) return;
						const hash = String(cursor.key).slice(id.length + 1);
						if (!needed.has(hash) && !(wanted.has(hash) && (cursor.value as Uint8Array).length <= small)) cursor.delete();
						cursor.continue();
					};
				}),
		};
	}
}
