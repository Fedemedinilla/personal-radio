# Traspaso · personal-radio · etapas 3 y 4

16/12/2026 · La sesión queda cerrada hasta que Federico mande las listas de la etapa 2.

## Objetivo

Avanzar todo lo que no dependía de las listas: la paleta y las ilustraciones (etapa 4) y el bienestar liviano (etapa 3).
Cada paso salió en su propio PR, con su test en rojo primero, y el mapa del roadmap quedó al día.

## Estado

- **Hecho, mergeado y con CI de main en verde (app y db):**

  | PR | Paso | Merge |
  |---|---|---|
  | Fedemedinilla/personal-radio#3 | Paleta botánica e íconos (diseno-1, diseno-3) | `746b074` |
  | Fedemedinilla/personal-radio#4 | Ilustraciones y animaciones naturales (diseno-2, diseno-4) | `5b73766` |
  | Fedemedinilla/personal-radio#5 | Modo noche del tablero (bienestar-2) | `8624f88` |
  | Fedemedinilla/personal-radio#6 | Pausa con el suspiro cíclico (bienestar-3) | `aba91dd` |
  | Fedemedinilla/personal-radio#7 | Barra de tres pestañas y bienvenida (bienestar-1) | `c9741f9` |

- **En curso:** nada.
- **No empezado:**
  - Etapa 2 completa (radio-1 a radio-4): espera las listas.
  - Buzón «Para Fede» (bienestar-4): espera el OK de Federico. No empezar sin él.
  - Luz entre hojas (diseno-5): va con la pantalla Radio de la etapa 2.
  - Prueba en iPhone real (diseno-6): la hace Federico cuando Vercel publique la app.
  - Etapa 5.

## Decisiones tomadas en esta sesión

1. **Paleta:** el verde hoja (`#2f6b3f`) es el acento y el bosque de noche reemplaza al marrón. Así lo pide D11, y `tests/palette.test.ts` controla el contraste AA de cada par.
2. **Animaciones:** todas viven dentro de `@media (prefers-reduced-motion: no-preference)`. Lo pide SPEC D11 (`SPEC.md:28`), y `tests/motion.test.ts` falla si queda una afuera.
3. **Modo noche sin migración:** cada cosa y su primer paso se guardan como una nota normal (`Cosa\nPrimer paso: …`). Así no se toca la base.
4. **Textos aprobados por Federico el 16/12:** el texto de la tarjeta de noche («Anotá lo de mañana, cada cosa con su primer paso, y a dormir.») y el aviso de Pausa («Si te mareás, pará y respirá normal.»).
5. **Pausa:** el ciclo dura 10 s (2,5 + 1 + 6,5). El modo de 5 minutos son 30 ciclos y el rescate son 6, así ninguno termina a mitad de una exhalación.
6. **Pestañas en el grupo de rutas `(tabs)`:** las URLs no cambian y `/sin-acceso` y `/fede` quedan sin barra.
7. **Bienvenida solo en iOS sin instalar:** los pasos son los de Safari. No pide avisos, porque Web Push es de la etapa 5.
8. **Abrir en Radio los días de episodio** se deja para la etapa 2, porque necesita saber si hay episodio.
9. **La migración a la base real** se aplica solo en una sesión dedicada y con pedido explícito de Federico.
10. **Las claves de Vercel** las carga Federico en el panel, nunca por el chat.

## Archivos tocados

- **Paleta:** `src/app/globals.css` (tokens, foco, animaciones y `.with-tabs`).
- **Componentes:**
  - `src/components/icons.tsx`
  - `src/components/illustrations.tsx`
  - `src/components/Board.tsx`
  - `src/components/SecretForm.tsx`
  - `src/components/NightMode.tsx`
  - `src/components/Pause.tsx`
  - `src/components/TabBar.tsx`
  - `src/components/Welcome.tsx`
- **Lógica:**
  - `src/lib/motion.ts`
  - `src/lib/night.ts`
  - `src/lib/breath.ts`
  - `src/lib/tabs.ts`
  - `src/lib/welcome.ts`
- **Rutas:** `src/app/(tabs)/layout.tsx`, `src/app/(tabs)/page.tsx` (movida), `src/app/(tabs)/pausa/page.tsx` (movida), `src/app/(tabs)/radio/page.tsx` y `src/app/sin-acceso/page.tsx`.
- **Íconos de la app:**
  - `public/icons/icon-192.png`
  - `public/icons/icon-512.png`
  - `public/icons/icon-maskable-512.png`
  - `public/apple-touch-icon.png`
  - `src/app/favicon.ico`
