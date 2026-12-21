import type { ReactNode } from 'react';
import '@mailblock/core/editor/styles.css';
import './globals.css';

export const metadata = { title: 'mailblock + Next.js sample' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
