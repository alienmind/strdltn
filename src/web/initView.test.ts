import assert from 'node:assert/strict';
import test from 'node:test';
import { initView } from './initView.ts';

const at = (search: string, hostname = 'livecode.strdltn.com') => initView({ hostname, search });

test('the page starts as a Push at its own address, or when the address asks for it', () => {
	assert.equal(at('', 'push.strdltn.com'), 'push');
	assert.equal(at('?initView=push'), 'push');
	assert.equal(at('?push'), 'push');
	assert.equal(at('?x=push'), undefined);
});

test('any view can be the first, by its name on the page too', () => {
	assert.deepEqual(['clip', 'clips', 'session', 'Code', 'faders', 'arrange'].map((name) => at(`?initView=${name}`)), ['session', 'session', 'session', 'code', 'mixer', 'arrangement']);
	assert.equal(at('?initView=code', 'push.strdltn.com'), 'code');
	assert.equal(at('?initView=nothing'), undefined);
});
