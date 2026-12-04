import assert from 'node:assert/strict';
import test from 'node:test';
import { parseActiveScheme, savesPower } from './windowsPower.ts';

test('a shipped plan is named by its GUID, in any language', () => {
	assert.equal(parseActiveScheme('Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)\r\n'), 'Balanced');
	assert.equal(parseActiveScheme('GUID de esquema de energía: a1841308-3541-4fab-bc81-f71556f20b4a  (Economizador)'), 'Power saver');
});

test('a plan someone made keeps its own name; no GUID is unknown', () => {
	assert.equal(parseActiveScheme('Power Scheme GUID: 11111111-2222-3333-4444-555555555555  (Studio)'), 'Studio');
	assert.equal(parseActiveScheme(''), undefined);
	assert.equal(parseActiveScheme(undefined), undefined);
});

test('the plans and profiles that save power', () => {
	for (const name of ['Power saver', 'power-saver', 'low-power', 'quiet', 'powersave']) assert.equal(savesPower(name), true, name);
	for (const name of ['Balanced', 'balanced', 'performance', 'High performance']) assert.equal(savesPower(name), false, name);
});
