import { isNightTime, NIGHT_ENDS, NIGHT_STARTS, NIGHT_TZ } from './night';

// Tema de la app según la hora de Buenos Aires: de 21 a 5 es de noche (bosque con ámbar).
// Lo aplica THEME_SCRIPT antes de pintar, para que no parpadee, y ThemeSync lo mantiene.

export type Theme = 'day' | 'night';

export const DAY_THEME_COLOR = '#faf7f2';
export const NIGHT_THEME_COLOR = '#14201a';

export function themeFor(date: Date): Theme {
  return isNightTime(date) ? 'night' : 'day';
}

/** Marca o saca data-theme en <html> y tiñe la barra de estado. Corre también en el navegador. */
export function applyTheme(theme: Theme, doc: Document = document): void {
  if (theme === 'night') doc.documentElement.setAttribute('data-theme', 'night');
  else doc.documentElement.removeAttribute('data-theme');
  // Next puede dejar más de un meta theme-color: se tiñen todos.
  doc.querySelectorAll('meta[name="theme-color"]').forEach((m) =>
    m.setAttribute('content', theme === 'night' ? NIGHT_THEME_COLOR : DAY_THEME_COLOR),
  );
}

/** El mismo cálculo, en JS plano, para un <script> en línea que corre antes de React. */
export const THEME_SCRIPT = `(function(){try{var h=Number(new Intl.DateTimeFormat('en-US',{timeZone:'${NIGHT_TZ}',hour:'numeric',hourCycle:'h23'}).format(new Date()));var n=h>=${NIGHT_STARTS}||h<${NIGHT_ENDS};var r=document.documentElement;if(n)r.setAttribute('data-theme','night');else r.removeAttribute('data-theme');var ms=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<ms.length;i++)ms[i].setAttribute('content',n?'${NIGHT_THEME_COLOR}':'${DAY_THEME_COLOR}');}catch(e){}})();`;
