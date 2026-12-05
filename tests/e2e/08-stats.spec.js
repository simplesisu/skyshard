import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { boot } from './helpers.js';

test('build stats panel shows evidence/stats.json', async ({ page }) => {
  const stats = JSON.parse(readFileSync('evidence/stats.json', 'utf8'));
  const errors = await boot(page);
  await expect(page.locator('#stats')).toBeHidden();
  await page.locator('#btn-stats').click();
  const panel = page.locator('#stats');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText(stats.model);
  await expect(panel).toContainText(stats.hardware);
  await expect(panel).toContainText('tok/s');
  await expect(panel).toContainText(String(stats.total_tokens.toLocaleString('en-US')));
  await expect(page.locator('#stats-table tbody tr')).toHaveCount(stats.contracts.length);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await page.keyboard.press('KeyB');
  await expect(panel).toBeVisible();
  expect(errors).toEqual([]);
});
