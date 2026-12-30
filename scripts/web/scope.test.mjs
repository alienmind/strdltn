import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scopeCss } from './scope.mjs';

test('the page of a view becomes its element', () => {
	assert.equal(scopeCss('x', 'html,body{margin:0}'), '\n:where(.view-x) {&,&{margin:0}}\n');
	assert.equal(scopeCss('x', 'body.off #a>canvas{color:red}'), '\n:where(.view-x) {&.off #a>canvas{color:red}}\n');
	assert.equal(scopeCss('x', ':root{--a:1}'), '\n:where(.view-x) {&{--a:1}}\n');
	assert.equal(scopeCss('x', '.body,.my-html{color:red}'), '\n:where(.view-x) {.body,.my-html{color:red}}\n');
});

test('what cannot stand inside a rule stands before it', () => {
	assert.equal(scopeCss('x', '@keyframes k{0%{top:0}}a{b:c}'), '@keyframes k{0%{top:0}}\n:where(.view-x) {a{b:c}}\n');
	assert.equal(scopeCss('x', '@media (x){body{b:c}}'), '\n:where(.view-x) {@media (x){&{b:c}}}\n');
});

test('a small window is a small view', () => {
	assert.equal(scopeCss('x', '@media (max-height:320px){a{b:c}}'), '\n:where(.view-x) {&[data-low] {a{b:c}}}\n');
	assert.throws(() => scopeCss('x', '@media (min-width:9px){a{b:c}}'));
});

test('a brace in a text does not end a rule', () => {
	assert.equal(scopeCss('x', 'a::before{content:"}"}b{c:d}'), '\n:where(.view-x) {a::before{content:"}"}b{c:d}}\n');
});
