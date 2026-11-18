import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { Suspense, type ReactNode } from 'react';
import { PrintPrep } from '@/components/print-prep';
import { LoadingScreen } from '@/components/progress';
import { ToastProvider } from '@/components/toast';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Manuela 4B', template: '%s · Manuela 4B' },
  description: 'Manuela 4B homeowners portal — dues, facility bookings, equipment and community updates.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#0a2620',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-PH" className={inter.variable}>
      <body>
        <ToastProvider>
          <Suspense fallback={<LoadingScreen />}>{children}</Suspense>
          <PrintPrep />
        </ToastProvider>
      </body>
    </html>
  );
}
