'use client';

import {
  Activity,
  BarChart3,
  Bell,
  CalendarClock,
  Dumbbell,
  History,
  LayoutDashboard,
  Settings,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { ThemeToggle } from './theme';
import type { ThemePreference } from '@/types/domain';
import { SignOutButton } from '@/features/auth/sign-out-button';

/**
 * Application shell.
 *
 * A sidebar on large screens and a bottom tab bar on phones, because logging a
 * workout happens on a phone, one-handed, between sets. The nav is a real
 * `<nav>` with `aria-current` on the active link, so it reads correctly to
 * assistive technology without extra plumbing.
 */

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  /** Shown in the phone tab bar. The rest live in the "More" area. */
  primary?: boolean;
}

const NAV: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, primary: true },
  { href: '/history', label: 'History', icon: History, primary: true },
  { href: '/muscle-balance', label: 'Muscle balance', icon: BarChart3, primary: true },
  { href: '/activity', label: 'Activity', icon: Activity, primary: true },
  { href: '/schedule', label: 'Schedule', icon: CalendarClock },
  { href: '/notifications', label: 'Notifications', icon: Bell },
  { href: '/settings', label: 'Settings', icon: Settings },
];

function isActive(pathname: string, href: string): boolean {
  if (href === '/dashboard') return pathname === '/dashboard';
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({
  children,
  userName,
  userEmail,
  themePreference,
  unreadNotifications,
}: {
  children: ReactNode;
  userName: string;
  userEmail: string;
  themePreference: ThemePreference;
  unreadNotifications: number;
}) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      {/* ------------------------------------------------ desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-border bg-card lg:flex lg:flex-col">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Dumbbell className="size-5" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold leading-tight">
            Adaptive
            <br />
            Workout Coach
          </span>
        </div>

        <nav aria-label="Main" className="flex-1 space-y-1 px-3">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors',
                  active
                    ? 'bg-primary-muted font-medium text-primary'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span className="flex-1 truncate">{label}</span>
                {href === '/notifications' && unreadNotifications > 0 ? (
                  <span className="tabular rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground">
                    {unreadNotifications}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-border p-4">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{userName}</p>
            <p className="truncate text-xs text-muted-foreground">{userEmail}</p>
          </div>
          <ThemeToggle initial={themePreference} />
          <SignOutButton />
        </div>
      </aside>

      {/* ------------------------------------------------- mobile top bar */}
      <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-border bg-card/95 px-4 py-3 backdrop-blur lg:hidden">
        <Link href="/dashboard" className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Dumbbell className="size-4" aria-hidden="true" />
          </span>
          <span className="text-sm font-semibold">Workout Coach</span>
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href="/notifications"
            className="relative inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
          >
            <Bell className="size-4" aria-hidden="true" />
            <span className="sr-only">
              Notifications{unreadNotifications > 0 ? `, ${unreadNotifications} unread` : ''}
            </span>
            {unreadNotifications > 0 ? (
              <span
                className="absolute right-1.5 top-1.5 size-2 rounded-full bg-primary"
                aria-hidden="true"
              />
            ) : null}
          </Link>
          <Link
            href="/settings"
            className="inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
          >
            <Settings className="size-4" aria-hidden="true" />
            <span className="sr-only">Settings</span>
          </Link>
        </div>
      </header>

      {/* ------------------------------------------------------ main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <main id="main" className="flex-1 px-4 pb-24 pt-5 sm:px-6 lg:px-8 lg:pb-10 lg:pt-8">
          <div className="mx-auto w-full max-w-5xl">{children}</div>
        </main>
      </div>

      {/* -------------------------------------------- mobile bottom tabs */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-border bg-card/95 backdrop-blur lg:hidden"
      >
        {[...NAV.filter((item) => item.primary), { href: '/schedule', label: 'Schedule', icon: CalendarClock }].map(
          ({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-14 flex-col items-center justify-center gap-1 px-1 text-[0.65rem] transition-colors',
                  active ? 'text-primary' : 'text-muted-foreground',
                )}
              >
                <Icon className="size-5" aria-hidden="true" />
                <span className="truncate">{label === 'Muscle balance' ? 'Balance' : label}</span>
              </Link>
            );
          },
        )}
      </nav>
    </div>
  );
}
