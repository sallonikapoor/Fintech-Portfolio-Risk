"use client";

import { CalendarRange, Zap } from "lucide-react";
import type { Schemas } from "@/lib/api/client";
import { date } from "@/lib/format";
import { cn } from "@/lib/utils";

type Scenario = Schemas["StressScenario"];

function ScenarioCard({
  s,
  selected,
  onSelect,
  needsHistory,
}: {
  s: Scenario;
  selected: boolean;
  onSelect: () => void;
  needsHistory: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      data-testid={`scenario-${s.id}`}
      className={cn(
        "flex h-full flex-col gap-1 rounded-lg border bg-card p-3 text-left text-sm transition-colors hover:bg-muted/60",
        selected && "border-[#257de0] ring-2 ring-[#257de0]/30",
      )}
    >
      <span className="font-medium">{s.name}</span>
      {s.start && s.end && (
        <span className="text-[11px] text-muted-foreground tabular-nums">
          {date(s.start)} → {date(s.end)}
        </span>
      )}
      <span className="text-xs text-muted-foreground">{s.description}</span>
      {needsHistory && (
        <span className="mt-auto pt-1 text-[11px] text-[#b45309] dark:text-[#f59e0b]">
          Needs the history cache: run <code>make data-history</code>
        </span>
      )}
    </button>
  );
}

export function ScenarioPicker({
  scenarios,
  selectedId,
  historyAvailable,
  onSelect,
}: {
  scenarios: Scenario[];
  selectedId: string | null;
  historyAvailable: boolean;
  onSelect: (id: string) => void;
}) {
  const groups = [
    { title: "Historical replay", icon: CalendarRange, items: scenarios.filter((s) => s.type === "historical") },
    { title: "Hypothetical shocks", icon: Zap, items: scenarios.filter((s) => s.type !== "historical") },
  ];
  return (
    <div className="flex flex-col gap-4">
      {groups.map(({ title, icon: Icon, items }) =>
        items.length ? (
          <section key={title} aria-label={title}>
            <h2 className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              <Icon className="size-3.5" aria-hidden />
              {title}
            </h2>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
              {items.map((s) => (
                <ScenarioCard
                  key={s.id}
                  s={s}
                  selected={s.id === selectedId}
                  onSelect={() => onSelect(s.id)}
                  needsHistory={s.type === "historical" && !historyAvailable}
                />
              ))}
            </div>
          </section>
        ) : null,
      )}
    </div>
  );
}
