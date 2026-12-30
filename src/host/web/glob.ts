// The globs VS Code takes for a search or a watcher: `**`, `*`, `?` and `{a,b}`.
const escape = (text: string) => text.replace(/[.+^$()|[\]\\]/g, '\\$&');

function source(glob: string): string {
	let out = '';
	for (let i = 0; i < glob.length; i++) {
		const char = glob[i]!;
		if (char === '*' && glob[i + 1] === '*') {
			// `**/` is any number of folders, none too.
			const folders = glob[i + 2] === '/';
			out += folders ? '(?:.*/)?' : '.*';
			i += folders ? 2 : 1;
		} else if (char === '*') out += '[^/]*';
		else if (char === '?') out += '[^/]';
		else if (char === '{') {
			const end = glob.indexOf('}', i);
			if (end < 0) throw new Error(`no } in the glob ${glob}`);
			out += `(?:${glob.slice(i + 1, end).split(',').map(source).join('|')})`;
			i = end;
		} else out += escape(char);
	}
	return out;
}

/** A test for paths relative to the folder the glob is for. */
export function globTest(glob: string): (path: string) => boolean {
	const regexp = new RegExp(`^${source(glob)}$`);
	return (path) => regexp.test(path);
}
