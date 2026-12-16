# Traspaso · personal-radio

15/12/2026 · Lo dejó la sesión del Día 1.

- **Hecho (PR del Día 1, rama `claude/dia-1`):** Next.js 16 + Tailwind 4 + TypeScript estricto; migración con las 7 tablas de SPEC §4, RLS y pgTAP; acceso por link (`src/proxy.ts`) y PIN de `/fede` con límite de intentos; API de notas; tablero; manifest instalable; CI en GitHub Actions.
- **Falta para usarlo de verdad (lo hace Federico):**
  1. Aplicar `supabase/migrations/20261215000000_dia1_schema.sql` a la base real, en una sesión dedicada.
  2. Cargar en Vercel `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_ACCESS_TOKEN`, `ADMIN_PIN` y `COOKIE_SECRET`. Sin las tres últimas, el proxy responde 503.
- **Sigue:** Día 2 de SPEC §6 (pipeline, reproductor, `/fede` con las listas y el botón manual).
- **Necesito de Federico antes del Día 2:** las listas de temas y de recomendaciones (SPEC §3, bloques 3 y 4) y el contexto personal para `settings.context_md`. Se cargan desde `/fede`, no van al repo.
- **Abierto:** [SIN VERIFICAR] si iOS pasa la cookie de Safari a la app instalada en la pantalla de inicio. Por si no, `/sin-acceso` deja pegar el link (`POST /api/access`). Probarlo en el iPhone.
- **Mapa del roadmap:** el repo es público, así que va en `roadmap-2026/mapas/personal-radio/mapa-roadmap.html`.
