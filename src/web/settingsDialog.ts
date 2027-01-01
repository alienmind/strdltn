// The settings of the extension, drawn from package.json: a field for each, with its text and its way back to the default.
import { marked } from 'marked';
import { manifest, type SettingEntry } from 'strdltn:manifest';
import { el } from '../ui/dom';
import type { Actions } from './actions';
import { openDialog } from './dialog';

/** Settings about VS Code itself or about programs of the computer. */
const DESKTOP_ONLY = /remoteSamples|audio\.engine|highPriority|native|linux|codespace|openVsCode|browserEngine|experimental\.(engineHost|fm1Flash)/i;

type Set = (key: string, value: unknown) => void;

function field(key: string, entry: SettingEntry, value: unknown, set: Set): HTMLElement {
	if (entry.enum) {
		const list = el('select', 'field');
		entry.enum.forEach((one, i) => list.append(Object.assign(el('option', undefined, String(one)), { value: String(i), title: entry.enumDescriptions?.[i] ?? '', selected: one === value })));
		list.addEventListener('change', () => set(key, entry.enum?.[Number(list.value)]));
		return list;
	}
	if (entry.type === 'boolean') {
		const box = Object.assign(el('input'), { type: 'checkbox', checked: value === true });
		box.addEventListener('change', () => set(key, box.checked));
		return box;
	}
	const isNumber = entry.type === 'number' || entry.type === 'integer';
	const isText = entry.type === 'string';
	const input = Object.assign(el('input', 'field'), { type: isNumber ? 'number' : 'text', value: isNumber || isText ? String(value ?? '') : JSON.stringify(value) });
	if (entry.minimum !== undefined) input.min = String(entry.minimum);
	if (entry.maximum !== undefined) input.max = String(entry.maximum);
	input.addEventListener('change', () => {
		if (!input.checkValidity()) return input.reportValidity();
		if (isText) return set(key, input.value);
		try {
			set(key, isNumber ? Number(input.value) : JSON.parse(input.value));
			input.setCustomValidity('');
		} catch {
			input.setCustomValidity('This is not JSON');
			input.reportValidity();
		}
		return undefined;
	});
	return input;
}

/** The manifest's text with its marks. A link to another setting (`#strdltn.x#`) is its name here. */
function described(text: string): HTMLElement {
	const node = el('div', 'setting-text');
	node.innerHTML = marked.parseInline(text.replace(/`#([\w.]+)#`/g, '`$1`').replace(/\]\((?!https:)[^)]*\)/g, ']()'), { async: false });
	for (const link of node.querySelectorAll('a')) {
		if (link.getAttribute('href')) Object.assign(link, { target: '_blank', rel: 'noopener' });
		else link.replaceWith(link.textContent ?? '');
	}
	return node;
}

const nameOf = (key: string) =>
	key
		.replace(/^strdltn\./, '')
		.replace(/([a-z])([A-Z])/g, '$1 $2')
		.replace(/\./g, ': ')
		.replace(/^./, (first) => first.toUpperCase());

export function openSettings(actions: Actions, set: Set): void {
	const dialog = openDialog('Settings', 'settings', undefined, true);
	const search = Object.assign(el('input', 'field'), { type: 'search', placeholder: 'Search settings' });
	const list = el('div', 'setting-list');
	dialog.body.append(search, list);
	const draw = () => {
		const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
		list.replaceChildren();
		// What sets the sound's buffers is for a slow computer: it comes last.
		const groups = [...manifest.settings].sort((a, b) => Number(a.title === 'Performance') - Number(b.title === 'Performance'));
		for (const { title, settings } of groups) {
			const shown = settings.filter(([key, entry]) => !DESKTOP_ONLY.test(key) && words.every((word) => `${key} ${nameOf(key)} ${entry.description}`.toLowerCase().includes(word)));
			if (shown.length) list.append(el('h3', undefined, title.replace(/^strdltn:? ?/, '') || 'General'), ...shown.map(([key, entry]) => setting(key, entry)));
		}
	};
	const setting = (key: string, entry: SettingEntry) => {
		const node = el('div', 'setting');
		const value = actions.setting(key);
		const head = el('label', 'setting-head');
		head.append(field(key, entry, value, set), el('span', undefined, nameOf(key)));
		node.append(head, described(entry.description));
		if (JSON.stringify(value) !== JSON.stringify(entry.default)) {
			const back = node.appendChild(el('button', 'plain', 'Back to the default'));
			back.addEventListener('click', () => set(key, undefined));
		}
		return node;
	};
	search.addEventListener('input', draw);
	actions.watch(() => dialog.node.isConnected && !list.contains(document.activeElement?.closest('input[type=text],input[type=number]') ?? null) && keepScroll(dialog.body, draw));
	draw();
	search.focus();
}

function keepScroll(scroller: HTMLElement, draw: () => void): void {
	const { scrollTop } = scroller;
	draw();
	scroller.scrollTop = scrollTop;
}
