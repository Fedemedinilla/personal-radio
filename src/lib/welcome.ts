// SPEC §5.1: la bienvenida aparece solo si la app se abre en una pestaña de
// Safari y no instalada. Los pasos son los de iOS, así que fuera de iOS no aparece.

export type WelcomeContext = {
  userAgent: string;
  maxTouchPoints: number;
  /** navigator.standalone: true en iOS con la app abierta desde el ícono. */
  standalone: boolean;
  /** matchMedia('(display-mode: standalone)'). */
  displayStandalone: boolean;
  dismissed: boolean;
};

export function isIOS(userAgent: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true;
  // El iPad con iPadOS 13 o más se presenta como Mac; lo delata la pantalla táctil.
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1;
}

export function shouldShowWelcome(ctx: WelcomeContext): boolean {
  if (ctx.dismissed || ctx.standalone || ctx.displayStandalone) return false;
  return isIOS(ctx.userAgent, ctx.maxTouchPoints);
}
