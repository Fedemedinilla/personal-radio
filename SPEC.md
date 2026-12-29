# SPEC.md · Radio privada y tablero de notas (PWA)

Versión 3 (16/12/2026). Parte del borrador que armó Gemini y suma las decisiones de Federico del 15/12 y del 16/12. Las del 16/12 son el bienestar liviano, el sistema visual y la línea de diseño de naturaleza. Donde las versiones no coinciden, vale esta.

## 1. Qué es

Una PWA para instalar en la pantalla de inicio de un iPhone (Safari, iOS 16.4 o posterior). Junta dos cosas en una sola pantalla:

1. **Un tablero de notas rápidas** al estilo de Sticky Notes de Windows, con su paleta y una frase del día escrita por la IA.
2. **Una radio privada** los lunes, miércoles y viernes: un episodio de unos 5 minutos, con dos conductores, que se genera la noche anterior.

El repo es **público**. Por eso ningún archivo lleva el nombre de la destinataria ni datos personales suyos: todo lo personal (temas, recomendaciones, notas, contexto) se carga desde `/fede` y vive en Supabase.

## 2. Decisiones

- **D1 · PWA propia.** Sin bots de WhatsApp ni Telegram: las notas y el audio van en una sola app.
- **D2 · Cron en GitHub Actions.** El repo es público para que Actions corra gratis. `scripts/build-episode.ts` corre domingos, martes y jueves a las 22:07 ART (`7 1 * * 1,3,5` UTC), solo si la variable del repo `EPISODE_AUTO` vale `on` (`docs/episodio-automatico.md`). El aviso de la mañana sale lunes, miércoles y viernes a las 07:30 ART (`30 10 * * 1,3,5` UTC). Los dos se pueden correr a mano: el episodio acepta `date` y `force`; el aviso, solo `test`.
- **D3 · Claude por el gateway.** Toda llamada a Claude pasa por `@fedemedinilla/claude-gateway` (npm, del toolkit), con tope de gasto por episodio y por mes. El modelo es `claude-sonnet-5-5`, con salida estructurada validada con zod. Nadie importa `@anthropic-ai/sdk` directo.
- **D4 · Voz con Gemini.** Gemini TTS en modo multi-speaker, con dos voces, por REST (`v1beta/interactions`). Verificado el 19/12/2026 en la documentación de Google: el modelo del borrador (`gemini-2.5-flash-preview-tts`) ya no figura; se usa `gemini-3.8-flash-tts`. Aoede y Puck siguen entre las voces prearmadas. Para el acento rioplatense puede hacer falta una voz de la biblioteca extendida o una diseñada: la elige Federico escuchando en AI Studio (`src/lib/voice.ts`). `ffmpeg` normaliza (`loudnorm=I=-16:TP=-1.5:LRA=11`) y suma intro y outro si existen.
- **D5 · Next.js en Vercel y Supabase.** Postgres más los buckets privados `episodes-audio` y `songs-audio`. Vercel publica desde GitHub. Supabase y Vercel están bloqueados en las sesiones de Claude: la base se arma con migraciones en `supabase/migrations/`, y nadie aplica nada a la base real sin el pedido de Federico.
- **D6 · Acceso sin fricción.**
  - `/` entra con un link de invitación (`?key=...`). El token se guarda en una cookie `HttpOnly` de 365 días y **se borra de la dirección** con un redirect apenas se guarda.
  - `/fede` pide un PIN de 4 dígitos, **con límite de intentos** (por ejemplo, 5 por hora y por IP, guardado en la base). En un navegador nuevo se abre antes el link de invitación: sin esa cookie, el PIN no se prueba.
- **D7 · El calendario es opcional y arranca apagado.** En `/fede` hay un interruptor «Usar calendario». Si algún día se prende, lee solo el calendario que figure en `settings` (uno personal).
- **D8 · Primero el MVP** (ver §6).
- **D9 · Bienestar liviano, sin obligaciones.** Solo entran funciones que caben en el tablero o en la radio, o que no le piden nada a ella. No hay rachas, ni contadores que se reinician, ni avisos que ella no pidió. Ningún texto promete efectos clínicos.
- **D10 · Nada íntimo en la base.** Federico puede leer toda la base con la service role, así que la app no guarda su ánimo, diarios emocionales ni registros de bienestar. Si algún día hace falta algo así, se queda solo en el teléfono.
- **D12 · Las notas de ella son privadas** (Federico, 29/12/2026). No entran al episodio, no se mandan a Claude ni a Google y no hay buzón «Para Fede». Se cifran en su teléfono con una clave que solo tiene ella (`src/lib/vault.ts`), y el servidor guarda texto que no puede leer. Si la pierde, no se recuperan. Lo que se ve desde afuera es cuántas notas hay, cuándo se crearon y su tamaño redondeado. El límite es que la app la publica Federico: la protección vale mientras el código sea este.
- **D11 · Naturaleza y verde.** La app tiene que sentirse como naturaleza, en el color, las ilustraciones y el movimiento (§5.2 y §6, etapa 4). Las ilustraciones son propias, en SVG, y las animaciones son livianas y respetan «Reducir movimiento».

