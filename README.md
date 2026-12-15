# personal-radio

PWA para iPhone: un tablero de notas y una radio privada de lunes, miércoles y viernes. La especificación está en `SPEC.md`.

## Arrancar

```bash
npm install
cp .env.example .env.local   # valores de prueba; los reales viven en Vercel y en GitHub Secrets
npm run dev
```

## Verificar

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
npm run test:db   # Postgres 16 + pgTAP local, descartable
```

## Base de datos

Las migraciones están en `supabase/migrations/` y los tests pgTAP en `supabase/tests/database/`. Cada tabla tiene RLS sin políticas: solo entra la service role, desde las rutas de la API.
