// The form of "Make a shared device": the calls of the part to pick from by taps, a name, and the numbers each part sets
// for itself. The host writes the function and the call, or says why not and the form stays.
import type { ShareForm, ShareRequest } from '../shared/rack/extract.ts';
import { rangeOfCard, type ShareRange, tapRange } from '../shared/rack/shareRange.ts';
import { el } from '../ui/dom.ts';
import { closePopover, isOpen, openPopover, placeUnder } from '../ui/popover.ts';
import '../ui/popover.css';

const HINT = 'Tap the devices that go together: neighbours in the code';
/** What the hand chose for a number, kept while the picked calls change. */
interface Choice {
	on: boolean;
	name: string;
}

class ShareWindow {
	readonly root = el('div', 'popover share');
	private range?: ShareRange;
	private readonly chips: HTMLElement[];
	private readonly name = el('input');
	private readonly args = el('div', 'share-args');
	private readonly argsTitle = el('div', 'pop-title', 'Each part sets its own');
	private readonly says = el('div', 'share-says', HINT);
	private readonly make = el('button', 'tool accent share-make', 'Make');
	private readonly choices = new Map<string, Choice>();

	constructor(
		private readonly form: ShareForm,
		card: string | undefined,
		private readonly send: (request: ShareRequest) => void,
	) {
		this.says.setAttribute('role', 'status');
		this.chips = form.calls.map((call, i) => {
			const chip = el('button', `share-call${call.refused ? ' stays' : ''}`, call.text);
			chip.title = call.refused ?? call.text;
			chip.addEventListener('click', () => this.pick(tapRange(this.range, i)));
			return chip;
		});
		const calls = el('div', 'share-calls');
		calls.append(...this.chips);
		this.name.type = 'text';
		this.name.value = form.name;
		this.name.spellcheck = false;
		const label = el('label', 'share-name', 'Name');
		label.appendChild(this.name);
		const actions = el('div', 'pop-actions');
		actions.append(el('span', 'spacer'), this.make);
		this.make.addEventListener('click', () => this.ask());
		this.root.addEventListener('keydown', (event) => event.key === 'Enter' && event.target instanceof HTMLInputElement && this.ask());
		this.root.append(el('div', 'pop-title', 'Make a shared device'), calls, label, this.argsTitle, this.args, this.says, actions);
		this.pick(rangeOfCard(form.calls, card));
	}

	say(text: string): void {
		this.says.textContent = text;
	}

	/** Takes the range, unless a call in it stays in the part: then that is said, and the range is as it was. */
	private pick(range: ShareRange | undefined): void {
		const stays = range && this.form.calls.slice(range.first, range.last + 1).find((call) => call.refused)?.refused;
		this.say(stays ?? (range ? '' : HINT));
		if (!stays) this.range = range;
		const now = this.range;
		for (const [i, chip] of this.chips.entries()) chip.setAttribute('aria-pressed', String(!!now && i >= now.first && i <= now.last));
		this.make.disabled = !now;
		this.drawArgs();
	}

	/** The numbers of the picked calls. One that is not ticked is the same in every part. */
	private drawArgs(): void {
		const { range } = this;
		const rows = this.form.calls.flatMap((call, i) => (range && i >= range.first && i <= range.last ? call.numbers.map((number, n) => this.row(i, n, number)) : []));
		this.args.replaceChildren(...rows);
		this.argsTitle.hidden = !rows.length;
	}

	private choice(call: number, number: number): Choice {
		const key = `${call}/${number}`;
		const of = this.form.calls[call]?.numbers[number];
		const known = this.choices.get(key) ?? { on: !!of?.slider, name: of?.name ?? '' };
		this.choices.set(key, known);
		return known;
	}

	private row(call: number, at: number, { label, text, slider }: ShareForm['calls'][number]['numbers'][number]): HTMLElement {
		const choice = this.choice(call, at);
		const row = el('div', 'share-arg');
		const tick = el('input');
		tick.type = 'checkbox';
		tick.checked = choice.on;
		tick.disabled = !!slider;
		const words = row.appendChild(el('label'));
		words.append(tick, el('span', '', `${label}: ${slider ? 'a slider' : text}`));
		words.title = slider ? 'A slider stays in the part, where a hand can move it' : 'Ticked, each part has a knob for it. Else it is the same in every part';
		const name = row.appendChild(el('input'));
		name.type = 'text';
		name.value = choice.name;
		name.spellcheck = false;
		name.disabled = !choice.on;
		name.setAttribute('aria-label', `Name of ${label}`);
		name.addEventListener('input', () => (choice.name = name.value.trim()));
		tick.addEventListener('change', () => {
			choice.on = tick.checked;
			name.disabled = !tick.checked;
		});
		return row;
	}

	private ask(): void {
		const { range } = this;
		if (!range) return this.say(HINT);
		const calls = this.form.calls.slice(range.first, range.last + 1);
		const args = calls.flatMap((call, i) =>
			call.numbers.flatMap((_, number) => {
				const { on, name } = this.choice(range.first + i, number);
				return on ? [{ call: range.first + i, number, name }] : [];
			}),
		);
		this.send({ ...range, texts: calls.map((call) => call.text), name: this.name.value.trim(), args });
	}
}

/** Opens the form under `anchor`. What comes back takes the host's answer: why it was not made, or undefined when it was. */
export function openShareForm(anchor: HTMLElement, form: ShareForm, card: string | undefined, send: (request: ShareRequest) => void): (refused: string | undefined) => void {
	const shown = new ShareWindow(form, card, send);
	openPopover(shown.root);
	placeUnder(shown.root, anchor.getBoundingClientRect(), 'end');
	return (refused) => {
		if (!isOpen(shown.root)) return;
		if (refused) shown.say(refused);
		else closePopover();
	};
}
