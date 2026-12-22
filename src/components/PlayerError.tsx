/** Cuando ni con una dirección nueva se pudo seguir. */
export function PlayerError() {
  return (
    <p role="alert" className="text-sm text-danger">
      No pudimos seguir con el audio. Fijate si tenés conexión y volvé a darle play.
    </p>
  );
}
