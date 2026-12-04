import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

if (!process.env.DEMO_PASSWORD) throw new Error('Set DEMO_PASSWORD for the synthetic demo workspace');
const browser = await chromium.launch({ channel: 'chromium' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto('http://127.0.0.1:8080');
  await page.getByLabel('Email address').fill('demo@finledger.example.com');
  await page.getByLabel('Password', { exact: true }).fill(process.env.DEMO_PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('heading', { name: 'Business overview' }).waitFor();
  await page.getByText('Brand strategy retainer').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await mkdir('../../docs/screenshots', { recursive: true });
  await page.screenshot({ path: '../../docs/screenshots/overview.png', fullPage: true });
  await page.getByRole('combobox', { name: 'Color theme' }).selectOption('dark');
  await page.screenshot({ path: '../../docs/screenshots/overview-dark.png', fullPage: true });
  console.log('Saved actual synthetic-workspace screenshots');
} finally {
  await browser.close();
}
