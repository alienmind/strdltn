// What the standalone app costs while a song plays: CPU (percent of one core over a window) and private memory of every
// process of the app, put in groups, and the CPU of the named threads of chosen processes (the audio threads). One
// PowerShell call takes both snapshots. Each counter carries the moment it was read: a snapshot of every process can
// take seconds on a loaded machine, and one window for all would give a process read early more than 100 percent.
import { execFile } from 'node:child_process';
import { serverDir } from '../shell/fetch.mjs';
import { electronDir } from './fetch.mjs';

const SAMPLE_SCRIPT = `
param([int]$seconds, [string]$threadPids)
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class StrdltnThreadName {
	[DllImport("kernel32.dll")] static extern IntPtr OpenThread(int access, bool inherit, int id);
	[DllImport("kernel32.dll")] static extern int GetThreadDescription(IntPtr thread, out IntPtr description);
	[DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr memory);
	[DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
	public static string Of(int id) {
		IntPtr thread = OpenThread(0x0800, false, id);
		if (thread == IntPtr.Zero) return null;
		try { IntPtr text; if (GetThreadDescription(thread, out text) < 0) return null; string name = Marshal.PtrToStringUni(text); LocalFree(text); return name; }
		finally { CloseHandle(thread); }
	}
}
'@
$watched = @("$threadPids" -split '[^0-9]+' | Where-Object { $_ } | ForEach-Object { [int]$_ })
function Snapshot {
	$cpu = @{}; $threads = @{}
	foreach ($p in Get-Process) {
		try { $cpu[$p.Id] = @($p.TotalProcessorTime.TotalMilliseconds, [Diagnostics.Stopwatch]::GetTimestamp()) } catch { }
		if ($watched -contains $p.Id) { foreach ($t in $p.Threads) { try { $threads["$($p.Id):$($t.Id)"] = @($t.TotalProcessorTime.TotalMilliseconds, [Diagnostics.Stopwatch]::GetTimestamp()) } catch { } } }
	}
	@{ cpu = $cpu; threads = $threads; at = [Diagnostics.Stopwatch]::GetTimestamp() }
}
$a = Snapshot
Start-Sleep -Seconds $seconds
$b = Snapshot
$ms = ($b.at - $a.at) * 1000.0 / [Diagnostics.Stopwatch]::Frequency
function Percent($x, $y) { ($y[0] - $x[0]) / (($y[1] - $x[1]) * 1000.0 / [Diagnostics.Stopwatch]::Frequency) * 100 }
$procs = Get-CimInstance Win32_Process | ForEach-Object {
	$id = [int]$_.ProcessId
	$private = try { (Get-Process -Id $id -ErrorAction Stop).PrivateMemorySize64 } catch { 0 }
	$cpu = if ($a.cpu.ContainsKey($id) -and $b.cpu.ContainsKey($id)) { Percent $a.cpu[$id] $b.cpu[$id] } else { $null }
	[pscustomobject]@{ pid = $id; name = $_.Name; commandLine = $_.CommandLine; cpu = $cpu; privateMB = [math]::Round($private / 1MB, 1) }
}
$threads = foreach ($key in $b.threads.Keys) {
	if (-not $a.threads.ContainsKey($key)) { continue }
	$parts = $key -split ':'
	$name = [StrdltnThreadName]::Of([int]$parts[1])
	$cpu = Percent $a.threads[$key] $b.threads[$key]
	if ($name -or $cpu -gt 1) { [pscustomobject]@{ pid = [int]$parts[0]; tid = [int]$parts[1]; name = $name; cpu = [math]::Round($cpu, 1) } }
}
ConvertTo-Json -Compress -Depth 3 -InputObject @{ ms = $ms; processes = @($procs); threads = @($threads) }
`;

function powershell(script, args) {
	return new Promise((done, fail) => {
		execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', `& { ${script} }`, ...args], { windowsHide: true, maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) =>
			error ? fail(new Error(`${error.message}\n${stderr}`)) : done(stdout),
		);
	});
}

/**
 * The group of a process of the app, or undefined for a process that is not ours. `roles` maps renderer process ids to
 * the window they draw (as main.mjs prints them); any other renderer of our Electron draws a webview of the workbench.
 */
export function groupOf(process, roles, launcherPid) {
	const line = process.commandLine ?? '';
	if (process.pid === launcherPid) return 'launcher (engine server, proxy)';
	if (line.includes(electronDir)) {
		const type = /--type=([\w-]+)/.exec(line)?.[1];
		if (!type) return 'electron main';
		if (type === 'gpu-process') return 'gpu';
		if (type === 'renderer') return roles.get(process.pid) ? `${roles.get(process.pid)} renderer` : 'webview renderers';
		if (line.includes('audio.mojom.AudioService')) return 'audio service';
		return 'electron other';
	}
	if (line.includes(serverDir)) {
		if (line.includes('--type=extensionHost')) return 'extension host';
		if (line.includes('--type=fileWatcher')) return 'file watcher';
		if (line.includes('server-main.js')) return 'code server';
		return 'code server other';
	}
	return undefined;
}

/** CPU and memory of the app's processes over `seconds`, by group, and the named threads of `threadPids`. */
export async function sampleApp({ seconds, roles = new Map(), launcherPid, threadPids = [] }) {
	const raw = JSON.parse(await powershell(SAMPLE_SCRIPT, ['-seconds', String(seconds), '-threadPids', threadPids.join(',')]));
	const groups = {};
	for (const process of raw.processes) {
		const group = groupOf(process, roles, launcherPid);
		if (!group) continue;
		const entry = (groups[group] ??= { processes: 0, cpu: 0, privateMB: 0 });
		entry.processes++;
		entry.cpu = Math.round((entry.cpu + (process.cpu ?? 0)) * 10) / 10;
		entry.privateMB = Math.round((entry.privateMB + process.privateMB) * 10) / 10;
	}
	const total = Object.values(groups).reduce((sum, g) => ({ cpu: Math.round((sum.cpu + g.cpu) * 10) / 10, privateMB: Math.round(sum.privateMB + g.privateMB) }), { cpu: 0, privateMB: 0 });
	const threads = raw.threads.filter((t) => /audio|worklet|CrRendererMain|CrGpuMain|Compositor/i.test(t.name ?? '') || t.cpu > 3).sort((a, b) => b.cpu - a.cpu);
	return { seconds: Math.round(raw.ms) / 1000, groups, total, threads };
}

