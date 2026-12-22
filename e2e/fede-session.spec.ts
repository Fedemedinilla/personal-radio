import { expect, test } from '@playwright/test';
import { ADMIN_COOKIE } from '../src/lib/auth';
import { enterAsElla, expectNoA11yViolations, loginAsFede } from './helpers';

// Entrar y salir de /fede contra las rutas reales: ninguno de estos caminos usa la base.

test('en un navegador sin el link, el PIN no se prueba y la pantalla dice qué hacer', async ({ page }) => {
  await page.goto('/fede');
  await page.getByLabel('PIN').fill('4321');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'link de invitación' })).toBeVisible();
  await expectNoA11yViolations(page);
});

test('/fede?key=… sirve como un solo paso: deja la cookie y pide el PIN', async ({ page, context }) => {
  await enterAsElla(page, '/fede');
  await expect(page).toHaveURL(/\/fede$/);
  await expect(page.getByLabel('PIN')).toBeVisible();
  expect((await context.cookies()).map((c) => c.name)).toEqual(['pr_access']);
});

test('«Cerrar sesión» borra la cookie, vuelve a pedir el PIN y no toca el acceso al tablero', async ({ page, context, baseURL }) => {
  await enterAsElla(page);
  await loginAsFede(context, baseURL!);
  await page.goto('/fede');
  const button = page.getByRole('button', { name: 'Cerrar sesión' });
  await expect(button).toBeVisible();
  await expectNoA11yViolations(page);

  await button.click();
  await expect(page.getByLabel('PIN')).toBeVisible();
  expect((await context.cookies()).map((c) => c.name)).toEqual(['pr_access']);

  await page.goto('/fede');
  await expect(page.getByLabel('PIN')).toBeVisible();
});

test('si no hay conexión, «Cerrar sesión» avisa que la sesión sigue abierta', async ({ page, context, baseURL }) => {
  await loginAsFede(context, baseURL!);
  await page.route('**/api/fede/login', (r) => r.abort());
  await page.goto('/fede');
  const button = page.getByRole('button', { name: 'Cerrar sesión' });
  await button.click();
  await expect(page.getByText('No se pudo cerrar la sesión. Probá de nuevo.')).toBeVisible();
  await expect(button).toBeEnabled();
});

test.describe('desde otro sitio', () => {
  // Un sitio ajeno no trae nuestra CSP: sin esto, la política de la página frenaría el pedido y no se probaría el preflight.
  test.use({ bypassCSP: true });

  test('otro sitio no puede cerrar la sesión: el preflight no lo autoriza', async ({ page, context, request, baseURL }) => {
    const target = `${baseURL}/api/fede/login`;
    // La pregunta que hace el navegador antes de un DELETE desde otro origen.
    const preflight = await request.fetch(target, {
      method: 'OPTIONS',
      headers: { Origin: 'https://otro.example', 'Access-Control-Request-Method': 'DELETE' },
    });
    expect(Object.keys(preflight.headers()).filter((h) => h.startsWith('access-control-'))).toEqual([]);

    await loginAsFede(context, baseURL!);
    // 127.0.0.1 y localhost son el mismo servidor, pero para el navegador son sitios distintos.
    await page.goto(`${baseURL!.replace('localhost', '127.0.0.1')}/sin-acceso`);
    const attempt = (method: string, mode: RequestMode) =>
      page.evaluate(
        ([url, m, md]) =>
          fetch(url, { method: m, mode: md as RequestMode, credentials: 'include' }).then(
            () => 'llegó',
            () => 'bloqueado',
          ),
        [target, method, mode],
      );
    expect(await attempt('GET', 'no-cors')).toBe('llegó'); // Control: la red entre los dos orígenes anda.
    expect(await attempt('DELETE', 'cors')).toBe('bloqueado');
    expect(await attempt('DELETE', 'no-cors')).toBe('bloqueado');
    expect((await context.cookies(baseURL)).map((c) => c.name)).toContain(ADMIN_COOKIE);
  });
});
