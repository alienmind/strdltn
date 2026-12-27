// The row of a folded Rack: the part's chain as its code, one piece per call with a dot in the part's color between.
// A click on a piece opens the Rack on the device that holds it.
import type { ChainPiece } from '../shared/rack/summary.ts';
import { el } from '../ui/dom.ts';

export function chainRow(pieces: readonly ChainPiece[], pick: (piece: ChainPiece) => void): HTMLElement {
	const row = el('span', 'rack-chain');
	pieces.forEach((piece, i) => {
		if (i) row.appendChild(el('span', 'chain-dot', '.'));
		// A span, not a button: the row cuts its text with "..." where it ends, and a button would be cut whole.
		const node = row.appendChild(el('span', `chain-piece${piece.bypassed ? ' off' : ''}`, piece.text));
		node.setAttribute('role', 'button');
		node.tabIndex = 0;
		node.title = `${piece.full}\nClick to open the Rack on this device${piece.bypassed ? ' (switched off)' : ''}`;
		node.addEventListener('click', () => pick(piece));
		node.addEventListener('keydown', (event) => {
			if (event.key !== 'Enter' && event.key !== ' ') return;
			event.preventDefault();
			pick(piece);
		});
	});
	return row;
}
