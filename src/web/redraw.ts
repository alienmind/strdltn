/**
 * Puts `nodes` into `parent`, and leaves the ones that look the same as they are. A click is lost when its button goes away
 * between the press and the release, and these rows are drawn again whenever the host says something. So what a row does
 * may depend only on what can be read in it (its path, its id, its command).
 */
export function redraw(parent: Element, nodes: Element[]): void {
	const old = [...parent.children];
	const kept = nodes.map((node) => {
		const at = old.findIndex((one) => one.isEqualNode(node));
		return at < 0 ? node : old.splice(at, 1)[0]!;
	});
	for (const node of old) node.remove();
	kept.forEach((node, at) => {
		if (parent.children[at] !== node) parent.insertBefore(node, parent.children[at] ?? null);
	});
}
