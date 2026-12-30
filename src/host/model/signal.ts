// Events and the end of things, for every host. A Signal is fired by its owner; the others get its `on`.

/** Something that ends: a listener, a view, a watcher. */
export interface Disposable {
	dispose(): void;
}

/** Listens until the returned Disposable ends it. */
export type On<T> = (listener: (event: T) => unknown) => Disposable;

export const disposable = (end: () => unknown): Disposable => ({ dispose: () => void end() });

/** Several as one. */
export const together = (...all: Disposable[]): Disposable => disposable(() => all.forEach((one) => one.dispose()));

export class Signal<T> implements Disposable {
	private readonly listeners = new Set<{ run: (event: T) => unknown }>();

	readonly on: On<T> = (listener) => {
		const entry = { run: listener };
		this.listeners.add(entry);
		return disposable(() => this.listeners.delete(entry));
	};

	/** One listener that throws does not keep the event from the others. */
	fire(event: T): void {
		for (const { run } of [...this.listeners]) {
			try {
				run(event);
			} catch (error) {
				console.error(error);
			}
		}
	}

	dispose(): void {
		this.listeners.clear();
	}
}
