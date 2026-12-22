import { defineConfig, devices } from '@playwright/test';

// Pruebas de punta a punta con axe (accesibilidad) sobre el build de producción.
// La base no existe acá: cada test simula las rutas de la API con page.route.
// Los valores de abajo son de prueba, no claves reales (CLAUDE.md: las reales viven en Vercel).
export const E2E_ENV = {
  COOKIE_SECRET: 'e2e-cookie-secret-0123456789abcdef',
  APP_ACCESS_TOKEN: 'e2e-token-0123456789abcdef0123456789',
  ADMIN_PIN: '4321',
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:9',
  SUPABASE_SERVICE_ROLE_KEY: 'e2e-fake',
};
const PORT = 3100;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
  },
  projects: [
    {
      // El viewport, la escala, el user agent y el toque de un iPhone 15, sobre Chromium.
      // WebKit de verdad queda para la prueba en el teléfono (diseno-6).
      name: 'iphone-15',
      use: { ...devices['iPhone 15'], browserName: 'chromium' },
    },
  ],
  webServer: {
    command: 'npm run start',
    url: `http://localhost:${PORT}/sin-acceso`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: { ...E2E_ENV, PORT: String(PORT) },
  },
});
