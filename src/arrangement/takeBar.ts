// The row for takes of a microphone, under the Session while the song has an audio part: how long a take is, which input
// it comes from, and, while one is made, where it is, how loud it is and the buttons that end it. The Arrangement shows
// it too while a take goes on.
import type { FromArrangement } from '../shared/arrangement.ts';
import { TAKE_BARS, type TakeAsk, type TakeView, takeWords } from '../shared/audioTake.ts';
import { el } from '../ui/dom.ts';
import { type MenuEntry, showMenuUnder } from '../ui/menu.ts';

/** From here on the input is too loud: the top of the scale is distortion. */
const LOUD = 0.9;
/** The quietest level the meter shows, in dB. */
const FLOOR_DB = -48;

const barsWords = (bars: number): string => `${bars} ${bars === 1 ? 'bar' : 'bars'}`;

/** A level from 0 to 1 as the share of the meter it fills. */
const meterShare = (level: number): number => Math.max(0, 1 - (20 * Math.log10(Math.max(level, 1e-6))) / FLOOR_DB);

export class TakeBar {
	readonly root = el('div', 'take-bar');
	private readonly words = el('span', 'take-words');
	private readonly meter = el('span', 'take-meter');
	private readonly fill = this.meter.appendChild(el('span', 'take-level'));
	private readonly length: HTMLButtonElement;
	private readonly input: HTMLButtonElement;
	private readonly stop: HTMLButtonElement;
	private readonly cancel: HTMLButtonElement;
	private readonly post: (message: FromArrangement) => void;
	private view: TakeView | undefined;

	constructor(post: (message: FromArrangement) => void) {
		this.post = post;
		this.root.hidden = true;
		this.root.setAttribute('role', 'toolbar');
		this.root.setAttribute('aria-label', 'Recording a microphone');
		this.words.setAttribute('role', 'status');
		this.length = this.button('', 'How long a take is. It is never longer than its scene', (button) => showMenuUnder(button.getBoundingClientRect(), this.lengths(), 'end'));
		this.input = this.button('', 'The microphone or sound card', (button) => showMenuUnder(button.getBoundingClientRect(), this.sources(), 'end'));
		this.stop = this.button('Stop', 'End the take at the next bar line and keep it', () => this.ask({ do: 'stop' }));
		this.cancel = this.button('Cancel', 'Close the microphone and keep nothing', () => this.ask({ do: 'cancel' }));
		this.root.append(el('span', 'take-dot'), this.words, this.meter, this.length, this.input, this.stop, this.cancel);
	}

	/** `offered`: the Session shows a song with an audio part. */
	show(view: TakeView | undefined, offered: boolean): void {
		this.view = view;
		const now = view?.now;
		this.root.hidden = !view || (!offered && !now);
		if (!view) return;
		this.root.classList.toggle('on', !!now);
		this.meter.hidden = this.cancel.hidden = !now || now.phase === 'saving';
		this.stop.hidden = now?.phase !== 'recording';
		this.length.hidden = this.input.hidden = !!now;
		this.words.textContent = now ? takeWords(now) : 'Press an empty cell of an audio part to record. Use headphones';
		this.length.textContent = barsWords(view.bars);
		this.input.textContent = view.inputs.find(({ id }) => id === view.input)?.name ?? 'Microphone';
		const level = now?.level ?? 0;
		this.fill.style.width = `${Math.round(meterShare(level) * 100)}%`;
		this.fill.classList.toggle('loud', level >= LOUD);
	}

	private ask(ask: TakeAsk): void {
		this.post({ type: 'take', ask });
	}

	private button(label: string, title: string, run: (button: HTMLButtonElement) => void): HTMLButtonElement {
		const button = el('button', 'hand-button', label);
		button.title = title;
		button.addEventListener('click', () => run(button));
		return button;
	}

	private lengths(): MenuEntry[] {
		return TAKE_BARS.map((bars) => ({ label: barsWords(bars), checked: bars === this.view?.bars, run: () => this.ask({ do: 'bars', bars }) }));
	}

	private sources(): MenuEntry[] {
		const { inputs = [], input, delay } = this.view ?? {};
		return [
			{ label: 'The one the system uses', checked: input === undefined, run: () => this.ask({ do: 'input' }) },
			...inputs.map(({ id, name }) => ({ label: name, checked: id === input, run: () => this.ask({ do: 'input', input: id }) })),
			...(inputs.length ? [] : [{ heading: 'The others show after the first take' }]),
			'separator',
			{ label: delay === undefined ? 'Measure its delay...' : `Measure its delay again (${delay} ms)`, run: () => this.ask({ do: 'measure' }) },
			{ heading: 'Plays a short sound: speakers on, microphone near them' },
		];
	}
}
