import { StremaBridgeReady } from '@/components/StremaBridgeReady';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';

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
          {children}
        </div>
      </body>
    </html>
  );
}