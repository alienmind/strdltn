// A synth, firmware, drum or sample dragged from the Browser onto the Faders view appends a new `$name:` strip to the
// song: the strips light while something droppable is over them, and the drop is sent to the host.
import { DROP_MIME } from '../shared/drop.ts';
import { post } from './dom.ts';

const droppable = (event: DragEvent) => {
	const types = event.dataTransfer?.types;
	return !!types && (types.includes(DROP_MIME) || types.includes('text/plain'));
};

/** What was dropped: the Browser's item by id and index, else its text (the host then matches its last drag). */
function dropped(event: DragEvent): { id?: string; index?: number; text?: string } | undefined {
	const raw = event.dataTransfer?.getData(DROP_MIME);
	const text = event.dataTransfer?.getData('text/plain');
	if (!raw && !text) return undefined;
	let item: { id?: string; index?: number } = {};
	if (raw) {
		try {
			item = JSON.parse(raw) as { id?: string; index?: number };
		} catch {
			// Not our JSON: the text and the host's last drag stand for it.
		}
	}
	return { id: item.id, index: item.index, text: text || undefined };
}

export function listenForDrops(strips: HTMLElement): void {
	// Enter and leave fire for every child the pointer crosses: a count says when it left the strips.
	let depth = 0;
	strips.addEventListener('dragenter', (event) => {
		if (!droppable(event)) return;
		depth++;
		strips.classList.add('drop-ready');
	});
	strips.addEventListener('dragleave', () => {
		depth = Math.max(0, depth - 1);
		if (depth === 0) strips.classList.remove('drop-ready');
	});
	strips.addEventListener('dragover', (event) => {
		if (!droppable(event)) return;
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
	});
	strips.addEventListener('drop', (event) => {
		depth = 0;
		strips.classList.remove('drop-ready');
		const item = dropped(event);
		if (!item) return;
		event.preventDefault();
		post({ type: 'dropItem', ...item });
	});
	// A drag from the Browser never gets here (see the drop relay in src/extension/browser.ts):
	// the pointer coming in from outside the page is what the host matches to it.
	window.addEventListener('pointerover', (event) => {
		if (event.relatedTarget !== null || event.buttons !== 0) return;
		post({ type: 'pointerEnter', onStrips: !!(event.target as Element | null)?.closest?.('.strips') });
	});
}
