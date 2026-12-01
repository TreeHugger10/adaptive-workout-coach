import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { themeScript } from '@/components/layout/theme-script';
import { currentUser } from '@/server/auth/session';
import type { ThemePreference } from '@/types/domain';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'Adaptive Workout Coach',
    template: '%s - Adaptive Workout Coach',
  },
  description:
    'Flexible, personalised strength workouts that adapt to the exercises you actually complete, with muscle-balance tracking, recurring schedules and 24-hour follow-ups.',
  applicationName: 'Adaptive Workout Coach',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fbfcfd' },
    { media: '(prefers-color-scheme: dark)', color: '#0d1017' },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // The signed-in user's stored theme seeds the inline script, so a user who
  // has never visited on this device still gets their own theme on first paint.
  let preference: ThemePreference = 'system';
  try {
    const user = await currentUser();
    if (user) preference = user.themePreference;
  } catch {
    // Theme is cosmetic: never let it break rendering.
  }

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript(preference) }} />
      </head>
      <body className="min-h-dvh bg-background text-foreground">
        <a href="#main" className="skip-link">
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
