#!/bin/sh
# Raise what macOS lets a script raise for the song that plays in VS Code, and say what it cannot.
#
#   sh scripts/macos-raise.sh            read only: the VS Code renderers, which one plays, every thread level
#   sudo sh scripts/macos-raise.sh --raise   renice the playing renderer, lift a background clamp, App Nap and
#                                            Low Power Mode off; prints each change and its undo
#   sudo sh scripts/macos-raise.sh --undo    puts back what --raise changed (from its state file)
#
# What macOS allows (doc/NEW_FEATURES.md "Priority helper on macOS", with the sources):
# - Reading the threads of a process of the same user, with their names and priorities, through proc_pidinfo
#   (PROC_PIDLISTTHREADS, PROC_PIDTHREADINFO). No root needed. macOS has no command for it, so a few lines of python3
#   through ctypes do it; python3 comes with the Xcode Command Line Tools (`xcode-select --install`, git needs them too).
# - Changing one thread of another process needs its task port (thread_policy_set), and VS Code's renderer is signed
#   with the hardened runtime and without get-task-allow: refused, also to root. So the audio thread itself cannot be
#   raised from outside.
# - What is left is process-wide: `renice` (root to go below 0), `taskpolicy -B` (lifts an external background
#   clamp, same user), App Nap (a per-app default) and Low Power Mode (pmset). XNU ignores the nice value for a thread
#   that has a QoS class (thread_recompute_priority), and Chromium gives most of its threads one, so renice is expected
#   to move only the threads without QoS. The thread list before and after shows which moved.
#
# It touches only renderer processes of Visual Studio Code, Insiders, Code - OSS and VSCodium of the user who runs it
# (under sudo, the user who called sudo), never kills, and prints every command it runs.
set -u

STATE=/var/tmp/strdltn-macos-raise.state
# Chromium's own fallback for an audio thread that may not be real-time (nice -10 on Linux).
NICE_TARGET=-10
BUNDLES='com.microsoft.VSCode com.microsoft.VSCodeInsiders com.visualstudio.code.oss com.vscodium'

say() { printf '%s\n' "$*"; }
die() { printf 'macos-raise: %s\n' "$*" >&2; exit 1; }

# proc_pidinfo for each pid given: "P pid nice role" and per thread "T pid handle policy curpri basepri maxpri cpu
# name", tab-separated. The struct is proc_threadinfo of <sys/proc_info.h>. getpriority(PRIO_DARWIN_ROLE) reads the
# role Chromium set with TASK_CATEGORY_POLICY (process_mac.cc); PRIO_DARWIN_PROCESS is not read because XNU answers
# it for the caller, not the target (get_background_proc).
PY_THREADS=$(cat <<'EOF'
import ctypes, sys
libc = ctypes.CDLL('/usr/lib/libSystem.B.dylib', use_errno=True)
libc.proc_pidinfo.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_uint64, ctypes.c_void_p, ctypes.c_int]
libc.proc_pidinfo.restype = ctypes.c_int
libc.getpriority.argtypes = [ctypes.c_int, ctypes.c_uint32]
libc.getpriority.restype = ctypes.c_int
class ThreadInfo(ctypes.Structure):
    _fields_ = [('user_time', ctypes.c_uint64), ('system_time', ctypes.c_uint64), ('cpu_usage', ctypes.c_int32),
                ('policy', ctypes.c_int32), ('run_state', ctypes.c_int32), ('flags', ctypes.c_int32),
                ('sleep_time', ctypes.c_int32), ('curpri', ctypes.c_int32), ('priority', ctypes.c_int32),
                ('maxpriority', ctypes.c_int32), ('name', ctypes.c_char * 64)]
def prio(which, pid):
    ctypes.set_errno(0)
    value = libc.getpriority(which, pid)
    err = ctypes.get_errno()
    return 'err%d' % err if value == -1 and err else str(value)
