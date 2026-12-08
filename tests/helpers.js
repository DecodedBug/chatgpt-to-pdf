// Loads the real extension into Chrome and serves it a fake chatgpt.com.
'use strict';

const path = require('node:path');
const puppeteer = require('puppeteer');

const EXTENSION = path.join(__dirname, '..', 'extension');
const CHAT_URL = 'https://chatgpt.com/c/00000000-0000-0000-0000-000000000000';

async function openExport(conversation) {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    headless: true,
    pipe: true,
    enableExtensions: true,
    args: process.env.CI ? ['--no-sandbox'] : [],
  });
  try {
    const installed = await browser.installExtension(EXTENSION);
    const extensionId = typeof installed === 'string' ? installed : installed.id;

    const chat = await browser.newPage();
    await chat.setRequestInterception(true);
    chat.on('request', (request) => {
      const { pathname } = new URL(request.url());
      const json = (body) => request.respond({ contentType: 'application/json; charset=utf-8', body: JSON.stringify(body) });
      if (pathname === '/api/auth/session') return json({ accessToken: 'test-token' });
      if (pathname.startsWith('/backend-api/conversation/')) return json(conversation);
      return request.respond({ contentType: 'text/html', body: 'chat' });
    });
    await chat.goto(CHAT_URL);

    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.setViewport({ width: 1280, height: 860 });
    const exportUrl = `chrome-extension://${extensionId}/export.html`;
    await page.goto(exportUrl);
    const tabId = await page.evaluate(async () => (await chrome.tabs.query({ url: 'https://chatgpt.com/*' }))[0].id);
    await page.goto(`${exportUrl}?tab=${tabId}`);
    await page.waitForFunction(() => !document.querySelector('#save').disabled, { timeout: 60000 });
    return { browser, page, errors };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

module.exports = { openExport };
