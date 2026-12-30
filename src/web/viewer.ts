// A file that is not a song, to look at: the manual and the reference as pages, a picture, a sound, or plain text.
import { marked } from 'marked';
import type { Shown } from '../host/web/protocol';
import { el } from '../ui/dom';
import { isPicture, isSound } from './fileKinds';
import type { Host } from './host';

/** `../a/b.md` seen from `help/USERMANUAL.md`. */
export function pathFrom(file: string, link: string): string {
	const parts = file.split('/').slice(0, -1);
	for (const part of link.split('/')) {
		if (part === '..') parts.pop();
		else if (part && part !== '.') parts.push(part);
	}
	return parts.join('/');
}

const slug = (text: string) =>
	text
		.trim()
		.toLowerCase()
		.replace(/[^\p{L}\p{N}\s_-]/gu, '')
		.replace(/\s/g, '-');

const HARMLESS = /^(https?:|mailto:)/;

/** The page's own HTML of a Markdown text. What a file brings of its own HTML is taken out, except harmless marks. */
function page(text: string): DocumentFragment {
	const parsed = new DOMParser().parseFromString(marked.parse(text, { async: false }), 'text/html');
	for (const node of parsed.querySelectorAll('script,style,iframe,object,embed,link,meta,form,base,svg,math')) node.remove();
	for (const node of parsed.querySelectorAll('*')) for (const { name } of [...node.attributes]) if (!['href', 'src', 'alt', 'title', 'width', 'align', 'open', 'start'].includes(name)) node.removeAttribute(name);
	for (const link of parsed.querySelectorAll('a[href*=":"]')) if (!HARMLESS.test(link.getAttribute('href') ?? '')) link.removeAttribute('href');
	const fragment = document.createDocumentFragment();
	fragment.append(...parsed.body.childNodes);
	return fragment;
}

function markdown(into: HTMLElement, path: string, text: string, host: Host): void {
	const body = el('article', 'markdown');
	// The lines for the PDF of the manual, at the top.
	body.append(page(text.replace(/^---\n[\s\S]*?\n---\n/, '')));
	for (const heading of body.querySelectorAll('h1,h2,h3,h4')) heading.id = `read-${slug(heading.textContent ?? '')}`;
	for (const picture of body.querySelectorAll('img')) {
		const source = picture.getAttribute('src') ?? '';
		picture.loading = 'lazy';
		// Everything that comes with the page lies beside it. A picture from elsewhere is not loaded.
		if (/^[a-z]+:/i.test(source)) picture.remove();
		else picture.src = `project/${pathFrom(path, source)}`;
	}
	body.addEventListener('click', (event) => {
		const link = (event.target as Element).closest('a')?.getAttribute('href');
		if (!link) return;
		event.preventDefault();
		if (link.startsWith('#')) body.querySelector(`#read-${CSS.escape(decodeURIComponent(link.slice(1)))}`)?.scrollIntoView();
		else if (HARMLESS.test(link)) window.open(link, '_blank', 'noopener');
		else if (!link.includes(':')) host.post({ type: 'file', request: { action: 'open', path: pathFrom(path, link.split('#')[0]!) } });
	});
	into.append(body);
}

export function showFile(into: HTMLElement, path: string, content: Shown, host: Host): void {
	into.tabIndex = -1;
	if ('url' in content) {
		if (isPicture(path)) into.append(Object.assign(el('img', 'picture'), { src: content.url, alt: path }));
		else if (isSound(path)) into.append(Object.assign(el('audio', 'sound'), { src: content.url, controls: true }));
		else into.append(el('p', 'nothing-to-show', 'This file has nothing to look at. A song can use it, and the Files view can download it.'));
		return;
	}
	if (/\.md$/i.test(path)) markdown(into, path, content.text, host);
	else into.append(el('pre', 'plain-text', content.text));
}
