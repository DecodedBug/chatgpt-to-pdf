// Regenerates the README images from the made-up demo chat: npm run screenshots
'use strict';

const path = require('node:path');
const { openExport } = require('../tests/helpers');
const { conversation } = require('../tests/fixtures/demo-chat');

const OUT = path.join(__dirname, '..', 'docs', 'images');

(async () => {
  const { browser, page } = await openExport(conversation());
  try {
    await page.setViewport({ width: 1280, height: 860, deviceScaleFactor: 2 });
    await page.screenshot({ path: path.join(OUT, 'export-screen.png') });

    await page.click('.options summary');
    await new Promise((resolve) => setTimeout(resolve, 400));
    await page.screenshot({ path: path.join(OUT, 'layout-options.png'), clip: { x: 0, y: 0, width: 330, height: 600 } });

    // The second reply: components, a diagram and a quiz.
    await page.evaluate(() => {
      const reply = document.querySelectorAll('#sheet .msg.assistant')[1];
      reply.style.contentVisibility = 'visible';
      reply.scrollIntoView({ block: 'start' });
    });
    await new Promise((resolve) => setTimeout(resolve, 400));
    await page.screenshot({ path: path.join(OUT, 'components.png'), clip: { x: 330, y: 0, width: 950, height: 860 } });
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
