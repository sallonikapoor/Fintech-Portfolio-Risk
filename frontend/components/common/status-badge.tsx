import { CircleAlert, CircleCheck, OctagonAlert } from "lucide-react";
import { cn } from "@/lib/utils";

export type Status = "ok" | "warning" | "breach";

export const STATUS_COLOR: Record<Status, string> = { ok: "#0aac23", warning: "#d97706", breach: "#dc3c3d" };

/** Status always ships with icon + label, never color alone. */
export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  const Icon = status === "breach" ? OctagonAlert : status === "warning" ? CircleAlert : CircleCheck;
  return (
    <span
      className={cn("inline-flex items-center gap-1 text-xs font-medium", className)}
      style={{ color: STATUS_COLOR[status] }}
    >
      <Icon className="size-3.5" aria-hidden />
      {status}
    </span>
  );
}
