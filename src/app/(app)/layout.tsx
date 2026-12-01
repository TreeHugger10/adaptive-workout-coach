import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/layout/app-shell';
import { currentUser } from '@/server/auth/session';
import { repositories } from '@/server/repositories';
import { needsOnboarding } from '@/server/services/onboarding';

/**
 * Authenticated layout.
 *
 * The gate for every signed-in page: no user means sign-in, an unfinished
 * profile means onboarding. Doing it in the layout rather than in each page
 * means a new route cannot accidentally ship unprotected.
 */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await currentUser();
  if (!user) redirect('/login');
  if (needsOnboarding(user)) redirect('/onboarding');

  const repos = await repositories();
  const unread = await repos.notifications.countUnread(user.id);

  return (
    <AppShell
      userName={user.name ?? user.email}
      userEmail={user.email}
      themePreference={user.themePreference}
      unreadNotifications={unread}
    >
      {children}
    </AppShell>
  );
}
