// What the extension asks of Node about the computer and its programs. A web page has none of it: the parts of the
// extension that need them find nothing there, as on a computer without them, and stay off.
const none = (what: string) => (): never => {
	throw new Error(`${what} is not available in the web editor`);
};
const noneLater = (what: string) => () => Promise.reject(new Error(`${what} is not available in the web editor`));

// node:os
export const release = () => '';
export const type = () => 'Web';
export const version = () => '';
export const cpus = () => Array.from({ length: navigator.hardwareConcurrency || 1 }, () => ({ model: '', speed: 0 }));
export const totalmem = () => 0;
export const freemem = () => 0;
export const homedir = () => '/';
export const userInfo = () => ({ username: '' });
export const tmpdir = () => '/tmp';
export const hostname = () => '';
export const platform = () => 'web';
export const arch = () => 'web';
export const setPriority = none('a thread priority');
export const getPriority = () => 0;
export const constants = { X_OK: 1, R_OK: 4, priority: { PRIORITY_HIGH: -14, PRIORITY_NORMAL: 0, PRIORITY_ABOVE_NORMAL: -7 } };

// node:fs. The one file that is looked for: MIDI's binary, whose place the browser takes.
export const existsSync = (path: string) => path.includes('/native/midi');
export const createReadStream = none('a file of the computer');
export const chmodSync = none('a file of the computer');
export const mkdirSync = none('a file of the computer');
export const writeFileSync = none('a file of the computer');

// node:fs/promises
export const access = noneLater('a file of the computer');
export const mkdir = noneLater('a file of the computer');
export const open = noneLater('a file of the computer');
export const readdir = noneLater('a file of the computer');
export const readFile = noneLater('a file of the computer');
export const readlink = noneLater('a file of the computer');
export const realpath = noneLater('a file of the computer');
export const rm = noneLater('a file of the computer');
export const stat = noneLater('a file of the computer');
export const writeFile = noneLater('a file of the computer');

// node:child_process, node:http
export const spawn = none('another program');
export const execFile = none('another program');
export const createServer = none('a server');

// node:url
export const fileURLToPath = (url: string | URL) => decodeURIComponent(new URL(url).pathname);
export const pathToFileURL = (path: string) => new URL(`file://${encodeURI(path)}`);

export default { release, type, version, cpus, totalmem, freemem, homedir, userInfo, tmpdir, hostname, platform, arch, setPriority, getPriority, constants };