for arg in sys.argv[1:]:
    pid = int(arg)
    print('P\t%d\t%s\t%s' % (pid, prio(0, pid), prio(6, pid)))
    handles = (ctypes.c_uint64 * 4096)()
    ctypes.set_errno(0)
    size = libc.proc_pidinfo(pid, 6, 0, handles, ctypes.sizeof(handles))
    if size <= 0:
        print('E\t%d\tthe thread list was refused (errno %d)' % (pid, ctypes.get_errno()))
        continue
    for handle in handles[: size // 8]:
        info = ThreadInfo()
        if libc.proc_pidinfo(pid, 5, handle, ctypes.byref(info), ctypes.sizeof(info)) != ctypes.sizeof(info):
            continue
        name = info.name.decode('utf-8', 'replace').replace('\t', ' ')
        print('T\t%d\t%x\t%d\t%d\t%d\t%d\t%.1f\t%s' % (pid, handle, info.policy, info.curpri, info.priority,
                                                     info.maxpriority, info.cpu_usage / 10.0, name))
EOF
)

# Turns the lines of PY_THREADS into text. The numbers are XNU's (osfmk/kern/sched.h): 97 and up is the real-time
# band, 47 or 46 user-interactive QoS, 37 user-initiated, 31 default, 20 utility, 4 background. A max of 63 is a normal
# user process; 28 and 4 are the caps of Chromium's best-effort renderer and of a background process.
AWK_REPORT=$(cat <<'EOF'
function level(policy, cur, base, max,    s, q) {
	if (cur >= 97 || base >= 97) s = "real-time"
	else s = (policy == 1 ? "timeshare" : policy == 2 ? "fixed/RR" : "policy " policy)
	q = (base >= 97) ? "" : (base >= 46 && base <= 47) ? ", QoS user-interactive" : (base == 37) ? ", QoS user-initiated" : (base == 31) ? ", default/no QoS" : (base == 20) ? ", QoS utility" : (base == 4) ? ", QoS background" : ""
	s = s q ", pri " cur " base " base " max " max
	if (max == 28) s = s " (CPU suppressed: Chromium's best-effort renderer or App Nap)"
	if (max == 4) s = s " (throttled: background)"
	return s
}
function role(r) {
	return r == 0 ? "0 default (Chromium has not set one)" : r == 1 ? "1 UI focal (Chromium: foreground)" : r == 2 ? "2 UI" : r == 3 ? "3 non-UI" : r == 4 ? "4 UI non-focal (Chromium: background, user-visible or best-effort)" : r == 5 ? "5 throttled launch" : r == 6 ? "6 darwin background" : r == 7 ? "7 user-initiated" : r
}
BEGIN { FS = "\t" }
$1 == "T" && $9 ~ /AudioWorklet/ { playing[$2] = 1 }
{ line[NR] = $0 }
END {
	for (i = 1; i <= NR; i++) {
		split(line[i], f, "\t")
		if (f[1] == "P") printf "  renderer %s: nice %s, role %s%s\n", f[2], f[3], role(f[4]), (f[2] in playing) ? ", PLAYS" : ", no audio thread"
		else if (f[1] == "E") printf "  renderer %s: %s\n", f[2], f[3]
		else if (f[1] == "T") {
			mark = (f[9] ~ /^Realtime AudioWorklet/) ? "  <- audio thread, top-level page (engine page)" : (f[9] ~ /AudioWorklet/) ? "  <- audio thread, in a frame (webview)" : (f[9] == "CrRendererMain") ? "  <- main thread (scheduler)" : ""
			if (!(f[2] in playing) && mark == "" ) continue
			if (only != "" && mark == "") continue
			printf "    %-36s %s, cpu %s%%%s\n", (f[9] == "" ? "(no name) " f[3] : f[9]), level(f[4], f[5], f[6], f[7]), f[8], mark
		}
	}
}
EOF
)

# The uid whose VS Code is meant: under sudo the caller's, not root's.
target_uid() {
	if [ "$(id -u)" = 0 ] && [ -n "${SUDO_UID:-}" ]; then say "$SUDO_UID"; else id -u; fi
}

