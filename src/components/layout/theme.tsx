'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import { THEME_PREFERENCES, type ThemePreference } from '@/types/domain';
import { THEME_STORAGE_KEY } from './theme-script';

/**
 * Theme switching.
 *
 * The stored preference lives in two places on purpose: the database, so it
 * follows the user across devices, and `localStorage`, so the inline script in
 * the root layout can apply the right class before first paint. Without the
 * second one there is a visible flash of the wrong theme on every load.
 */

function applyTheme(preference: ThemePreference): void {
  const dark =
    preference === 'dark' ||
    (preference === 'system' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}

const OPTIONS: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
];

export function ThemeToggle({
  initial,
  className,
}: {
  initial: ThemePreference;
  className?: string;
}) {
  const [preference, setPreference] = useState<ThemePreference>(initial);

  // Read the client's stored choice after mount. Rendering from it directly
  // would not match the server HTML.
  useEffect(() => {
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (stored && (THEME_PREFERENCES as readonly string[]).includes(stored)) {
        setPreference(stored as ThemePreference);
      }
    } catch {
      // Private browsing or blocked storage: the server preference stands.
    }
  }, []);

  // Follow the OS while the preference is "system".
  useEffect(() => {
    if (preference !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [preference]);

  const choose = (next: ThemePreference) => {
    setPreference(next);
    applyTheme(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Non-fatal: the theme still applies for this page view.
    }
  };

  return (
    <div
      className={cn(
        'inline-flex items-center gap-0.5 rounded-lg border border-border bg-card p-0.5',
        className,
      )}
      role="radiogroup"
      aria-label="Colour theme"
    >
      {OPTIONS.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={preference === value}
          onClick={() => choose(value)}
          className={cn(
            'inline-flex size-8 items-center justify-center rounded-md transition-colors',
            preference === value
              ? 'bg-primary-muted text-primary'
              : 'text-muted-foreground hover:bg-muted',
          )}
          title={`${label} theme`}
        >
          <Icon className="size-4" aria-hidden="true" />
          <span className="sr-only">{label} theme</span>
        </button>
      ))}
    </div>
  );
}
