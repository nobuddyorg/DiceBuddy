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
// The neutral dark theme: near-black page, off-white text, zinc for the quiet line, indigo for the accent; the
// sticker sits on a raised zinc tile so its dark outline still reads against the page.
await page.setContent(`
  <body style="margin:0;width:1200px;height:630px;background:#09090b;color:#fafafa;font-family:Inter,system-ui,sans-serif;display:flex;align-items:center;gap:72px;padding:0 96px;box-sizing:border-box">
    <div style="flex:none;width:340px;height:340px;border-radius:56px;background:#18181b;border:2px solid #27272a;display:flex;align-items:center;justify-content:center">
      <img src="${logoUri}" style="width:272px;height:272px">
    </div>
    <div>
      <div style="font-size:92px;font-weight:800;letter-spacing:-3px;line-height:1">DiceBuddy</div>
      <div style="font-size:38px;font-weight:600;letter-spacing:-0.5px;margin-top:24px;color:#818cf8">Roll dice. See the odds.</div>
      <div style="font-size:26px;line-height:1.45;margin-top:28px;color:#a1a1aa">Probabilities, luck and fairness tests –<br>offline, private, no account.</div>
    </div>
  </body>`);
await page.locator('img').waitFor({ state: 'visible' });
writeFileSync(new URL('preview.png', publicDirectory), await page.screenshot());
console.log('preview.png: 1200x630');
await browser.close();
