# Plan · Manejar la radio por voz

22/12/2026 · Plan aprobado por Federico. voz-1 está mergeado ([#37](https://github.com/Fedemedinilla/personal-radio/pull/37)). El resto arranca después del 25/12: la radio tiene que andar entera sin voz, y el prototipo necesita la app publicada con HTTPS.

## Qué es

Un modo manos libres. Ella toca un botón, deja el iPhone en la mesa con la app abierta y la pantalla encendida, y le habla. La app responde con voz y ejecuta acciones.

No escucha con el teléfono bloqueado ni en segundo plano, y no tiene palabra de activación.

## Requisito de la primera versión: sumar una función tiene que ser fácil

Federico lo pidió como condición (22/12). Todas las acciones por voz salen de un solo registro:

- Cada función es un archivo en `src/lib/voice/tools/` con el mismo contrato: `name`, `description` (cuándo usarla), `input` (esquema zod), `confirm` (si pide un «sí» antes) y `run`.
- `src/lib/voice/registry.ts` es la lista. De ahí salen las tres cosas que hoy habría que escribir por separado: la declaración que recibe Gemini, la validación de los datos y la ejecución.
- `run` no toca la pantalla ni la base directo. Recibe un contexto con capacidades (`player`, `notes`, `navigate`, `weather`), así una función nueva reusa lo que ya existe.
- La sesión de voz, la pantalla y la ruta del token no conocen ninguna función por su nombre.

Para agregar una función: un archivo, una línea en el registro y su test. Si necesita una capacidad que no existe, se suma al contexto.

**Listo cuando:**
- un test registra una función de prueba y la ejecuta de punta a punta sin cambiar otro archivo;
- otro test recorre el registro y falla si hay nombres repetidos, una descripción vacía o un esquema que no se puede declarar;
- `docs/agregar-funcion-de-voz.md` explica los pasos con un ejemplo real.

> **A revisar antes de voz-2** (29/12/2026). Las notas pasaron a ser privadas (SPEC D12), y eso choca con leerlas o agregarlas por voz y con mandarle mensajes a Federico: el audio va a Google. Falta que Federico decida qué queda.

## Decisiones (Federico, 22/12/2026)

1. **Motor:** Gemini Live (`gemini-live-1`). El navegador se conecta directo a Google con un token temporal. La clave, las instrucciones y las herramientas las pone el servidor.
2. **Mientras suena música, el micrófono se cierra.** Un toque en cualquier parte pausa y escucha.
3. **Al terminar una canción o el episodio no vuelve a escuchar sola:** espera un toque.
4. **Después de 60 segundos de silencio** se cierra el micrófono.
5. **El botón flota** en Notas, Radio y Pausa. No hay cuarta pestaña.
6. **Se ve en pantalla lo que entendió,** y no se guarda.
7. **Sin nombre, voz femenina y voseo.** La voz se elige en voz-0.
8. **Habla de la app y contesta preguntas generales cortas,** sin buscar en internet.
9. **Si cuenta algo triste o íntimo,** responde breve y cálido, y ofrece Pausa o escribirle a Federico. No hace de terapeuta ni avisa sin que ella lo pida. Ante una urgencia, sugiere llamar a emergencias.
10. **No usa `settings.context_md`** en la primera versión.
11. **Solo los mensajes para Federico piden confirmación.** Las notas se agregan directo, con «deshacer».
12. **Topes:** 10 minutos por sesión, 15 por día y US$ 8 por mes, más el tope de gasto del proyecto en Google.
13. **La primera vez se avisa** que su voz va a Google.

## Funciones de la primera versión

| Grupo | Acciones |
|---|---|
| Audio | Poner el episodio o una canción, pausar, seguir, siguiente, anterior, saltar 15 segundos |
| Notas | Leer, agregar, marcar como hecha, deshacer |
| Mensajes | Mandarle una nota a Federico, con confirmación |
| Pausa | Abrir el suspiro cíclico, de 5 minutos o de 1. La guía la app; la sesión de voz se cierra |
| Día | El clima y la frase del último episodio publicado |

Afuera: borrar notas, `/fede`, generar episodios, cambiar el volumen, elegir música por ánimo, el temporizador para dormir y la respiración cuadrada.

Las notas de `author = 'fede'` nunca llegan a la voz: son la sorpresa del cierre del episodio.

## Pasos, un PR cada uno

| Paso | Qué incluye | Listo cuando |
|---|---|---|
| voz-0 | Prototipo detrás del PIN de `/fede`, con dos funciones ya sobre el registro | En un iPhone real entiende, pone una canción y vuelve a escuchar con un toque |
| voz-1 | Un reproductor único para toda la app, con su barrita. **Mergeado: [#37](https://github.com/Fedemedinilla/personal-radio/pull/37)** | Cambiar de pestaña no corta el audio y la pantalla bloqueada sigue andando |
| voz-2 | Ruta del token, topes y tabla de uso sin contenido, con RLS y pgTAP | Al llegar a un tope no se abren más sesiones |
| voz-3 | El registro completo, su guía y todas las funciones | Pasan los tests del requisito de arriba, y cada función rechaza datos inválidos |
| voz-4 | Pantalla de escucha, aviso de privacidad y errores | Pasan e2e y axe |
| voz-5 | Prueba final en el iPhone: silencio, altavoz, AirPods, bloqueo y llamadas | Cada punto queda en «anda» o con su arreglo |

Si voz-0 falla en el iPhone, el plan se frena ahí y se revisa.

La tabla de voz-2 es una migración nueva. Aplicarla a la base real necesita otro pedido explícito de Federico.

## Límites conocidos

- iOS vuelve a pedir el permiso del micrófono en cada apertura de la app instalada ([WebKit 327237](https://bugs.webkit.org/show_bug.cgi?id=327237)).
- Una web no puede cambiar el volumen en iOS ([Apple](https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/Using_HTML5_Audio_Video/Device-SpecificConsiderations/Device-SpecificConsiderations.html), documento viejo). Por eso se pausa en vez de bajar la música.
- Abrir el micrófono puede cambiar la salida de audio ([WebKit 218012](https://bugs.webkit.org/show_bug.cgi?id=218012)).
- La pantalla encendida en apps instaladas anda desde iOS 18.4 ([WebKit 254545](https://bugs.webkit.org/show_bug.cgi?id=254545)).
- Gemini Live cobra US$ 0,005 por minuto de entrada y US$ 0,018 de salida ([precios](https://aistudio.google.com/docs/pricing)). El silencio también se cobra.

## Afirmaciones sin verificar

- [SIN VERIFICAR] Que una función pueda arrancar el audio sin un toque nuevo en iOS.
- [SIN VERIFICAR] El acento rioplatense de `gemini-live-1` y qué voces ofrece.
- [SIN VERIFICAR] Que el navegador no pueda cambiar las instrucciones fijadas por el servidor.
- [SIN VERIFICAR] Que Google vuelva a cobrar el historial en cada turno. Lo dice una fuente externa y subiría el costo.
- [SIN VERIFICAR] Cómo cortar una sesión desde el servidor. Si no se puede, el tope por sesión depende del vencimiento del token.

## Lo que contestó Federico (vía el Manager, 22/12/2026)

- **Requisitos previos de voz-0:** resueltos. Ya no lo bloquean.
- **Fecha:** no hay una fija. Lo ideal es el 25/12/2026, con la radio entera y sin voz.
- **iPhone:** falta confirmar la versión exacta de iOS, que bloquea el cierre de voz-0.

## Para voz-0

- La política de seguridad de [#43](https://github.com/Fedemedinilla/personal-radio/pull/43) cierra el micrófono y las conexiones a Google. Hay que abrir `microphone=(self)` y sumar el servidor de Gemini en `connect-src`.
- El reproductor de voz-1 ya tiene los mandos que va a usar la voz: poner el episodio o una canción, pausar, seguir, siguiente, anterior y saltar.
- Ese reproductor existe solo en Notas, Radio y Pausa (`src/app/(tabs)/layout.tsx` de #37). `/fede` queda afuera, así que voz-0 tiene que montar ahí `PlayerProvider` o hacer el prototipo en otra ruta.
