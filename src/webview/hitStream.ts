// The notes of the parts whose Racks are in sight, sent to the Devices view as they go to the audio (src/shared/rack/hits.ts).
// The scheduler hands over the notes of its next slice in one go, so they leave as one message per part.
import { type PartHit, partHit } from '../shared/rack/hits';

/** Notes of one part in one message: a roll faster than the eye needs no more. */
const MOST = 32;

export class HitStream {
	private parts: ReadonlySet<string> = new Set();
	private readonly waiting = new Map<string, PartHit[]>();

	constructor(private readonly post: (part: string, hits: PartHit[]) => void) {}

	/** The parts of the Racks in sight; none when nothing shows them. */
	set(parts: readonly string[]): void {
		this.parts = new Set(parts);
	}

	/** A note of `part` that starts at `cycle` and is heard in `seconds`. */
	add(part: string, value: unknown, cycle: number, seconds: number): void {
		if (!this.parts.has(part)) return;
		const hit = partHit(value, cycle, seconds * 1000);
		if (!hit) return;
		if (!this.waiting.size) queueMicrotask(() => this.flush());
		const hits = this.waiting.get(part) ?? [];
		if (hits.length < MOST) hits.push(hit);
		this.waiting.set(part, hits);
	}

	private flush(): void {
		for (const [part, hits] of this.waiting) this.post(part, hits);
		this.waiting.clear();
	}
}