# python3 with ctypes, without starting the "install the Command Line Tools" dialog of the /usr/bin/python3 stub.
have_python() {
	command -v python3 >/dev/null 2>&1 || return 1
	if [ "$(command -v python3)" = /usr/bin/python3 ]; then xcode-select -p >/dev/null 2>&1 || return 1; fi
	return 0
}

bundle_id() { defaults read "$1/Contents/Info" CFBundleIdentifier 2>/dev/null; }

known_bundle() {
	for b in $BUNDLES; do [ "$b" = "$1" ] && return 0; done
	return 1
}

# "pid<TAB>app path" for every process of the target user whose command matches $1 (a case pattern) inside a VS Code
# app bundle. The app path is what comes before /Contents/Frameworks/ of the helper's path.
vscode_processes() {
	uid=$(target_uid)
	ps -axww -o pid= -o uid= -o command= | while read -r p u cmd; do
		[ "$u" = "$uid" ] || continue
		case "$cmd" in
			*.app/Contents/Frameworks/*" Helper"*.app/Contents/MacOS/*"$1"*) ;;
			*) continue ;;
		esac
		app="${cmd%%.app/Contents/Frameworks/*}.app"
		known_bundle "$(bundle_id "$app")" && printf '%s\t%s\n' "$p" "$app"
	done
}

renderers() { vscode_processes '--type=renderer'; }
audio_services() { vscode_processes 'audio.mojom.AudioService'; }

pids_of() { cut -f1; }

thread_lines() { [ $# -gt 0 ] && python3 -I -c "$PY_THREADS" "$@"; }

playing_pids() { awk -F'\t' '$1 == "T" && $9 ~ /AudioWorklet/ { print $2 }' | sort -u; }

machine_report() {
	say "Machine: macOS $(sw_vers -productVersion 2>/dev/null) ($(sw_vers -buildVersion 2>/dev/null)), $(sysctl -n machdep.cpu.brand_string 2>/dev/null), $(uname -m)"
	perf=$(sysctl -n hw.perflevel0.logicalcpu 2>/dev/null)
	eff=$(sysctl -n hw.perflevel1.logicalcpu 2>/dev/null)
	if [ -n "$perf" ]; then say "Cores: $perf performance, ${eff:-0} efficiency"; else say "Cores: $(sysctl -n hw.logicalcpu 2>/dev/null) logical"; fi
	say "Power: $(pmset -g batt 2>/dev/null | head -n 1 | sed "s/^Now drawing from //; s/'//g"); Low Power Mode $(low_power_now)"
	therm=$(pmset -g therm 2>/dev/null | grep -i 'CPU_Speed_Limit' | tr -d ' \t')
	[ -n "$therm" ] && say "Thermal: $therm"
}

low_power_now() {
	v=$(pmset -g 2>/dev/null | awk '$1 == "lowpowermode" { print $2 }')
	case "$v" in 1) say on ;; 0) say off ;; *) say "not reported" ;; esac
}

app_nap_value() { defaults read "$1" NSAppSleepDisabled 2>/dev/null; }

# App Nap is a default of the user, not of root.
as_user() {
	if [ "$(id -u)" = 0 ] && [ -n "${SUDO_USER:-}" ]; then sudo -u "$SUDO_USER" "$@"; else "$@"; fi
}

app_report() {
	app=$1
	id=$(bundle_id "$app")
	version=$(defaults read "$app/Contents/Info" CFBundleShortVersionString 2>/dev/null)
	nap=$(as_user defaults read "$id" NSAppSleepDisabled 2>/dev/null)
	case "$nap" in 1) nap="off (NSAppSleepDisabled = 1)" ;; *) nap="on (the default; macOS does not nap an app that plays sound, expected)" ;; esac
	say "App: $app ($id $version), App Nap $nap"
	helper=$(find "$app/Contents/Frameworks" -maxdepth 1 -name '* Helper (Renderer).app' 2>/dev/null | head -n 1)
	[ -n "$helper" ] || return 0
	flags=$(codesign -dv "$helper" 2>&1 | sed -n 's/.*flags=\(0x[0-9a-f]*([^)]*)\).*/\1/p')
	if codesign -d --entitlements - "$helper" 2>/dev/null | grep -q 'get-task-allow'; then gta=yes; else gta=no; fi
	say "  renderer helper: code signature flags ${flags:-not read}, get-task-allow $gta (no means no task port: its threads cannot be changed from outside)"
}

