// Files on the system clipboard, as a file browser puts them there: VS Code's own clipboard holds only text. Each
// system has its own command for it. The extension must run on the computer whose clipboard it is: not over a remote
// connection or in the browser.
import { desk } from '#host';
import { execFile, spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const TIMEOUT = 15000;

/** Why there is no file clipboard here, or undefined. */
export function noFileClipboard(): string | undefined {
	if (desk.about.remote || desk.about.ui === 'Web') return 'the extension runs on another computer than your clipboard';
	return undefined;
}

function run(command: string, args: string[], env: Record<string, string> = {}): Promise<string> {
	return new Promise((resolve, reject) => {
		execFile(command, args, { timeout: TIMEOUT, windowsHide: true, env: { ...process.env, ...env } }, (error, stdout) => (error ? reject(error) : resolve(stdout)));
	});
}

/** Gives a program its text on stdin. Its output is ignored: `xclip` stays in the background to serve the clipboard. */
function feed(command: string, args: string[], input: string): Promise<void> {
	return new Promise((resolve, reject) => {
		const child = spawn(command, args, { stdio: ['pipe', 'ignore', 'ignore'], detached: true });
		child.on('error', reject);
		child.stdin.on('error', reject);
		child.on('exit', (code) => (code ? reject(new Error(`${command} ended with ${code}`)) : resolve()));
		child.stdin.end(input);
		child.unref();
	});
}

const powershell = (script: string, env?: Record<string, string>) => run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding = [Text.Encoding]::UTF8; ${script}`], env);
const wayland = () => !!process.env.WAYLAND_DISPLAY;

/** Puts one file on the clipboard, so a paste in a file browser makes a copy of it. */
async function copyFile(path: string): Promise<void> {
	// The path goes in as data (an environment variable, an argument), never as part of a script.
	if (process.platform === 'win32') await powershell('Set-Clipboard -LiteralPath $env:STRDLTN_FILE', { STRDLTN_FILE: path });
	else if (process.platform === 'darwin') await run('osascript', ['-e', 'on run argv', '-e', 'set the clipboard to (POSIX file (item 1 of argv))', '-e', 'end run', path]);
	else {
		const uri = `${pathToFileURL(path).href}\r\n`;
		if (wayland()) await feed('wl-copy', ['--type', 'text/uri-list'], uri);
		else await feed('xclip', ['-selection', 'clipboard', '-t', 'text/uri-list', '-i'], uri);
	}
}

/**
 * A new file on the clipboard. The clipboard holds the file's path, not its bytes: the file stays for the system to
 * clean up.
 */
export async function copyAsFile(name: string, bytes: Uint8Array): Promise<void> {
	const folder = join(tmpdir(), 'strdltn-midi');
	await mkdir(folder, { recursive: true });
	const path = join(folder, name);
	await writeFile(path, bytes);
	await copyFile(path);
}

/** The files on the clipboard; none when it holds something else. */
export async function copiedFiles(): Promise<string[]> {
	const lines = (text: string) => text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
	if (process.platform === 'win32') return lines(await powershell('Get-Clipboard -Format FileDropList | ForEach-Object { $_.FullName }'));
	try {
		if (process.platform === 'darwin') return lines(await run('osascript', ['-e', 'POSIX path of (the clipboard as «class furl»)']));
		const uris = lines(await (wayland() ? run('wl-paste', ['--type', 'text/uri-list']) : run('xclip', ['-selection', 'clipboard', '-t', 'text/uri-list', '-o'])));
		return uris.filter((uri) => uri.startsWith('file:')).map((uri) => fileURLToPath(uri));
	} catch (error) {
		// These commands fail when the clipboard holds no file. A program that is not installed is another matter.
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw error;
		return [];
	}
}
