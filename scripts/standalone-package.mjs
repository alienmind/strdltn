// Packages the experimental standalone app (standalone/) for one platform: Electron and the VSCodium web server, both
// pinned and checked by sha256, the extension from a .vsix, the template songs and the licenses, zipped as
// strdltn-standalone-<target>.zip. The user unzips it and runs strdltn (strdltn.app on macOS); no Node, pnpm or repo.
// The app is a separate release asset; nothing of it goes into the .vsix.
//
//   node scripts/standalone-package.mjs [--target=win32-x64] [--vsix=strdltn.vsix] [--out=.]
//
// --target  win32-x64, linux-x64, darwin-arm64 or darwin-x64; default this machine. Build each on its own OS: a zip
//           made on Windows has no Unix file modes or links, and only macOS signs the app bundle.
// --vsix    the extension to ship (from pnpm package); default strdltn.vsix, else the newest strdltn-*.vsix here
// --out     where the zip goes; default the repo root
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { ELECTRON_TARGETS, ELECTRON_VERSION, fetchElectronZip } from '../standalone/app/fetch.mjs';
import { fetchChecked, fetchServerArchive, HOST_TARGET, root, trimServer, unpack, VERSION } from '../standalone/shell/fetch.mjs';

const NAME = 'strdltn';
const staging = join(root, '.strdltn', 'tmp', 'standalone-pkg');

// The licenses that the Electron zip does not carry. The server's node is Node 24.22.1 in VSCodium 1.143.17232.
const NOTICES = [
	{ file: 'VSCodium.txt', url: `https://raw.githubusercontent.com/VSCodium/vscodium/${VERSION}/LICENSE`, sha256: '2fa3f8948a0a17ea30b62845caf1ee8aae8b55b5417273920ca2df2642209e0e' },
	{ file: 'Node.js.txt', url: 'https://raw.githubusercontent.com/nodejs/node/v24.22.1/LICENSE', sha256: '5888dbb9a1d2b18f2c3e6c5f6af1b39de658372b402a0577b002777f14c62ace' },
];

// The modules of standalone/ that the main process loads, kept at the same relative paths.
const APP_FILES = ['app/main.mjs', 'app/packaged.mjs', 'app/engineUrl.mjs', 'shell/codeServer.mjs', 'shell/fetch.mjs', 'shell/proxy.mjs', 'shell/settings.mjs'];

function parseArgs(argv) {
	const options = { target: HOST_TARGET, vsix: undefined, out: root };
	for (const arg of argv) {
		const [key, value] = arg.split(/=(.*)/s);
		if (key === '--target') options.target = value;
		else if (key === '--vsix') options.vsix = resolve(value);
		else if (key === '--out') options.out = resolve(value);
		else throw new Error(`unknown option ${arg}`);
	}
	if (!ELECTRON_TARGETS.includes(options.target)) throw new Error(`unknown target ${options.target}; one of ${ELECTRON_TARGETS.join(', ')}`);
	options.vsix ??= defaultVsix();
	return options;
}

function defaultVsix() {
	if (existsSync(join(root, 'strdltn.vsix'))) return join(root, 'strdltn.vsix');
	const found = readdirSync(root).filter((name) => /^strdltn-.*\.vsix$/.test(name)).map((name) => join(root, name));
	found.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
	if (!found[0]) throw new Error('no .vsix here: run pnpm package first, or give --vsix=<file>');
	return found[0];
}

/** Electron, its executable renamed, in `dir`. Returns the resources folder inside it. */
async function placeElectron(target, dir) {
	unpack(await fetchElectronZip(target), dir);
	if (target.startsWith('darwin')) {
		renameSync(join(dir, 'Electron.app'), join(dir, `${NAME}.app`));
		return join(dir, `${NAME}.app`, 'Contents', 'Resources');
	}
	const exe = target.startsWith('win32') ? '.exe' : '';
	renameSync(join(dir, `electron${exe}`), join(dir, `${NAME}${exe}`));
	return join(dir, 'resources');
}

/** Our main process: Electron runs resources/app/ in place of its default app, which goes. */
function placeApp(resources) {
	rmSync(join(resources, 'default_app.asar'), { force: true });
	const app = join(resources, 'app');
	for (const file of APP_FILES) cpSync(join(root, 'standalone', file), join(app, file));
	// The name is the folder of the user data: %APPDATA%\strdltn-standalone, ~/.config/strdltn-standalone,
	// ~/Library/Application Support/strdltn-standalone.
	const manifest = { name: 'strdltn-standalone', private: true, type: 'module', main: 'app/main.mjs' };
	writeFileSync(join(app, 'package.json'), JSON.stringify(manifest, null, '\t') + '\n');
}

async function placeServer(target, resources) {
	const server = join(resources, 'server');
	unpack(await fetchServerArchive(target), server);
	trimServer(server);
}

