// A clone in memory for tests: the files of a user, the contents kept, and a line to a GitHub that can be cut. Nothing of
// the product uses it.
import type { Copy } from './checkout.ts';
import type { FakeGitHub } from './fakeGitHub.ts';
import { GitHub, type Line } from './github.ts';
import { fill, look, newState } from './repo.ts';
import { type Blobs, GitError, type RepoState, type Work } from './state.ts';

const bytesOf = (text: string) => new TextEncoder().encode(text);

export class TestWork implements Work {
	readonly files = new Map<string, { bytes: Uint8Array; written: number }>();
	private clock = 0;

	list() {
		return [...this.files].map(([path, { bytes, written }]) => ({ path, size: bytes.length, written }));
	}
	async read(path: string) {
		const file = this.files.get(path);
		if (!file) throw new Error(`${path} is not there`);
		return file.bytes;
	}
	async write(path: string, bytes: Uint8Array) {
		this.files.set(path, { bytes, written: ++this.clock });
	}
	async remove(path: string) {
		this.files.delete(path);
	}

	type(path: string, text: string) {
		this.files.set(path, { bytes: bytesOf(text), written: ++this.clock });
	}
	text(path: string) {
		const file = this.files.get(path);
		return file && new TextDecoder().decode(file.bytes);
	}
}

export class TestBlobs implements Blobs {
	readonly all = new Map<string, Uint8Array>();
	async get(hash: string) {
		return this.all.get(hash);
	}
	async put(hash: string, bytes: Uint8Array) {
		this.all.set(hash, bytes);
	}
	async keep(needed: ReadonlySet<string>, wanted: ReadonlySet<string>, small: number) {
		for (const [hash, bytes] of this.all) if (!needed.has(hash) && !(wanted.has(hash) && bytes.length <= small)) this.all.delete(hash);
	}
}

/** What happens to a request: nothing, no network, or the work is done and its answer is lost. */
export type Fault = (method: string, path: string) => 'before' | 'after' | undefined;

export class TestLine implements Line {
	fault: Fault = () => undefined;
	private readonly server: FakeGitHub;

	constructor(server: FakeGitHub) {
		this.server = server;
	}

	private async ask(method: string, path: string, body?: unknown) {
		const fault = this.fault(method, path);
		if (fault === 'before') throw new GitError('offline', 'no network');
		const answer = await this.server.answer(method, path, body as Record<string, unknown>);
		if (fault === 'after') throw new GitError('offline', 'no network');
		if (answer.status === 404) throw new GitError('missing', 'Not Found');
		if (answer.status === 422) throw new GitError('blocked', String((answer.json as { message: string }).message));
		return answer;
	}
	async json(method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown) {
		return (await this.ask(method, path, body)).json;
	}
	async bytes(path: string) {
		return (await this.ask('GET', path)).bytes!;
	}
}

export interface TestCopy extends Copy {
	work: TestWork;
	blobs: TestBlobs;
	line: TestLine;
	/** The state as it was last kept: what a new start of the page finds. */
	kept: RepoState;
}

export async function cloned(server: FakeGitHub): Promise<TestCopy> {
	const line = new TestLine(server);
	const github = new GitHub(line);
	const state = newState('songs', 'me/songs', await look(github));
	let time = Date.UTC(2027, 0, 2, 10);
	const copy: TestCopy = {
		state,
		kept: structuredClone(state),
		work: new TestWork(),
		blobs: new TestBlobs(),
		line,
		github,
		save: async () => void (copy.kept = structuredClone(copy.state)),
		now: () => (time += 60_000),
		report: () => undefined,
	};
	await fill(copy);
	await copy.save();
	return copy;
}
