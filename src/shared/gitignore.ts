// What a `.gitignore` leaves out, for the Browser: songs and audio in an ignored folder (`tmp/`, `dist/`) are scratch,
// not the project's. The rules git uses for the common cases: comments and blank lines, `!` to take a path back, a
// trailing `/` for folders only, a leading or inner `/` anchors to the file's folder, `*` and `?` within one name,
// `**` across folders. Pure.
//
// To change the behavior, add a case to gitignore.test.ts first.

interface Rule {
	regex: RegExp;
	negate: boolean;
	folderOnly: boolean;
}

function toRegex(pattern: string, anchored: boolean): RegExp {
	let out = '';
	for (let i = 0; i < pattern.length; i++) {
		const c = pattern.charAt(i);
		if (c === '*' && pattern[i + 1] === '*') {
			const slash = pattern[i + 2] === '/';
			out += slash ? '(?:.*/)?' : '.*';
			i += slash ? 2 : 1;
		} else if (c === '*') out += '[^/]*';
		else if (c === '?') out += '[^/]';
		else out += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
	}
	return new RegExp(`^${anchored ? '' : '(?:.*/)?'}${out}$`);
}

/** The rules of one `.gitignore`, for paths relative to the folder that holds it. */
export function parseGitignore(text: string): Rule[] {
	const rules: Rule[] = [];
	for (const raw of text.split(/\r?\n/)) {
		let line = raw.trim();
		if (!line || line.startsWith('#')) continue;
		const negate = line.startsWith('!');
		if (negate) line = line.slice(1);
		const folderOnly = line.endsWith('/');
		if (folderOnly) line = line.slice(0, -1);
		const anchored = line.includes('/');
		if (line.startsWith('/')) line = line.slice(1);
		if (line) rules.push({ regex: toRegex(line, anchored), negate, folderOnly });
	}
	return rules;
}

/**
 * Whether a file is ignored: a path relative to the `.gitignore`'s folder, with `/`. A rule that names a folder ignores
 * everything in it; the last rule that matches decides, as in git.
 */
export function isIgnored(rules: readonly Rule[], path: string): boolean {
	const parts = path.split('/');
	// Every folder on the way down, then the file itself.
	const candidates = parts.map((_, i) => ({ path: parts.slice(0, i + 1).join('/'), folder: i < parts.length - 1 }));
	for (const candidate of candidates) {
		let ignored = false;
		for (const rule of rules) {
			if (rule.folderOnly && !candidate.folder) continue;
			if (rule.regex.test(candidate.path)) ignored = !rule.negate;
		}
		// git does not look inside an ignored folder: nothing in it can be taken back.
		if (ignored) return true;
	}
	return false;
}
