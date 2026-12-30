import { mkdirSync, writeFileSync } from 'node:fs';

/**
 * functions.json in `out`: the functions of `@strudel/reference`, for the Functions category of
 * the Browser. Only what a row and its details pane show, with the HTML of the reference
 * turned into text. The full reference is 540 KB; this keeps the extension host light.
 */
export async function writeFunctions(out) {
	const { reference } = await import('@strudel/reference');
	const text = (html = '') =>
		html
			.replace(/<\/p>\s*<p>/g, '\n\n')
			.replace(/<br\s*\/?>/g, '\n')
			.replace(/<[^>]+>/g, '')
			.replace(/&lt;/g, '<')
			.replace(/&gt;/g, '>')
			.replace(/&quot;/g, '"')
			.replace(/&#39;/g, "'")
			.replace(/&amp;/g, '&')
			.trim();
	const seen = new Set();
	const functions = [];
	for (const doc of reference.docs) {
		// Inner names (`_fast`) and doubles (a function documented in two files) are left out.
		if (!doc.name || doc.name.startsWith('_') || seen.has(doc.name) || doc.kind === 'package') continue;
		seen.add(doc.name);
		functions.push({
			name: doc.name,
			synonyms: doc.synonyms?.length ? doc.synonyms : undefined,
			description: text(doc.description),
			params: doc.params?.map((p) => ({ name: p.name ?? '', type: (p.type?.names ?? []).join(' | '), description: text(p.description) })),
			example: doc.examples?.[0],
			file: doc.meta?.filename,
		});
	}
	mkdirSync(out, { recursive: true });
	writeFileSync(`${out}/functions.json`, JSON.stringify(functions));
}
