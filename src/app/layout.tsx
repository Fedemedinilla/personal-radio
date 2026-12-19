import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Fraunces, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

const sans = Plus_Jakarta_Sans({ variable: '--font-sans-app', subsets: ['latin'] });
const serif = Fraunces({ variable: '--font-serif-app', subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'Tu radio',
  description: 'Tus notas y tu radio de lunes, miércoles y viernes.',
  applicationName: 'Tu radio',
  appleWebApp: { capable: true, title: 'Tu radio', statusBarStyle: 'default' },
  formatDetection: { telephone: false },
  robots: { index: false, follow: false },
  icons: { apple: '/apple-touch-icon.png' },
  referrer: 'no-referrer',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#FAF7F2',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es-AR" suppressHydrationWarning className={`${sans.variable} ${serif.variable} antialiased`}>
      <body className="min-h-dvh bg-paper text-ink font-sans">{children}</body>
    </html>
  );
}
