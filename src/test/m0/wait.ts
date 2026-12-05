// Waits of the integration test that end as soon as what they wait for is there, instead of a fixed sleep.
export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** How often a wait looks again: short, so a wait ends soon after its condition holds. */
const POLL_MS = 50;

type Read<T> = () => T | PromiseLike<T>;

/** Looks at `test` until it holds or `ms` pass. Resolves to whether it held. */
export async function until(test: Read<boolean>, ms: number): Promise<boolean> {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		if (await test()) return true;
		await sleep(POLL_MS);
	}
	return !!(await test());
}

/**
 * Waits until `read` gives something other than `before` and then holds it for `settle` ms, or `ms` pass. A write
 * that lands in two edits, or a page that draws twice, is read at its end and not in between. Values are compared as
 * JSON. Resolves to the last value read.
 */
export async function changedFrom<T>(read: Read<T>, before: T, ms = 5000, settle = 250): Promise<T> {
	const first = JSON.stringify(before);
	const end = Date.now() + ms;
	let value = await read();
	let last = JSON.stringify(value);
	let since = Date.now();
	while (Date.now() < end) {
		if (last !== first && Date.now() - since >= settle) return value;
		await sleep(POLL_MS);
		value = await read();
		const now = JSON.stringify(value);
		if (now !== last) {
			last = now;
			since = Date.now();
		}
	}
	return value;
}

/** Runs `act` and waits for what `read` gives to change (see changedFrom). Resolves to the last value read. */
export async function changes<T>(read: Read<T>, act: () => unknown, ms = 5000, settle = 250): Promise<T> {
	const before = await read();
	await act();
	return changedFrom(read, before, ms, settle);
}

/** Waits until what `read` gives holds still for `settle` ms, or `ms` pass: a page that is still drawing. */
export async function steady<T>(read: Read<T>, ms = 5000, settle = 300): Promise<T> {
	const end = Date.now() + ms;
	let value = await read();
	let last = JSON.stringify(value);
	let since = Date.now();
	while (Date.now() < end && Date.now() - since < settle) {
		await sleep(POLL_MS);
		value = await read();
		const now = JSON.stringify(value);
		if (now !== last) {
			last = now;
			since = Date.now();
		}
	}
	return value;
}

/**
 * Runs `act` and waits until `read` gives another object than before: a host that reads the song again after an edit
 * (the Faders model, the Arrangement) makes a new one, a while after the edit. Resolves to whether it did.
 */
export async function renewed(read: () => unknown, act: () => unknown, ms = 3000): Promise<boolean> {
	const before = read();
	await act();
	return until(() => read() !== before, ms);
}
