// A box for each firmware part that has no copy running (src/shared/idleFirmware.ts): the synth's name, the part, and
// why it is not active, where its panel would be. No screen and no knobs: nothing runs behind it. The panel takes the
// place when the copy starts, because the host then no longer lists the part.
import type { IdleFirmware } from '../shared/idleFirmware.ts';
import { el } from '../ui/dom.ts';

const WHY: Record<IdleFirmware['why'], string> = {
	muted: 'not active: the part is muted',
	'soloed out': 'not active: another part is soloed',
	'not active': 'not active: no note played yet',
};

export class IdleBoxes {
	private readonly boxes = new Map<string, { part: IdleFirmware; root: HTMLElement }>();

	/** The parts the host lists now: a box for each, kept when it was there before. */
	set(parts: readonly IdleFirmware[]): void {
		const wanted = new Map(parts.map((p) => [keyOf(p), p]));
		for (const [key, box] of this.boxes) {
			if (wanted.has(key)) continue;
			box.root.remove();
			this.boxes.delete(key);
		}
		for (const [key, part] of wanted) {
			const known = this.boxes.get(key);
			if (known && JSON.stringify(known.part) === JSON.stringify(part)) continue;
			known?.root.remove();
			this.boxes.set(key, { part, root: build(part) });
		}
	}

	/**
	 * Each box goes where the panel of its part would go: in the part's Rack while it is drawn, else in the row when no
	 * Rack is shown, else nowhere.
	 */
	place(slot: (song: string, chain: number) => HTMLElement | undefined, row: HTMLElement | undefined): void {
		for (const { part, root } of this.boxes.values()) {
			const host = slot(part.song, part.chain) ?? row;
			if (!host) root.remove();
			else if (root.parentElement !== host) host.appendChild(root);
		}
	}

	/** The boxes on the page, for the integration test. */
	report(): { id: string; part: string; where: string }[] {
		return [...this.boxes.values()].filter((b) => b.root.isConnected).map(({ part, root }) => ({ id: part.id, part: part.part, where: root.closest('.panel.rack') ? 'rack' : 'row' }));
	}
}

function keyOf(part: IdleFirmware): string {
	return `${part.song}/${part.chain}/${part.id}`;
}

function build(part: IdleFirmware): HTMLElement {
	const root = el('section', 'panel idle');
	root.dataset.firmware = part.id;
	root.title = `${part.id} for ${part.part} in ${part.song}: no copy runs, so it costs no CPU. It starts with the part's first note.`;
	if (part.color) root.style.setProperty('--track-color', part.color);
	const head = root.appendChild(el('header'));
	const swatch = head.appendChild(el('span', 'swatch'));
	swatch.hidden = !part.color;
	head.appendChild(el('span', 'name', part.id.toUpperCase()));
	const body = root.appendChild(el('div', 'idle-body'));
	body.appendChild(el('span', 'idle-part', part.part));
	body.appendChild(el('span', 'idle-why', WHY[part.why]));
	return root;
}
