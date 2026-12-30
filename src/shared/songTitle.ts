/** The name a song gives itself, `// @title <name>`. */
export function songTitle(text: string): string | undefined {
	return /^[ \t]*\/\/[ \t]*@title[ \t]+(\S.*?)[ \t]*$/m.exec(text)?.[1];
}

/** The name of the song's file: letters, digits and a few marks that every system takes. */
export function songFileName(text: string): string {
	const name = (songTitle(text) ?? '').replace(/[^\p{L}\p{N} _()-]/gu, '').trim();
	return `${name || 'song'}.strudel`;
}
