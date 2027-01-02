// Audio files dropped on a song's page: each goes into the samples folder of the song and is listed in its strudel.json,
// then the song gets the clip, the part or the line that plays it, as one edit. Undo takes the code back; the file stays.
import { disk, type Log, notices, type Place, type Song } from '#host';
import { songBars, songSections } from '../shared/arrangement';
import { type ClipEditResult, singleEdit } from '../shared/clipEdit';
import { chooseInsertEdits, insideString } from '../shared/context';
import { keepScenes, parseArrangement } from '../shared/controls';
import { lineEdit } from '../shared/drop';
import { AUDIO_FILE, placeSample, replaceBySample, sampleBars, type SampleClip, type SampleFile, sampleLine, sampleName, type SamplePlace, songCps, withSamplesListed } from '../shared/sampleClip';
import { placeTake, takeName } from '../shared/takeClip';
import type { RecordedTake } from './audioTakes';
import { samplesFolderOf } from './pageResources';
import { listed } from './workspace';

export interface SampleDropActions {
	/** The pages of the song read the samples folder again, before the code that needs the new file is played. */
	refresh(song: Song): Promise<void>;
	evaluate(song: Song): void;
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((byte, i) => byte === b[i]);

export class SampleDrops {
	/** One drop after the other: each reads the folder and the text the last one left. */
	private last: Promise<void> = Promise.resolve();

	constructor(
		private readonly output: Log,
		private readonly actions: SampleDropActions,
	) {}

	/** On the Arrangement or the Session. The first file goes to `place`; the others there too when they get parts of their own. `scenes`: the song keeps its scenes. */
	onGrid(song: Song, place: SamplePlace, files: SampleFile[], scenes: boolean): Promise<void> {
		return this.write(song, files, (code, sample, index) => {
			const result = placeSample(code, index ? { ...place, chain: undefined } : place, sample, songBars(songSections(parseArrangement(code).sections)));
			return 'refused' in result || !scenes ? result : { ...result, code: keepScenes(code, result.code) };
		});
	}

	/** On an open clip editor: the clip plays the file from now on. */
	onClip(song: Song, chain: number, clip: string | undefined, files: SampleFile[]): Promise<void> {
		return this.write(song, files.slice(0, 1), (code, sample) => replaceBySample(code, chain, clip, sample));
	}

	/** A recorded take: a file of its own beside the other samples, and the clip that plays it. Its sound, or undefined when the song did not take it. */
	async onTake(song: Song, { part, wav, seconds, bars }: RecordedTake, place: () => SamplePlace): Promise<string | undefined> {
		await this.last;
		const taken = new Set((await listed(await samplesFolderOf(song))).map(({ name }) => name.replace(AUDIO_FILE, '')));
		const { file, key } = takeName(part, taken);
		let put: string | undefined;
		await this.write(song, [{ name: file, data: wav, seconds }], (code, { name }) => {
			const result = placeTake(code, place(), { name, key, bars });
			if ('refused' in result) return result;
			put = name;
			return { ...result, code: keepScenes(code, result.code) };
		});
		return put;
	}

	/** On the code: a line for each file, or its name inside a string. */
	onCode(song: Song, offset: number, files: SampleFile[]): Promise<void> {
		return this.write(song, files, (code, sample) => {
			const { line, bare } = sampleLine(code, sample);
			const edits = insideString(code, offset) ? chooseInsertEdits(code, offset, offset, line, bare) : [lineEdit(code, offset, line)];
			return { code: edits.reduceRight((text, edit) => text.slice(0, edit.from) + edit.insert + text.slice(edit.to), code) };
		});
	}

	private write(song: Song, files: SampleFile[], change: (code: string, sample: SampleClip, index: number) => ClipEditResult): Promise<void> {
		this.last = this.last.then(() => this.put(song, files, change)).catch((error: Error) => {
			this.output.line(`samples: ${error.message}`);
			void notices.fail(`strdltn: the sample was not added: ${error.message}`);
		});
		return this.last;
	}

	private async put(song: Song, files: SampleFile[], change: (code: string, sample: SampleClip, index: number) => ClipEditResult): Promise<void> {
		const sounds = files.filter(({ name }) => AUDIO_FILE.test(name));
		if (!sounds.length) return;
		// Tried on the text first: a drop that is refused leaves no file behind.
		const tried = change(song.text, { name: 'sample', bars: 1 }, 0);
		if ('refused' in tried) return void notices.tell(`strdltn: ${tried.refused}.`);
		const names = await this.store(await samplesFolderOf(song), sounds);
		await this.actions.refresh(song);
		const text = song.text;
		const cps = songCps(text);
		let code = text;
		for (const [index, file] of sounds.entries()) {
			const result = change(code, { name: names[index]!, bars: sampleBars(file.seconds, cps) }, index);
			if ('refused' in result) return void notices.tell(`strdltn: ${result.refused}.`);
			code = result.code;
		}
		this.output.line(`samples: ${names.join(', ')} added`);
		if (code !== text && (await song.edit([singleEdit(text, code)]))) this.actions.evaluate(song);
	}

	/** The files written under names of their own; one that is there already with the same bytes is used as it is. */
	private async store(folder: Place, files: SampleFile[]): Promise<string[]> {
		const there = new Map((await listed(folder)).map(({ name, folder: isFolder }) => [isFolder ? name : name.replace(AUDIO_FILE, ''), isFolder ? undefined : name]));
		const added: Record<string, string> = {};
		const names: string[] = [];
		for (const file of files) {
			const ending = AUDIO_FILE.exec(file.name)![0].toLowerCase();
			const plain = sampleName(file.name, new Set());
			const old = there.get(plain);
			const known = old === plain + ending && same(await disk.read(folder.at(old)), file.data);
			const name = known ? plain : sampleName(file.name, new Set(there.keys()));
			if (!known) await disk.write(folder.at(name + ending), file.data);
			there.set(name, name + ending);
			added[name] = name + ending;
			names.push(name);
		}
		await this.list(folder.at('strudel.json'), added);
		return names;
	}

	private async list(place: Place, added: Record<string, string>): Promise<void> {
		const before = (await disk.facts(place)) ? await disk.text(place) : undefined;
		const after = withSamplesListed(before, added);
		if (after === undefined) this.output.line('samples: strudel.json is not a map of samples, so the new files are not listed in it');
		else if (after !== before) await disk.write(place, after);
	}
}
