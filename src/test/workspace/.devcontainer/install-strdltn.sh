#!/usr/bin/env bash
# Installs the newest release of [str]dltn Live[code] into this Codespace or dev container, a beta included: GitHub's
# "latest release" skips pre-releases, so the newest one is asked of the API. The .vsix is kept per release in
# ~/.strdltn/, so a new release is installed on the next attach and the same one is not downloaded twice.
# Runs on attach (postAttachCommand): installing needs a connected editor.
set -euo pipefail

repo="alienmind/strdltn"
url="$(curl -fsSL "https://api.github.com/repos/$repo/releases?per_page=1" \
	| grep -o '"browser_download_url": *"[^"]*/strdltn\.vsix"' | head -1 | sed 's/.*"\(https[^"]*\)"/\1/' || true)"
# Without the API (offline, rate limit), the newest full release.
[ -n "$url" ] || url="https://github.com/$repo/releases/latest/download/strdltn.vsix"

release="$(basename "$(dirname "$url")")"
vsix="$HOME/.strdltn/strdltn-$release.vsix"
if [ ! -f "$vsix" ]; then
	mkdir -p "$(dirname "$vsix")"
	curl -fsSL -o "$vsix" "$url"
	echo "downloaded [str]dltn Live[code] $release"
fi
code --install-extension "$vsix" --force
