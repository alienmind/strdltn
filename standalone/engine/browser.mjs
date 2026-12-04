// The browser of the gauge: an installed Chrome (or Edge) started as an app window on the engine page, with a profile
// of its own in a temp folder, and every process of that profile ended afterwards. Windows only, like the problem
// it measures (the real-time AudioWorklet thread of a top-level page).
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BROWSERS = [
	'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
	'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
	'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
	'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

/** The flags every gauge run uses. No `--mute-audio`: it changes the audio sink, and so what is measured. */
const FLAGS = [
	'--autoplay-policy=no-user-gesture-required',
	'--disable-background-timer-throttling',
	'--disable-renderer-backgrounding',
	'--disable-backgrounding-occluded-windows',
	'--no-first-run',
	'--no-default-browser-check',
	'--window-size=1280,800',
];

export function findBrowser(wanted) {
	const found = [wanted, ...BROWSERS].find((path) => path && existsSync(path));
	if (!found) throw new Error(`no Chrome or Edge found; pass --browser=<path to chrome.exe>`);
	return found;
}

/**
 * A new profile folder, or `keep` when given (made the first time, used as it is after). Its preferences allow
 * WebMIDI (with SysEx, which WebMidi.js asks for) to the engine's origin, so that `requestMIDIAccess()` does not wait
 * on a permission prompt nobody answers.
 */
export async function makeProfile(origin, keep) {
	const dir = keep ?? (await mkdtemp(join(tmpdir(), 'strdltn-engine-')));
	if (keep && existsSync(join(dir, 'Default', 'Preferences'))) return dir;
	const allow = { [`${origin},*`]: { setting: 1 } };
	await mkdir(join(dir, 'Default'), { recursive: true });
	await writeFile(join(dir, 'Default', 'Preferences'), JSON.stringify({ profile: { content_settings: { exceptions: { midi: allow, midi_sysex: allow } } } }));
	return dir;
}

export function launchBrowser({ path, profile, url, debugPort, flags = [] }) {
	const args = [`--user-data-dir=${profile}`, ...FLAGS, ...flags, ...(debugPort ? [`--remote-debugging-port=${debugPort}`] : []), `--app=${url}`];
	return spawn(path, args, { stdio: 'ignore', windowsHide: false });
}

function powershell(script, args = []) {
	return new Promise((done, fail) => {
		execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script, ...args], { windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) =>
			error ? fail(new Error(`${error.message}\n${stderr}`)) : done(stdout),
		);
	});
}

/**
 * The ids of every browser process whose command line names the profile folder. Only chrome.exe, msedge.exe and
 * electron.exe: the gauge, its shell and this PowerShell name the folder too when it was given with `--profile`.
 */
export async function profileProcesses(profile) {
	const filter = profile.replace(/'/g, "''");
	const out = await powershell(`@(Get-CimInstance Win32_Process | Where-Object { ($_.Name -eq 'chrome.exe' -or $_.Name -eq 'msedge.exe' -or $_.Name -eq 'electron.exe') -and $_.CommandLine -and $_.CommandLine.Contains('${filter}') } | ForEach-Object { $_.ProcessId }) -join ','`);
	return out.trim().split(',').filter(Boolean).map(Number);
}

/** Ends the browser and everything it started, then removes the profile unless `keep`. Safe to call twice. */
export async function closeBrowser(child, profile, keep = false) {
	if (child?.pid && child.exitCode === null) {
		await new Promise((done) => execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => done()));
	}
	if (!profile) return;
	// A renderer or the GPU process can outlive the tree kill for a moment, or be parented elsewhere.
	for (let attempt = 0; attempt < 5; attempt++) {
		const left = await profileProcesses(profile);
		if (!left.length) break;
		await powershell(`Stop-Process -Force -ErrorAction SilentlyContinue -Id ${left.join(',')}`).catch((error) => console.error(`stop: ${error.message}`));
		await new Promise((done) => setTimeout(done, 500));
	}
	if (keep) return;
	// The folder is locked until the last process is gone; a few tries.
	for (let attempt = 0; attempt < 10; attempt++) {
		try {
			await rm(profile, { recursive: true, force: true });
			return;
		} catch (error) {
			if (attempt === 9) console.error(`profile not removed: ${profile}: ${error.message}`);
			await new Promise((done) => setTimeout(done, 500));
		}
	}
}

/** Reads the thread names (SetThreadDescription) and priorities of the renderer processes of the profile. */
const THREADS_SCRIPT = `
param($profileDir)
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class StrdltnThreadNames {
	[DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenThread(int access, bool inherit, int id);
	[DllImport("kernel32.dll")] static extern int GetThreadDescription(IntPtr thread, out IntPtr description);
	[DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr memory);
	[DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
	public static string Name(int id) {
		IntPtr thread = OpenThread(0x0800, false, id);
		if (thread == IntPtr.Zero) return null;
		try {
			IntPtr text;
			if (GetThreadDescription(thread, out text) < 0) return null;
			string name = Marshal.PtrToStringUni(text);
			LocalFree(text);
			return name;
		} finally { CloseHandle(thread); }
	}
}
'@
$renderers = Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($profileDir) -and $_.CommandLine.Contains('--type=renderer') }
$rows = foreach ($renderer in $renderers) {
	$process = Get-Process -Id $renderer.ProcessId -ErrorAction SilentlyContinue
	if (-not $process) { continue }
	foreach ($thread in $process.Threads) {
		$name = [StrdltnThreadNames]::Name($thread.Id)
		if (-not $name) { continue }
		$priority = try { [string]$thread.PriorityLevel } catch { 'unknown' }
		[pscustomobject]@{ pid = $renderer.ProcessId; tid = $thread.Id; name = $name; priority = $priority; base = $thread.BasePriority }
	}
}
ConvertTo-Json -Compress -InputObject @($rows)
`;

export async function rendererThreads(profile) {
	const scriptFile = join(profile, 'threads.ps1');
	await writeFile(scriptFile, THREADS_SCRIPT);
	const out = await powershell(`& '${scriptFile.replace(/'/g, "''")}' -profileDir '${profile.replace(/'/g, "''")}'`);
	return JSON.parse(out.trim() || '[]');
}

/** A PNG of the engine page through the DevTools protocol of a browser started with `debugPort`. */
export async function screenshot(debugPort, pageUrl) {
	const targets = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then((response) => response.json());
	const target = targets.find((t) => t.type === 'page' && String(t.url).startsWith(pageUrl));
	if (!target) throw new Error(`no page ${pageUrl} among ${targets.length} targets`);
	const socket = new WebSocket(target.webSocketDebuggerUrl);
	try {
		await new Promise((done, fail) => {
			socket.onopen = done;
			socket.onerror = () => fail(new Error('DevTools socket failed'));
		});
		const reply = await new Promise((done, fail) => {
			const timer = setTimeout(() => fail(new Error('no screenshot in 10 s')), 10_000);
			socket.onmessage = (event) => {
				const message = JSON.parse(String(event.data));
				if (message.id !== 1) return;
				clearTimeout(timer);
				done(message);
			};
			socket.send(JSON.stringify({ id: 1, method: 'Page.captureScreenshot', params: { format: 'png' } }));
		});
		if (!reply.result?.data) throw new Error(`screenshot failed: ${JSON.stringify(reply.error)}`);
		return Buffer.from(reply.result.data, 'base64');
	} finally {
		socket.close();
	}
}
