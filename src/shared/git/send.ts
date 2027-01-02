// The commits that are only here go to GitHub, and the ones that are only there come here. A branch at GitHub is moved last and
// never with force, so a push that was cut off can be sent again, and nobody's work is written over.
import { type Copy, checkout, tidy } from './checkout.ts';
import { addCommit, type Branch, branchOf, GitError, type LocalCommit, settle, tipOf } from './state.ts';
import { isHash } from './names.ts';
import { joinTrees } from './tree.ts';

/** What a pull or a push met at GitHub. */
export type Met =
	| { kind: 'same' }
	/** Files came. */
	| { kind: 'pulled'; files: number }
	/** Files came, and were put together with our commits. */
	| { kind: 'joined'; files: number }
	/** The same files changed on both sides: our commits have a branch of their own now. */
	| { kind: 'apart'; branch: string; from: string; paths: string[] };

/** So often a push tries again when somebody else pushes at the same time. */
const ROUNDS = 4;

const two = (value: number) => String(value).padStart(2, '0');
function apartName(time: number, taken: (name: string) => boolean): string {
	const at = new Date(time);
	const day = `${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}-${two(at.getHours())}${two(at.getMinutes())}`;
	for (let i = 1; ; i++) {
		const name = `strdltn/web-${day}${i > 1 ? `-${i}` : ''}`;
		if (!taken(name)) return name;
	}
}

/** GitHub may have commits of ours whose answer never came. */
async function settleSent({ github }: Copy, branch: Branch, remote: string): Promise<void> {
	const { outbox } = branch;
	let last = outbox.findLastIndex(({ sent }) => sent?.hash === remote);
	const sent = outbox.findLastIndex((commit) => !!commit.sent);
	if (last < 0 && sent >= 0 && remote !== branch.base && (await github.follows(outbox[sent]!.sent!.hash, remote))) last = sent;
	settle(branch, last + 1);
}

/** Our commits go to a branch of their own, and the branch they were on is as it is at GitHub. */
function goApart(copy: Copy, branch: Branch, remote: string, tree: Branch['tree'], paths: string[]): Met {
	const { state } = copy;
	const name = apartName(copy.now(), (one) => state.branches.has(one));
	state.branches.set(name, { ...branch, name, outbox: branch.outbox, made: true });
	Object.assign(branch, { base: remote, tree, outbox: [], made: false } satisfies Partial<Branch>);
	state.branch = name;
	return { kind: 'apart', branch: name, from: branch.name, paths };
}

/** Takes in what GitHub has of the branch in front. After it our commits stand on it. */
async function meet(copy: Copy, whenGone: (branch: Branch) => void): Promise<Met> {
	const { state, github } = copy;
	const branch = branchOf(state);
	const remote = await github.head(branch.name);
	if (!remote) {
		if (!branch.made) whenGone(branch);
		return { kind: 'same' };
	}
	branch.made = false;
	await settleSent(copy, branch, remote);
	if (remote === branch.base) return { kind: 'same' };
	const [{ tree }, follows] = [await github.files(remote), await github.follows(branch.base, remote)];
	const ours = tipOf(branch);
	if (!branch.outbox.length) {
		const files = await checkout(copy, ours, tree);
		Object.assign(branch, { base: remote, tree } satisfies Partial<Branch>);
		return { kind: 'pulled', files };
	}
	const joined = joinTrees(branch.tree, ours, tree);
	// A history that was written again at GitHub is not put together with ours either.
	if (!follows || 'both' in joined) return goApart(copy, branch, remote, tree, 'both' in joined ? joined.both : []);
	const files = await checkout(copy, ours, joined.tree);
	addCommit(branch, joined.tree, { message: `Merge branch '${branch.name}' of github.com/${state.repo}`, time: copy.now(), second: remote });
	Object.assign(branch, { base: remote, tree } satisfies Partial<Branch>);
	return { kind: 'joined', files };
}

async function makeCommit(copy: Copy, outbox: readonly LocalCommit[], commit: LocalCommit): Promise<void> {
	const { github, blobs } = copy;
	const parents = commit.parents.map((id) => (isHash(id) ? id : outbox.find((one) => one.id === id)?.sent?.hash));
	if (!parents.every(isHash)) throw new GitError('refused', `The commit "${commit.message}" has lost the one before it.`);
	const before = outbox.find(({ sent }) => sent?.hash === parents[0])?.sent?.tree ?? (await github.commit(parents[0]!)).tree;
	const tree = await github.makeTree(before, commit.changes, (hash) => blobs.get(hash));
	commit.sent = { tree, hash: await github.makeCommit({ message: commit.message, tree, parents, time: commit.time }) };
}

/** False when the branch at GitHub moved meanwhile. */
async function send(copy: Copy, branch: Branch): Promise<boolean> {
	const { state, github } = copy;
	const { outbox } = branch;
	for (const [i, commit] of outbox.entries()) {
		if (commit.sent) continue;
		copy.report(`commit ${i + 1} of ${outbox.length}`);
		await makeCommit(copy, outbox, commit);
		await copy.save();
	}
	const last = outbox.at(-1)?.sent?.hash ?? branch.base;
	if (!(await (branch.made ? github.makeBranch(branch.name, last) : github.moveBranch(branch.name, last)))) return false;
	settle(branch, outbox.length);
	branch.made = false;
	state.pushedAt = copy.now();
	return true;
}

export async function pull(copy: Copy): Promise<Met> {
	const met = await meet(copy, ({ name }) => {
		throw new GitError('missing', `The branch ${name} is not at GitHub any more.`);
	});
	await copy.save();
	await tidy(copy);
	return met;
}

/** Gives back what it met on the way: the worst of it, as each round may meet something. */
export async function push(copy: Copy): Promise<Met> {
	let worst: Met = { kind: 'same' };
	const weight = { same: 0, pulled: 1, joined: 2, apart: 3 } satisfies Record<Met['kind'], number>;
	for (let round = 0, refused = false; round < ROUNDS; round++) {
		// A branch that was deleted at GitHub is made again when there is something to put into it.
		const met = await meet(copy, (branch) => (branch.made = branch.outbox.length > 0));
		if (weight[met.kind] > weight[worst.kind]) worst = met;
		await copy.save();
		const branch = branchOf(copy.state);
		// Not moved, and nobody else moved it: a rule of the repository is in the way.
		if (refused && met.kind === 'same') throw new GitError('refused', `GitHub does not let you push to ${branch.name}: it may be protected. Make a new branch: your commits come along, and go to GitHub there.`);
		refused = (branch.outbox.length > 0 || branch.made) && !(await send(copy, branch));
		if (refused) continue;
		// The branches that are not in front have no files here to put together: what does not fit waits until the user is on them.
		for (const other of copy.state.branches.values()) if (other !== branch && other.outbox.length) await send(copy, other);
		await copy.save();
		await tidy(copy);
		return worst;
	}
	throw new GitError('busy', 'Somebody else pushes to this branch right now. Try again in a moment.');
}

