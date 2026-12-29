# La radio lista para el 25/12: guía paso a paso

Es para Federico, sin terminal. Las partes A y B se hacen en la computadora, con el navegador. Las demás, en un iPhone. Cierra diseno-6 y radio-8 del mapa.

Al lado de cada paso anotá «anda» o «falla». **Si algo falla, seguí con el resto** y pasale a Claude el número del paso y lo que decía la pantalla.

**Nunca pegues una clave ni el link de invitación en el chat, y no les saques capturas.**

## Calendario

El 25/12/2026 es viernes, y los viernes sale episodio. El botón de `/fede` arma siempre el próximo lunes, miércoles o viernes **después de hoy** (`src/lib/episode-date.ts:19`):

| Si tocás el botón el | Arma el episodio del | Se ve en Radio desde |
|---|---|---|
| martes 22 | miércoles 23 | miércoles 23 |
| miércoles 23 o jueves 24 | viernes 25 | viernes 25 |
| viernes 25 | lunes 28 | lunes 28 |

Lo más cómodo:

- **Martes 22:** partes A, B y C. El episodio de prueba queda para el miércoles.
- **Miércoles 23:** partes D a G, con ese episodio.
- **Jueves 24:** parte H, el episodio del 25.

Si empezás el miércoles 23, el botón ya arma el del viernes. Para tener uno que se escuche ese mismo día, usá el camino de C5.

## Antes de empezar

