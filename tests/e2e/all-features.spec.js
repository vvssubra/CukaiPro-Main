/* global process */
// @ts-check
/**
 * Authenticated navigation smoke test. Local disposable QA only.
 * Use the setup in docs/SEED_DATA.md, not real customer credentials.
 */
import { test, expect } from '@playwright/test';
import {
  requireLocalQa,
  installQaNetworkGuard,
  assertQaTenant,
  QA_ORG_NAME,
} from './qa-safety.mjs';

const E2E_EMAIL = process.env.E2E_LOGIN_EMAIL || '';
const E2E_PASSWORD = process.env.E2E_LOGIN_PASSWORD || '';

/** Dashboard routes to smoke-test after login */
const DASHBOARD_ROUTES = [
  { path: '/dashboard', name: 'Dashboard home' },
  { path: '/dashboard/invoices', name: 'Invoices' },
  { path: '/dashboard/sales/add-client', name: 'Add company' },
  { path: '/dashboard/sales/quotation', name: 'Quotation' },
  { path: '/dashboard/sales/invoices', name: 'Sales Invoices' },
  { path: '/dashboard/sales/credit-notes', name: 'Credit Note' },
  { path: '/dashboard/sales/reports/monthly-analysis', name: 'Monthly' },
  { path: '/dashboard/sales/reports/profit-loss', name: 'Profit' },
  { path: '/dashboard/sales/reports/documents', name: 'Documents' },
  { path: '/dashboard/taxes', name: 'Taxes' },
  { path: '/dashboard/deductions', name: 'Deductions' },
  { path: '/dashboard/tax-filing', name: 'Filing' },
  { path: '/dashboard/sst-filing', name: 'SST' },
  { path: '/dashboard/taxes/ea-form', name: 'EA' },
  { path: '/dashboard/settings', name: 'Settings' },
  { path: '/dashboard/reports', name: 'Reports' },
  { path: '/dashboard/reports/balance-sheet', name: 'Balance' },
  { path: '/dashboard/reports/profit-loss', name: 'Profit' },
  { path: '/dashboard/reports/ledger', name: 'Ledger' },
  { path: '/dashboard/reports/journal', name: 'Journal' },
  { path: '/dashboard/reports/tax-transaction-listing', name: 'Tax' },
  { path: '/dashboard/reports/sst-processor', name: 'SST' },
  { path: '/dashboard/reports/bank-reconciliation', name: 'Bank' },
  { path: '/dashboard/accounts', name: 'Chart of Accounts' },
  { path: '/dashboard/transactions', name: 'Transactions' },
  { path: '/dashboard/help', name: 'Help' },
  { path: '/dashboard/guide', name: 'Guide' },
];

test.use({ serviceWorkers: 'block' });
test.describe('All features (authenticated local QA)', () => {
  let orgId;
  test.beforeEach(async ({ context, baseURL }) => {
    if (process.env.E2E_QA_LOCAL !== '1') {
      test.skip(true, 'Authenticated QA is opt-in, local and disposable only.');
    }
    orgId = requireLocalQa(process.env, baseURL);
    await installQaNetworkGuard(context, orgId);
  });

  test('login with credentials and reach dashboard', async ({ page }) => {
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
    await expect(page.getByText(/cukaipro/i).first()).toBeVisible();
  });

  test('all dashboard routes load after login', async ({ page }) => {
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

    for (const { path } of DASHBOARD_ROUTES) {
      await page.goto(path);
      await page.waitForLoadState('domcontentloaded');
      await expect(page).not.toHaveURL(/\/login/);
      await expect(page.locator('body')).toBeVisible();
      const mainOrHeading = page.getByRole('main').or(page.getByRole('heading').first());
      await expect(mainOrHeading).toBeVisible({ timeout: 8000 });
    }
  });
});