check() {
	say "strdltn macOS priority check (read only)"
	machine_report
	list=$(renderers)
	[ -n "$list" ] || { say "No renderer of Visual Studio Code, Insiders, Code - OSS or VSCodium runs for uid $(target_uid)."; return 1; }
	printf '%s\n' "$list" | cut -f2 | sort -u | while IFS= read -r app; do app_report "$app"; done
	if ! have_python; then
		say "Thread names need python3 (Xcode Command Line Tools: xcode-select --install). Without names, ps -M only:"
		for p in $(printf '%s\n' "$list" | pids_of); do say "  renderer $p:"; ps -M -p "$p" | sed 's/^/    /'; done
		return 0
	fi
	# shellcheck disable=SC2046 # one pid per word
	lines=$(thread_lines $(printf '%s\n' "$list" | pids_of))
	say "Renderers (role: what Chromium set; the audio and main threads of the one that plays):"
	printf '%s\n' "$lines" | awk -v only="" "$AWK_REPORT"
	services=$(audio_services | pids_of)
	if [ -n "$services" ]; then
		say "Audio service (Chromium's process that talks to Core Audio), threads above default:"
		# shellcheck disable=SC2086 # one pid per word
		thread_lines $services | awk -F'\t' '$1 == "T" && ($5 > 31 || $4 != 1) { printf "    %-36s pri %s base %s max %s policy %s, cpu %s%%\n", ($9 == "" ? "(no name)" : $9), $5, $6, $7, $4, $8 }'
	fi
	playing=$(printf '%s\n' "$lines" | playing_pids)
	say "What --raise would do:"
	if [ -z "$playing" ]; then say "  nothing for the renderers: none has an AudioWorklet thread. Play a song and run this again."; fi
	for p in $playing; do
		say "  renderer $p: renice $NICE_TARGET -p $p (now $(ps -o nice= -p "$p" | tr -d ' ')), taskpolicy -B -p $p"
	done
	printf '%s\n' "$list" | cut -f2 | sort -u | while IFS= read -r app; do
		id=$(bundle_id "$app")
		[ "$(as_user defaults read "$id" NSAppSleepDisabled 2>/dev/null)" = 1 ] || say "  App Nap off for $id (from the next start of the app)"
	done
	[ "$(low_power_now)" = on ] && say "  Low Power Mode off (pmset -a lowpowermode 0)"
	return 0
}

need_root() {
	[ "$(id -u)" = 0 ] || die "$1 needs root: sudo sh $0 $1"
	[ -n "${SUDO_UID:-}" ] && [ "$SUDO_UID" != 0 ] || die "run it with sudo from the account that runs VS Code"
}

start_time() { ps -o lstart= -p "$1" 2>/dev/null | tr ' ' '_'; }

record() { grep -qxF "$*" "$STATE" 2>/dev/null || say "$*" >> "$STATE"; }

run() { say "  \$ $*"; "$@"; }

raise_renderer() {
	p=$1
	old=$(ps -o nice= -p "$p" | tr -d ' ')
	started=$(start_time "$p")
	[ -n "$old" ] || { say "  renderer $p: gone"; return 0; }
	if [ "$old" -gt "$NICE_TARGET" ]; then
		grep -q "^renice $p $started " "$STATE" 2>/dev/null || record "renice $p $started $old"
		run renice "$NICE_TARGET" -p "$p" && say "  renderer $p: nice $old -> $(ps -o nice= -p "$p" | tr -d ' ')   undo: sudo renice $old -p $p"
	else
		say "  renderer $p: nice is $old already"
	fi
	# Lifts PRIO_DARWIN_BG set from outside; it cannot be read back (XNU answers for the caller), so there is no undo:
	# a restart of VS Code clears it.
	run taskpolicy -B -p "$p" && say "  renderer $p: out of darwin background   undo: none needed, restart VS Code to reset"
}

