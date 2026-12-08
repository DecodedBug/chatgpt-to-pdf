// End to end: the demo chat goes through the installed extension.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { openExport } = require('./helpers');
const { conversation } = require('./fixtures/demo-chat');

test('exports the demo chat', async (t) => {
  const { browser, page, errors } = await openExport(conversation());
  t.after(() => browser.close());

  const result = await page.evaluate(() => {
    const sheet = document.querySelector('#sheet');
    const count = (selector) => sheet.querySelectorAll(selector).length;
    const prose = sheet.cloneNode(true);
    prose.querySelectorAll('pre, code, .katex, .diagram').forEach((node) => node.remove());
    return {
      messages: count('.msg'),
      equations: count('.katex'),
      equationErrors: count('.katex-error'),
      charts: count('.chart svg'),
      diagrams: count('.diagram svg'),
      codeBlocks: count('pre'),
      selectedAnswer: sheet.querySelector('.ui-radio.ui-selected')?.textContent.trim(),
      tickedTasks: count('li input[type="checkbox"]:checked'),
      text: prose.textContent,
    };
  });

  await t.test('keeps every visible message and nothing hidden', () => {
    assert.equal(result.messages, 4);
    assert.doesNotMatch(result.text, /hidden instructions/);
  });

  await t.test('renders math, code, charts and diagrams', () => {
    assert.ok(result.equations >= 4);
    assert.equal(result.equationErrors, 0);
    assert.equal(result.charts, 1);
    assert.equal(result.diagrams, 1);
    assert.equal(result.codeBlocks, 1);
  });

  await t.test('shows the saved quiz answer and task ticks', () => {
    assert.equal(result.selectedAnswer, 'B. 100');
    assert.equal(result.tickedTasks, 2);
  });

  await t.test('leaves no component source behind', () => {
    assert.doesNotMatch(result.text, /<\/?(box|grid|badge|text|radio|Chart|FileCite)\b|\{[#/@:]|String\.fromCharCode/);
  });

  await t.test('selection presets work', async () => {
    await page.click('[data-preset="ai"]');
    assert.match(await page.$eval('#count', (el) => el.textContent), /^2 of 4/);
    await page.click('[data-preset="all"]');
    assert.match(await page.$eval('#count', (el) => el.textContent), /^4 of 4/);
  });

  await t.test('produces a PDF without page errors', async () => {
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    assert.equal(Buffer.from(pdf).subarray(0, 4).toString(), '%PDF');
    assert.deepEqual(errors, []);
  });
});
