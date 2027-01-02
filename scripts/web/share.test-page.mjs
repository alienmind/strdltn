// "Make a shared device" on a phone, by taps alone: the form, the function and the call, its devices inside, and back.
// The page shows the Devices of one part. Leaves the song as it was.
export async function testShareDevices({ js, click, shot }, { shows, check }) {
	const text = () => js('__strdltnTest.text()');
	const before = await text();
	await click('.view-devices .rack-share');
	check('the form of a shared device opens, inside the page', (await shows('the form', `document.querySelectorAll('.popover.share .share-call').length > 0`)) && (await js(`(() => { const { left, right, top, bottom } = document.querySelector('.popover.share').getBoundingClientRect(); return left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight; })()`)));
	const call = `[...document.querySelectorAll('.share-call:not(.stays)')].at(-1)`;
	const picked = await js(`${call}?.textContent`);
	await click(`(${call})`);
	check('a tap picks a device', await shows('the pick', `${call}?.getAttribute('aria-pressed') === 'true' && !document.querySelector('.share-make').disabled`), picked);
	await shot('web-phone-share-form');
	await click('.share-make');
	check('the song has the function, and the part calls it', await shows('the function', `/register\\('device1', \\(.*\\) => pat\\./.test(__strdltnTest.text()) && /\\.device1\\(/.test(__strdltnTest.text())`), await text());
	check('the form is gone', await shows('no form', `!document.querySelector('.popover.share')`));
	check('its card says it is shared', await shows('the sign', `!!document.querySelector('.view-devices .card-own')`));
	await js(`document.querySelector('.view-devices .card-own')?.scrollIntoView({ block: 'center', inline: 'center' })`);
	await click('.view-devices .card-own');
	await click(`([...document.querySelectorAll('.menu-item')].find((one) => one.textContent.startsWith('Open the devices')))`);
	check('its devices open beside, and say what they change', await shows('the inside', `/^an edit here changes \\w+/.test(document.querySelector('.view-devices .panel.rack.of-function .where')?.textContent ?? '')`));
	check('those words are in sight', await js(`(() => { const box = document.querySelector('.view-devices .panel.rack.of-function .where')?.getBoundingClientRect(); return !!box && box.width > 40 && box.height > 8 && box.right <= innerWidth; })()`));
	await shot('web-phone-share-inside');
	await click('.view-devices .panel.rack.of-function .body-close');
	await shows('closed', `!document.querySelector('.view-devices .panel.rack.of-function')`);
	await click('.strip-row .undo');
	check('one undo takes it back', await shows('the song', `__strdltnTest.text() === ${JSON.stringify(before)}`), await text());
}
