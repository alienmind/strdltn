// The pictures of the Rack's pattern functions, between the song's engine and the Rack's page: for each Rack shown, the
// part's chain taken apart (`lensPlan`) goes to the engine page, and the notes around each call come back to the
// cards. The engine answers only for a text it has evaluated, so a song not played yet has cards without notes.
import type { Session } from './session';
import { Answers } from '../shared/answers';
import type { LensCards, ToDevices } from '../shared/devices';
import type { FromWebview } from '../shared/protocol';
import { type LensPlan, lensPlan } from '../shared/rack/lensCode';
import type { Rack } from '../shared/rack/types';

type Answer = Extract<FromWebview, { type: 'lensHaps' }>;

export interface LensHost {
	/** The page that evaluated the song shown, when its editor is open. */
	session(): Session | undefined;
	post(message: ToDevices): void;
}

/** Reads the notes around each card's call out of an answer. */
function cardsOf(plan: LensPlan, answer: Answer): LensCards {
	return Object.fromEntries(
		plan.steps.map(({ index, card }) => {
			const error = answer.errors?.[index];
			return [card, { before: index ? (answer.haps?.[index - 1] ?? []) : [], after: answer.haps?.[index] ?? [], cycles: answer.cycles ?? 1, base: answer.base ?? 0, ...(answer.controls?.[index] ? { control: answer.controls[index] } : {}), ...(error ? { error } : {}) }];
		}),
	);
}

/** The cycles one question covers: the pictures are asked again when the song leaves them. */
export const LENS_CYCLES = 8;

export class RackLens {
	private readonly answers = new Answers<Answer>();
	/** The program each part's pictures came from, and those pictures. */
	private readonly known = new Map<number, { code: string; from: number; cards: LensCards }>();
	private round = 0;

	constructor(private readonly host: LensHost) {}

	answer(message: Answer): void {
		this.answers.answer(message.id, message);
	}

	/**
	 * The Racks shown, as read from `source`: what changed is asked again, and every Rack gets its pictures, from cycle
	 * `from` of the song on.
	 */
	async show(source: string, racks: readonly Rack[], from = 0): Promise<void> {
		const round = ++this.round;
		for (const chain of this.known.keys()) if (!racks.some((r) => r.chain === chain)) this.known.delete(chain);
		for (const rack of racks) {
			const plan = lensPlan(source, rack);
			if (!plan) {
				this.known.delete(rack.chain);
				continue;
			}
			const known = this.known.get(rack.chain);
			if (known?.code === plan.code && known.from === from) {
				this.host.post({ type: 'lens', chain: rack.chain, cards: known.cards });
				continue;
			}
			const answer = await this.answers.ask((id) => !!this.host.session()?.lensQuery({ id, source, code: plan.code, steps: plan.steps.map((s) => s.index), from }), 4000);
			// The Racks were read again meanwhile: that round asks for itself.
			if (round !== this.round) return;
			if (!answer || answer.waiting) {
				// The pictures of the text before stay, dimmed, until the song is evaluated.
				this.host.post({ type: 'lens', chain: rack.chain, cards: known?.cards ?? {}, waiting: true });
				continue;
			}
			const cards = answer.error ? Object.fromEntries(plan.steps.map(({ card }) => [card, { before: [], after: [], cycles: 1, error: answer.error ?? '' }])) : cardsOf(plan, answer);
			this.known.set(rack.chain, { code: plan.code, from, cards });
			this.host.post({ type: 'lens', chain: rack.chain, cards });
		}
	}
}