## 3. Contenido del episodio

Son unos 5 minutos, entre 650 y 800 palabras, en castellano rioplatense.

| # | Bloque | Fuente |
|---|---|---|
| 1 | El clima y qué ponerse, con sensación térmica y UV | Open-Meteo, CABA (-34.6037, -58.3816): `apparent_temperature`, `temperature_2m_max/min`, `uv_index_max`, `sunset` |
| 2 | Un dato curioso de un tema que le guste | El tema sale de `topics` (la carga Federico en `/fede`) o, si no hay, de una lista genérica en el código. El dato sale del artículo de Wikipedia en español sobre ese tema (radio-5) |
| 3 | Una recomendación (canción, libro, peli, lugar) o un documental | Primero, lo que Federico cargó en `recommendations` y no salió. Si no queda nada sin usar, un documental de Wikipedia en español sobre uno de los `topics` (radio-7) |
| 3b | Los viernes, una película estrenada en los últimos tres meses | Wikidata y su artículo de Wikipedia en español (radio-7) |
| 4 | Qué pasó un día como hoy, o un dato del día | Feed «un día como hoy» de Wikipedia en español, sin hechos pesados (radio-6) |
| 4b | Un momento lindo para saborear: una invitación corta a fijarse en algo agradable del día, o un rato de asombro (mirar el cielo al atardecer, una canción) | Claude, con el clima y la hora del atardecer |
| 5 | El guiño sorpresa al cierre | Notas `author = 'fede'` pendientes |

- Si un bloque no tiene datos, se saltea. El episodio sale igual.
- **El documental lo elige Claude leyendo los resultados** (`src/lib/documentary.ts`). El código busca en Wikipedia y Claude elige uno, pide otra búsqueda o corta, hasta tres vueltas. Tiene que ser popular y fácil de ver. Quedan afuera el cine de autor, las rarezas, la propaganda, el negacionismo y lo violento. Si ninguno sirve, vuelve la recomendación que hace más que no sale. El elegido queda en `recommendations` como usado, así no se repite.
- **El estreno lo elige Claude** con un criterio parecido (`src/lib/premieres.ts`), o ninguno. Wikidata no trae la fecha argentina, así que el guion no dice fecha ni dónde verla.
- El calendario (D7) es un bloque más, y solo se suma si el interruptor está prendido.
- Nada del trabajo.
- Con calor fuerte o UV alto, el bloque 1 dice qué hacer (agua, sombra, horario) sin alarmar.
- El bloque 5b no es gratitud obligatoria ni autoayuda. Si el día viene mal, se saltea.
- Los bloques 3 y 5 usan solo el texto de su fuente: Claude no agrega datos de memoria. Si la fuente falla, el bloque se saltea.
- La sesión no inventa los gustos de la destinataria. Los bloques 3 y 4 necesitan las listas de Federico: pedíselas antes del día 2.

### Contrato del guion

```ts
export interface ScriptPayload {
  title: string;          // "Edición lunes: arrancamos livianos"
  daily_phrase: string;   // máx. 110 caracteres, cálida e ingeniosa, sin autoayuda
  summary_md: string;     // resumen para leer en la app
  dialogue: Array<{ speaker: 'HostA' | 'HostB'; text: string }>;
}
```

- **Estilo:** rioplatense natural (vos, tenés, fijate), sin lunfardo forzado. Prohibidas las frases hechas de IA («en el vertiginoso mundo de hoy», «brillar con luz propia»). Antes de cerrar el prompt, pasalo por `slop-lint` del toolkit.
- **Conductores:** HostA es la energía organizada y práctica; HostB es cómplice, con humor seco y atento a los detalles.

## 4. Base de datos

Va en `supabase/migrations/`, con RLS en cada tabla y un test pgTAP por tabla: un rol que entra y uno que no. Todo el acceso pasa por las rutas de la API con la service role.

