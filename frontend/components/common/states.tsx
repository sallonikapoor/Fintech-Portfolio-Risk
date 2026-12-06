"use client";

import { AlertTriangle, CircleSlash, Info } from "lucide-react";
import type { ReactNode } from "react";
import { ApiError } from "@/lib/api/client";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export function Loading({ className }: { className?: string }) {
  return <Skeleton className={cn("h-64 w-full", className)} aria-label="Loading" />;
}

export function ErrorState({ error, className }: { error: unknown; className?: string }) {
  const msg = error instanceof Error ? error.message : "Unknown error";
  const unreachable = !(error instanceof ApiError);
  return (
    <div
      role="status"
      className={cn(
        "flex min-h-32 items-start gap-2 rounded-md border border-[#dc3c3d]/40 bg-[#dc3c3d]/5 p-4 text-sm",
        className,
      )}
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[#dc3c3d]" aria-hidden />
      <div>
        <div className="font-medium">Couldn&apos;t load this data</div>
        <div className="text-muted-foreground">
          {unreachable ? "The API is unreachable. Start it with `make api`." : msg}
        </div>
      </div>
    </div>
  );
}

export function Empty({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex min-h-32 items-center justify-center gap-2 text-sm text-muted-foreground", className)}>
      <CircleSlash className="size-4" aria-hidden />
      {children}
    </div>
  );
}

/** Shows backend `warnings` verbatim (no silent fallbacks). */
export function Warnings({ warnings }: { warnings?: string[] | null }) {
  if (!warnings?.length) return null;
  return (
    <div className="mb-4 flex flex-col gap-1 rounded-md border border-[#d97706]/40 bg-[#d97706]/10 p-3 text-sm">
      {warnings.map((w) => (
        <div key={w} className="flex gap-2">
          <Info className="mt-0.5 size-4 shrink-0 text-[#d97706]" aria-hidden />
          {w}
        </div>
      ))}
    </div>
  );
}

/** Renders loading / error / content for a query. */
export function QueryState<T>({
  q,
  children,
  loadingClass,
}: {
  q: { data?: T; error: unknown; isPending: boolean };
  children: (data: T) => ReactNode;
  loadingClass?: string;
}) {
  if (q.isPending) return <Loading className={loadingClass} />;
  if (q.error || q.data === undefined) return <ErrorState error={q.error} />;
  return <>{children(q.data)}</>;
}
