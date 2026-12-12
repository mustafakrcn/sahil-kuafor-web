import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'] });

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#0a0a0c',
};

export const metadata: Metadata = {
  title: 'Sahil Kuaför — Yönetici Paneli',
  description: 'Sahil Erkek Kuaförü randevu ve işletme yönetimi',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Sahil Kuaför',
  },
  icons: {
    icon: '/icon-192.png',
    apple: '/apple-touch-icon.png',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr">
      <body className={`${inter.className} bg-[#0a0a0c] text-[#f8fafc] antialiased selection:bg-[#c0392b]/30`}>
        {children}
      </body>
    </html>
  );
}
