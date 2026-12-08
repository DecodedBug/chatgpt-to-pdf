// The expression reader must work out what ChatGPT writes, and must never run code.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'extension', 'expr.js'), 'utf8'), sandbox);
const evaluate = (source, scope = {}) => sandbox.window.evaluateExpression(source, scope);

test('arithmetic, comparisons and conditions', () => {
  assert.equal(evaluate('1 + 2 * 3'), 7);
  assert.equal(evaluate('i === 1 || i === 3 ? "off" : "on"', { i: 3 }), 'off');
});

test('arrays, objects and arrow functions', () => {
  const scope = { questions: [{ a: 1 }, { a: 2 }], answers: { 0: 1, 1: 0 } };
  assert.equal(evaluate('questions.filter((q, i) => answers[i] === q.a).length', scope), 1);
  assert.equal(evaluate('Array.from({length: 3}, (_, i) => i).join("-")'), '0-1-2');
});

test('helpers that ChatGPT uses in quizzes and formulas', () => {
  assert.equal(evaluate('String.fromCharCode(65 + j)', { j: 2 }), 'C');
  assert.equal(evaluate('String.raw`\\frac{1}{2}`'), '\\frac{1}{2}');
});

test('refuses to reach anything outside the data it was given', () => {
  for (const source of [
    'constructor.constructor("return 1")()',
    '"".constructor.constructor("return 1")()',
    '[].constructor',
    '({}).__proto__',
    'process.exit()',
    'window',
    'globalThis',
    'Function("return 1")()',
  ]) {
    assert.equal(evaluate(source), undefined, source);
  }
});
