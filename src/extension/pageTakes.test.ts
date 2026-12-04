// Cases for PageTakes: which command the engine page gets for Record and Render, and whose song a take lands on.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EngineCommandBody } from '../shared/engineControl.ts';
import { PageTakes } from './pageTakes.ts';
import type { Session } from './session.ts';

/** A session as PageTakes sees it: its document, whether it plays, what it was told. */
function fakeSession(name: string, started = false) {
	const received: unknown[] = [];
	let stops = 0;
	const session = { document: { name }, state: { started }, receive: async (message: unknown) => void received.push(message), stop: () => void stops++ };
	return { session: session as unknown as Session, received, stops: () => stops, play: (on: boolean) => (session.state.started = on) };
}

function takes(owner: () => Session | undefined) {
	const sent: EngineCommandBody[] = [];
	const lines: string[] = [];
	const page = new PageTakes({ send: (command) => void sent.push(command), owner, output: { appendLine: (line: string) => void lines.push(line) } as never });
	return { page, sent, lines };
}

test('Render becomes the page command of the next play of its song, and its file lands on that song', () => {
	const a = fakeSession('a');
	const { page } = takes(() => undefined);
	assert.equal(page.forward(a.session, { type: 'render', cycles: 8 }), true);
	const command = page.play(a.session, 's("bd")');
	assert.equal(command.type, 'render');
	if (command.type !== 'render') return;
	assert.equal(command.cycles, 8);
	assert.equal(page.play(a.session, 's("bd")').type, 'play');
	a.play(true);
	page.ended(command.take, { ok: true, kind: 'render', wav: new Uint8Array(48), peak: 0.5, seconds: 4 });
	assert.equal(a.stops(), 1);
	assert.deepEqual((a.received[0] as { type: string }).type, 'audio');
});

test('Record waits for the play of its song; off ends the open take; a take ending after a switch lands on its own song', () => {
	const a = fakeSession('a');
	const b = fakeSession('b');
	let owner: Session | undefined;
	const { page, sent } = takes(() => owner);
	page.forward(a.session, { type: 'record', on: true });
	assert.equal(sent.length, 0);
	owner = a.session;
	page.played(a.session);
	const on = sent[0];
	assert.equal(on?.type, 'record');
	if (on?.type !== 'record') return;
	owner = b.session;
	page.ended(on.take, { ok: true, kind: 'record', wav: new Uint8Array(48), peak: 0.1, seconds: 2 });
	assert.equal(a.received.length, 1);
	assert.equal(b.received.length, 0);
	page.forward(a.session, { type: 'record', on: false });
	assert.equal(sent.length, 1);
});

test('a failed evaluation ends the take that waited for it; the page closing ends the takes on their way', () => {
	const a = fakeSession('a', true);
	let owner: Session | undefined;
	const { page, sent } = takes(() => owner);
	page.forward(a.session, { type: 'render', cycles: 4 });
	page.evaluationFailed(a.session);
	assert.equal((a.received[0] as { type: string; kind: string }).kind, 'render');
	owner = a.session;
	page.forward(a.session, { type: 'record', on: true });
	assert.equal(sent[0]?.type, 'record');
	page.lost();
	assert.equal((a.received[1] as { type: string; message: string }).message, 'the engine page closed');
});
