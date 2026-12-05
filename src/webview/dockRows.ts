// The rows of the stage's dock: a group per kind of control, a row per control with its label and a slot for it.

export function dockGroup(title: string): HTMLElement {
	const group = document.createElement('section');
	group.className = 'dock-group';
	group.appendChild(document.createElement('h2')).textContent = title;
	return group;
}

export function dockRow(label: { text: string; rule: string }, kind: string): { row: HTMLElement; slot: HTMLElement } {
	const row = document.createElement('div');
	row.className = 'dock-row';
	const name = row.appendChild(document.createElement('div'));
	name.className = 'dock-label';
	name.title = `${label.text}\n(${kind}, named from: ${label.rule})`;
	name.appendChild(document.createElement('span')).textContent = label.text;
	name.appendChild(document.createElement('small')).textContent = kind;
	const slot = row.appendChild(document.createElement('div'));
	slot.className = 'dock-slot';
	return { row, slot };
}