- `notes`: `id`, `content`, `color` (`butter`, `blush`, `sage`, `sky`, `lavender`), `author` (`ella`, `fede`), `status` (`pending`, `included`, `done`), `episode_id`, `created_at`, `updated_at`.
- `episodes`: `id`, `publish_date` (única), `title`, `daily_phrase`, `audio_path` (ruta en el bucket privado `episodes-audio`), `duration_sec`, `summary_md`, `script_json`, `created_at`.
- `push_subscriptions`: `id`, `endpoint` (único), `subscription`, `created_at`.
- `topics` (nueva): `id`, `topic`, `last_used_at`. Se rotan: primero el que hace más tiempo que no se usa.
- `recommendations` (nueva): `id`, `kind` (`song`, `book`, `film`, `place`), `title`, `note`, `used_at`.
- `settings` (nueva, una fila): `use_calendar` (boolean, `false`), `calendar_id`, `context_md` (el contexto personal que lee el prompt).
- `pin_attempts` (nueva): `ip_hash`, `attempted_at`, para el límite de D6.
- `songs` (radio-8): `id`, `title`, `note`, `audio_path` (ruta en el bucket privado `songs-audio`, solo MP3 y hasta 20 MB), `duration_sec`, `position`, `status` (`pending`, `ready`), `created_at`. Ella ve solo las `ready`.

- `note_vault` (D12, una fila): `id`, `key_check`, `created_at`. Sirve para comprobar la clave de las notas. La clave nunca llega al servidor.
- `private_notes` (D12): `id`, `vault_id`, `payload` (el texto, el color y si está hecha, cifrados), `created_at`. Al borrar la clave se borran sus notas.

`notes` queda solo para la sorpresa de Fede (`author = 'fede'`). Ninguna ruta de la app la muestra antes de que salga en el episodio.

## 5. Pantallas

### 5.1 Estructura

Una barra fija abajo con tres pestañas, respetando el safe area: **Notas**, **Radio** y **Pausa**. Los días de episodio, la app abre en Radio.

- **Mensaje de privacidad (D12):** lo primero que se ve al abrir la app, una sola vez. Dice qué pasa con las notas. Cada frase tiene que ser cierta con el código como está.
- **Notas (`/`):** el tablero.
  - **La clave (D12):** la primera vez la app la muestra y pide guardarla. En otro teléfono la pide. «Perdí la clave» borra las notas y empieza de nuevo. «Ver mi clave» queda al pie.
  - Las notas llevan los cinco colores y un borde superior más oscuro. Se pueden marcar como hechas, cambiar de color y borrar.
  - **Modo noche:** después de las 21, una tarjeta invita a anotar lo de mañana con el primer paso de cada cosa. La pantalla es oscura y cálida y cierra con «Listo, a dormir». Las notas quedan en el tablero.
- **Radio:** la frase del día, el reproductor y el acordeón «Ver resumen escrito», más los episodios anteriores.
  - **Reproductor:** reproducir, pausar, ±15 s, velocidad 1x / 1.25x / 1.5x y una barra táctil.
  - **Media Session API** sobre un `<audio>` (no Web Audio), para que en la pantalla bloqueada aparezcan el título y los controles.
  - **Tus canciones** (radio-8): debajo del episodio, la playlist de las canciones que hizo Federico. Sus mandos quedan a la vista al recorrer la lista: la posición, con una barra para adelantar, anterior, play y siguiente. Al terminar una pasa a la siguiente, con siguiente y anterior en la pantalla bloqueada. El episodio y una canción nunca suenan a la vez. Sin canciones, la sección no aparece. Ella solo escucha.
  - **Aviso de la mañana** (despues-2): al pie de Radio, una tarjeta con «Activar avisos». El permiso se pide solo con ese toque, y se apaga desde el mismo lugar. Avisa los días de episodio, si el episodio existe. Sin las claves VAPID cargadas, o en una pestaña de Safari, la tarjeta no aparece. Encenderlo: `docs/aviso-manana.md`.
- **Pausa:** el suspiro cíclico, con dos tomas de aire por la nariz y una exhalación larga por la boca.
  - Dos modos: 5 minutos, o un rescate de 1 minuto.
  - Lleva el aviso «si te mareás, pará» y usa la Screen Wake Lock API mientras dura.
  - No guarda nada.
