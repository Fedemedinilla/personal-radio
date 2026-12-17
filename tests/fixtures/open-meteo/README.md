# Respuestas guardadas de Open-Meteo

Las armé a mano con la forma de `/v1/forecast` y `daily=...&timezone=America/Argentina/Buenos_Aires`. No son capturas de la API. Los tests no hacen llamadas en vivo.

- `verano-calor.json`: un día de enero con calor fuerte y UV extremo.
- `invierno.json`: un día de julio, fresco y con UV bajo.
- `dato-faltante.json`: el UV llega en `null`.

[SIN VERIFICAR] La forma exacta contra una respuesta real. Hay que compararla con una llamada antes del pipeline de la etapa 2.
