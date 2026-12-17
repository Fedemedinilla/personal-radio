import { expect, test } from '@playwright/test';
import { expectNoA11yViolations, loginAsFede } from './helpers';

test('sin la sesión de admin, /fede pide el PIN y pasa axe', async ({ page }) => {
  await page.goto('/fede');
  await expect(page.getByLabel(/pin/i)).toBeVisible();
  await expectNoA11yViolations(page);
});

test('con la sesión de admin, el buzón muestra lo que ella mandó y pasa axe', async ({ page, context, baseURL }) => {
  await loginAsFede(context, baseURL!);
  await page.route('**/api/fede/inbox', (r) =>
    r.fulfill({ json: { notes: [{ id: 'n1', content: 'Gracias por el mate', created_at: '2026-12-16T15:04:00Z' }] } }),
  );
  await page.goto('/fede');
  await expect(page.getByText('Gracias por el mate')).toBeVisible();
  await expectNoA11yViolations(page);
});
