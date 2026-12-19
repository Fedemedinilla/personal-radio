# Traspaso · personal-radio · etapas 3 y 4, más lo previo a la etapa 2

17/12/2026 · La etapa 3 quedó completa con el buzón «Para Fede» (#9). En la noche del 17/12 entraron seis PR más (#10 a #15) con lo que la etapa 2 va a usar y no depende de las listas. La etapa 2 sigue esperando las listas de Federico.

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
  | Fedemedinilla/personal-radio#9 | Buzón «Para Fede», migración solo como archivo (bienestar-4) | `6fba412` |

- **Plan de la noche del 17/12, mergeado por el Manager con el OK de Federico. CI de main sobre `b7cac5b`: `app`, `db` y `e2e` success.** Ninguno mueve un paso del mapa:

  | PR | Qué trae | Merge |
  |---|---|---|
  | Fedemedinilla/personal-radio#10 | Traspaso con el buzón mergeado | `def4d03` |
  | Fedemedinilla/personal-radio#15 | Checklist de la prueba en iPhone real (`docs/prueba-iphone.md`) | `ee64895` |
  | Fedemedinilla/personal-radio#13 | Contrato `ScriptPayload` en zod (`src/lib/script.ts`) | `cabe49c` |
  | Fedemedinilla/personal-radio#12 | Clima con Open-Meteo (`src/lib/weather.ts`) | `7a5d82d` |
  | Fedemedinilla/personal-radio#11 | `/fede`: cargar temas y recomendaciones | `21aac55` |
  | Fedemedinilla/personal-radio#14 | Job `e2e`: Playwright con axe, iPhone 15 emulado | `b7cac5b` |

- **En curso:** nada.
- **No empezado:**
  - Etapa 2 (radio-1 a radio-4): espera las listas.
    - Ya están el clima (#12), el contrato del guion (#13) y la carga de listas en `/fede` (#11), que es parte de radio-4.
    - Faltan el pipeline, la pestaña Radio con el reproductor y el botón manual.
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
11. **El buzón «Para Fede» es una columna de `notes`** (`recipient`: `board` o `fede`), no una tabla nueva. `notes` ya tiene RLS forzado sin políticas. Dos checks: al buzón solo le escribe ella, y una nota del buzón nunca entra a un episodio. Federico dio el OK el 16/12, solo como archivo.
12. **Umbrales del clima** (#12): calor desde 28 °C de sensación máxima y calor fuerte desde 32 °C; UV con la escala de la OMS. Son un criterio de la app, en constantes de `src/lib/weather.ts`.
13. **Topes del guion** (#13): la frase va hasta 110 caracteres contados como graphemes, como pide el SPEC. El título, las líneas, el resumen y el largo del diálogo tienen topes propios, en constantes de `src/lib/script.ts`. Las 650 a 800 palabras avisan, pero no rechazan.
14. **Playwright fijo en 1.63.0** (#14), la versión de los navegadores del contenedor. Un `overrides` en `package.json` alinea el `playwright-core` de `@axe-core/playwright`.

## Etapa 2: decisiones y avance (18 y 19/12)

Federico decidió el 18/12 que la etapa 2 avance sin las listas: los bloques 3 y 4 se saltean hasta que estén (`SPEC.md:44`).

| PR | Paso | Merge |
|---|---|---|
| Fedemedinilla/personal-radio#17 | Dependencias: gateway 0.2.0, tsx y PGlite | `5ede0d4` |
| Fedemedinilla/personal-radio#18 | Registro de gasto del gateway sobre Supabase (opción C), solo como archivo | `93b003d` |
| Fedemedinilla/personal-radio#19 | Pipeline: fuentes, guion por el gateway y guardado | `9ec286e` |
| Fedemedinilla/personal-radio#20 | Voz: cliente de Gemini TTS y D4 verificado | `eed628d` |
| Fedemedinilla/personal-radio#21 | Mezcla con loudnorm, bucket `episodes-audio` y `audio_path` | `697e3c8` |
| Fedemedinilla/personal-radio#22 | `build-episode` conecta voz, mezcla y subida | `50624f0` |
| Fedemedinilla/personal-radio#23 | Pestaña Radio: reproductor, Media Session y luz entre hojas (radio-3, diseno-5) | `66ca8f6` |
| Fedemedinilla/personal-radio#24 | Abrir en Radio los días de episodio | `a09be31` |
| (este PR) | Botón «Generar episodio ahora» y workflow del episodio (radio-4) | — |

Decisiones de Federico (19/12, vía el Manager):

1. **Registro de gasto:** las tablas del gateway se escriben con supabase-js y la service role, sin secret nuevo. Tope inicial: US$ 1 por episodio y US$ 10 por mes (`supabase/migrations/20261218000000_llm_ledger.sql:526`). El workflow va a llevar `concurrency`.
2. **Voz:** `gemini-3.8-flash-tts` con Aoede y Puck por ahora, en una constante fácil de cambiar (`src/lib/voice.ts:37`). Las voces definitivas las elige Federico escuchando en AI Studio antes del primer episodio real.
3. **Clave de Gemini del nivel pago**, porque en el gratis Google usa los datos para mejorar sus productos. La carga Federico, nunca por el chat.
4. **`audio_url` pasa a `audio_path`:** la columna guarda la ruta dentro del bucket privado y la app firma la dirección al mostrarla (`supabase/migrations/20261219000100_episodes_audio_path.sql:8`).
5. **Intro y outro:** ninguna por ahora. La mezcla las suma solo si existen en `assets/` del bucket.
6. **Un episodio aparece recién el día que sale** (`publish_date <= hoy` en Buenos Aires), aunque se genere la noche anterior (`src/lib/episodes.ts:18`).
7. **Abrir en Radio los días de episodio** se resuelve en el cliente, sin tocar el manifest ni el proxy. Abre sola en Radio solo si se cumplen las tres condiciones (`src/lib/open-radio.ts:21-25`):
   - la app está instalada, no en una pestaña de Safari;
   - es la primera vez del día: si después va a Notas, se queda ahí;
   - el episodio de hoy ya salió.
8. **Un guion fuera de largo dos veces sale igual, con un aviso** (`src/lib/episode-pipeline.ts:91`). Si es inválido dos veces, corta y no guarda nada.
9. **Sin `GEMINI_API_KEY`, el episodio sale sin audio** y lo avisa (`src/lib/episode-audio.ts:22`).
10. **El workflow del episodio arranca solo a mano** (`.github/workflows/episode.yml:6`), sin cron por ahora. Corre de a uno y un segundo pedido espera en vez de cortar el primero (`.github/workflows/episode.yml:21`). Los inputs entran por `env` y nunca se escriben en el shell (`.github/workflows/episode.yml:45`).
11. **Sin fecha, el botón arma el próximo día de episodio**, lo mismo que hace el script (`src/lib/episode-pipeline.ts:187`). La casilla «Rehacerlo aunque ya exista» manda `force` (`src/components/FedeEpisodeButton.tsx:24`). Si ya hay una corrida en cola o en curso, la ruta responde 409 y no dispara otra (`src/app/api/fede/episode/route.ts:17`).

Queda para después de este PR: la primera corrida real con las claves en los Secrets, y Web Push (paso 6).

Para usar el botón, Federico carga (nunca por el chat):
- en Vercel, `GITHUB_TOKEN` (fine-grained, solo este repo, solo `actions:write`) y `GITHUB_REPO` (`dueño/personal-radio`), que lee la ruta (`src/app/api/fede/episode/route.ts:16`);
- en los Secrets de GitHub, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY` y `GEMINI_API_KEY`.

[SIN VERIFICAR] El disparo real contra la API de GitHub: los tests usan respuestas armadas a mano. [SIN VERIFICAR] Todavía nada corrió contra Claude, Gemini, Supabase ni Open-Meteo reales.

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
- **Buzón (#9):**
  - `supabase/migrations/20261216000000_para_fede.sql` y `supabase/tests/database/para_fede.test.sql`;
  - `src/app/api/fede/inbox/route.ts`, `src/components/FedeInbox.tsx` y `src/app/fede/page.tsx`;
  - `src/lib/notes.ts`, `src/lib/types.ts` y `src/lib/validation.ts`;
  - `tests/para-fede-api.test.ts`.
- **Plan de la noche (#11 a #15):**
  - `src/lib/lists.ts`, `src/lib/list-labels.ts`, `src/components/FedeLists.tsx` y las rutas `src/app/api/fede/topics/` y `src/app/api/fede/recommendations/`;
  - `src/lib/weather.ts` y `tests/fixtures/open-meteo/`;
  - `src/lib/script.ts`;
  - `playwright.config.ts`, `e2e/` y el job `e2e` de `.github/workflows/ci.yml`;
  - `docs/prueba-iphone.md`;
  - tests: `tests/fede-lists.test.ts`, `tests/weather.test.ts` y `tests/script.test.ts`.

## Verificación

Medido sobre main en `b7cac5b`, con los seis PR de la noche adentro:

- `npx tsc --noEmit` → 0 errores.
- `npx eslint .` → 0 problemas.
- `npx vitest run` → 13 archivos, 144 tests, todos pasan.
- `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers npx playwright test` → 10 passed.
- `npm run build` → compila y genera las 16 páginas.
- `npm run test:db` → 9 archivos, 79 tests pgTAP, medido en #9. La noche no sumó migraciones.
- CI de main sobre `b7cac5b` → `app`, `db` y `e2e` success.

Desde #14, el job `e2e` de CI recorre las pantallas con axe en cada PR. Antes eso se hacía a mano con scripts sueltos.

## Próximos pasos

Lo hace Federico:

1. **Las listas de temas y recomendaciones** (SPEC §3, bloques 3 y 4) y el contexto personal para `settings.context_md`.
   - Se cargan desde `/fede`, nunca en el repo.
   - Listo cuando las listas están en la base y la etapa 2 arranca.
2. **Conectar el repo en Vercel.**
   - Listo cuando `gh api repos/Fedemedinilla/personal-radio/deployments` devuelve al menos un deploy de producción.
3. **Cargar las 5 claves en Vercel:** `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_ACCESS_TOKEN` (32 caracteres o más), `ADMIN_PIN` (4 dígitos) y `COOKIE_SECRET`.
   - Listo cuando la app publicada no responde 503 y `/?key=…` deja entrar.
4. **Aplicar las dos migraciones** a la base real, en este orden y antes del primer deploy, en una sesión dedicada y con su pedido explícito:
   1. `supabase/migrations/20261215000000_dia1_schema.sql`;
   2. `supabase/migrations/20261216000000_para_fede.sql`. Sin esta, `GET /api/notes` falla porque filtra por `recipient`.
   - Listo cuando `/fede` muestra el buzón y `GET /api/notes` responde 200.
5. **Prueba en un iPhone real** (diseno-6), siguiendo `docs/prueba-iphone.md`: instalar desde Safari, Pausa con la pantalla encendida, modo noche después de las 21, y «Reducir movimiento» activado.
   - Listo cuando cada punto de «Afirmaciones sin verificar» queda confirmado o con su arreglo.

Lo hace la próxima sesión, con las listas:

6. **Etapa 2:** pipeline del episodio, pestaña Radio con reproductor y Media Session, y el botón manual en `/fede`. El pipeline usa `fetchWeather` (#12) y `parseScript` (#13), y lee las listas que carga `/fede` (#11). Ahí entran también la luz entre hojas (diseno-5) y abrir en Radio los días de episodio.
   - Al elegir las notas para el guion, filtrar `author = 'ella'` **y `recipient = 'board'`**. Si no, el buzón entraría al prompt, y el check `notes_inbox_not_in_episode` haría fallar el paso a `included`.

## Riesgos y dudas abiertas

- No hay deploy: Vercel tiene 0 deployments. Ningún paso pudo verificar el deploy de producción. Cada paso del mapa lo dice en su detalle.
- La bienvenida y el modo noche guardan su «Ahora no» en localStorage. En navegación privada vuelven a aparecer, y es a propósito.

## Afirmaciones sin verificar

- [SIN VERIFICAR] Si iOS pasa la cookie de Safari a la app instalada. Si no la pasa, entra `/sin-acceso`.
- [SIN VERIFICAR] El Wake Lock de Pausa en un iPhone real. Solo se probó una versión simulada.
- [SIN VERIFICAR] Los nombres del menú de Safari en español: «Compartir» y «Agregar a inicio».
- [SIN VERIFICAR] La forma de las respuestas guardadas de Open-Meteo (`tests/fixtures/open-meteo/`): las armé a mano. Hay que compararlas con una llamada real antes del pipeline.

## Mapa del roadmap

- Archivo: `roadmap-2026/mapas/personal-radio/mapa-roadmap.html`.
- Artefacto: https://claude.ai/artifact/TA9Sa2ZnUR8TjG2nYveKZT
- Pasos que pasaron a verde: diseno-1, diseno-2, diseno-3, diseno-4, bienestar-1, bienestar-2, bienestar-3 y bienestar-4. La etapa 3 está completa.
- Estado: 14 hechos, 1 en espera (radio-1, las listas) y 9 pendientes.
- PRs del mapa: Fedemedinilla/roadmap-2026#66 a #73, todos mergeados.
