"use client";

import Link from "next/link";
import { OctagonAlert } from "lucide-react";
import { useLimits } from "@/lib/api/hooks";
import { limitTitle } from "@/lib/api/adapters";

export function BreachBanner() {
  const { data } = useLimits("active");
  const breaches = data?.checks.filter((c) => c.status === "breach") ?? [];
  if (!breaches.length) return null;
  return (
    <div
      role="alert"
      data-testid="breach-banner"
      className="flex items-center gap-3 border-b border-[#dc3c3d]/30 bg-[#dc3c3d] px-6 py-2 text-sm text-white"
    >
      <OctagonAlert className="size-4 shrink-0" aria-hidden />
      <span className="font-semibold">
        {breaches.length} active limit breach{breaches.length > 1 ? "es" : ""}:
      </span>
      <span className="truncate">
        {breaches
          .slice(0, 4)
          .map((c) => limitTitle(c))
          .join(" · ")}
        {breaches.length > 4 ? " …" : ""}
      </span>
      <Link href="/#limits" className="ml-auto shrink-0 underline underline-offset-2">
        View limits
      </Link>
    </div>
  );
}
