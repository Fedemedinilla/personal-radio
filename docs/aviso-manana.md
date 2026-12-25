# Encender el aviso de la mañana

Los lunes, miércoles y viernes a las 7:30, el iPhone avisa que hay episodio nuevo. Le llega solo a quien tocó «Activar avisos» en Radio, y solo si el episodio de ese día existe.

El código está, pero apagado. Encenderlo son cinco pasos, una sola vez. No hay ninguna migración: la tabla `push_subscriptions` ya está en la base.

**Nunca pegues la clave privada en el chat ni en el repo.**

## Pasos

- [ ] **1. Generá las dos claves.** Abrí PowerShell, pegá esta línea y tocá Enter:

  ```powershell
  $k=[Security.Cryptography.ECDsa]::Create([Security.Cryptography.ECCurve]::CreateFromFriendlyName('nistP256')).ExportParameters($true); function b($x){[Convert]::ToBase64String($x).TrimEnd('=').Replace('+','-').Replace('/','_')}; "Publica: $(b ([byte[]](,4+$k.Q.X+$k.Q.Y)))"; "Privada: $(b $k.D)"
  ```

  Muestra una pública (87 caracteres) y una privada (43). Guardá las dos en tu gestor de contraseñas. Correla una sola vez: con claves nuevas, hay que volver a cargar todo.

- [ ] **2. En Vercel**, proyecto `personal-radio`, **Settings**, **Environment Variables**: sumá `NEXT_PUBLIC_VAPID_PUBLIC_KEY` con la pública, solo en **Production**. Después, **Deployments**, los tres puntos del último, **Redeploy**.

- [ ] **3. En GitHub**, [Secrets de Actions](https://github.com/Fedemedinilla/personal-radio/settings/secrets/actions), **New repository secret**. Cargá tres:

  | Nombre | Valor |
  |---|---|
  | `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | La pública, la misma de Vercel |
  | `VAPID_PRIVATE_KEY` | La privada |
  | `VAPID_SUBJECT` | `mailto:` y tu mail, sin espacios. Es el contacto que ven Apple o Google si algo anda mal |

  También usa `NEXT_PUBLIC_SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`, los mismos del episodio (`docs/prueba-iphone.md`, B3).

- [ ] **4. Probalo en tu iPhone.** Abrí la app desde el ícono de la pantalla de inicio (en una pestaña de Safari la opción no aparece), entrá a **Radio**, bajá hasta el final y tocá **Activar avisos**. Después, en [la acción «Aviso de la mañana»](https://github.com/Fedemedinilla/personal-radio/actions/workflows/morning-push.yml), tocá **Run workflow** con la prueba marcada. En uno o dos minutos llega «Prueba: así llega el aviso de la mañana.»

  La prueba le llega a **todos** los que activaron los avisos. Hacela antes de que ella los active.

- [ ] **5. Encendé el horario.** En GitHub, [Variables de Actions](https://github.com/Fedemedinilla/personal-radio/settings/variables/actions), **New repository variable**: `MORNING_PUSH` con el valor `on`. Para apagarlo, borrala.

Ella lo activa igual que en el paso 4, si quiere. Con el mismo botón se desactiva.

## Si algo falla

| Qué ves | Qué hacer |
|---|---|
| No aparece «Aviso de la mañana» en Radio | Falta el paso 2 o el Redeploy, o la app no está abierta desde el ícono |
| «Los avisos están bloqueados» | En el iPhone: Ajustes, Notificaciones, Tu radio |
| La acción dice «Falta la variable…» | Falta ese secreto del paso 3 |
| La acción dice «un envío falló (400)» o «(403)» | Las claves de Vercel y de GitHub no son la misma pareja, o `VAPID_SUBJECT` está mal |
| La acción dice «Nadie pidió el aviso» | El paso 4 no llegó a guardarse: desactivá y activá de nuevo |
| La acción dice «Hoy no hay episodio» | Anda bien: ese día no se generó |

## Para tener en cuenta

- **Si cambiás el link de invitación porque se filtró**, borrá también las filas de `push_subscriptions` en Supabase (**Table Editor**). Si no, quien lo haya usado puede seguir recibiendo el aviso, con el título del episodio. El teléfono de ella se vuelve a anotar solo al abrir Radio.
- **GitHub puede atrasar el horario** cuando tiene mucha carga, o saltear una corrida.
- **GitHub apaga los horarios de un repo público después de 60 días sin actividad.** Para prenderlo de nuevo, entrá a la acción y tocá **Enable workflow**.
- Las dos cosas salen de la [documentación de GitHub](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows).
- [SIN VERIFICAR] La llegada a un iPhone real y la línea del paso 1 en Windows PowerShell 5.1. La línea se probó en PowerShell 7.5: las dos claves forman pareja.
