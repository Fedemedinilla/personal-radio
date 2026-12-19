'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ComponentType } from 'react';
import { TABS, tabForPath, type TabId } from '@/lib/tabs';
import { IconNotes, IconPause, IconRadio } from './icons';
import { NOTE_STYLES } from './noteColors';

const ICONS: Record<TabId, ComponentType<{ size?: number; className?: string }>> = {
  notas: IconNotes,
  radio: IconRadio,
  pausa: IconPause,
};

/** Barra fija abajo con las tres pestañas, por encima del safe area del iPhone. */
export function TabBar() {
  const active = tabForPath(usePathname())?.id;
  return (
    <nav
      aria-label="Secciones"
      className="tab-bar fixed inset-x-0 bottom-0 z-30 border-t border-ink/10 bg-paper/95 backdrop-blur"
    >
      <ul className="mx-auto flex max-w-md justify-around px-2 pt-1.5">
        {TABS.map((tab) => {
          const Icon = ICONS[tab.id];
          const current = tab.id === active;
          return (
            <li key={tab.id} className="flex-1">
              <Link
                href={tab.href}
                aria-current={current ? 'page' : undefined}
                className={`flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-2xl text-[13px] ${
                  current ? 'font-semibold text-ink' : 'text-muted'
                }`}
              >
                <span
                  className={`flex h-8 w-14 items-center justify-center rounded-full ${current ? NOTE_STYLES[tab.color].dot : ''}`}
                >
                  <Icon size={22} className={current ? 'text-leaf-deep night:text-paper' : undefined} />
                </span>
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
