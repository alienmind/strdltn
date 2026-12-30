import assert from 'node:assert/strict';
import test from 'node:test';
import { BrowserHistory, type BrowserSnapshot, describeSnapshot } from './history.ts';

function snap(over: Partial<BrowserSnapshot> = {}): BrowserSnapshot {
	return {
		filter: { category: 'all', query: '', chips: [], ...over.filter },
		tree: over.tree ?? [],
	};
}

test('back and forward walk places, searches and unfolded subtrees', () => {
	const history = new BrowserHistory();
	const start = snap();
	const sounds = snap({
		filter: { category: 'sounds', query: '', chips: [] },
		tree: ['sounds'],
	});
	const search = snap({
		filter: { category: 'sounds', query: '909', chips: [] },
		tree: ['sounds'],
	});
	history.seed(start);
	assert.equal(history.canBack(), false);
	assert.equal(history.canForward(), false);

	assert.equal(history.push(sounds), true);
	assert.equal(history.push(search), true);
	assert.equal(history.canBack(), true);
	assert.equal(history.canForward(), false);

	assert.deepEqual(history.back(), sounds);
	assert.equal(history.canBack(), true);
	assert.equal(history.canForward(), true);

	assert.deepEqual(history.back(), start);
	assert.equal(history.canBack(), false);
	assert.equal(history.back(), undefined);

	assert.deepEqual(history.forward(), sounds);
	assert.deepEqual(history.forward(), search);
	assert.equal(history.canForward(), false);
	assert.equal(history.forward(), undefined);
});

test('a new navigation after back drops the forward branch and skips duplicates', () => {
	const history = new BrowserHistory();
	const a = snap();
	const b = snap({ filter: { category: 'drums', query: '', chips: [] }, tree: ['drums'] });
	const c = snap({ filter: { category: 'functions', query: '', chips: [] } });
	history.seed(a);
	assert.equal(history.push(a), false);
	history.push(b);
	assert.deepEqual(history.back(), a);
	assert.equal(history.canForward(), true);

	history.push(c);
	assert.equal(history.canForward(), false);
	assert.deepEqual(history.back(), a);
	assert.deepEqual(history.forward(), c);
});

test('replace coalesces typing one search into a single history stop', () => {
	const history = new BrowserHistory();
	const start = snap();
	history.seed(start);
	history.push(snap({ filter: { category: 'all', query: '9', chips: [] } }));
	history.push(snap({ filter: { category: 'all', query: '90', chips: [] } }), { replace: true });
	history.push(snap({ filter: { category: 'all', query: '909', chips: [] } }), { replace: true });

	assert.equal(history.toState().entries.length, 2);
	assert.deepEqual(history.back(), start);
	assert.equal(history.forward()?.filter.query, '909');
});

test('the limit holds across serialization, and an entry of an older version is read', () => {
	const history = new BrowserHistory(undefined, 3);
	const [s1, s2, s3, s4] = [snap({ tree: ['fm1', 'plugins'] }), snap({ tree: ['plugins'] }), snap(), snap({ filter: { category: 'drums', query: '', chips: [], whole: true } })];
	history.seed(s1);
	for (const next of [s2, s3, s4]) history.push(next);

	const restored = new BrowserHistory(history.toState(), 3);
	assert.equal(restored.toState().entries.length, 3);
	assert.deepEqual(restored.back(), s3);
	assert.deepEqual(restored.back(), s2);
	assert.equal(restored.canBack(), false);
	const old = { ...s1, panes: { library: true }, sections: {} };
	assert.deepEqual(new BrowserHistory({ entries: [old], index: 0 }).toState().entries, [s1]);
});

test('describeSnapshot formats labels for Back and Forward tooltips', () => {
	assert.equal(describeSnapshot(snap()), 'All');
	assert.equal(describeSnapshot(snap({ filter: { category: 'fm1', group: 'Available', query: '', chips: [] } })), 'FM-1 Synths > Available');
	assert.equal(describeSnapshot(snap({ filter: { category: 'drums', query: '909', chips: [] } })), '"909" in Drums');
	assert.equal(describeSnapshot(snap({ filter: { category: 'all', query: '', chips: [], color: 1 } })), 'Favorites');
});
