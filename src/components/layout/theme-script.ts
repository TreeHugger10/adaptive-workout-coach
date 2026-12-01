import type { ThemePreference } from '@/types/domain';

/**
 * The blocking theme script.
 *
 * Deliberately *not* in a `'use client'` module: the root layout is a server
 * component and has to call this during render to inline the result. The stored
 * preference lives in `localStorage` as well as the database so this can run
 * before first paint - otherwise every page load flashes the wrong theme.
 */

export const THEME_STORAGE_KEY = 'awc-theme';

export function themeScript(serverPreference: ThemePreference): string {
  return `(function(){try{
var stored=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});
var pref=stored||${JSON.stringify(serverPreference)};
var dark=pref==='dark'||(pref==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);
document.documentElement.classList.toggle('dark',dark);
document.documentElement.style.colorScheme=dark?'dark':'light';
}catch(e){}})();`;
}
