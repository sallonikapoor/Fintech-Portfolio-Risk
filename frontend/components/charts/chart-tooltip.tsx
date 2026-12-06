"use client";

// Shared tooltip body for Recharts: exact values, text in text inks, color swatch carries identity.
export type TooltipRow = { label: string; value: string; color?: string; dashed?: boolean };

export function TooltipBox({ title, rows }: { title?: string; rows: TooltipRow[] }) {
  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      {title && <div className="mb-1 font-medium">{title}</div>}
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2 tabular-nums">
          {r.color && (
            <span
              className="inline-block h-0.5 w-3"
              style={{ borderTop: `2px ${r.dashed ? "dashed" : "solid"} ${r.color}` }}
              aria-hidden
            />
          )}
          <span className="text-muted-foreground">{r.label}</span>
          <span className="ml-auto pl-3 font-medium">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

export const axisTick = (color: string) => ({ fill: color, fontSize: 11 });
