import assert from 'node:assert/strict';
import test from 'node:test';
import { patchModules } from './patch.ts';

const names = (source: string) => patchModules(source).map((m) => m.name);

test('a patch is the chain of its modules', () => {
	assert.deepEqual(names('saw(saw(sFreq / "2!3 16").mul(8)).mul(0.3) // as source\n  .lpf(sGate.adsr(0, .2)).add(x => x.delay(")")).out()'), ['saw', 'mul', 'lpf', 'add', 'out']);
	assert.equal(patchModules('saw(sFreq).lpf(sGate.adsr(0, .2)).out()')[1]?.full, 'lpf(sGate.adsr(0, .2))');
});

test('of a function, the last statement', () => {
	assert.deepEqual(names('() => {\n  const f = n(sFreq);\n  const mod = sine(f).mul(2)\n  saw(f.mul(mod))\n  .mul(.5)\n  .out()\n}'), ['saw', 'mul', 'out']);
	assert.deepEqual(names('patch'), []);
});
