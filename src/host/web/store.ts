// What the browser keeps for the web editor, in one IndexedDB: the user's files, and small values by name (the settings,
// what the extension remembers, the open tabs).
const NAME = 'strdltn';
export type StoreName = 'files' | 'values';

export const done = <T>(request: IDBRequest<T>) =>
	new Promise<T>((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error ?? new Error('the browser did not answer'));
	});

/** Once the browser has written all of it. */
export const finished = (transaction: IDBTransaction) =>
	new Promise<void>((resolve, reject) => {
		transaction.oncomplete = () => resolve();
		transaction.onabort = () => reject(transaction.error ?? new Error('the browser kept nothing'));
	});

export class Store {
	private readonly db: IDBDatabase;

	private constructor(db: IDBDatabase) {
		this.db = db;
	}

	static async open(): Promise<Store> {
		const request = indexedDB.open(NAME, 1);
		request.onupgradeneeded = () => {
			request.result.createObjectStore('files');
			request.result.createObjectStore('values');
		};
		return new Store(await done(request));
	}

	async all<T>(name: StoreName): Promise<Map<string, T>> {
		const store = this.db.transaction(name).objectStore(name);
		const [keys, values] = await Promise.all([done(store.getAllKeys()), done(store.getAll())]);
		return new Map(keys.map((key, i) => [String(key), values[i] as T]));
	}

	/** Resolves once the browser has written it. Undefined removes the key. */
	put(name: StoreName, entries: Iterable<[string, unknown]>): Promise<void> {
		const transaction = this.db.transaction(name, 'readwrite');
		const store = transaction.objectStore(name);
		for (const [key, value] of entries) {
			if (value === undefined) store.delete(key);
			else store.put(value, key);
		}
		return finished(transaction);
	}
}

/** Before the database is open nothing may be asked of it: the worker opens it first. */
export const opened: { store: Store } = {} as { store: Store };
