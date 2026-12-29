/** The element of the page with this id, checked to be what the caller takes it for. */
export function byId<T extends HTMLElement>(id: string, type: abstract new () => T): T {
	const element = document.getElementById(id);
	if (!(element instanceof type)) throw new Error(`no ${type.name} #${id} in the page`);
	return element;
}
