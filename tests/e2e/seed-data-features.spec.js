/* global process */
// @ts-check
/**
 * E2E: Run Playwright with seed/mock data — login then create and verify data in the UI.
 *
 * Local disposable QA only. See docs/SEED_DATA.md; never use a live project.
 */
import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import {
  requireLocalQa,
  installQaNetworkGuard,
  assertQaTenant,
  QA_FIXTURE_PREFIX,
  QA_ORG_NAME,
} from './qa-safety.mjs';

const E2E_EMAIL = process.env.E2E_LOGIN_EMAIL || '';
const E2E_PASSWORD = process.env.E2E_LOGIN_PASSWORD || '';

// Seed/mock data for E2E
const SEED = {
  client: {
    name: QA_FIXTURE_PREFIX + randomUUID(),
    tin: '12345678901234',
    email: 'qa-fixture@example.com',
    phone: '',
  },
};

async function login(page, orgId) {
  await page.goto('/login');
  await page.getByPlaceholder(/name@company\.com/i).fill(E2E_EMAIL);
  await page.getByPlaceholder(/••••••••/).fill(E2E_PASSWORD);
  await page.getByRole('button', { name: /login/i }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 });
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('cukaipro_current_organization_id')))
    .not.toBeNull();
  await assertQaTenant(page, orgId);
  await expect(page.getByText(QA_ORG_NAME, { exact: true }).first()).toBeVisible({
    timeout: 10000,
  });
}

test.use({ serviceWorkers: 'block' });
test.describe('Seed data features (local disposable QA only)', () => {
  let orgId;
  test.beforeEach(async ({ context, baseURL }) => {
    if (process.env.E2E_QA_LOCAL !== '1') {
      test.skip(true, 'Mutation suite is opt-in local disposable QA only; see docs/SEED_DATA.md.');
    }
    orgId = requireLocalQa(process.env, baseURL);
    await installQaNetworkGuard(context, orgId);
  });

  test('login then add client with seed data and verify success', async ({ page }) => {
    await login(page, orgId);

    await page.goto('/dashboard');
    await page.getByRole('button', { name: /point_of_sale Sales/i }).click();
    await page.getByRole('link', { name: /add company\/client/i }).click();
    await expect(page).toHaveURL(/\/dashboard\/sales\/add-client/);
    await expect(page.getByPlaceholder(/e\.g\. TechMaju/i)).toBeVisible({ timeout: 10000 });

    await page.getByPlaceholder(/e\.g\. TechMaju/i).fill(SEED.client.name);
    await page.getByPlaceholder(/12345678901234/).fill(SEED.client.tin);
    await page.getByPlaceholder(/billing@company\.com/).fill(SEED.client.email);
    await page.getByPlaceholder(/optional/i).fill(SEED.client.phone);
    await assertQaTenant(page, orgId);
    await page.getByRole('button', { name: /add client/i }).click();

    await expect(page.getByText(/client added successfully/i)).toBeVisible({ timeout: 10000 });
  });

  test('login then dashboard shows main content (seed data context)', async ({ page }) => {
    await login(page, orgId);

    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByText(/cukaipro/i).first()).toBeVisible();
  });

  test('login then reports page loads with seed data context', async ({ page }) => {
    await login(page, orgId);

    await page.goto('/dashboard/reports');
    await page.waitForLoadState('domcontentloaded');
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByRole('main')).toBeVisible({ timeout: 8000 });
  });

  test('login then sales quotation list loads', async ({ page }) => {
    await login(page, orgId);

    await page.goto('/dashboard/sales/quotation');
    await page.waitForLoadState('domcontentloaded');
    await expect(page).not.toHaveURL(/\/login/);
    await expect(page.getByRole('main')).toBeVisible({ timeout: 8000 });
  });
});