- **Tests:**
  - `tests/palette.test.ts`
  - `tests/motion.test.ts`
  - `tests/night.test.ts`
  - `tests/breath.test.ts`
  - `tests/tabs.test.ts`
- **SPEC:** `SPEC.md` §5.2 (lista de tokens).

## Verificación

Medido en el último PR (#7), sobre `48912a9`:

- `npx tsc --noEmit` → 0 errores.
- `npx eslint .` → 0 problemas.
- `npx vitest run` → 9 archivos, 101 tests, todos pasan.
- `npm run build` → compila y genera las 13 páginas (incluye `/pausa` y `/radio`).
- `slop-lint --lang es --variety rioplatense` sobre los textos nuevos → 0 hallazgos.
- CI de main sobre `c9741f9` → `app` success, `db` success.

Además, cada PR se probó con Playwright en un iPhone 15 emulado, con `next start`, variables de prueba y `/api/notes` simulado. La consola quedó en 0 errores en todos. El detalle de cada prueba está en el cuerpo de su PR.

## Próximos pasos

Lo hace Federico:

1. **Las listas de temas y recomendaciones** (SPEC §3, bloques 3 y 4) y el contexto personal para `settings.context_md`.
   - Se cargan desde `/fede`, nunca en el repo.
   - Listo cuando las listas están en la base y la etapa 2 arranca.
2. **Conectar el repo en Vercel.**
   - Listo cuando `gh api repos/Fedemedinilla/personal-radio/deployments` devuelve al menos un deploy de producción.
3. **Cargar las 5 claves en Vercel:** `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_ACCESS_TOKEN` (32 caracteres o más), `ADMIN_PIN` (4 dígitos) y `COOKIE_SECRET`.
   - Listo cuando la app publicada no responde 503 y `/?key=…` deja entrar.
4. **Aplicar la migración** `supabase/migrations/20261215000000_dia1_schema.sql` a la base real, en una sesión dedicada y con su pedido explícito.
   - Listo cuando `/fede` muestra los datos y `GET /api/notes` responde 200.
5. **Prueba en un iPhone real** (diseno-6): instalar desde Safari, Pausa con la pantalla encendida, modo noche después de las 21, y «Reducir movimiento» activado.
   - Listo cuando cada punto de «Afirmaciones sin verificar» queda confirmado o con su arreglo.
6. **Decidir el buzón «Para Fede»** (bienestar-4).
   - Listo con un sí o un no de Federico. Si es sí, va en un PR con la migración como archivo, RLS y pgTAP, sin aplicarla.

Lo hace la próxima sesión, con las listas:

7. **Etapa 2:** pipeline del episodio, pestaña Radio con reproductor y Media Session, `/fede` con las listas y el botón manual. Ahí entran también la luz entre hojas (diseno-5) y abrir en Radio los días de episodio.

## Riesgos y dudas abiertas

- No hay deploy: Vercel tiene 0 deployments. Ningún paso pudo verificar el deploy de producción. Cada paso del mapa lo dice en su detalle.
- La bienvenida y el modo noche guardan su «Ahora no» en localStorage. En navegación privada vuelven a aparecer, y es a propósito.

## Afirmaciones sin verificar

- [SIN VERIFICAR] Si iOS pasa la cookie de Safari a la app instalada. Si no la pasa, entra `/sin-acceso`.
- [SIN VERIFICAR] El Wake Lock de Pausa en un iPhone real. Solo se probó una versión simulada.
- [SIN VERIFICAR] Los nombres del menú de Safari en español: «Compartir» y «Agregar a inicio».

## Mapa del roadmap

- Archivo: `roadmap-2026/mapas/personal-radio/mapa-roadmap.html`.
- Artefacto: https://claude.ai/artifact/TA9Sa2ZnUR8TjG2nYveKZT
- Pasos que pasaron a verde en esta sesión: diseno-1, diseno-2, diseno-3, diseno-4, bienestar-1, bienestar-2 y bienestar-3.
- PRs del mapa: Fedemedinilla/roadmap-2026#66, #67, #68, #69, #70 y #71, todos mergeados.
