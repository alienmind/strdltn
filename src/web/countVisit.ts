// Counts that the page was opened, without cookies and without a script of somebody else (src/shared/visitCount.ts).
import { visitAddress } from '../shared/visitCount';

export async function countVisit(song: string | undefined): Promise<void> {
	const address = await visitAddress(location.hostname, song);
	if (!address) return;
	const pixel = new Image();
	// The counter needs no more than the address above.
	pixel.referrerPolicy = 'no-referrer';
	pixel.src = address;
}
