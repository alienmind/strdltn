// New samples, snippets, firmwares and songs show up without a reload.
import { type Disposable, project, settings } from '#host';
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
	const songFiles = project.watch('**/*.strudel');
	// Renders and recordings show under Render in the Library, so a new .wav or .mp3 is looked at too.
	const audioFiles = project.watch('**/*.{wav,mp3}');
	const filesChanged = debounced(300, () => void p.songs.refresh());
	// The colors and tags of the project, when git or a hand edit changes the file.
	const indexFile = project.watch(`**/${INDEX_FILE}`);
	const indexChanged = debounced(300, () => void p.browser.refresh());
	return [
		songFiles,
		songFiles.onCreate(filesChanged),
		songFiles.onRemove(filesChanged),
		audioFiles,
		audioFiles.onCreate(filesChanged),
		audioFiles.onRemove(filesChanged),
		indexFile,
		indexFile.onCreate(indexChanged),
		indexFile.onChange(indexChanged),
	];
}

/** The samples, snippet and firmware folders, which settings name: watched again when a setting changes. */
function watchSettingFolders(p: Parts): Disposable[] {
	let watchers: Disposable[] = [];
	const samplesChanged = debounced(500, () => p.sessions.all.forEach((s) => void s.refreshSamples()));
	const firmwareChanged = debounced(500, () => p.sessions.all.forEach((s) => void s.refreshFirmware()));
	const create = () => {
		watchers.forEach((w) => w.dispose());
		const samplesWatcher = project.watch(`**/${settings.get('strdltn.samplesFolder', 'samples')}/**`);
		const libWatcher = project.watch(`**/${SnippetLibrary.folderName()}/**/*.strudel`);
		const firmwareWatcher = project.watch(`**/${settings.get('strdltn.firmwareFolder', 'firmware')}/**`);
		watchers = [
			samplesWatcher,
			libWatcher,
			firmwareWatcher,
			firmwareWatcher.onCreate(firmwareChanged),
			firmwareWatcher.onRemove(firmwareChanged),
			firmwareWatcher.onChange(firmwareChanged),
			samplesWatcher.onCreate(samplesChanged),
			samplesWatcher.onRemove(samplesChanged),
			libWatcher.onCreate(() => p.snippets.refresh()),
			libWatcher.onRemove(() => p.snippets.refresh()),
			// A saved edit can change the header, which the Browser shows.
			libWatcher.onChange(() => p.snippets.refresh()),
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
