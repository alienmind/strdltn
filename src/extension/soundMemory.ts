// The sound list between starts. The list lives in an engine, which exists only while a .strudel file is open, so
// the last list is kept in a file and shown at the next start. The workspace keeps the whole list; a second copy
// without the sounds of one workspace (its own samples, the packs of its songs) is for a workspace with no list yet.
import { disk, home, type Log, type Place } from '#host';
import type { SoundInfo } from '../shared/protocol';

export class SoundMemory {
	/** The last write, for the test to wait on. */
	remembering: Promise<unknown> = Promise.resolve();
	private timer: ReturnType<typeof setTimeout> | undefined;

	constructor(
		private readonly output: Log,
	) {}

	private files() {
		return {
			workspace: home.keptHere && home.keptHere.at('sounds.json'),
			global: home.kept.at('sounds.json'),
		};
	}

	/** Keeps the list an engine sent, once the engines stop sending for 2 s. */
	rememberSoon(list: SoundInfo[]): void {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => {
			const write = async (file: Place | undefined, kept: SoundInfo[]) => {
				if (!file) return;
				await disk.makeFolder(file.folder);
				await disk.write(file, JSON.stringify(kept));
			};
			const files = this.files();
			const shared = list.filter((sound) => sound.tag !== 'local' && !/^(github:|https:)/.test(sound.tag ?? ''));
			this.remembering = Promise.all([write(files.workspace, list), write(files.global, shared)]).catch((error: Error) =>
				this.output.line(`sound list not kept: ${error.message}`),
			);
		}, 2000);
	}

	async read(): Promise<SoundInfo[]> {
		const files = this.files();
		for (const file of [files.workspace, files.global]) {
			if (!file) continue;
			try {
				const list: unknown = JSON.parse(await disk.text(file));
				if (Array.isArray(list)) return list as SoundInfo[];
			} catch {
				// Never written, or not readable. Try the next one.
			}
		}
		return [];
	}

	/** The kept list into `show`, unless an engine answered while the file was read: its list is the newer one. */
	async recall(has: () => boolean, show: (list: SoundInfo[]) => void): Promise<void> {
		const list = await this.read();
		if (list.length && !has()) show(list);
	}
}
