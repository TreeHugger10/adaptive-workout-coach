import { redirect } from 'next/navigation';
import { currentUser } from '@/server/auth/session';
import { needsOnboarding } from '@/server/services/onboarding';

/**
 * Root route.
 *
 * The product has no marketing surface, so `/` is purely a router: signed-in
 * users land on their dashboard (or onboarding if they have not finished it),
 * and everyone else goes to sign-in.
 */
export default async function HomePage() {
  const user = await currentUser();
  if (!user) redirect('/login');
  redirect(needsOnboarding(user) ? '/onboarding' : '/dashboard');
}