- **Bienvenida:** aparece solo si la app se abre en una pestaña de Safari y no instalada. Son tres pasos para agregarla a la pantalla de inicio. Los avisos no se piden acá.
- **`/sin-acceso`:** permite pegar el link de invitación.
- **`/fede`:**
  - notas secretas;
  - listas de temas y recomendaciones;
  - «Tus canciones»: subir un MP3, ordenarlas y borrarlas. El archivo sube directo a Storage con una dirección firmada, porque Vercel corta los pedidos de más de 4,5 MB;
  - el interruptor del calendario y el contexto personal;
  - los últimos episodios con su `script_json`;
  - el botón «Generar episodio ahora» (`POST /api/trigger`, `workflow_dispatch`).
- **iPhone:** `min-h-dvh` en vez de `100vh`, `env(safe-area-inset-*)`, inputs de 16 px como mínimo, toques de 44 px como mínimo y un manifest con `"display": "standalone"` más los meta tags de Apple.

### 5.2 Sistema visual

- **Color de día:**
  - Papel `#FAF7F2`, tinta `#2B2A28` y gris suave `#6B675F` (5,2:1 sobre papel; el `#77736B` de hoy no llega a 4,5:1).
  - Las cinco notas son butter, blush, sage, sky y lavender, con su borde más oscuro.
  - Cada pestaña tiene un color: Notas es butter, Radio es sky y Pausa es sage.
- **Color de noche:** de 21 a 5 (hora de Buenos Aires) toda la app (Notas, Radio y Pausa) pasa al bosque de noche, con el ámbar como acento. Sin blancos puros ni azules de fondo; las notas conservan su tono, oscurecido. `/fede` queda siempre de día.
- **Tipografía:** Fraunces 600 para la frase del día y los títulos (28 a 40 px). Plus Jakarta Sans para el resto: cuerpo de 16 a 17 px y etiquetas de 13 px como mínimo.
- **Forma:** radio de 16 en las tarjetas, botones en forma de píldora, el borde superior de 8 px y sin sombras fuertes. Espacios en escala de 4, 8, 12, 16, 24 y 32.
- **Movimiento:** lento y orgánico (D11). Con «Reducir movimiento» se apaga y se cambia por estados quietos. Sin vibraciones.
  - Todo lo que se toca se hunde apenas (4%, o 1,5% si ocupa todo el ancho): baja en 90 ms y vuelve en 420 ms. Pantallas, tarjetas y avisos aparecen en unos 400 ms.
  - Ninguna animación bloquea el toque siguiente. Las reglas están en `src/app/globals.css` y valen para cualquier botón nuevo.
- **Voz:** voseo y frases cortas, sin autoayuda ni frases hechas. Todo pasa por `slop-lint`.
- **Naturaleza (D11):** el verde es el acento de la app. Los tokens están en `src/app/globals.css` y `tests/palette.test.ts` controla su contraste:
  - `leaf` `#2F6B3F`: botones y acciones, con texto en papel encima (6:1).
  - `leaf-deep` `#1F4A2B`: texto verde, foco visible y estado presionado.
  - `moss` `#6F8F3D`: íconos y decoración, nunca texto (3:1 o más).
  - `fern` `#DCEBD3`: superficies verdes claras.
  - **Bosque de noche** para el modo noche: `forest` `#14201A`, `forest-leaf` `#1F3027`, `forest-text` `#E6EFE3`, `forest-muted` `#A9BBA9` y `sun` `#E9C46A`. Reemplaza el marrón de antes. De noche los tokens se reemplazan bajo `:root[data-theme='night']` (`src/app/globals.css`): papel `#14201A`, tinta `#E6E0D4`, acento ámbar `#E6A95C` en lugar de `leaf`, verde claro `#8CC49A` como `leaf-deep` y `danger` `#F0A58E`. `src/lib/theme.ts` decide el tema y `tests/palette.test.ts` controla el contraste de noche.
  - **Íconos** (`src/components/icons.tsx`): un solo trazo de 1,8 con puntas redondeadas y un detalle de hoja. Son hoja, brote, micrófono, tilde y los tres de las pestañas.

## 6. Plan

Por etapas. Cada etapa cierra con `npm run build` y `npx tsc --noEmit` en verde, y con el mapa del roadmap al día.

1. **Base (hecha, Día 1):**
   - Next.js, Tailwind y TypeScript estricto.
   - Migraciones con pgTAP y `.env.example`.
   - Acceso por link y PIN.
   - API de notas, el tablero y el manifest instalable.
