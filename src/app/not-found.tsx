import { ButtonLink } from '@/components/ui/button';

export default function NotFound() {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-4">
      <h1 className="text-xl font-semibold tracking-tight">Not found</h1>
      <p className="text-sm text-muted-foreground">
        We could not find that page or workout. It may have been removed, or it may belong to a
        different account.
      </p>
      <ButtonLink href="/dashboard" className="self-start">
        Back to dashboard
      </ButtonLink>
    </main>
  );
}
