const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..', '..');
function envVal(file, key) {
  if (!fs.existsSync(file)) return null;
  const line = fs.readFileSync(file, 'utf8').split('\n').find(l => l.startsWith(key + '='));
  return line ? line.slice(key.length + 1).trim() : null;
}
const BASE = envVal(path.join(ROOT, '.env'), 'LARAPAPER_BASE_URL');
const EMAIL = envVal(path.join(ROOT, '.env'), 'LARAPAPER_EMAIL');
const PASS = envVal(path.join(ROOT, '.env'), 'LARAPAPER_PASSWORD');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
 await page.goto(BASE + '/login', { waitUntil: 'networkidle' });
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASS);
  await page.click('button[type="submit"]');
  await page.waitForLoadState('networkidle');
  await page.goto(BASE + '/plugins/recipe/32', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);
  const html = await page.content();
  const m = html.match(/.{0,80}transform.{0,120}/gi);
  console.log('TRANSFORM IN HTML:', m ? m.slice(0,10) : 'none');
  const v = html.match(/larapaper[^<"]{0,40}|version[^<"]{0,30}/gi);
  console.log('VERSION HINTS:', v ? v.slice(0,10) : 'none');
  // look for tab-like elements near Markup heading
  const tabs = await page.$$eval('[role="tab"], .tab, [class*="tab"]', els => els.map(e => e.textContent.trim()).filter(Boolean).slice(0,40));
  console.log('TABS:', JSON.stringify(tabs));
  await browser.close();
})();
