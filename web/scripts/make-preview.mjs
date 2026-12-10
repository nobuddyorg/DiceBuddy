// Renders public/preview.png (1200×630, the Open Graph image) from public/logo.svg with Playwright's Chromium; run by hand, result committed.
import { readFileSync, writeFileSync } from 'node:fs';

import { chromium } from 'playwright';

const publicDirectory = new URL('../public/', import.meta.url);
const logo = readFileSync(new URL('logo.svg', publicDirectory), 'utf8');
const logoUri = `data:image/svg+xml;base64,${Buffer.from(logo).toString('base64')}`;

// Unset, Playwright finds its own download; set, it runs a Chromium installed elsewhere.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE_PATH,
});
const page = await browser.newPage({
  deviceScaleFactor: 1,
  viewport: { width: 1200, height: 630 },
});
await page.setContent(`
  <body style="margin:0;width:1200px;height:630px;background:#0e1310;color:#f2ede3;font-family:system-ui,sans-serif;display:flex;align-items:center;gap:64px;padding:0 96px;box-sizing:border-box">
    <img src="${logoUri}" style="width:320px;height:320px">
    <div>
      <div style="font-size:88px;font-weight:800;letter-spacing:-2px">DiceBuddy</div>
      <div style="font-size:36px;margin-top:16px;color:#f2c14e">Roll dice. See the odds.</div>
      <div style="font-size:26px;margin-top:24px;opacity:.75">Probabilities, luck and fairness tests –<br>offline, private, no account.</div>
    </div>
  </body>`);
await page.locator('img').waitFor({ state: 'visible' });
writeFileSync(new URL('preview.png', publicDirectory), await page.screenshot());
console.log('preview.png: 1200x630');
await browser.close();
