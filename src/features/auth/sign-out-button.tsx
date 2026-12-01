'use client';

import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { useAction } from '@/components/use-action';
import { signOutAction } from '@/server/actions/auth';

export function SignOutButton() {
  const router = useRouter();
  const { run, pending } = useAction(signOutAction);

  return (
    <Button
      variant="outline"
      size="sm"
      full
      disabled={pending}
      onClick={() =>
        void run(undefined, (data) => {
          router.replace(data.redirectTo);
          router.refresh();
        })
      }
    >
      <LogOut className="size-4" aria-hidden="true" />
      {pending ? 'Signing out...' : 'Sign out'}
    </Button>
  );
}
