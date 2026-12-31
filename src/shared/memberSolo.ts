// Solo of a member of a `stack(...)`. Strudel has no solo inside a stack: a member is soloed when all the others of its
// stack have `.hush()` and it has not.
import type { MixerModel } from './chains.ts';

/** The other members of the stack that member `index` is in. */
export function siblingsOf({ stacks, members }: Pick<MixerModel, 'stacks' | 'members'>, index: number): MixerModel['members'] {
	const parent = members[index]?.parent;
	const stack = parent === undefined ? undefined : stacks[parent];
	return (stack?.members ?? []).filter((i) => i !== index).flatMap((i) => members[i] ?? []);
}

export function isMemberSoloed(model: Pick<MixerModel, 'stacks' | 'members'>, index: number): boolean {
	const siblings = siblingsOf(model, index);
	return !model.members[index]?.muted && siblings.length > 0 && siblings.every((m) => m.muted);
}
