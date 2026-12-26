// Writes doc/DEVICES.md: every function of Strudel's reference and the device of the Rack that shows it, from the same
// table the unit test walks (src/shared/rack/coverage.ts). Run it after a Strudel update: pnpm devices
import { writeFileSync } from 'node:fs';
import { reference } from '@strudel/reference';
import { standingOf } from '../src/shared/rack/coverage.ts';
import { FAMILIES } from '../src/shared/rack/faces.ts';

const functions = new Map();
for (const { name, synonyms, kind, meta } of reference.docs) {
	if (!name || name.startsWith('_') || kind === 'package' || functions.has(name)) continue;
	functions.set(name, { name, synonyms: synonyms ?? [], standing: standingOf({ name, synonyms, file: meta?.filename }) });
}

/** The functions of one standing, grouped by `key`, each group sorted by name. */
function grouped(as, key) {
	const groups = new Map();
	for (const f of functions.values()) if (f.standing?.as === as) groups.set(key(f), [...(groups.get(key(f)) ?? []), f]);
	return [...groups].sort(([a], [b]) => a.localeCompare(b));
}

const code = ({ name, synonyms }) => `\`${name}\`${synonyms.length ? ` (${synonyms.join(', ')})` : ''}`;
const list = (found) => found.sort((a, b) => a.name.localeCompare(b.name)).map(code).join(', ');
const count = (as) => [...functions.values()].filter((f) => f.standing?.as === as).length;
const names = (as) => grouped(as, () => '').flatMap(([, found]) => found);
const hint = (title) => FAMILIES.find((f) => f.title === title)?.hint ?? '';

const text = `# Strudel functions in the Rack

Written by \`pnpm devices\` from \`src/shared/rack/coverage.ts\`; do not edit. It lists the ${functions.size} functions of
\`@strudel/reference\` and where the Devices view shows each. Synonyms are in brackets.

| Shown as | Functions |
|---|---|
| A device with knobs and a picture | ${count('device')} |
| A picture of what the function did to the notes | ${count('picture')} |
| The source of the part | ${count('source')} |
| A signal on the knob it moves | ${count('signal')} |
| A card that says "SuperDirt only" | ${count('silent')} |
| Not shown: no transformation of a part | ${count('none')} |

## Devices

| Device | Functions |
|---|---|
${grouped('device', (f) => f.standing.device).map(([device, found]) => `| ${device} | ${list(found)} |`).join('\n')}

## Pictures of the notes

The engine plays the part up to the call and with the call, and the card draws the difference.

| Family | What the picture shows | Functions |
|---|---|---|
${grouped('picture', (f) => f.standing.device).map(([family, found]) => `| ${family} | ${hint(family)} | ${list(found)} |`).join('\n')}

## Source

What a part plays: a card before the effects, or the song's own text.

${list(names('source'))}

## Signals

A signal in a knob's argument draws its range on the knob, with a dot that moves with it.

${list(names('signal'))}

## SuperDirt only

Strudel in the browser does not read these. The card keeps the knob and says so.

${list(names('silent'))}

## Not shown

| Why | Functions |
|---|---|
${grouped('none', (f) => f.standing.why).map(([why, found]) => `| ${why} | ${list(found)} |`).join('\n')}
`;
writeFileSync(new URL('../doc/DEVICES.md', import.meta.url), text);
console.log(`doc/DEVICES.md: ${functions.size} functions, ${functions.size - count('none')} shown`);
