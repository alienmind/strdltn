// A clip dragged from the timeline to the Session, as in Live: over the Clips button of the strip (or with Tab) the
// Session comes up under the hand, and the clip lands in the scene it is dropped on, in its own part. The Session can be
// this panel's or one beside it, so its cells are found on the page by what they say of themselves (`data-scene`).

/** The Clips button of the strip under the pointer. */
export const overClipsButton = (x: number, y: number): boolean => !!document.elementFromPoint(x, y)?.closest('[data-view="session"]');

/** The scene under the pointer, and the cell of part `lane` in it, which is marked; undefined beside the scenes. */
export function sceneUnder(x: number, y: number, lane: number): number | undefined {
	clearScene();
	const under = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-scene]');
	const scene = under?.dataset.scene;
	if (!under || scene === undefined) return undefined;
	under.parentElement?.querySelector(`[data-scene="${scene}"][data-lane="${lane}"]`)?.classList.add('drop');
	return Number(scene);
}

export function clearScene(): void {
	for (const cell of document.querySelectorAll('[data-scene].drop')) cell.classList.remove('drop');
}
