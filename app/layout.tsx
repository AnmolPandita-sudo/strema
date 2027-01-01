import { StremaBridgeReady } from '@/components/StremaBridgeReady';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { AndroidDownloadButton } from '@/components/AndroidDownloadBanner';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#000000',
};

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'Streamable',
    template: '%s • Streamable',
  },
  description: 'Watch movies and TV shows with a clean streaming experience.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className={`${inter.className} bg-black text-[#f5f5f7] antialiased`}>
        <div className="min-h-screen bg-black text-[#f5f5f7]">
          <StremaBridgeReady />
          <AndroidDownloadButton className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2" />
          {children}
        </div>
      </body>
    </html>
  );
}