import type { ReactNode, SVGProps } from 'react';

// Íconos botánicos (SPEC §6, etapa 4): un solo trazo de 1,8, puntas redondeadas
// y currentColor, así toman el color del texto que los rodea.
// Decorativos por defecto (aria-hidden): el texto de al lado dice qué son.

type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'> & { size?: number };

function Icon({ size = 20, children, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable={false}
      {...rest}
    >
      {children}
    </svg>
  );
}

/** Hoja con su nervadura. */
export function IconLeaf(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 19c0-8 5-14 14-14 0 9-6 14-14 14z" />
      <path d="M5 19l8-8M9.5 14.5h3M12 12V9" />
    </Icon>
  );
}

/** Brote de dos hojas: estados vacíos y "volver a empezar". */
export function IconSprout(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 21v-9" />
      <path d="M12 12c0-4-3-6-7-6 0 4 3 6 7 6z" />
      <path d="M12 10c0-3.5 2.5-6 7-6 0 4-3 6-7 6z" />
    </Icon>
  );
}

/** Micrófono con una hoja en el pie. Lo va a usar la voz (docs/plan-voz.md). */
export function IconMic(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
      <path d="M12 21c0-1.6 1.3-2.8 3.2-2.8 0 1.6-1.3 2.8-3.2 2.8z" />
    </Icon>
  );
}

/** Tilde con forma de tallo: marcar como hecha. */
export function IconCheck(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 12.5l4.5 4.5L19.5 6.5" />
      <path d="M19.5 6.5c-.2-1.6.6-2.9 2-3.5.3 1.6-.5 2.9-2 3.5z" />
    </Icon>
  );
}

/** Pestaña Notas: una nota con una hoja en la esquina. */
export function IconNotes(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M14 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8" />
      <path d="M8 9h8M8 13h5" />
      <path d="M20 14c-4 0-6 2-6 6 4 0 6-2 6-6z" />
    </Icon>
  );
}

/** Pestaña Radio: un brote que emite. */
export function IconRadio(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 21v-7" />
      <path d="M12 14c0-2.2 1.6-3.6 3.8-3.6 0 2.2-1.6 3.6-3.8 3.6z" />
      <path d="M7.5 9.5a6 6 0 0 1 9 0M4.5 6.5a10 10 0 0 1 15 0" />
    </Icon>
  );
}

/** Pestaña Pausa: una hoja que se abre dentro de un círculo de aire. */
export function IconPause(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 15.5c0-4 2.5-7 7-7 0 4.5-3 7-7 7z" />
    </Icon>
  );
}

/** Luna creciente con una hoja: el modo noche. */
export function IconMoon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z" />
      <path d="M16 4c0 1.7-1.1 3-3 3 0-1.7 1.1-3 3-3z" />
    </Icon>
  );
}

/** Compartir de iOS: el cuadrado con la flecha hacia arriba. */
export function IconShare(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 3v12M8 7l4-4 4 4" />
      <path d="M8 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-2" />
    </Icon>
  );
}

/** Agregar a la pantalla de inicio: un cuadrado con un más. */
export function IconAddSquare(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M12 8.5v7M8.5 12h7" />
    </Icon>
  );
}

/** Reproducir: un triángulo de puntas redondeadas. */
export function IconPlay(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M8 5.5v13l10.5-6.5z" />
    </Icon>
  );
}

/** Pausa del reproductor: dos barras, distinta del ícono de la pestaña Pausa. */
export function IconPauseBars(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9 5.5v13M15 5.5v13" />
    </Icon>
  );
}

/** Atrasar o adelantar: una flecha en curva. Con `forward` mira hacia adelante. */
export function IconSkip({ forward = false, ...props }: IconProps & { forward?: boolean }) {
  return (
    <Icon {...props}>
      <g transform={forward ? 'translate(24 0) scale(-1 1)' : undefined}>
        <path d="M5 12a7 7 0 1 0 2.1-5" />
        <path d="M5 4v4h4" />
      </g>
    </Icon>
  );
}

/** Canción anterior: un triángulo contra una barra. Con `forward`, la siguiente. */
export function IconTrack({ forward = false, ...props }: IconProps & { forward?: boolean }) {
  return (
    <Icon {...props}>
      <g transform={forward ? 'translate(24 0) scale(-1 1)' : undefined}>
        <path d="M18 6v12l-9-6z" />
        <path d="M6 6v12" />
      </g>
    </Icon>
  );
}

/** Cerrar: una cruz. */
export function IconClose(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
    </Icon>
  );
}
