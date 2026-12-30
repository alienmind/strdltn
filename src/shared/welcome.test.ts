import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { findDemo, shouldAutoShowWelcome, WELCOME_CARDS } from './welcome.ts';

describe('Welcome Screen helpers', () => {
	it('auto-shows on every start until dismissed, never in test hosts', () => {
		assert.equal(shouldAutoShowWelcome(false, false), true);
		assert.equal(shouldAutoShowWelcome(true, false), false);
		assert.equal(shouldAutoShowWelcome(false, true), false);
		assert.equal(shouldAutoShowWelcome(true, true), false);
	});

	it('finds the demo song by its name, or by the one of an older template, and no other version of it', () => {
		assert.equal(findDemo(['demo.strudel', 'a/demo-on-my-way-to-hell.strudel']), 'a/demo-on-my-way-to-hell.strudel');
		assert.equal(findDemo(['x.strudel', 'music/Demo.strudel']), 'music/Demo.strudel');
		assert.equal(findDemo(['demo-on-my-way-to-hell-live.strudel', 'my-demo.strudel']), undefined);
	});

	it('defines all six onboarding feature cards in order', () => {
		assert.deepEqual(
			WELCOME_CARDS.map((card) => card.id),
			['play', 'find', 'mix', 'devices', 'midi', 'render'],
		);
		for (const card of WELCOME_CARDS) {
			assert.ok(card.imageFile.endsWith('.png'));
			assert.ok(card.title.length > 0);
			assert.ok(card.description.length > 0);
		}
	});
});
