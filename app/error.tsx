"use client";

import { Button } from "@/components/ui";

export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="space-y-4">
      <h1 className="text-[28px] font-semibold">Something went wrong.</h1>
      <p className="text-muted">The page hit an unexpected error. Search data is not affected.</p>
      <div className="flex items-center gap-3">
        <Button onClick={reset}>Try again</Button>
        {error.digest && <span className="font-mono text-[12px] text-muted">error id {error.digest}</span>}
      </div>
    </div>
  );
}
