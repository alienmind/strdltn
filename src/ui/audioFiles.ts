// Audio files from the computer: dropped on a page or picked, read with their length, for the host to put into the song.
import { AUDIO_FILE, type SampleFile } from '../shared/sampleClip.ts';
import { el } from './dom.ts';

/** Whether a drag carries files. Their names are not told before the drop. */
export const dragsFiles = (event: DragEvent): boolean => !!event.dataTransfer?.types.includes('Files');

/** The audio files of a drop, or none. */
export const droppedAudio = (event: DragEvent): File[] => [...(event.dataTransfer?.files ?? [])].filter((file) => AUDIO_FILE.test(file.name));

/** The files with their bytes and seconds. One that this browser cannot decode would be silent in the song: it throws. */
export async function readSamples(files: readonly File[]): Promise<SampleFile[]> {
	const samples: SampleFile[] = [];
	for (const file of files) {
		const data = new Uint8Array(await file.arrayBuffer());
		// Decoding takes the buffer it is given away, so it gets a copy.
		const audio = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(data.slice().buffer).catch(() => undefined);
		if (!audio) throw new Error(`${file.name} is not audio this browser can play`);
		samples.push({ name: file.name, data, seconds: audio.duration });
	}
	return samples;
}

/** The audio files the user picks, for a phone, which has no drag from outside. */
export function pickAudio(): Promise<File[]> {
	return new Promise((resolve) => {
		const input = Object.assign(el('input'), { type: 'file', multiple: true, accept: 'audio/*' });
		input.addEventListener('change', () => resolve([...(input.files ?? [])].filter((file) => AUDIO_FILE.test(file.name))));
		input.addEventListener('cancel', () => resolve([]));
		input.click();
	});
}

/** Lets one place take audio files: `target` is marked while they are over it, and `take` gets them read. */
export function takeAudioDrop(target: HTMLElement, take: (samples: SampleFile[]) => void, fail: (reason: string) => void): void {
	takeAudioDrops(
		target,
		() => true,
		(over) => target.classList.toggle('drop', !!over),
		(_, files) => {
			if (!files.length) return fail('only audio files can be dropped here');
			readSamples(files).then(take, (error: Error) => fail(error.message));
		},
	);
}

/** Lets audio files be dropped on `target`. */
export function takeAudioDrops<Place>(target: HTMLElement, at: (event: DragEvent) => Place, over: (place: Place | undefined) => void, drop: (place: Place, files: File[]) => void): void {
	takeFileDrops(target, at, over, (place, event) => drop(place, droppedAudio(event)));
}

/** Lets files be dropped on `target`: `over` shows where they would land (undefined: nowhere, or the drag left), `drop` takes them from the event, before it waits for anything. */
export function takeFileDrops<Place>(target: HTMLElement, at: (event: DragEvent) => Place, over: (place: Place | undefined) => void, drop: (place: Place, event: DragEvent) => void): void {
	target.addEventListener('dragover', (event) => {
		if (!dragsFiles(event)) return;
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
		over(at(event));
	});
	target.addEventListener('dragleave', (event) => {
		if (!target.contains(event.relatedTarget as Node | null)) over(undefined);
	});
	target.addEventListener('drop', (event) => {
		if (!dragsFiles(event)) return;
		event.preventDefault();
		event.stopPropagation();
		over(undefined);
		drop(at(event), event);
	});
}
