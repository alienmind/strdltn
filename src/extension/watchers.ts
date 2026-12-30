// New samples, snippets, firmwares and songs show up without a reload.
import { type Disposable, settings } from '#host';
import * as vscode from 'vscode';
import { INDEX_FILE } from './browser';
import type { Parts } from './parts';
import { SnippetLibrary } from './snippets';

/** Runs `run` once a burst of events has been quiet for `ms`: a checkout or a copied folder fires one event per file. */
function debounced(ms: number, run: () => void): () => void {
	let timer: ReturnType<typeof setTimeout> | undefined;
	return () => {
		clearTimeout(timer);
		timer = setTimeout(run, ms);
	};
}

export function watchFolders(p: Parts): Disposable[] {
	return [...watchSongs(p), ...watchSettingFolders(p)];
}

function watchSongs(p: Parts): Disposable[] {
	// The Songs of the Browser are every .strudel file of the workspace, so it follows all
	// of them. Not changes: it shows names, and a save does not change a name.
	const songFiles = vscode.workspace.createFileSystemWatcher('**/*.strudel', false, true, false);
	// Renders and recordings show under Render in the Library, so a new .wav or .mp3 is looked at too.
	const audioFiles = vscode.workspace.createFileSystemWatcher('**/*.{wav,mp3}', false, true, false);
	const filesChanged = debounced(300, () => void p.songs.refresh());
	// The colors and tags of the project, when git or a hand edit changes the file.
	const indexFile = vscode.workspace.createFileSystemWatcher(`**/${INDEX_FILE}`);
	const indexChanged = debounced(300, () => void p.browser.refresh());
	return [
		songFiles,
		songFiles.onDidCreate(filesChanged),
		songFiles.onDidDelete(filesChanged),
		audioFiles,
		audioFiles.onDidCreate(filesChanged),
		audioFiles.onDidDelete(filesChanged),
		indexFile,
		indexFile.onDidCreate(indexChanged),
		indexFile.onDidChange(indexChanged),
	];
}

/** The samples, snippet and firmware folders, which settings name: watched again when a setting changes. */
function watchSettingFolders(p: Parts): Disposable[] {
	let watchers: Disposable[] = [];
	const samplesChanged = debounced(500, () => p.sessions.all.forEach((s) => void s.refreshSamples()));
	const firmwareChanged = debounced(500, () => p.sessions.all.forEach((s) => void s.refreshFirmware()));
	const create = () => {
		watchers.forEach((w) => w.dispose());
		const samplesWatcher = vscode.workspace.createFileSystemWatcher(`**/${settings.get('strdltn.samplesFolder', 'samples')}/**`);
		const libWatcher = vscode.workspace.createFileSystemWatcher(`**/${SnippetLibrary.folderName()}/**/*.strudel`);
		const firmwareWatcher = vscode.workspace.createFileSystemWatcher(`**/${settings.get('strdltn.firmwareFolder', 'firmware')}/**`);
		watchers = [
			samplesWatcher,
			libWatcher,
			firmwareWatcher,
			firmwareWatcher.onDidCreate(firmwareChanged),
			firmwareWatcher.onDidDelete(firmwareChanged),
			firmwareWatcher.onDidChange(firmwareChanged),
			samplesWatcher.onDidCreate(samplesChanged),
			samplesWatcher.onDidDelete(samplesChanged),
			libWatcher.onDidCreate(() => p.snippets.refresh()),
			libWatcher.onDidDelete(() => p.snippets.refresh()),
			// A saved edit can change the header, which the Browser shows.
			libWatcher.onDidChange(() => p.snippets.refresh()),
		];
	};
	create();
	return [
		{ dispose: () => watchers.forEach((w) => w.dispose()) },
		settings.onChange((touches) => {
			if (!touches('strdltn')) return;
			create();
			samplesChanged();
			void p.snippets.refresh();
		}),
	];
}
