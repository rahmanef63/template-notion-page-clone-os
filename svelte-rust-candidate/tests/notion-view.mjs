import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { AxeBuilder } from '@axe-core/playwright';
import assert from 'node:assert/strict';
import { chromium, expect } from '@playwright/test';
import { start } from '../scripts/local.mjs';

if (process.env.EVIDENCE) await mkdir(process.env.EVIDENCE, {recursive: true});
const app = await start();
let browser;
try {
  browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH,
    args: ['--disable-dev-shm-usage', '--disable-gpu'] });
  const context = await browser.newContext({ viewport: { width: 320, height: 780 }, hasTouch: true });
  const page = await context.newPage();
  await page.route('**/*',route=>new URL(route.request().url()).origin === app.url ? route.continue() : route.abort());
  page.setDefaultTimeout(5500);
  page.on('pageerror', (e) => { throw e; });
  const response = await page.goto(app.url + '/os/notion-page-clone-os', { waitUntil: 'networkidle' });
  assert.equal(response.status(), 200);
  const links = await page.locator('nav[aria-label="Halaman demo"] a').evaluateAll((els) => els.map((e) => e.href));
  let found = false;
  for (const href of links) {
    await page.goto(href, { waitUntil: 'networkidle' });
    if (await page.getByRole('group', { name: 'Tampilan pekerjaan' }).count()) { found = true; break; }
  }
  assert(found, 'published Notion demo includes a database page');
  await expect(page.getByRole('group', { name: 'Tampilan pekerjaan' })).toBeVisible();
  const filters = page.getByRole('group', { name: 'Filter penyelesaian' });
  await expect(filters.getByRole('button', { name: /^Semua/ })).toHaveAttribute('aria-pressed', 'true');
  const rows=page.locator('ul[aria-label="Pekerjaan edisi"] label span');
  const list=await rows.allTextContents();
  assert.deepEqual(list,['Susun halaman pembuka','Periksa keterangan peta']);
  const snap=async stage=>{if(process.env.EVIDENCE)await page.locator('.paper').screenshot({path:join(process.env.EVIDENCE,'notion-'+stage+'.jpg'),type:'jpeg',quality:87})};
  await snap('original');
  await filters.getByRole('button', { name: /^Aktif/ }).tap();
  await expect(rows).toHaveText([list[0]]);
  await filters.getByRole('button',{name:/^Selesai/}).focus();
  await page.keyboard.press('Enter');await expect(rows).toHaveText([list[1]]);
  await filters.getByRole('button', { name: /^Aktif/ }).tap();
  await expect(filters.getByRole('button', { name: /^Aktif/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Urutkan pekerjaan').selectOption('title');
  await expect(page.getByLabel('Urutkan pekerjaan')).toHaveValue('title');
  await filters.getByRole('button',{name:/^Semua/}).tap();
  await expect(rows).toHaveText([list[1],list[0]]);
  await snap('sorted');
  const scan=await new AxeBuilder({page}).include('.db-tools').withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
  assert.deepEqual(scan.violations.map(x=>x.id),[]);
  await page.getByLabel('Urutkan pekerjaan').selectOption('manual');
  await expect(rows).toHaveText(list);
  const geometry = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth }));
  assert(geometry.scrollWidth <= geometry.width, `horizontal overflow at 320px: ${JSON.stringify(geometry)}`);
  console.log('PASS Notion open, done and all filters, exact A-Z and manual sorting, keyboard, touch, axe and 320px layout');
} finally { await browser?.close(); await app.stop?.(); }
