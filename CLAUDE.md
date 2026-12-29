# personal-radio

PWA de regalo: tablero de notas más una radio privada de lunes, miércoles y viernes. Leé `SPEC.md` entero antes de escribir código. El estado de cada paso está en `docs/traspaso/ACTUAL.md`.

## El repo es público

- Ningún archivo lleva el nombre de la destinataria ni datos suyos. Lo personal se carga desde `/fede` y queda en Supabase.
- Ninguna clave en el repo, los logs ni el chat. Van en Vercel y en los Secrets de GitHub.

## Reglas

1. **TypeScript estricto.** Sin `any`. Los tipos compartidos van en `src/lib/types.ts`.
2. **Claude solo por `@fedemedinilla/claude-gateway`**, con tope de gasto. Nadie importa `@anthropic-ai/sdk` directo.
3. **Seguridad.**
   - Las notas de ella se cifran en su teléfono (SPEC D12, `src/lib/vault.ts`). Ninguna ruta recibe el texto ni la clave, y no se mandan a Claude, a Google ni a los logs. Si eso cambia, cambia antes el mensaje de `src/components/PrivacyIntro.tsx`.
   - El PIN de `/fede` tiene límite de intentos.
   - El token de invitación se borra de la dirección apenas se guarda la cookie.
4. **Scripts resilientes.** Sin calendario, sin intro ni outro, o sin temas cargados, el episodio sale igual. Cada paso deja su log (`[1/5] Fetching sources...`).
5. **iPhone primero.** `min-h-dvh`, safe areas, inputs de 16 px como mínimo y modo standalone.
6. **Base de datos.**
   - Las migraciones van en `supabase/migrations/`, cada tabla con RLS y su test pgTAP.
   - Nadie aplica nada a la base real sin el pedido de Federico.
   - Supabase y Vercel están bloqueados en las sesiones: la base se arma con una migración y Vercel publica desde GitHub.
7. **Textos.** El prompt del guion y los textos de la app pasan por `slop-lint` del toolkit. Son en castellano rioplatense con voseo.
8. **Audio grande.** Los MP3 nunca pasan por una ruta de Vercel, que corta el cuerpo de cada pedido en 4,5 MB.
   - El servidor firma una subida a Storage y el navegador sube directo. En radio-8 eso lo hacen `createSongUpload` (`src/lib/songs.ts:44`), el PUT del navegador (`src/components/FedeSongs.tsx:56`) y `markSongReady` (`src/lib/songs.ts:64`).
   - Lección aprendida. El corte es un error conocido y ya sabemos la causa. En local no aparece, porque vitest, Playwright y `next start` aceptan cuerpos grandes. Si una subida de audio falla en producción con todo en verde en local, la primera sospecha es el límite de 4,5 MB de las funciones de Vercel.

## Flujo

- Desde el segundo commit: rama `claude/<tema>` y un PR por paso. El merge lo hace Federico, o el Manager cuando él se lo pide.
- Commits chicos, con el porqué y el comando que lo verificó.
- Al cerrar cada bloque: `npm run build` y `npx tsc --noEmit` en verde.
- La sesión que arma el plan crea `mapa-roadmap.html` con la skill `mapa-roadmap`.

## Comandos

- `npm run dev`: la app en local. Copiá `.env.example` a `.env.local` con valores de prueba, nunca los reales.
- `npm run build` y `npx tsc --noEmit`: tienen que quedar en verde al cerrar cada bloque.
- `npm run lint` (ESLint) y `npm test` (vitest, carpeta `tests/`).
- `npm run test:db`: migraciones y pgTAP en un Postgres local descartable (`scripts/test-db.sh`). No toca la base real. Con el CLI de Supabase, `supabase test db`.
- Next.js 16: el middleware se llama `src/proxy.ts`. Antes de usar una API de Next, leé la guía en `node_modules/next/dist/docs/` (ver `AGENTS.md`).
