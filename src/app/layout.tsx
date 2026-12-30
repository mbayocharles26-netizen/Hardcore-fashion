import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { CookieNotice } from '@/components/cookie-notice';
import './globals.css';

const archivo = localFont({
  src: './fonts/archivo-latin.woff2', variable: '--font-archivo', weight: '100 900', display: 'swap',
  declarations: [{ prop: 'font-stretch', value: '62% 125%' }],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'https://hardcore-fashion.vercel.app'),
  title: { default: 'Hardcore Fashion', template: '%s | Hardcore Fashion' },
  description: 'Shop streetwear, hoodies, tees, jerseys and glasses from Hardcore Fashion in Kigali, Rwanda.',
};
export const viewport: Viewport = { themeColor: '#0c0d0e' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body className="font-sans">{children}<CookieNotice /></body>
    </html>
  );
}
