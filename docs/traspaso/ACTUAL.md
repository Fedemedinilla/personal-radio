# Traspaso · personal-radio

16/12/2026 · Lo dejó la sesión del Día 1 y del roadmap v3.

- **Hecho:**
  - Día 1 mergeado (Fedemedinilla/personal-radio#1, `cde5f45`, CI de main en verde).
  - `SPEC.md` v3: suma el bienestar liviano (D9, D10), la estructura de tres pestañas (§5.1), el sistema visual (§5.2) y la etapa de diseño de naturaleza y verde (D11, §6.4).
- **Plan (§6):**
  1. Base: hecha.
  2. La radio: espera las listas.
  3. Bienestar liviano.
  4. Diseño e ilustración.
  5. Después.
- **Falta para usarlo de verdad (lo hace Federico):**
  1. Aplicar `supabase/migrations/20261215000000_dia1_schema.sql` a la base real, en una sesión dedicada.
  2. Cargar en Vercel `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_ACCESS_TOKEN` (32 caracteres o más), `ADMIN_PIN` y `COOKIE_SECRET`. Sin las tres últimas, el proxy responde 503.
- **Necesito de Federico antes de la etapa 2:**
  - Las listas de temas y de recomendaciones (SPEC §3, bloques 3 y 4) y el contexto personal para `settings.context_md`. Se cargan desde `/fede`, no van al repo.
  - Lo personal que oriente el contenido (por ejemplo, gustos de comida) va en ese contexto, nunca en el repo.
- **Abierto:** [SIN VERIFICAR] si iOS pasa la cookie de Safari a la app instalada en la pantalla de inicio. Por si no, está `/sin-acceso`. La bienvenida de la etapa 3 lo cubre.
- **Diseño:** el lienzo con la estructura y el sistema visual es privado de Federico (https://claude.ai/artifact/Ts6kssy6DbFKVkVqYGHEsm). Todavía no muestra la etapa 4.
- **Mapa del roadmap:** `roadmap-2026/mapas/personal-radio/mapa-roadmap.html` (artefacto https://claude.ai/artifact/TA9Sa2ZnUR8TjG2nYveKZT).
