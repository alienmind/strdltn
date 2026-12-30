import type { Place } from '#host';
import type { SampleMap } from '../shared/protocol';
import type { PageAddresses } from './pageResources';
import { listed } from './workspace';

const AUDIO = /\.(wav|mp3|ogg|flac|m4a|aac|aif|aiff)$/i;

/** The sounds of a samples folder: its subfolders and the audio files directly in it. */
export const sampleNames = async (folder: Place): Promise<string[]> => Object.keys(await scanSamples(folder, { address: () => '' }));

/**
 * Builds the sample map for a samples folder. Each subfolder is one sound name and its
 * audio files are the numbered variations (`s("kick:2")`). An audio file directly in
 * the folder is a sound named after the file.
 *
 * Uses the host's `disk` and `address` rather than Node `fs` and a local HTTP server,
 * so the same code serves files from a Codespaces remote to a webview in the browser.
 */
export async function scanSamples(folder: Place, page: PageAddresses): Promise<SampleMap> {
	const map: SampleMap = {};
	for (const { name, folder: isFolder } of await listed(folder)) {
		const uri = folder.at(name);
		if (isFolder) {
			const files = (await listed(uri)).filter((entry) => !entry.folder && AUDIO.test(entry.name)).map((entry) => entry.name);
			if (files.length) map[name] = files.map((file) => page.address(uri.at(file)));
		} else if (AUDIO.test(name)) {
			map[name.replace(AUDIO, '')] = [page.address(uri)];
		}
	}
	return map;
}
