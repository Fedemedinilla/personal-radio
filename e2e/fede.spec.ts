import { expect, test } from '@playwright/test';
import { expectNoA11yViolations, loginAsFede } from './helpers';

test('sin la sesión de admin, /fede pide el PIN y pasa axe', async ({ page }) => {
  await page.goto('/fede');
  await expect(page.getByLabel(/pin/i)).toBeVisible();
  await expectNoA11yViolations(page);
});

test('con la sesión de admin, el panel abre y pasa axe', async ({ page, context, baseURL }) => {
  await loginAsFede(context, baseURL!);
  await page.goto('/fede');
  await expect(page.getByRole('heading', { name: 'Panel de Fede' })).toBeVisible();
  await expect(page.getByText('Para vos')).toHaveCount(0);
  await expectNoA11yViolations(page);
});
