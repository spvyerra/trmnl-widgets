// LaraPaper recipe preview verifier for the /larapaper skill.
// Usage: node preview.js --name "TickTick" [--config '{"api_token":"..."}'] [--out /tmp/preview.png]
// Requires: npm i playwright && npx playwright install chromium (once).
// Reads LARAPAPER_* vars from <repo>/.env (repo root = two dirs up from this file).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..', '..');

function envVal(file, key) {
  if (!fs.existsSync(file)) return null;
  const line = fs.readFileSync(file, 'utf8').split('\n').find(l => l.startsWith(key + '='));
  return line ? line.slice(key.length + 1).trim() : null;
}

function arg(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i > -1 ? process.argv[i + 1] : fallback;
}

const NAME = arg('--name');
const CONFIG = JSON.parse(arg('--config', '{}'));
const OUT = arg('--out', '/tmp/larapaper-preview.png');
const BASE = envVal(path.join(ROOT, '.env'), 'LARAPAPER_BASE_URL') || 'http://192.168.0.106:4567';
const EMAIL = envVal(path.join(ROOT, '.env'), 'LARAPAPER_EMAIL');
const PASS = envVal(path.join(ROOT, '.env'), 'LARAPAPER_PASSWORD');

if (!NAME || !EMAIL || !PASS) {
  console.error('missing --name or LARAPAPER_EMAIL/LARAPAPER_PASSWORD in .env');
  process.exit(2);
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));

  await page.goto(BASE + '/login', { waitUntil: 'networkidle' });
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="password"]', PASS);
  await page.click('button[type="submit"]');
  await page.waitForLoadState('networkidle');
  if (page.url().includes('/login')) {
    console.log('RESULT: FAIL - login rejected');
    await browser.close();
    process.exit(1);
  }

  await page.goto(BASE + '/plugins', { waitUntil: 'networkidle' });
  const links = await page.$$eval('a[href*="/plugins/recipe/"]',
    as => as.map(a => ({ href: a.getAttribute('href'), text: a.textContent.trim() })));
  const match = links.find(l => l.text.toLowerCase() === NAME.toLowerCase())
    || links.find(l => l.text.toLowerCase().includes(NAME.toLowerCase()));
  if (!match) {
    console.log('RESULT: FAIL - recipe "' + NAME + '" not found on /plugins');
    await browser.close();
    process.exit(1);
  }
  const recipeUrl = match.href.startsWith('http') ? match.href : BASE + match.href;
  console.log('recipe:', recipeUrl);
  await page.goto(recipeUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);

  const previewBtn = page.locator('button:has-text("Preview")').first();
  if (await previewBtn.isDisabled()) {
    console.log('preview disabled - filling configuration fields');
    const cfgBtn = page.locator('button:has-text("Configuration Fields")').first();
    if (!(await cfgBtn.count())) {
      console.log('RESULT: FAIL - required config fields missing but no Configuration Fields button');
      await browser.close();
      process.exit(1);
    }
    await cfgBtn.click();
    await page.waitForTimeout(1000);
    for (const [key, value] of Object.entries(CONFIG)) {
      const input = page.locator(`input[wire\\:model="configuration.${key}"]`).first();
      if (!(await input.count())) {
        console.log('RESULT: FAIL - no input for config field "' + key + '"');
        await browser.close();
        process.exit(1);
      }
      await input.fill(String(value));
    }
    await page.locator('button:has-text("Save Configuration")').first().click();
    await page.waitForTimeout(2000);
    if (await previewBtn.isDisabled()) {
      console.log('RESULT: FAIL - Preview still disabled after saving configuration');
      await page.screenshot({ path: OUT });
      await browser.close();
      process.exit(1);
    }
  }

  await previewBtn.click();
  let iframeText = '';
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(1000);
    iframeText = await page.evaluate(() => {
      const f = document.getElementById('preview-frame');
      try {
        const d = f && f.contentDocument;
        return d && d.body ? d.body.innerText.slice(0, 2000) : '';
      } catch (e) { return ''; }
    });
    if (iframeText.trim().length > 0) break;
  }
  await page.waitForTimeout(1500);
  await page.screenshot({ path: OUT });

  const errText = await page.evaluate(() => {
    const el = document.querySelector('[x-data] .text-red-500, .flux-toast, [role="alert"]');
    return el ? el.innerText.slice(0, 500) : '';
  });

  console.log('IFRAME_TEXT_START');
  console.log(iframeText || '(empty)');
  console.log('IFRAME_TEXT_END');
  if (errText) console.log('PAGE_ERROR:', errText);
  if (errors.length) console.log('JS_ERRORS:', errors.join(' | '));
  const hasLiquidError = /liquid error/i.test(iframeText);
  console.log('screenshot:', OUT);
  if (hasLiquidError) {
    console.log('RESULT: FAIL - Liquid errors in preview (see IFRAME_TEXT above)');
    await browser.close();
    process.exit(1);
  }
  console.log(iframeText.trim().length > 0 ? 'RESULT: PASS' : 'RESULT: FAIL - preview rendered empty');
  await browser.close();
  process.exit(iframeText.trim().length > 0 ? 0 : 1);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
