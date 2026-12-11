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
  await page.waitForTimeout(1500);
  const fetchBtn = page.locator('button:has-text("Fetch data now")').first();
  if (await fetchBtn.count()) { await fetchBtn.click(); console.log('clicked fetch'); }
  await page.waitForTimeout(10000);
  const text = await page.evaluate(() => document.body.innerText);
  const dp = text.indexOf('Data Payload');
  console.log(text.slice(dp, dp + 700));
  await browser.close();
})();