- [ ] Los PR del 22/12 que vayas a usar ya están mergeados, y la CI de `main` está en verde. Se ve en GitHub, pestaña **Actions**. E2, E3 y E10 necesitan el reproductor único ([#37](https://github.com/Fedemedinilla/personal-radio/pull/37)).
- [ ] Tenés un iPhone con iOS 16.4 o posterior (`SPEC.md:7`). La versión se ve en Ajustes, General, Información. Anotala: ______
- [ ] Tenés dos claves con pago activado: una de la consola de Anthropic, con crédito, y una de Google AI Studio, con facturación. En Google poné también un tope de gasto.
- [ ] Tenés un gestor de contraseñas para generar y guardar los valores nuevos.

## A. Publicar la app en Vercel

- [ ] **A1. Generá cuatro valores** y guardalos en tu gestor:

  | Nombre | Cómo es |
  |---|---|
  | `APP_ACCESS_TOKEN` | 40 caracteres al azar, solo letras y números. Va dentro del link, así que sin símbolos |
  | `COOKIE_SECRET` | Otros 40 al azar, distintos. Con menos de 32 la app no abre |
  | `ADMIN_PIN` | 4 números al azar |
  | `SUPABASE_SERVICE_ROLE_KEY` | No se genera, se copia: en Supabase, proyecto «Personal Radio», **Settings**, **API Keys**, la que empieza con `sb_secret_` |

- [ ] **A2.** Entrá a [vercel.com/new](https://vercel.com/new) con tu cuenta de GitHub e importá `personal-radio`. Si no aparece, dale permiso a Vercel sobre ese repo desde esa misma pantalla.
- [ ] **A3.** Antes de publicar, abrí **Environment Variables** y cargá las cuatro de A1 más `NEXT_PUBLIC_SUPABASE_URL`, la dirección del proyecto de Supabase (termina en `.supabase.co`; está en el botón **Connect** del proyecto). Si te deja elegir el entorno, marcá solo **Production**.
- [ ] **A4.** Tocá **Deploy** y esperá a que termine. Anotá la dirección: termina en `.vercel.app`.
- [ ] **A5.** Abrí esa dirección en una ventana privada. Tiene que decir «Esta radio es privada».

| Si en A5 ves | Qué hacer |
|---|---|
| Un error 503 | Mirá tres: `COOKIE_SECRET` y `APP_ACCESS_TOKEN` (32 caracteres o más) y `ADMIN_PIN` (4 números justos) (`src/proxy.ts:22`). Corregila en **Settings**, **Environment Variables**. Después, **Deployments**, los tres puntos del último, **Redeploy**: un cambio de clave no se aplica solo |
| Un login de Vercel | **Settings**, **Deployment Protection**: producción tiene que quedar pública. La app ya tiene su propia llave |

- [ ] **A6.** Armá el link de invitación y guardalo en el gestor: `https://TU-DIRECCION.vercel.app/?key=TU_APP_ACCESS_TOKEN`.

## B. Preparar el episodio

- [ ] **B1. Token para el botón.** En GitHub: tu foto, **Settings**, **Developer settings**, **Personal access tokens**, **Fine-grained tokens**, **Generate new token**. Elegí solo el repo `personal-radio`, y en permisos **Actions: Read and write**. Elegí el vencimiento más largo que puedas: cuando venza, el botón deja de andar.
- [ ] **B2.** En Vercel, **Settings**, **Environment Variables**, sumá `GITHUB_TOKEN` (el de B1) y `GITHUB_REPO` con el valor `Fedemedinilla/personal-radio`. Después, **Redeploy** como en A5.
- [ ] **B3.** En GitHub, dentro del repo: **Settings**, **Secrets and variables**, **Actions**, **New repository secret**. Cargá cuatro:
  - `NEXT_PUBLIC_SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`, los mismos de Vercel;
  - `ANTHROPIC_API_KEY`;
  - `GEMINI_API_KEY`, del nivel pago: en el gratis, Google usa los datos para mejorar sus productos.

Sin `GEMINI_API_KEY` el episodio sale solo escrito, sin audio.

## C. Cargar el contenido

- [ ] **C1.** En la computadora, abrí el link de invitación de A6. Entra al tablero y la dirección queda sin `key=`. Si dice «No pude traer las notas.», revisá en Vercel `NEXT_PUBLIC_SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`, y hacé **Redeploy**.
- [ ] **C2.** En ese mismo navegador abrí `/fede` y poné el PIN. **El link va primero:** en un navegador nuevo, `/fede` no acepta el PIN sin el link. Son 5 intentos por hora.
- [ ] **C3. Una canción.** Bajala de Suno en MP3, de hasta 20 MB. En `/fede` elegí el archivo, poné el título y tocá **Subir canción**. Tiene que decir «Canción subida. Ya aparece en Radio.» Después probá una de **más de 5 MB**: confirma que la subida no pasa por Vercel, que corta en 4,5 MB.
  - Empezá a subir otra y cerrá la pestaña antes de que termine. Volvé a `/fede`: dice «A medio subir». Tocá **Borrar** y después **Sí, borrar**. Si responde «No se borró», anotalo.
- [ ] **C4. Temas y recomendaciones** (opcional). Si no hay, el episodio saltea esos bloques.
- [ ] **C5. El episodio.** Las notas del tablero no entran al episodio.
  - Tocá **Generar episodio ahora**. Tiene que decir «Listo, se está generando. En unos minutos aparece en Radio.» En Radio aparece recién el día que le toca, según el calendario de arriba.
  - Para elegir la fecha: en GitHub, **Actions**, **Episodio**, **Run workflow**, y escribí por ejemplo `2026-12-23`.
- [ ] **C6.** En GitHub, **Actions**, la corrida «Episodio» termina en verde. Si queda en rojo, abrila y pasale a Claude el paso que falló. **Verde no alcanza:** abrí el paso «Armar el episodio» y buscá «audio subido» y «Listo: episodio». Si dice «sale sin audio», falló la voz. Si dice «Nada que hacer», ya existía.

## D. Instalar en el iPhone

- [ ] **D1.** Mandate el link de invitación y abrilo **en Safari**, no dentro de WhatsApp. Entra al tablero y la dirección queda sin `key=`.
- [ ] **D2.** Aparece la bienvenida con los pasos para instalar. Seguilos y anotá cómo se llama cada cosa en tu iPhone:
  - el botón para compartir: ______
  - la opción de la pantalla de inicio: ______
  - si aparece «Abrir como app web», dejala activada.

  Según la [guía de Apple](https://support.apple.com/es-lamr/guide/iphone/iphea86e5236/ios), el camino es Menú de página, Compartir, «Agregar a Inicio». [SIN VERIFICAR] en un iPhone real.
- [ ] **D3.** El ícono queda con el nombre «Tu radio». Al abrirlo, ocupa toda la pantalla, sin la barra de Safari y sin la bienvenida.
- [ ] **D4.** ¿Entró directo?
  - Sí, al tablero: listo. Si ese día salió un episodio, la primera vez abre en Radio, y está bien.
  - Dice «Esta radio es privada»: pegá el link de A6 en «Tu link» y tocá **Entrar**. Anotalo, porque en el teléfono definitivo va a hacer falta lo mismo.
- [ ] **D5.** Cerrá la app del todo y volvé a abrirla. Sigue adentro.

## E. Radio, lo más importante

Subí el volumen y desactivá el modo silencio. Desde la app instalada:

- [ ] **E1.** En Radio tocá play en la primera canción de la lista. Suena. Abajo de la lista, arrastrá la barra de posición y tocala en otro punto: la canción salta ahí al soltar. Después probá los botones de siguiente y anterior.
- [ ] **E2.** Pasá a Notas y a Pausa. Sigue sonando, y arriba de las pestañas hay una barrita con el título. Pausá y seguí desde ahí.
- [ ] **E3.** Volvé a Radio. No se corta.
- [ ] **E4.** Bloqueá el teléfono. Sigue sonando, y la pantalla bloqueada muestra el título y los mandos. Pausá y seguí desde ahí.
- [ ] **E5.** Con el teléfono bloqueado, dejá que termine una canción. **Arranca sola la siguiente.** Necesita dos canciones subidas y empezar por la primera: después de la última no sigue ninguna.
- [ ] **E6.** El día del episodio: play, atrasar y adelantar 15 segundos, cambiar la velocidad, «Ver resumen escrito». Repetí E2 y E4 con el episodio.
- [ ] **E7.** Dale play al episodio con una canción sonando. La canción se corta: nunca suenan dos cosas.
- [ ] **E8.** Con AirPods o auriculares: pausá y seguí desde el auricular.
- [ ] **E9.** Hacé que te llamen mientras suena. Al cortar, el audio vuelve solo o con un toque en play.
- [ ] **E10.** Dale play a algo, pausalo a la mitad y bloqueá el teléfono más de 6 horas (de noche sirve). Al volver, tocá play sin cerrar la app. Tiene que sonar: los links del audio vencen a las 6 horas (`src/lib/episode-storage.ts:7`).

**Si E1 falla, avisale a Claude antes de seguir.** Lo mismo si falla la subida de C3. Las dos dependen de que el navegador llegue directo a Supabase, y eso no se pudo probar sin la app publicada.

## F. Notas y Pausa

- [ ] **F1.** Nada queda tapado por la cámara de arriba ni por la barra de abajo.
- [ ] **F2.** Al tocar el campo para escribir, la pantalla no hace zoom.
- [ ] **F3.** Agregá una nota, cambiale el color, marcala como hecha y borrala.
- [ ] **F4.** La primera vez aparece «Tus notas son solo tuyas» y después la clave. Guardala, anotá algo, cerrá la app y volvé a abrirla: la nota sigue ahí y no pide la clave.
- [ ] **F5.** Antes de regalarla, en Notas tocá «Ver mi clave», guardala y abrí el link en otro navegador: pide la clave. Tocá «Perdí la clave» y borrá todo, así la primera clave la crea ella.
- [ ] **F5.** Poné el bloqueo automático en 30 segundos (Ajustes, Pantalla y brillo). En Pausa empezá los 5 minutos y no toques nada. La pantalla no se apaga y al final dice «Terminaste los 5 minutos.» En apps instaladas esto anda [desde iOS 18.4](https://bugs.webkit.org/show_bug.cgi?id=254545).
- [ ] **F6.** Empezá el «Rescate de 1 minuto», salí a otra app y volvé. La pantalla sigue sin apagarse.
- [ ] **F7.** En Ajustes, Accesibilidad, Movimiento, activá «Reducir movimiento» y volvé a abrir la app. Las hojas y la planta de Pausa quedan quietas. Desactivalo.

## G. De noche, entre las 21 y las 5

- [ ] **G1.** La app pasa sola a los colores de noche.
- [ ] **G2.** En Notas aparece la tarjeta con «Anotar lo de mañana» y «Ahora no».
- [ ] **G3.** «Anotar lo de mañana» abre la pantalla oscura. Anotá algo con su primer paso y tocá «Listo, a dormir»: queda en el tablero.
- [ ] **G4.** La noche siguiente, «Ahora no» esconde la tarjeta hasta otro día.

## H. Dejar todo listo, jueves 24

- [ ] **H1.** Borrá las notas de prueba del tablero, también las hechas, y las canciones de prueba. Subí las definitivas y miralas en Radio.
- [ ] **H1 bis. El episodio de prueba queda a la vista** en «Episodios anteriores», y la app no tiene cómo borrarlo. Si no querés que se vea: en Supabase, **Table Editor**, tabla `episodes`, borrá solo la fila con la fecha de prueba en `publish_date`.
- [ ] **H2.** En `/fede`, tocá **Generar episodio ahora**. Arma el del viernes 25. Si ya lo habías armado y querés otro, marcá «Rehacerlo aunque ya exista».
- [ ] **H3.** La corrida termina en verde y dice «audio subido», como en C6. Miralo el mismo jueves, que todavía se puede rehacer.
- [ ] **H4.** El episodio aparece en Radio recién el viernes a las 00:00. Escuchalo ese día antes de dar el regalo.
- [ ] **H5.** Si usaste `/fede` en un teléfono o una computadora que no es tuya, tocá **Cerrar sesión**. Si el botón todavía no está, borrá los datos de ese sitio en Safari.

**El regalo es el link de invitación de A6.** Se abre en Safari y se instala como en la parte D. Quien tenga el link puede entrar: mandalo solo a esa persona. Si se filtra, cambiá `APP_ACCESS_TOKEN` en Vercel, hacé **Redeploy** y mandá uno nuevo.

**Después del 25, los episodios no salen solos.** Antes de cada lunes, miércoles y viernes hay que tocar **Generar episodio ahora**. La app dice que salen esos días.

## Si no llegás con todo

Para el 25 alcanza con las partes A, C1 a C3, D y E1 a E5. Con eso andan el tablero, Pausa y las canciones. El episodio necesita además la parte B, C5 y C6.

`/fede` todavía no tiene pantalla para las notas secretas del cierre ni para el contexto personal. El episodio sale igual sin ellos.

## Cuando termines

Pasale a Claude la lista con «anda» o «falla». Con eso se actualiza `docs/traspaso/ACTUAL.md`, cada falla va a un PR, y se mueven en el mapa:

- radio-8, cuando una canción subida suena en el iPhone (E1);
- diseno-6, cuando todo anda o quedó arreglado.

[SIN VERIFICAR] Los nombres de los menús de Vercel, Supabase, GitHub y del iPhone salen de su documentación. Pueden cambiar de lugar o de idioma.
