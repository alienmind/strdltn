// Tags of a Browser item after an edit of the Browser's tag menu. A snippet keeps its own words (`Tag/<word>`) in its
// file; every other tag lives in the project's index (strdltn.index.json).

const isWord = (tag: string): boolean => tag.startsWith('Tag/');

/** The words a snippet's file holds after the edit, from its current tags. */
export function snippetWords(current: readonly string[], add: readonly string[], remove: readonly string[]): string[] {
	const words = new Set(current.filter(isWord).map((tag) => tag.slice(4)));
	for (const tag of add.filter(isWord)) words.add(tag.slice(4));
	for (const tag of remove.filter(isWord)) words.delete(tag.slice(4));
	return [...words];
}

/** The tags the index holds for an item after the edit, sorted. For a snippet its words are left to its file. */
export function indexTags(current: readonly string[] | undefined, add: readonly string[], remove: readonly string[], snippet: boolean): string[] {
	const keep = (tags: readonly string[]) => (snippet ? tags.filter((tag) => !isWord(tag)) : tags);
	const tags = new Set(current ?? []);
	for (const tag of keep(add)) tags.add(tag);
	for (const tag of keep(remove)) tags.delete(tag);
	return [...tags].sort();
}
