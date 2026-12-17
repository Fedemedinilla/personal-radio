# Prueba en un iPhone real (diseno-6)

Es el punto 5 de `docs/traspaso/ACTUAL.md`. Sirve para confirmar o arreglar cada punto de «Afirmaciones sin verificar». La hace Federico con su teléfono, y cada línea se marca con «anda», «falla» o «no aplica», con una nota corta si algo falla.

## Antes de empezar

La prueba necesita la app publicada. Sin deploy no hay nada que abrir en el teléfono.

- [ ] Hay un deploy de producción en Vercel. `gh api repos/Fedemedinilla/personal-radio/deployments` devuelve al menos uno.
- [ ] Las 5 claves están cargadas en Vercel, y la app no responde 503 (`src/proxy.ts:22-24`).
- [ ] Las dos migraciones están aplicadas, en orden: `20261215000000_dia1_schema.sql` y después `20261216000000_para_fede.sql`. Sin la segunda, `GET /api/notes` falla porque filtra por `recipient`.
- [ ] El iPhone tiene iOS 16.4 o posterior (`SPEC.md:7`). Anotá la versión: ______
- [ ] Usá una nota de prueba que puedas borrar. No saques capturas del link de invitación, porque lleva el token.

## 1. Entrar desde Safari

- [ ] Abrir el link de invitación (`/?key=…`) en Safari. La dirección queda sin `key=` apenas carga (`src/proxy.ts:29-38`).
- [ ] Sin el link, la app muestra «Esta radio es privada» (`src/app/sin-acceso/page.tsx:12`).
- [ ] La bienvenida aparece abajo, con tres pasos (`src/components/Welcome.tsx:39-41`). Sale solo en iOS y fuera de la app instalada (`src/lib/welcome.ts:20-23`).

## 2. Instalar

- [ ] **[SIN VERIFICAR] Los nombres del menú.** Seguir los pasos de la bienvenida y anotar cómo se llaman de verdad en Safari en español:
  - el botón Compartir: ______
  - la opción «Agregar a inicio»: ______
  - Si no coinciden, cambiar `src/components/Welcome.tsx:39-41`.
- [ ] El ícono queda en la pantalla de inicio con el nombre «Tu radio» (`src/app/manifest.ts:5-6`, `src/app/layout.tsx:13`).
- [ ] Abierta desde el ícono, la app ocupa toda la pantalla, sin la barra de Safari (`display: 'standalone'`, `src/app/manifest.ts:10`).
- [ ] La bienvenida no aparece en la app instalada.

## 3. La cookie en la app instalada

- [ ] **[SIN VERIFICAR] Si iOS pasa la cookie de Safari a la app instalada.** Abrí la app desde el ícono:
  - si entra al tablero, la cookie pasó;
  - si muestra «Esta radio es privada», pegá el link en el campo «Tu link» y tocá «Entrar». Anotá si después de cerrar y volver a abrir la app sigue adentro.
  - Qué pasó: ______
- [ ] Cerrar la app desde el selector de apps y volver a abrirla. Sigue adentro: la cookie dura 365 días (`src/lib/auth.ts:6`).

## 4. Tablero y pantalla

- [ ] Nada queda tapado por la cámara de arriba ni por la barra de inicio. Se usan las safe areas (`src/app/globals.css:55-60`) con `viewportFit: 'cover'` (`src/app/layout.tsx:23`).
- [ ] La barra de pestañas (Notas, Radio y Pausa) queda arriba de la barra de inicio y no se mueve al hacer scroll.
- [ ] Al tocar el campo de la nota nueva, iOS no hace zoom. Los inputs miden 16 px o más, como prueba `e2e/board.spec.ts`.
- [ ] Agregar una nota, marcarla como hecha, cambiarle el color y borrarla.
- [ ] Mandar una nota con la casilla «Para Fede». No aparece en el tablero, y en `/fede` sí aparece.

## 5. Pausa con la pantalla encendida

- [ ] **[SIN VERIFICAR] El Wake Lock en un iPhone real** (`src/components/Pause.tsx:179-203`). Con el bloqueo automático en 30 segundos (Ajustes, Pantalla y brillo), empezá «5 minutos» y no toques nada:
  - la pantalla no se apaga en los 5 minutos;
  - al terminar dice «Terminaste los 5 minutos.».
  - Cuánto duró encendida: ______
- [ ] Empezar el «Rescate de 1 minuto», salir a otra app y volver. La pantalla vuelve a quedar encendida, porque el lock se pide otra vez al volver (`src/components/Pause.tsx:193-197`).
- [ ] Se lee el aviso «Si te mareás, pará y respirá normal.» (`src/components/Pause.tsx:68`).

## 6. Modo noche, después de las 21

Hacelo entre las 21 y las 5, hora de Buenos Aires (`src/lib/night.ts:4-6`).

- [ ] En el tablero aparece la tarjeta para anotar lo de mañana, con «Anotar lo de mañana» y «Ahora no» (`src/components/NightMode.tsx:29-32`).
- [ ] «Ahora no» la esconde hasta la noche siguiente (`src/components/Board.tsx:62-72`).
- [ ] «Anotar lo de mañana» abre la pantalla oscura. Una nota con primer paso queda en el tablero.
- [ ] «Listo, a dormir» cierra y vuelve al tablero (`src/components/NightMode.tsx:157`).
- [ ] Con la pantalla de noche abierta, el tablero de atrás no se puede tocar ni leer con VoiceOver (`inert`, `src/components/Board.tsx:192`).

## 7. «Reducir movimiento» activado

Activalo en Ajustes, Accesibilidad, Movimiento, Reducir movimiento. Después cerrá la app y volvé a abrirla.

- [ ] Las hojas del encabezado no se mecen (`src/app/globals.css:72`).
- [ ] Al marcar una nota como hecha no cae la hoja (`src/app/globals.css:151-153`).
- [ ] En Pausa la planta queda quieta y la cuenta sigue (`src/components/Pause.tsx:92`).
- [ ] Desactivalo y confirmá que las animaciones vuelven.

## 8. Cierre

- [ ] Borrar la nota de prueba y la del buzón.
- [ ] Pasar el resultado de cada [SIN VERIFICAR] a `docs/traspaso/ACTUAL.md`. Lo que falló va como arreglo en un PR aparte.
- [ ] Si todo anda o quedó arreglado, diseno-6 pasa a verde en el mapa.
