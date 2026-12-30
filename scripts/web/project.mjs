// The files the web editor comes with: the manual. A text travels inside the
// worker's bundle; a picture is a file beside the page and loads when it is used.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname } from 'node:path';

const TEXT = /\.(md|json)$/;

const tracked = (folder, ...paths) => execFileSync('git', ['-C', folder, 'ls-files', '-z', ...paths], { encoding: 'utf8' }).split('\0').filter(Boolean);

function* sources() {
	yield { from: 'doc/USERMANUAL.md', to: 'help/USERMANUAL.md' };
	yield { from: 'doc/logo.jpg', to: 'help/logo.jpg' };
	for (const path of tracked('doc/manual', '*.png')) yield { from: `doc/manual/${path}`, to: `help/manual/${path}` };
}

function pageFiles(out) {
	const files = {};
	for (const { from, to } of sources()) {
		if (TEXT.test(to)) {
			const text = readFileSync(from, 'utf8').replaceAll('\r\n', '\n');
			files[to] = { size: Buffer.byteLength(text), text };
			continue;
		}
		const url = `project/${to}`;
		mkdirSync(dirname(`${out}/${url}`), { recursive: true });
		cpSync(from, `${out}/${url}`);
		files[to] = { size: statSync(from).size, url };
	}
	return files;
}

/** The parts of package.json the page draws its menus and its settings from. */
export function manifest() {
	const { version, contributes } = JSON.parse(readFileSync('package.json', 'utf8'));
	const icon = (value) => (typeof value === 'string' ? value : value?.dark?.replace(/^media\//, 'media/'));
	// A setting of several forms shows the one with names to pick from.
	const setting = ({ anyOf, ...own }) => described({ ...anyOf?.find((form) => form.enum), ...own });
	const described = ({ title: _, markdownDescription, description, type, enum: values, markdownEnumDescriptions, enumDescriptions, default: value, minimum, maximum }) => ({ type, enum: values, enumDescriptions: enumDescriptions ?? markdownEnumDescriptions, description: markdownDescription ?? description ?? '', default: value, minimum, maximum });
	return {
		version,
		commands: contributes.commands.map(({ command, title, icon: sign, enablement }) => ({ command, title, icon: icon(sign), enablement })),
		viewTitle: contributes.menus['view/title'],
		// The submenu is for VS Code's text editor, which the page does not have.
		editorTitle: contributes.menus['editor/title'].filter((entry) => entry.command),
		palette: contributes.menus.commandPalette,
		keys: contributes.keybindings,
		settings: contributes.configuration.map(({ title, properties }) => ({ title, settings: Object.entries(properties).map(([key, value]) => [key, setting(value)]) })),
	};
}

/** `strdltn:files` and `strdltn:manifest` (src/host/web/built.d.ts). */
export function projectModules(out) {
	const made = { files: () => `export const pageFiles = ${JSON.stringify(pageFiles(out))}`, manifest: () => `export const manifest = ${JSON.stringify(manifest())}` };
	return {
		name: 'strdltn-modules',
		setup(build) {
			build.onResolve({ filter: /^strdltn:/ }, ({ path }) => ({ path: path.slice('strdltn:'.length), namespace: 'strdltn' }));
			build.onLoad({ filter: /.*/, namespace: 'strdltn' }, ({ path }) => ({ contents: made[path](), loader: 'js' }));
		},
	};
}