2. **La radio (Día 2):**
   - El pipeline: fuentes (clima con calor y UV), guion por el gateway con el bloque 5b, voz y mezcla.
   - La subida a Storage, la pestaña Radio y el reproductor con Media Session.
   - `/fede` con las listas y el botón manual.
   - Espera las listas de temas y recomendaciones de Federico (§3).
   - **Fuentes reales del episodio** (decidido por Federico el 20/12; el formato de magazine y los 5 minutos no cambian):
     - radio-5: el dato curioso sale de Wikipedia en español, con el tema de `topics` o de una lista genérica.
     - radio-6: las efemérides salen del feed «un día como hoy» de Wikipedia, sin hechos pesados.
     - radio-7, **sin noticias por ahora** (Federico, 20/12). El feed de Google News lo prohíbe: su `<copyright>` dice que es «solely for the purpose of rendering Google News results within a personal feed reader for personal, non-commercial use. Any other use of the feed is expressly prohibited.» Las otras fuentes tampoco sirven (ver el traspaso). Se retoma si aparece una fuente de noticias que permita este uso. El 24/12 Federico pidió, en lugar de titulares, documentales y estrenos de cine: los documentales salen de Wikipedia y los estrenos, de Wikidata (§3).
   - radio-8, **Tus canciones** (Federico, 22/12): la playlist de canciones hechas con Suno, en Radio. Federico las sube desde `/fede`; nunca pasan por el repo ni por el chat. Lleva la tabla `songs` y el bucket privado `songs-audio`.
3. **Bienestar liviano:**
   - La barra de tres pestañas y la bienvenida para instalar la app.
   - El modo noche del tablero.
   - Pausa: el suspiro cíclico con Wake Lock.
   - El buzón «Para Fede» (se sacó el 29/12/2026, D12): una migración que suma el destinatario a `notes`, con RLS y pgTAP, y el filtro de `GET /api/notes` que se mantiene.
4. **Diseño e ilustración: naturaleza y verde (D11).** Puede ir en paralelo con la etapa 3, y conviene que la paleta y los íconos lleguen antes que las pantallas nuevas.
   - **Paleta botánica:** verdes de hoja y musgo como acento; la tinta queda para el texto. Todo con contraste AA, y también el modo noche, que pasa a «bosque de noche».
   - **Ilustraciones propias en SVG:** hojas, helechos y ramas para los bordes de las pantallas, los vacíos («No tenés nada pendiente»), la bienvenida y el ícono de la app. Nada de bancos de imágenes.
   - **Íconos botánicos:** la barra de pestañas, la píldora «En tu episodio» y el favicon, con el mismo trazo.
   - **Animaciones naturales:** hojas que se mecen despacio con CSS, el aro de Pausa como una planta que se abre al inhalar, una hoja que cae al marcar una nota como hecha y una semilla que brota mientras carga.
   - **Luz y textura:** sombra suave de hojas sobre el papel en Radio, que cambia con la hora del día.
   - **Límites:** sin WebGL ni librerías pesadas, para cuidar la batería. Todo se apaga con «Reducir movimiento». Va probado en un iPhone real.
5. **Después, si da el tiempo:**
   - El cron automático (D2).
   - Web Push con `sw.js` y el aviso de la mañana.
   - Sonidos de naturaleza en bucle con `<audio>` (grabaciones CC0).
   - Tarjetas de autocompasión, solo si ella las pide.

### Afuera, por ahora

- **Medidor emocional, bitácora de destellos y registro de logros:** son datos íntimos que Federico podría leer (D10) y hábitos diarios (D9).
- **Recordatorios para Federico en `/fede`.**
- **Umbrales oficiales de ola de calor del SMN:** con sensación térmica y UV alcanza.
- **Rutas y lugares del barrio en el código:** el repo es público. Los lugares entran como recomendaciones desde `/fede`.

## 7. Variables de entorno

Van en `.env.example` sin valores. Las claves reales se cargan solo en Vercel y en los Secrets de GitHub, nunca en el repo ni en el chat. Solo `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY` y `NEXT_PUBLIC_APP_URL` llegan al cliente.

`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_ACCESS_TOKEN`, `ADMIN_PIN`, `COOKIE_SECRET`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `GOOGLE_SERVICE_ACCOUNT_JSON` (solo si se usa el calendario), `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:` con el mail de Federico, cargado en Vercel), `GITHUB_TOKEN` (fine-grained, solo este repo y solo `actions:write`), `GITHUB_REPO`.