raise_app_nap() {
	id=$(bundle_id "$1")
	old=$(as_user defaults read "$id" NSAppSleepDisabled 2>/dev/null)
	[ "$old" = 1 ] && return 0
	record "appnap $SUDO_USER $id ${old:-absent}"
	run sudo -u "$SUDO_USER" defaults write "$id" NSAppSleepDisabled -bool YES && say "  App Nap off for $id from its next start   undo: defaults delete $id NSAppSleepDisabled"
}

# Low Power Mode may differ per power source ("Only on battery"), so each source's value is kept for the undo.
raise_power() {
	[ "$(low_power_now)" = on ] || return 0
	pmset -g custom | awk '/^Battery Power/ { s = "b" } /^AC Power/ { s = "c" } /^UPS Power/ { s = "u" } $1 == "lowpowermode" { print (s == "" ? "a" : s), $2 }' |
		while read -r source value; do record "power $source $value"; done
	run pmset -a lowpowermode 0 && say "  Low Power Mode off   undo: sudo pmset -a lowpowermode 1 (or -b / -c for one power source)"
}

show_levels() {
	# shellcheck disable=SC2086 # one pid per word
	thread_lines $1 | awk -v only=1 "$AWK_REPORT"
}

raise() {
	need_root --raise
	have_python || die "finding the playing renderer needs thread names: install the Xcode Command Line Tools (xcode-select --install)"
	list=$(renderers)
	# shellcheck disable=SC2046 # one pid per word
	playing=$(thread_lines $(printf '%s\n' "$list" | pids_of) | playing_pids)
	[ -n "$playing" ] || die "no VS Code renderer has an AudioWorklet thread: play a song first"
	playing=$(printf '%s\n' "$playing" | tr '\n' ' ')
	say "Before:"
	show_levels "$playing"
	say "Changes (state in $STATE):"
	for p in $playing; do raise_renderer "$p"; done
	printf '%s\n' "$list" | cut -f2 | sort -u | while IFS= read -r app; do raise_app_nap "$app"; done
	raise_power
	# A level changes when the thread next runs: one second of play is enough for the audio thread.
	sleep 1
	say "After:"
	show_levels "$playing"
	say "Undo all: sudo sh $0 --undo"
}

undo() {
	need_root --undo
	[ -f "$STATE" ] || { say "Nothing to undo: $STATE does not exist."; return 0; }
	while read -r kind a b c; do
		case "$kind" in
			renice)
				# Only the same process: a pid that was reused since belongs to somebody else.
				if [ "$(start_time "$a")" = "$b" ] && ps -o command= -p "$a" | grep -q 'Helper (Renderer)'; then
					run renice "$c" -p "$a" && say "  renderer $a: nice back to $c"
				else
					say "  renderer $a: gone (VS Code restarted), nothing to do"
				fi ;;
			appnap)
				if [ "$c" = absent ]; then run sudo -u "$a" defaults delete "$b" NSAppSleepDisabled; else run sudo -u "$a" defaults write "$b" NSAppSleepDisabled "$c"; fi ;;
			power)
				case "$a" in a) flag=-a ;; b) flag=-b ;; c) flag=-c ;; u) flag=-u ;; *) continue ;; esac
				run pmset "$flag" lowpowermode "$b" ;;
		esac
	done < "$STATE"
	rm -f "$STATE"
	say "Undone. taskpolicy -B has no undo: a restart of VS Code resets it."
}

[ "$(uname -s)" = Darwin ] || die "this script is for macOS"
case "${1:---check}" in
	--check) check ;;
	--raise) raise ;;
	--undo) undo ;;
	-h|--help) sed -n '2,7p' "$0" ;;
	*) die "unknown option $1 (--check, --raise, --undo)" ;;
esac