/** The extension as VS Code would install it: the extension/ folder of the .vsix. */
function placeExtension(vsix, resources, work) {
	const unpacked = join(work, 'vsix');
	unpack(vsix, unpacked);
	renameSync(join(unpacked, 'extension'), join(resources, 'extension'));
	rmSync(unpacked, { recursive: true, force: true });
}

/** The files git tracks in strdltn-template/ (the submodule): no cache, no tutorial stages, no .git. */
function placeSongs(resources) {
	const template = join(root, 'strdltn-template');
	const files = execFileSync('git', ['-C', template, 'ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
	if (!files.length) throw new Error('strdltn-template/ is empty: git submodule update --init');
	for (const file of files) cpSync(join(template, file), join(resources, 'songs', file));
}

async function placeLicenses(dir) {
	const licenses = join(dir, 'LICENSES');
	mkdirSync(licenses, { recursive: true });
	cpSync(join(root, 'LICENSE'), join(licenses, 'strdltn.txt'));
	cpSync(join(root, 'THIRD-PARTY-NOTICES.txt'), join(licenses, 'strdltn-third-party-notices.txt'));
	renameSync(join(dir, 'LICENSE'), join(licenses, 'Electron.txt'));
	renameSync(join(dir, 'LICENSES.chromium.html'), join(licenses, 'Chromium.html'));
	for (const notice of NOTICES) cpSync(await fetchChecked(notice.url, notice.sha256, `LICENSE-${notice.file}`), join(licenses, notice.file));
}

function writeReadme(target, dir) {
	const start = { win32: `Run ${NAME}.exe.`, linux: `Run ./${NAME} (or ./${NAME} --no-sandbox if Electron reports its sandbox is not set up).`, darwin: `Open ${NAME}.app.` }[target.split('-')[0]];
	const lines = [
		'[str]dltn Live[code], standalone app (experimental)',
		'',
		`${start} The first start copies the template songs to Documents/strdltn and opens that folder;`,
		`give another folder as the first argument to open it instead. Electron ${ELECTRON_VERSION}, VSCodium server ${VERSION}.`,
		'The app is not signed: see README.md of https://github.com/alienmind/strdltn for how to open it anyway.',
		'Licenses: LICENSES/.',
	];
	writeFileSync(join(dir, 'README.txt'), lines.join(target.startsWith('win32') ? '\r\n' : '\n') + '\n');
}

/** On macOS: the app's name and id in Info.plist, and an ad-hoc signature again, since adding resources/app broke the seal. */
function finishMacApp(target, dir) {
	if (!target.startsWith('darwin')) return;
	if (process.platform !== 'darwin') {
		console.warn('not on macOS: Info.plist keeps Electron\'s name and the signature stays broken; build it on macOS for users');
		return;
	}
	const app = join(dir, `${NAME}.app`);
	const plist = join(app, 'Contents', 'Info.plist');
	for (const [key, value] of [['CFBundleName', NAME], ['CFBundleDisplayName', NAME], ['CFBundleIdentifier', 'io.github.alienmind.strdltn']]) {
		execFileSync('plutil', ['-replace', key, '-string', value, plist], { stdio: 'inherit' });
	}
	execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' });
}

/** Zips `dir` as one top folder, with the tool of this OS that keeps file modes and links where the OS has them. */
function zip(dir, file) {
	rmSync(file, { force: true });
	mkdirSync(dirname(file), { recursive: true });
	const parent = dirname(dir);
	const name = dir.slice(parent.length + 1);
	if (process.platform === 'win32') execFileSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-a', '-c', '-f', file, '-C', parent, name], { stdio: 'inherit' });
	else if (process.platform === 'darwin') execFileSync('ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', dir, file], { stdio: 'inherit' });
	else execFileSync('zip', ['-q', '-r', '-y', file, name], { cwd: parent, stdio: 'inherit' });
}

async function main() {
	const options = parseArgs(process.argv.slice(2));
	if (options.target.split('-')[0] !== process.platform) console.warn(`packaging ${options.target} on ${HOST_TARGET}: for a check only, not for users`);
	const name = `strdltn-standalone-${options.target}`;
	const work = join(staging, options.target);
	const dir = join(work, name);
	rmSync(work, { recursive: true, force: true });
	mkdirSync(dir, { recursive: true });
	const resources = await placeElectron(options.target, dir);
	placeApp(resources);
	await placeServer(options.target, resources);
	placeExtension(options.vsix, resources, work);
	placeSongs(resources);
	await placeLicenses(dir);
	writeReadme(options.target, dir);
	finishMacApp(options.target, dir);
	const file = join(options.out, `${name}.zip`);
	zip(dir, file);
	console.log(`${file} (${(statSync(file).size / 2 ** 20).toFixed(0)} MB) from ${options.vsix}`);
}

await main();
