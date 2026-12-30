// Turns a view of the extension, built for a page of its own, into a part of one page: its CSS counts inside the view's
// element only, and its script is a function that is handed the `document` and `window` it works on.

/** What a view reads as a global and gets from the page instead (src/web/scope.ts). */
export const GIVEN = ['document', 'window', 'navigator', 'IntersectionObserver', 'acquireVsCodeApi', 'addEventListener', 'removeEventListener', 'dispatchEvent', 'postMessage', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'cancelAnimationFrame'];

/** The position after the block or statement that starts at `from`. */
function endOf(css, from) {
	let depth = 0;
	for (let i = from; i < css.length; i++) {
		const char = css[i];
		if (char === '"' || char === "'") {
			for (i++; i < css.length && css[i] !== char; i++) if (css[i] === '\\') i++;
		} else if (char === '/' && css[i + 1] === '*') i = css.indexOf('*/', i + 2) + 1;
		else if (char === '{') depth++;
		else if (char === '}' && --depth === 0) return i + 1;
		else if (char === ';' && depth === 0) return i + 1;
	}
	return css.length;
}

const PAGE = /(^|[\s,>+~(])(?:html|body|:root)(?=[\s.,:#[>+~)]|$)/g;
/** The page itself in a selector is the view's element. */
const selector = (text) => text.replace(PAGE, '$1&');

/** The size of the window a view asks for is the size of its element: src/web/scope.ts writes these on it. */
const SIZES = [
	[/^@media\s*\(max-height:\s*320px\)/, '&[data-low]'],
	[/^@media\s*\(max-width:\s*420px\)/, '&[data-narrow]'],
];

function rules(css, hoisted) {
	let out = '';
	for (let i = 0; i < css.length; ) {
		if (/\s/.test(css[i])) {
			i++;
			continue;
		}
		if (css.startsWith('/*', i)) {
			i = css.indexOf('*/', i + 2) + 2;
			continue;
		}
		const end = endOf(css, i);
		const rule = css.slice(i, end);
		i = end;
		const open = rule.indexOf('{');
		const size = SIZES.find(([media]) => media.test(rule))?.[1];
		if (size) out += `${size} {${rules(rule.slice(open + 1, -1), hoisted)}}`;
		else if (/^@media[^{]*(width|height)/.test(rule)) throw new Error(`a size of the window in the CSS of a view: ${rule.slice(0, open)}`);
		else if (/^@(keyframes|font-face|import|charset|property|layer [^{]*;)/.test(rule)) hoisted.push(rule);
		else if (/^@(media|supports|container|layer)/.test(rule)) out += `${rule.slice(0, open + 1)}${rules(rule.slice(open + 1, -1), hoisted)}}`;
		else out += selector(rule.slice(0, open)) + rule.slice(open);
	}
	return out;
}

/** `where` keeps the weight of every rule as it was. */
export function scopeCss(name, css) {
	const hoisted = [];
	const inside = rules(css, hoisted);
	return `${hoisted.join('\n')}\n:where(.view-${name}) {${inside}}\n`;
}

export function wrapScript(code) {
	// In a block: a bundle can start with 'use strict', which a function with these arguments may not.
	return `export default function mount({ ${GIVEN.join(', ')} }) {{\n${code}\n}}\n`;
}
