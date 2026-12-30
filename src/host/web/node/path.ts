// `node:path` with `/`: every path of the web editor has it.
const normalize = (path: string): string => {
	const out: string[] = [];
	for (const part of path.split('/')) {
		if (part === '..' && out.length && out[out.length - 1] !== '..') out.pop();
		else if (part && part !== '.') out.push(part);
	}
	return `${path.startsWith('/') ? '/' : ''}${out.join('/')}` || '.';
};
export const join = (...parts: string[]): string => normalize(parts.filter(Boolean).join('/'));
export const resolve = (...parts: string[]): string => join('/', ...parts);
export const basename = (path: string, ending = ''): string => {
	const name = path.replace(/\/+$/, '').split('/').pop() ?? '';
	return ending && name.endsWith(ending) ? name.slice(0, -ending.length) : name;
};
export const dirname = (path: string): string => path.replace(/\/[^/]*$/, '') || '/';
export const extname = (path: string): string => /[^./](\.[^./]*)$/.exec(path)?.[1] ?? '';
export const delimiter = ':';
export const sep = '/';
