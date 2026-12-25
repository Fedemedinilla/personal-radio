# El episodio sale solo

El workflow «Episodio» corre domingos, martes y jueves a las 22:07 de Buenos Aires y arma el episodio del día siguiente. Está apagado hasta que la variable del repo `EPISODE_AUTO` valga `on` (`.github/workflows/episode.yml:36`). El botón de `/fede` y la corrida a mano andan igual, con el horario encendido o apagado.

## Encenderlo

Primero tiene que salir bien un episodio a mano: la corrida en verde, el episodio en Radio el día que le toca y el audio sonando. Una corrida en verde sola no alcanza, porque si falla la voz el episodio sale igual, sin audio.

1. Abrí [las variables de Actions](https://github.com/Fedemedinilla/personal-radio/settings/variables/actions). Es la pestaña «Variables», no la de «Secrets».
2. Tocá «New repository variable».
3. En el nombre poné `EPISODE_AUTO` y en el valor `on`, en minúsculas.

Para apagarlo, borrá la variable o cambiale el valor a `off`. No hace falta tocar el código.

## Qué esperar

- **Apagado:** cada noche de episodio queda en Actions una corrida «skipped». No arma nada ni gasta.
- **Si ya hay episodio para esa fecha:** la corrida termina sin gastar. Si lo hiciste antes a mano, queda el tuyo.
- **Si GitHub arranca tarde:** la corrida sigue tomando el episodio de esa noche, aunque ya haya pasado la medianoche (`scheduledEpisodeDate` en `src/lib/episode-date.ts`).
- **Si una noche falla o GitHub no la corre:** no hay reintento automático. Hasta las 21 del día del episodio, abrí la corrida en Actions y tocá «Re-run jobs». Si no hay corrida, usá «Run workflow» con la fecha del episodio.
- **Gasto de Claude:** el tope es de US$ 1 por episodio y US$ 10 por mes (`supabase/migrations/20261218000000_llm_ledger.sql:526`). La voz de Gemini se paga aparte y no entra en ese tope.

## Los 60 días de GitHub

En un repo público, GitHub apaga los horarios cuando pasan 60 días sin actividad en el repo ([documentación](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)). Si la app queda terminada y nadie sube cambios, el episodio deja de salir. Se vuelve a encender en Actions, en el workflow «Episodio», con «Enable workflow».
