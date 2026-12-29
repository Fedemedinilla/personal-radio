# Traspaso · personal-radio · publicada en Vercel, falta el episodio real

## Notas privadas (29/12/2026)

- **Paso 1** (Fedemedinilla/personal-radio#56, mergeado en `6332da7`). El episodio ya no lee las notas de ella (`src/lib/episode-sources.ts`, prompt `episode@7`) y se sacó el buzón «Para Fede» de la app, la API y `/fede`. La base no cambia: `notes.recipient` queda sin uso.
- **Paso 2, este PR.** Las notas se cifran en el teléfono (`src/lib/vault.ts`, AES-GCM de 256 bits) con una clave de 24 letras y números que solo tiene ella. Al abrir la app, `src/components/PrivacyIntro.tsx` cuenta qué pasa con las notas.
- **La migración `20261229000000_private_notes.sql` ya está en la base real** desde el 29/12, con el OK de Federico. Sumó `note_vault` y `private_notes`, vacías, con RLS forzado y sin permisos para `anon` ni `authenticated`. No cambió ninguna tabla anterior.
- **Cómo se deshace.** `drop table public.private_notes; drop table public.note_vault;`. Con la versión nueva publicada, primero hay que volver atrás el deploy, y se pierden las notas cifradas.
- **La primera clave la tiene que crear ella.** Si Federico prueba en producción, después borra todo con «Perdí la clave» desde un navegador sin la clave.
- **Safari y la app instalada no comparten la clave.** Si la crea en Safari y después instala la app, la app se la pide.
- **Pendiente:** el 29/12 había una nota del tablero sin cifrar en la base real. No se leyó. Federico dice si es de prueba o hay que cifrarla.
- **Choque a decidir:** `docs/plan-voz.md` prevé leer y agregar notas por voz, y mandarle mensajes a Federico. Con esta decisión, eso las mandaría a Google.

### Decisiones

- En la pregunta de la privacidad de las notas se decidió por: todas privadas, sin excepción; la radio no las usa y se va «Para Fede» (Federico, en la sesión, 29/12/2026).
- En la pregunta de cómo entregarlo se decidió por: dos PR, primero sacar las notas de la radio y después el cifrado con el mensaje (Federico, en la sesión, 29/12/2026).
- En la pregunta de la migración de las notas cifradas se decidió por: aplicarla en la base real antes del merge del paso 2 (Federico, en la sesión, 29/12/2026).

## Deploy en Vercel (24/12/2026)

La app está publicada en https://personal-radio-tau.vercel.app con las 5 claves.

| Qué | Resultado | Cómo se sabe |
|---|---|---|
| Deploy de `main` (`89dd111`) | Status `Vercel` en success, 24/12 a las 03:58 de Buenos Aires | `gh api repos/Fedemedinilla/personal-radio/commits/89dd111/status` |
| Se entra con el link y `/fede` abre con su PIN | Anda | Lo probó Federico |
| GET sin la llave: 200 en `/` y `/fede`, 401 en `/api/episodes`, `/api/notes` y `/api/songs` | Los cinco dieron lo esperado, el 24/12 | Los corrió Federico desde su computadora. La red de la sesión del 24/12 rechaza `personal-radio-tau.vercel.app` |
| «Tus canciones» en Radio | Aparecen las 9 que subió Federico y todas suenan, el 24/12 | Lo probó Federico desde la computadora, entrando con el link |

Para repetir los GET, desde cualquier terminal (son GET, sin la llave):

```bash
for p in / /fede /api/episodes /api/notes /api/songs; do
  curl -s -o /dev/null -w "%{http_code} $p\n" "https://personal-radio-tau.vercel.app$p"
done
```

- **Un 401 no prueba que la ruta exista.** Sin la cookie, `src/proxy.ts` contesta 401 a cualquier dirección que empiece con `/api/`, salvo las dos públicas. El 401 confirma que la puerta anda. `GET /api/songs` quedó confirmada aparte: la lista de Radio sale de esa ruta y cargó.
- **`deployments` de GitHub sigue en 0** aunque la app esté publicada. Para saber si un commit se publicó, mirá el status `Vercel` del commit.

### Decisiones

- En la pregunta del deploy se decidió por: la app ya está publicada en Vercel desde el 24/12 con las 5 claves; Federico probó que se entra con el link y que `/fede` abre con su PIN (Federico, vía el Manager, 24/12/2026).
- En la pregunta de la integración de Supabase en Vercel se decidió por: no se agrega; las claves se cargaron a mano y la base es la que ya existe (Federico, vía el Manager, 24/12/2026).

### Lo que sigue, lo hace Federico

1. Elegir las voces.
2. Cargar `GITHUB_TOKEN` y `GITHUB_REPO` en Vercel.
3. Cargar las 4 claves en los Secrets de GitHub.
4. Hacer la prueba en el iPhone (`docs/prueba-iphone.md`).

## Reproductor y movimiento (24/12/2026)

- **Reproductor** (Fedemedinilla/personal-radio#49, `3ea24a3`): «Tus canciones» suma barra de posición, anterior y siguiente. El episodio usa la misma barra (`src/components/SeekBar.tsx`).
- **Movimiento sutil en toda la app** (Fedemedinilla/personal-radio#50, `b8af6bc`): botones, pantallas y notas. Se apaga con «Reducir movimiento».
- [SIN VERIFICAR] Los dos en un iPhone real: el arrastre de la barra y el hundido de los botones con el dedo.

En la pregunta de la luz entre hojas de Radio, que hoy no se ve porque la tapa el fondo, se decidió por: dejarla así (Federico, 24/12/2026).

## Documentales y estrenos en el episodio (radio-7, 24/12/2026)

- **Qué hace:** cuando no queda una recomendación de Federico sin usar, el episodio trae un documental de Wikipedia en español (`src/lib/documentary.ts`). Claude lee los resultados y elige, pide otra búsqueda o corta, hasta tres vueltas.
- **Por qué hace falta que lea:** el 24/12 Federico corrió la búsqueda sola desde su computadora. «medieval» trajo «Der ewige Jude», que es propaganda nazi.
- **Sin migración:** usa la tarea `episode-script` del registro de gasto, con `documentary@1` como versión del prompt, y cuenta para el mismo tope por episodio.
- [SIN VERIFICAR] La elección contra Claude real y el pedido con introducciones (`generator=search`): la red de la sesión no llega a Wikipedia. Se confirma en la primera corrida real.
- **Estrenos, los viernes** (`src/lib/premieres.ts`): Claude elige una película de las estrenadas en los últimos tres meses, para que ya se puedan ver por streaming. El 24/12 Federico probó una primera versión de la consulta a Wikidata: 39 filas y ninguna con fecha argentina. Por eso el guion no dice fecha ni dónde verla. La consulta es lenta y espera hasta 70 s.
- [SIN VERIFICAR] La versión final de esa consulta, que ordena por cantidad de Wikipedias y mira tres meses. Si falla, el bloque se saltea.
- **TMDB, frenado:** sus términos, según una cita de terceros (el texto oficial no se pudo abrir), no dejan usar los datos en apps con IA.

En la pregunta de cómo filtrar los documentales se decidió por: un paso donde Claude lee los resultados y busca de nuevo si hace falta (Federico, 24/12/2026).

En la pregunta de los estrenos se decidió por: no importan la fecha ni la plataforma (Federico, 24/12/2026).

En la pregunta de qué cine va se decidió por: películas y documentales populares y fáciles de ver, nada de cine de autor, indie ni rarezas antiguas (Federico, 24/12/2026). Es `MAINSTREAM_RULE` en `src/lib/documentary.ts`.

## Aviso de la mañana (despues-2, 24/12/2026)

- **Qué hace:** a las 7:30, los días de episodio, avisa a quien tocó «Activar avisos» en Radio. Si no hay episodio de ese día, no manda nada (`src/lib/morning-push.ts`).
- **Apagado hasta que Federico lo encienda:** los cinco pasos están en `docs/aviso-manana.md`. Sin migración: usa `push_subscriptions`, que ya está en la base.
- **Workflow propio** (`.github/workflows/morning-push.yml`), separado del episodio. El horario corre solo con la variable de repo `MORNING_PUSH` en `on`.
- **`public/sw.js` solo maneja avisos.** No guarda nada en caché, así que no puede dejar una versión vieja de la app.
- **Radio se actualiza sola** al volver a la app después de 10 minutos. Antes, abierta de fondo toda la noche, seguía mostrando el episodio anterior.
- [SIN VERIFICAR] La llegada a un iPhone real. El envío se probó contra un servicio de avisos simulado, con la firma y el cifrado reales.

En la pregunta de Web Push se decidió por: hacerlo ahora y dejarlo listo en un PR (Federico, 24/12/2026).

## Noche del 22/12/2026: auditoría, reproductor único y guía

Mergeados por el Manager con el OK de Federico el 22/12, con Squash. En la base real no se aplicó nada. Las seis ramas de código se probaron juntas antes: 451 tests unitarios, 72 e2e y 179 pgTAP.

| PR | Qué trae | Merge |
|---|---|---|
| Fedemedinilla/personal-radio#39 | PIN solo con el link, cupos y «Cerrar sesión» | `fe7501a` |
| Fedemedinilla/personal-radio#37 | voz-1: un solo reproductor para toda la app | `ae3c7f5` |
| Fedemedinilla/personal-radio#41 | Log público sin textos ajenos y notas como material (`episode@4`) | `ed19c4d` |
| Fedemedinilla/personal-radio#40 | Borrar una canción no deja el MP3 suelto | `6546cfd` |
| Fedemedinilla/personal-radio#42 | pgTAP que recorre toda la base y una migración sin aplicar | `7a6c3aa` |
| Fedemedinilla/personal-radio#43 | Cabeceras de seguridad y CSP | `3f4c750` |
| Fedemedinilla/personal-radio#38 | Guía del iPhone para el 25/12 (`docs/prueba-iphone.md`) | `1f37fdb` |
| Fedemedinilla/personal-radio#44 | Informe de la auditoría (`docs/auditorias/2026-12-22-seguridad.md`) | Abierto al escribir esto |

**Lo primero después del deploy es probar la CSP de #43:** una canción, un episodio y una subida desde `/fede` (`docs/prueba-iphone.md`, C3, E1 y E6). Los e2e simulan Supabase, así que un error ahí se ve recién en producción. Si algo se corta, el primer sospechoso es `src/lib/security-headers.ts`, y #43 se puede revertir solo.

Lo que cambia para quien siga:

- **`COOKIE_SECRET` necesita 32 caracteres o más.** Con menos, toda la app responde 503 (#39).
- **En un navegador nuevo, `/fede` pide antes el link de invitación** (#39).
- **La migración `20261222010000_permisos_y_purga_pin.sql` queda pendiente de aplicar** (#42). No es urgente. Necesita el pedido explícito de Federico, en una sesión dedicada.
- **Un arreglo a medias:** las lecturas de `src/lib/episode-sources.ts` se filtran en el log, pero sin el código del error. Conviene un PR chico que lo sume.
- **Los episodios no salen solos:** el workflow corre solo a mano, y la app dice que salen lunes, miércoles y viernes. Después del 25 hay que tocar el botón cada vez, o hacer después-1.
- **La app no tiene cómo borrar un episodio.** El de prueba se borra desde Supabase (`docs/prueba-iphone.md`, parte H).
- **`/fede` no tiene pantalla para las notas secretas ni para el contexto personal.** El episodio sale sin ellos.

### Decisiones de la noche

- En la pregunta de la fecha del regalo se decidió por: no hay una fija, lo ideal es el 25/12/2026 (Federico, vía el Manager, 22/12/2026).
- En la pregunta de qué va primero se decidió por: que la radio ande entera para el 25/12 sin voz, y la voz después (Federico, vía el Manager, 22/12/2026).
- En la pregunta de los requisitos previos de voz-0 se decidió por: están resueltos, y falta confirmar la versión exacta de iOS (Federico, vía el Manager, 22/12/2026).
- En la pregunta de la base real se decidió por: esta noche nada de Supabase real ni Vercel; la migración del #42 queda sin aplicar (Federico, vía el Manager, 22/12/2026).
- En la pregunta de cómo entregar la noche se decidió por: PR independientes desde main, sin encadenar, sin compartir archivos y de hasta 20 archivos cada uno (Federico, vía el Manager, 22/12/2026).

## Puesta en marcha (22/12/2026)

- **Base real creada:** proyecto «Personal Radio» en Supabase, plan gratuito, `us-east-1`. Las seis migraciones están aplicadas, en orden y de a una.
- **Verificado en la base:**
  - el MD5 del SQL aplicado coincide con el de cada uno de los seis archivos aplicados;
  - 13 tablas, las 13 con RLS forzado, sin políticas y sin permisos para `anon` ni `authenticated`;
  - los buckets `episodes-audio` y `songs-audio` son privados, solo `audio/mpeg` y hasta 20 MB.
- **Ojo con las versiones:** la base registró cada migración con la hora en que se aplicó (`20261222051345` a `20261222051626`), no con la del nombre del archivo. No uses `supabase db push` sin reparar antes ese historial: querría aplicarlas otra vez.
- **La red de esa sesión llegaba a Supabase y a Vercel.** La del 24/12 no llega a la app publicada. No hay conector de Vercel: esa parte la hace Federico desde el navegador.
- **Falta:** el primer episodio y la prueba en el iPhone. Las canciones ya están cargadas. Vercel quedó conectado el 24/12, con los GET en producción hechos.
- **Plan nuevo:** manejar la radio por voz, en `docs/plan-voz.md`. voz-1 está mergeado (#37); el resto arranca después del 25/12.

### Decisiones

- En la pregunta de aplicar las migraciones se decidió por: sí, en la sesión dedicada del 22/12 y con pedido explícito (Federico, vía el Manager, 22/12/2026).
- En la pregunta de la subida de audio se decidió por: los MP3 suben directo a Storage con subida firmada, nunca por una ruta de Vercel (Federico, vía el Manager, 22/12/2026).
- En la pregunta de radio-7 se decidió por: sin noticias por ahora (Federico, vía el Manager, 22/12/2026). El 24/12 la reemplazó por documentales y estrenos, más arriba.
- En la pregunta de la voz se decidió por: las 13 decisiones de `docs/plan-voz.md`, con un registro de funciones fácil de ampliar como requisito de la primera versión (Federico, en la sesión, 22/12/2026).

## Lo anterior

22/12/2026 · Mergeado hasta #33: la etapa 2 con las fuentes reales (radio-5 y radio-6), el tema de noche (diseno-7) y «Tus canciones» (radio-8). Todo lo del código está. Lo que falta es de Federico: Vercel, las claves, las seis migraciones, la primera corrida real, subir las canciones y la prueba en un iPhone (diseno-6). Web Push no arranca hasta que Federico lo pida.

Del 19 al 22/12 entraron #27 a #33 (tabla «Del 19 al 22/12», más abajo).

Antes, el 17/12, quedó completa la etapa 3 con el buzón «Para Fede» (#9), y entraron #10 a #15 con lo que la etapa 2 iba a usar.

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

- **Etapa 2:** ver la tabla de «Etapa 2: decisiones y avance», más abajo. radio-2, radio-3, radio-4 y diseno-5 están en verde.
- **En curso:** la puesta en marcha. Vercel está conectado desde el 24/12; faltan las claves del episodio y la primera corrida real.
- **No empezado:**
  - radio-1 sigue «en espera»: las listas de temas y recomendaciones. El episodio sale igual sin ellas.
  - Prueba en iPhone real (diseno-6): la hace Federico. La app ya está publicada.
  - Etapa 5: después-3 y después-4. No se arrancan sin el pedido de Federico.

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
15. **Tema de noche en toda la app** (direcciones 1 y 4 del informe de estética, elegidas por Federico el 19/12): de 21 a 5 en Buenos Aires, Notas, Radio y Pausa pasan al bosque `#14201a` con ámbar `#e6a95c` de acento. De día no cambia. El bosque sigue siendo naturaleza (D11) y el ámbar es la luz de la noche, sin blancos ni azules de fondo. Un script en línea pone `data-theme` antes de pintar (`src/lib/theme.ts`) y `ThemeSync` lo revisa cada minuto. `/fede` queda de día.
16. **Fuentes reales del episodio** (Federico, 20/12): se mantienen el magazine y los 5 minutos. Se suman noticias livianas y el dato curioso se busca solo. Probado el 20/12 desde la sesión: Wikipedia en español (búsqueda, 200), el feed «un día como hoy» (200, 67 hechos el 21/12) y el RSS de Google News (200, 100 titulares). Ninguna pide clave. Después, el 20/12, revisé los términos de Google News y no lo permiten (ver la decisión 17). Wikipedia devolvió un 429 a un pedido seguido: hace falta User-Agent propio y pocos pedidos.
17. **Sin noticias por ahora** (Federico, 20/12): radio-7 no lleva código. Lo que se revisó el 20/12:
    - El feed de Google News lo prohíbe. Su `<copyright>` dice «solely for the purpose of rendering Google News results within a personal feed reader for personal, non-commercial use. Any other use of the feed is expressly prohibited.» Los términos de Google (policies.google.com/terms) dicen sobre un artículo que aparece en Google News: «You may not use this content without that person or organization's permission».
    - El feed destacado de Wikipedia en español no trae noticias: solo `mostread`, `image` y `onthisday`.
    - `Portal:Actualidad` no se edita desde el 30/03/2022.
    - Wikinoticias tiene licencia CC BY 4.0, pero Wikimedia anunció el cierre de todas sus ediciones.
    - En los primeros 40.000 caracteres del RSS de Infobae no hay términos de reuso; el resto no se leyó [SIN VERIFICAR].
    - Lo más leído de Wikipedia (`mostread`) responde, pero son tendencias y no noticias, mezcladas con política y crímenes.
    - Se retoma si aparece una fuente de noticias que permita este uso.
18. **Tus canciones** (radio-8, Federico, 22/12): las canciones que Federico hizo con Suno van en una playlist en Radio, debajo del episodio. Nunca pasan por el repo ni por el chat: él las baja en MP3 y las sube desde `/fede`.
    - Tabla `songs` con RLS forzado sin políticas y bucket privado `songs-audio`, solo `audio/mpeg` y hasta 20 MB (`supabase/migrations/20261222000000_songs.sql`).
    - La subida no pasa por Vercel, que corta los pedidos en 4,5 MB. El servidor crea la canción pendiente y firma una dirección de subida (`src/lib/songs.ts`, `createSongUpload`). El navegador sube el MP3 y después se confirma; la ruta revisa que el archivo esté (`markSongReady`). Ella ve solo las listas (`listReadySongs`, `GET /api/songs`).
    - Los títulos no se escriben en ningún log.

## Del 19 al 22/12: fuentes reales, tema de noche y canciones

CI de la rama base sobre `20b22c1`: `app`, `db` y `e2e` success.

| PR | Paso | Merge |
|---|---|---|
| Fedemedinilla/personal-radio#27 | Tema de noche en toda la app, bosque con ámbar (diseno-7, decisión 15) | `db3580b` |
| Fedemedinilla/personal-radio#28 | Plan de las fuentes reales del episodio (decisión 16) | `964ea82` |
| Fedemedinilla/personal-radio#29 | Dato curioso desde Wikipedia (radio-5) | `2efba12` |
| Fedemedinilla/personal-radio#30 | Efemérides desde Wikipedia, sin hechos pesados (radio-6) | `3592484` |
| Fedemedinilla/personal-radio#31 | Sin noticias por ahora (radio-7, decisión 17) | `f15a54c` |
| Fedemedinilla/personal-radio#32 | «Tus canciones», la playlist de Suno en Radio (radio-8, decisión 18) | `b498ade` |
| Fedemedinilla/personal-radio#33 | Traspaso con radio-8 mergeado | `20b22c1` |

Archivos de radio-8:
- base: `supabase/migrations/20261222000000_songs.sql` y `supabase/tests/database/songs.test.sql`;
- lógica: `src/lib/songs.ts` y `src/lib/playlist.ts`, más los tipos en `src/lib/types.ts` y los esquemas en `src/lib/validation.ts`;
- rutas: `src/app/api/fede/songs/` (con `[id]`, `[id]/ready` y `order`) y `src/app/api/songs/route.ts`;
- pantallas: `src/components/RadioSongs.tsx`, `src/components/FedeSongs.tsx`, `src/components/RadioScreen.tsx`, `src/components/RadioPlayer.tsx` y `src/app/fede/page.tsx`;
- tests: `tests/songs.test.ts`, `tests/playlist.test.ts`, `e2e/songs.spec.ts`, y `delete` en `tests/support/pglite-supabase.ts`;
- docs: `SPEC.md` (§2, §4, §5.1 y §6) y este traspaso.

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
| Fedemedinilla/personal-radio#25 | Botón «Generar episodio ahora» y workflow del episodio (radio-4) | `8086a42` |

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
8. **Un guion fuera de largo dos veces sale igual, con un aviso** (`src/lib/episode-pipeline.ts`). Si es inválido dos veces, corta y no guarda nada.
9. **Sin `GEMINI_API_KEY`, el episodio sale sin audio** y lo avisa (`src/lib/episode-audio.ts:22`).
10. **El workflow del episodio arranca a mano o por horario** (`.github/workflows/episode.yml:6`). El horario está apagado hasta que `EPISODE_AUTO` valga `on`, después del primer episodio real (`docs/episodio-automatico.md`). Corre de a uno y un segundo pedido espera en vez de cortar el primero (`.github/workflows/episode.yml:26`). Los inputs entran por `env` y nunca se escriben en el shell (`.github/workflows/episode.yml:51`).
11. **Sin fecha, el botón arma el próximo día de episodio**, lo mismo que hace el script (`nextEpisodeDate` en `src/lib/episode-date.ts:19`). La casilla «Rehacerlo aunque ya exista» manda `force` (`src/components/FedeEpisodeButton.tsx:24`). Si ya hay una corrida en cola o en curso, la ruta responde 409 y no dispara otra (`src/app/api/fede/episode/route.ts:17`).

CI de main sobre `8086a42`: `app`, `db` y `e2e` success. Queda la primera corrida real con las claves. Web Push (paso 6) espera el pedido de Federico.

Para usar el botón, Federico carga (nunca por el chat):
- en Vercel, `GITHUB_TOKEN` (fine-grained, solo este repo, solo `actions:write`) y `GITHUB_REPO` (`dueño/personal-radio`), que lee la ruta (`src/app/api/fede/episode/route.ts:16`);
- en los Secrets de GitHub, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY` y `GEMINI_API_KEY`.

[SIN VERIFICAR] El disparo real contra la API de GitHub: los tests usan respuestas armadas a mano. [SIN VERIFICAR] El episodio todavía no corrió contra Claude, Gemini, Supabase ni Open-Meteo reales. Las canciones sí andan con el Supabase real desde el 24/12.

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

Medido en radio-8 (rama de #32, punta `882ff11`, que entró como `b498ade`):

- `npm run test:db` → 13 archivos, 136 tests pgTAP, PASS.
- `npm test` → 28 archivos, 320 tests, todos pasan.
- `npx tsc --noEmit` → 0 errores. `npm run lint` → 0 problemas.
- `npm run build` → compila.
- `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers npx playwright test --trace off` → 30 passed.
- CI de la rama base sobre `20b22c1` → `app`, `db` y `e2e` success. `deployments` → 0.

Antes, de la noche del 17/12:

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
   - No bloquean: sin ellas el episodio sale igual y se saltean los bloques 3 y 4.
   - Listo cuando las listas están en la base y radio-1 sale de «en espera».
2. **Hecho el 24/12: conectar el repo en Vercel.**
   - El status `Vercel` de `89dd111` está en success.
3. **Hecho el 24/12: cargar las 5 claves en Vercel:** `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_ACCESS_TOKEN` (32 caracteres o más), `ADMIN_PIN` (4 dígitos, al azar) y `COOKIE_SECRET` (32 caracteres o más).
   - Listo cuando la app publicada no responde 503 y `/?key=…` deja entrar.
4. **Hecho el 22/12: aplicar las seis migraciones** a la base real, en este orden y antes del primer deploy, en una sesión dedicada y con su pedido explícito:
   1. `supabase/migrations/20261215000000_dia1_schema.sql`;
   2. `supabase/migrations/20261216000000_para_fede.sql`. Sin esta, `GET /api/notes` falla porque filtra por `recipient`;
   3. `supabase/migrations/20261218000000_llm_ledger.sql`, el registro de gasto con los topes;
   4. `supabase/migrations/20261219000000_episodes_audio_bucket.sql`, el bucket privado del audio;
   5. `supabase/migrations/20261219000100_episodes_audio_path.sql`, el paso de `audio_url` a `audio_path`;
   6. `supabase/migrations/20261222000000_songs.sql`, la tabla y el bucket de «Tus canciones» (radio-8). Sin esta, Radio no muestra canciones y la subida de `/fede` falla; el episodio anda igual.
   - Listo cuando `/fede` muestra el buzón, `GET /api/notes` responde 200 y `GET /api/episodes` responde 200.
5. **Prueba en un iPhone real** (diseno-6), siguiendo `docs/prueba-iphone.md`: instalar desde Safari, Pausa con la pantalla encendida, modo noche después de las 21, y «Reducir movimiento» activado.
   - Listo cuando cada punto de «Afirmaciones sin verificar» queda confirmado o con su arreglo.

6. **Las claves del episodio**, nunca por el chat:
   - en Vercel, `GITHUB_TOKEN` (fine-grained, solo este repo, solo `actions:write`) y `GITHUB_REPO`, para el botón de `/fede`;
   - en los Secrets de GitHub, `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ANTHROPIC_API_KEY` y `GEMINI_API_KEY` (nivel pago);
   - antes, elegir las dos voces en AI Studio y avisar para cambiar `DEFAULT_VOICE_CONFIG` (`src/lib/voice.ts:37`).
   - Listo cuando el botón «Generar episodio ahora» responde «Listo, se está generando» y no un error.
7. **La primera corrida real del episodio**, desde el botón o desde Actions (workflow «Episodio»).
   - Listo cuando la corrida termina en success, el episodio aparece en Radio el día que sale y el audio suena.
   - Ahí se confirman o se arreglan los [SIN VERIFICAR] de Claude, Gemini, Supabase Storage y Open-Meteo.

Lo hace la próxima sesión, con el plan aprobado por Federico (un PR por paso, tests en rojo primero):

8. **radio-5, dato curioso desde Wikipedia.** Mergeado (#29, 2efba12): `src/lib/wikipedia.ts`, con el tema de `topics` o uno de `GENERIC_TOPICS`. Sin artículo, el bloque se saltea. `PROMPT_VERSION` es `episode@2`.
9. **radio-6, efemérides desde Wikipedia.** Mergeado (#30, 3592484): `src/lib/onthisday.ts`, con un filtro de hechos pesados que mira también las páginas enteras. Hasta cinco hechos y `PROMPT_VERSION` `episode@3`.
10. **radio-7:** las noticias quedaron descartadas (decisión 17). En su lugar van documentales y estrenos de cine, mergeados (#51, 8844daf, y #52, 7880982).
11. **radio-8, Tus canciones** (decisión 18): hecho. Mergeado (#32, b498ade) y probado en producción el 24/12: Federico subió 9 canciones desde `/fede` y todas suenan en Radio desde la computadora. Falta escucharlas en el iPhone, que va en diseno-6.

Federico los pidió el 24/12. Cada uno tiene su PR y queda apagado hasta que él lo encienda:

12. **El episodio automático** (después-1), Fedemedinilla/personal-radio#53, y **el aviso de la mañana** (después-2), Fedemedinilla/personal-radio#54.

## Riesgos y dudas abiertas

- Hay deploy desde el 24/12 y los GET sin la llave dan lo esperado. Con la llave, las canciones cargan y suenan. Falta ver un episodio. Ver «Deploy en Vercel», arriba.
- La bienvenida y el modo noche guardan su «Ahora no» en localStorage. En navegación privada vuelven a aparecer, y es a propósito.

## Afirmaciones sin verificar

- [SIN VERIFICAR] Que la CSP de #43 deje sonar el audio y subir canciones en iOS real. En la computadora, contra el Supabase real, anda desde el 24/12.
- [SIN VERIFICAR] Que con la pantalla bloqueada la canción siguiente arranque sola (#37). Los e2e corren en Chromium.
- [SIN VERIFICAR] Que borrar de Storage un archivo inexistente no dé error (#40).

- [SIN VERIFICAR] Si iOS pasa la cookie de Safari a la app instalada. Si no la pasa, entra `/sin-acceso`.
- [SIN VERIFICAR] El Wake Lock de Pausa en un iPhone real. Solo se probó una versión simulada.
- [SIN VERIFICAR] Los nombres del menú de Safari en español: «Compartir» y «Agregar a inicio».
- Confirmado el 24/12: la subida firmada de Storage acepta el PUT del navegador sin la cabecera `apikey`. Las 9 canciones subieron así.
- [SIN VERIFICAR] La forma de las respuestas guardadas de Open-Meteo (`tests/fixtures/open-meteo/`): las armé a mano. Hay que compararlas con una llamada real antes del pipeline.

## Mapa del roadmap

- Archivo: `roadmap-2026/mapas/personal-radio/mapa-roadmap.html`.
- Artefacto: https://claude.ai/artifact/TA9Sa2ZnUR8TjG2nYveKZT
- Pasos que pasaron a verde: diseno-1 a diseno-5 y diseno-7, bienestar-1 a bienestar-4, y radio-2 a radio-6.
- Al 24/12 a la noche: 33 hechos, 2 en PR (después-1 y después-2), 1 en espera (radio-1) y 8 pendientes. Suman base-6, radio-7, radio-8, radio-9 (el reproductor) y diseno-8 (el movimiento).
- Antes, en la rama base de roadmap-2026 (`cfc62b1`): 21 hechos, 1 en PR (radio-8, que espera el deploy), 2 en espera (radio-1, las listas; radio-7, sin noticias) y 5 pendientes (diseno-6 y después-1 a después-4).
- PRs del mapa: Fedemedinilla/roadmap-2026#66 a #73, más #81, #85, #86 y #88 a #92, todos mergeados (#82 a #84 y #87 son de otro repo). Después, #99 (radio-6 y radio-7) y #107 (radio-8), también mergeados.
