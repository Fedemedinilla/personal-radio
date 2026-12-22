# Auditoría de seguridad · 22/12/2026

Sobre `main` en `ed2a33c`, con la app todavía sin publicar. Las rutas y líneas son de ese commit.

## Resultado

**No hay hallazgos críticos ni altos.** No apareció ninguna forma de leer las notas o el audio sin el link, de entrar a `/fede` sin el PIN, ni claves en el repo o en su historial.

Hay tres problemas medios, dos en el PIN y uno en el audio, y varios leves. Los que merecían arreglo tienen su PR, con un test que fallaba antes. La excepción son el 8 y el 17, que son de cobertura: sus tests pasan hoy y fallan si se rompe la protección. El 21 es solo texto.

**Antes de publicar conviene mergear [#39](https://github.com/Fedemedinilla/personal-radio/pull/39), y antes del primer episodio, [#41](https://github.com/Fedemedinilla/personal-radio/pull/41).**

## Cómo se hizo

1. Seis revisores, uno por tema: PIN y acceso, rutas de la API, subida de canciones, base de datos, web y dependencias, y armado del episodio.
2. Tres verificadores independientes intentaron refutar cada hallazgo. Uno miró si se puede explotar, otro el código y otro el arreglo. Quedaron los que sostuvieron al menos dos.
3. Un crítico buscó lo que faltaba mirar.
4. Cada arreglo pasó por otro revisor, y las seis ramas de código se probaron juntas: 451 tests unitarios, 72 e2e y 179 pgTAP, todos en verde.

## Hallazgos con arreglo

La columna «Votos» dice cuántos de los tres verificadores lo sostuvieron.

| # | Severidad | Hallazgo | Dónde | Votos | PR |
|---|---|---|---|---|---|
| 1 | Media | Alguien sin el link podía probar el PIN de `/fede`, con tope de 40 por día | `src/app/api/fede/login/route.ts:19`, `src/proxy.ts:16` | 3 | [#39](https://github.com/Fedemedinilla/personal-radio/pull/39) |
| 2 | Media | Ese anónimo podía llenar el cupo global y dejar a Federico afuera de `/fede` | `src/lib/limits.ts:19` | 3 | #39 |
| 3 | Leve | Un anónimo podía bloquear a quien pega el link correcto en la app instalada | `src/app/api/access/route.ts:31` | 3 | #39 |
| 4 | Leve | `COOKIE_SECRET` aceptaba cualquier largo; uno corto se podía adivinar sin conexión | `src/proxy.ts:22` | 3 | #39 |
| 5 | Leve | No se podía cerrar la sesión de `/fede`, que dura 30 días | `src/app/api/fede/login/route.ts:28` | 3 | #39 |
| 6 | Informativa | El redirect de `?key=` conservaba barras dobles. No era explotable con `next start` | `src/proxy.ts:33` | 3 | #39 |
| 7 | Informativa | Un carácter nulo o medio emoji en un texto daba 500 | `src/lib/validation.ts:21` | crítico | #39 |
| 8 | Leve | El proxy no tenía tests unitarios | `src/proxy.ts:46` | crítico | #39 |
| 9 | Leve | Borrar una canción respondía bien aunque el MP3 siguiera guardado | `src/lib/songs.ts:98` | 3 | [#40](https://github.com/Fedemedinilla/personal-radio/pull/40) |
| 10 | Informativa | Una subida que terminaba después del borrado dejaba un MP3 suelto | `src/lib/songs.ts:68` | 3 | #40 |
| 11 | Leve | El log de Actions, que es público, podía llevar textos de los servicios con pedazos de las notas | `src/lib/voice.ts:203` | 3 | [#41](https://github.com/Fedemedinilla/personal-radio/pull/41) |
| 12 | Leve | Inyección de prompt: las notas, la recomendación y el guiño entraban sin marcas | `src/lib/episode-prompt.ts:96` | 3 | #41 |
| 13 | Leve | Un texto de Wikipedia podía cerrar las marcas del material | `src/lib/episode-prompt.ts:108` | 3 | #41 |
| 14 | Leve | `anon` y `authenticated` conservaban `UPDATE` en la secuencia de `pin_attempts` | `supabase/migrations/20261215000000_dia1_schema.sql:158` | 3 | [#42](https://github.com/Fedemedinilla/personal-radio/pull/42) |
| 15 | Leve | `pin_attempts` crecía sin tope | `supabase/migrations/20261215000000_dia1_schema.sql:114` | 2 | #42 |
| 16 | Informativa | `set_updated_at` quedaba ejecutable para `anon` y `authenticated` | `supabase/migrations/20261215000000_dia1_schema.sql:9` | 2 | #42 |
| 17 | Leve | Ningún pgTAP recorría todas las tablas: una nueva sin RLS podía pasar la CI | `supabase/tests/database/rules.test.sql:5`, `supabase/tests/database/notes.test.sql:28` | 3, y el crítico | #42 |
| 18 | Leve | Faltaba `Content-Security-Policy` | `next.config.ts:3` | 3 | [#43](https://github.com/Fedemedinilla/personal-radio/pull/43) |
| 19 | Leve | Faltaban las cabeceras contra iframes y tipos adivinados, y se veía `X-Powered-By` | `next.config.ts:3` | 3 | #43 |
| 20 | Media | Con la app abierta más de 6 horas, el audio no arrancaba porque la dirección firmada había vencido | `src/components/RadioSongs.tsx:32` | 3 | [#37](https://github.com/Fedemedinilla/personal-radio/pull/37) |
| 21 | Informativa | El SPEC, que es público, tenía dos frases con datos de contexto personal | `SPEC.md` | 3 | Este PR |

**Los hallazgos 14, 15 y 16 siguen abiertos en la base real** hasta que se aplique la migración `20261222010000_permisos_y_purga_pin.sql`. Mergear #42 no la aplica: hace falta el pedido explícito de Federico. Son leves y no bloquean el 25/12.

## Reales, pero sin cambio

| Hallazgo | Por qué no |
|---|---|
| Las acciones de GitHub van por etiqueta (`@v4`) y no por SHA (`.github/workflows/episode.yml:33`) | Son oficiales de GitHub y el permiso es de solo lectura. No se pudieron leer los SHA desde esta sesión, y no se escriben de memoria |
| No hay control automático de dependencias (`.github/workflows/ci.yml:20`) | `npm audit` da 0. Dependabot abriría PR todas las semanas en un proyecto que va a quedar quieto. Lo decide Federico |

## Descartados

Dos o más verificadores los refutaron:

- **La cookie de acceso no vence en el servidor** (`src/lib/auth.ts:53`). Quien la tiene también tiene el link. Se revoca cambiando `APP_ACCESS_TOKEN`.
- **`GET /api/notes` no limita filas** (`src/lib/notes.ts:12`). Hace falta el link, y un límite escondería notas viejas sin aviso.
- **No hay tope al crear canciones** (`src/lib/songs.ts:44`). Solo sube Federico, de a una.
- **El gasto de Gemini no tiene tope en el código** (`src/lib/episode-pipeline.ts:123`). Ya lo frenan el PIN, las corridas de a una y el tope de Claude. Alcanza con un tope de gasto en el proyecto de Google.
- **Duplicados:** los dos sobre cupos de la API (son los hallazgos 2 y 3) y uno sobre `pin_attempts` (es el 15).

## Lo que está bien

**PIN y acceso**
- Cada intento se cuenta antes de comparar el PIN, de forma atómica, con topes por IP y globales (`src/app/api/fede/login/route.ts:18-24`, `src/lib/limits.ts:13-24`).
- El PIN, el link y las firmas se comparan en tiempo constante (`src/lib/auth.ts:33-50`).
- El token sale de la dirección apenas se guarda la cookie (`src/proxy.ts:28-40`). Las cookies son `HttpOnly`, y `Secure` en producción (`src/lib/auth.ts:104-112`).

**Rutas de la API**
- `GET /api/notes` filtra siempre `author = 'ella'`, y una nota de Federico da el mismo 404 que una inexistente (`src/lib/notes.ts:9-63`).
- Cada ruta vuelve a revisar su cookie: el proxy no es la única barrera (`src/lib/session.ts:6-23`).
- Los esquemas son estrictos, y los errores no muestran detalles internos (`src/lib/session.ts:43-48`).
- No se encontró ningún CSRF explotable (`src/lib/session.ts:29-39`).

**Subida firmada**
- Solo firma el admin, y la ruta del archivo la arma el servidor (`src/lib/songs.ts:45-46`).
- El bucket limita a 20 MB y `audio/mpeg` (`supabase/migrations/20261222000000_songs.sql:34-39`).
- El MP3 nunca pasa por Vercel (`src/components/FedeSongs.tsx:55-59`).

**Base**
- Las 13 tablas tienen RLS forzado, sin políticas y sin permisos para `anon` ni `authenticated`. Hay pgTAP del rol permitido y del denegado, con huecos por operación que cubre #42 (`supabase/tests/database/`).
- La service role no puede cambiar los topes ni los precios del registro de gasto (`supabase/migrations/20261218000000_llm_ledger.sql:503-504`).

**XSS**
- Las notas, los títulos y el resumen del modelo se muestran como texto (`src/components/Board.tsx:404`, `src/lib/summary.ts:13`).
- El único `dangerouslySetInnerHTML` usa constantes del código (`src/app/(tabs)/layout.tsx:12`).

**Dependencias y CI**
- `npm audit`: 0 vulnerabilidades.
- La CI de los PR no recibe secretos (`.github/workflows/ci.yml:3-9`).

**OWASP para LLM**
- El modelo no tiene herramientas, y su salida se valida con un esquema estricto (`src/lib/script.ts:37-48`).
- Claude tiene tope por episodio y por mes en la base.

## Lo que no se pudo mirar

Desde el repo no se ve:

- [SIN VERIFICAR] El borde de Vercel: el encabezado de IP, HTTPS forzado y cómo trata las barras dobles.
- [SIN VERIFICAR] Si las vistas previas de Vercel usan las claves de producción. Conviene cargarlas solo para **Production**.
- [SIN VERIFICAR] Las políticas de `storage.objects` en la base real. En una sesión dedicada: `select * from pg_policies where schemaname = 'storage';`.
- [SIN VERIFICAR] El alcance real del `GITHUB_TOKEN`. Tiene que ser de un solo repo y solo **Actions**.
- [SIN VERIFICAR] Si el nombre de la destinataria aparece en el historial de git, porque el equipo que auditó no lo conoce. Federico puede buscarlo en GitHub, en el buscador del repo, en **Code** y en **Commits**. El buscador mira el código actual y los mensajes, no los archivos viejos.

## Qué tiene que hacer Federico

1. Elegir un `ADMIN_PIN` al azar. Quien tiene el link todavía puede probar PIN, con 5 intentos por hora y por IP, y hasta 40 por día en total.
2. Cargar `COOKIE_SECRET` y `APP_ACCESS_TOKEN` con 32 caracteres o más.
3. Poner un tope de gasto en el proyecto de Google.
4. Usar **Cerrar sesión** si entra a `/fede` en un dispositivo ajeno.
