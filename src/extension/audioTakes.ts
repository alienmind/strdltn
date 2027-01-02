// Takes of a microphone recorded into the cells of an audio part: who asks for one (the Session, a control surface), the
// page of the song that records it (src/webview/audioTakes.ts), and its file and clip in the song. One take at a time:
// there is one microphone.
import { type Log, machine, notices, Signal, type Song, stores } from '#host';
import { DEFAULT_TAKE_BARS, type FromTake, type InputChoice, type TakeAsk, takeBars, type TakeProgress, type TakeView } from '../shared/audioTake';
import type { ArrangementSection } from '../shared/controls';
import type { SamplePlace } from '../shared/sampleClip';
import type { PartLanes } from '../shared/partLanes';
import type { Session } from './session';

const BARS_KEY = 'strdltn.take.bars';
const DELAYS_KEY = 'strdltn.take.delays';
/** The delay of the input the system uses, in the kept list. */
const SYSTEM_INPUT = '';

/** The file and the clip of a take, which SampleDrops writes. */
export interface RecordedTake {
	/** The part's name, for the file's. */
	part: string;
	wav: Uint8Array;
	seconds: number;
	bars: number;
}

export interface AudioTakesActions {
	/** The page that plays the song, or would. */
	engine(song: Song): Session | undefined;
	/** Why no microphone can be had where this song sounds. */
	blocked(): Promise<string> | undefined;
	/** The song sounds in a page that VS Code shows elsewhere: there it has to play first. `wanted`: the take was not cancelled. */
	elsewhere?(): { sounds(session: Session, wanted: () => boolean): Promise<boolean> } | undefined;
	sections(song: Song): ArrangementSection[];
	parts(song: Song): PartLanes;
	/** Writes the file and the clip. The name of the new sound, or undefined when it was refused. */
	write(song: Song, take: RecordedTake, place: () => SamplePlace): Promise<string | undefined>;
}

interface Run {
	song: Song;
	session: Session;
	/** The part's label: its column can move while it is recorded. */
	label?: string;
	section: number;
	progress: TakeProgress;
	/** The page was asked: it says when the microphone is closed. */
	sent?: boolean;
	/** The file is being written: the page is done. */
	writes?: boolean;
}

function readDelays(): Record<string, number> {
	const kept = stores.user.get<unknown>(DELAYS_KEY, {});
	return Object.fromEntries(Object.entries(kept && typeof kept === 'object' ? kept : {}).filter((entry): entry is [string, number] => Number.isFinite(entry[1])));
}

export class AudioTakes {
	private run: Run | undefined;
	private bars = stores.user.get<number>(BARS_KEY, DEFAULT_TAKE_BARS);
	private inputs: InputChoice[] = [];
	private input: string | undefined;
	/** Seconds by input, as measured. */
	private delays = readDelays();
	private readonly changed = new Signal<void>();
	/** The length, the input or the take changed. */
	readonly onChange = this.changed.on;

	constructor(
		private readonly output: Log,
		private readonly actions: AudioTakesActions,
	) {}

	/** What the views of `song` show. */
	view(song: Song): TakeView {
		const delay = this.delays[this.input ?? SYSTEM_INPUT];
		const { run } = this;
		return {
			bars: this.bars,
			inputs: this.inputs,
			...(this.input === undefined ? {} : { input: this.input }),
			...(delay === undefined ? {} : { delay: Math.round(delay * 1000) }),
			...(run?.song === song ? { now: { ...run.progress, section: run.section, chain: run.label === undefined ? -1 : this.columnOf(song, run.label) } } : {}),
		};
	}

	/** A hand in a view or on a control surface. */
	ask(song: Song, ask: TakeAsk): void {
		switch (ask.do) {
			case 'bars':
				this.bars = ask.bars;
				void stores.user.set(BARS_KEY, ask.bars);
				return this.changed.fire();
			case 'input':
				this.input = ask.input;
				return this.changed.fire();
			case 'record':
				return void this.record(song, ask.chain, ask.section);
			case 'measure':
				return void this.start(song, { section: -1, progress: { phase: 'delay', bars: 1 } }, (session) => session.pads({ type: 'take', ask: { do: 'delay', ...this.chosen } }));
			default:
				return this.end(ask.do);
		}
	}

	/** What the page says of the take. */
	heard(session: Session, take: FromTake): void {
		const { run } = this;
		if (take.do === 'inputs') this.inputs = take.inputs;
		else if (run?.session !== session) return;
		else if (take.do === 'progress') run.progress = take.progress;
		else if (take.do === 'delay') this.keepDelay(take);
		else if (take.do === 'taken') return void this.taken(run, take);
		else if (take.do === 'off') this.off(run, take.problem);
		this.changed.fire();
	}

	/** The page of the song closed. */
	gone(session: Session): void {
		if (this.run?.session !== session || this.run.writes) return;
		this.run = undefined;
		this.changed.fire();
	}

	private get chosen(): { input?: string } {
		return this.input === undefined ? {} : { input: this.input };
	}

	private columnOf(song: Song, label: string): number {
		return this.actions.parts(song).lanes.findIndex((lane) => lane.chain === label);
	}

	private async record(song: Song, chain: number, section: number): Promise<void> {
		const scene = this.actions.sections(song)[section];
		const label = this.actions.parts(song).lanes[chain]?.chain;
		if (!scene || label === undefined) return;
		const bars = takeBars(this.bars, scene.cycles);
		const delay = this.delays[this.input ?? SYSTEM_INPUT];
		await this.start(song, { label, section, progress: { phase: 'asking', bars } }, (session) =>
			session.pads({ type: 'take', ask: { do: 'start', section, bars, ...this.chosen, ...(delay === undefined ? {} : { delay }) } }));
	}

	private async start(song: Song, what: Pick<Run, 'label' | 'section' | 'progress'>, go: (session: Session) => void): Promise<void> {
		if (this.run) return;
		const blocked = this.actions.blocked();
		if (blocked) return void notices.warn(await blocked);
		const session = this.actions.engine(song);
		if (!session) return void notices.tell('strdltn: open the song first, then record.');
		const run: Run = { song, session, ...what };
		this.run = run;
		this.changed.fire();
		const page = this.actions.elsewhere?.();
		if (page && !(await this.playsIn(page, run))) return;
		run.sent = true;
		go(session);
	}

	/** The page with the sound is out of sight, so the sign that the microphone is open is a notice too, with a button that closes it. */
	private async playsIn(page: NonNullable<ReturnType<NonNullable<AudioTakesActions['elsewhere']>>>, run: Run): Promise<boolean> {
		void notices.during({ title: 'strdltn: the microphone is on. Cancel closes it', cancellable: true }, async (task) => {
			task.onCancel(() => this.run === run && this.end('cancel'));
			await new Promise<void>((done) => {
				const look = this.onChange(() => {
					if (this.run === run && !run.writes) return;
					look.dispose();
					done();
				});
			});
		});
		const sounds = await page.sounds(run.session, () => this.run === run);
		if (!sounds && this.run === run) this.off(run, 'the song did not start in the engine page, so there is nothing to record to');
		if (!sounds) this.changed.fire();
		return sounds;
	}

	private end(how: 'stop' | 'cancel'): void {
		const { run } = this;
		if (!run) return;
		if (run.sent) return run.session.pads({ type: 'take', ask: { do: how } });
		this.run = undefined;
		this.changed.fire();
	}

	private keepDelay({ seconds, input }: Extract<FromTake, { do: 'delay' }>): void {
		this.delays = { ...this.delays, [input ?? SYSTEM_INPUT]: seconds };
		void stores.user.set(DELAYS_KEY, this.delays);
		void notices.tell(`strdltn: the microphone is ${Math.round(seconds * 1000)} ms late. Takes are moved by that much from now on.`);
	}

	private off(run: Run, problem: string | undefined): void {
		if (problem) void notices.warn(`strdltn: ${problem}.`);
		// A take that came stays in sight until its clip is in the song.
		if (!run.writes) this.run = undefined;
	}

	private async taken(run: Run, { wav, seconds, bars }: Extract<FromTake, { do: 'taken' }>): Promise<void> {
		const { song, session, label = '', section } = run;
		run.writes = true;
		run.progress = { phase: 'saving', bars };
		this.changed.fire();
		const place = (): SamplePlace => {
			const { lanes, parts } = this.actions.parts(song);
			const chain = parts[lanes.findIndex((lane) => lane.chain === label)]?.chain;
			const scene = this.actions.sections(song)[section];
			return { ...(chain === undefined ? {} : { chain }), ...(scene ? { start: scene.start, bars: scene.cycles } : {}) };
		};
		try {
			const name = await this.actions.write(song, { part: partName(label), wav, seconds, bars }, place);
			if (!name) return;
			this.output.line(`take: ${name}, ${bars} bars, ${seconds.toFixed(2)} s`);
			// Decoded before its first note: a sample that is not there yet is left out.
			session.pads({ type: 'loadPads', part: label, sounds: [name] });
		} finally {
			this.run = undefined;
			this.changed.fire();
		}
	}
}

/** `audio` of `$audio`, `_$audio` and `S$audio`. */
const partName = (label: string): string => /\$?([\w]+)$/.exec(label)?.[1] ?? 'audio';

/** In a tab of VS Code a page gets no microphone, whatever the user says. */
export const inVsCode = (): boolean => machine.system !== 'web';
