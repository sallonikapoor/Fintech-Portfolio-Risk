"use client";

import { useState } from "react";
import { useStressRun, useStressScenarios, type StressRunIn } from "@/lib/api/hooks";
import { ErrorState, Loading, QueryState, Warnings } from "@/components/common/states";
import { CustomBuilder } from "./custom-builder";
import { ScenarioPicker } from "./scenario-picker";
import { StressResults } from "./stress-results";

export function StressView() {
  const scenarios = useStressScenarios();
  const [request, setRequest] = useState<StressRunIn | null>(null);
  const run = useStressRun(request);
  const selectedId = request?.scenario_id ?? null;

  return (
    <QueryState q={scenarios} loadingClass="h-[480px]">
      {(d) => (
        <div className="flex flex-col gap-6">
          <ScenarioPicker
            scenarios={d.scenarios}
            selectedId={selectedId}
            historyAvailable={d.history_available}
            onSelect={(id) => setRequest({ scenario_id: id })}
          />
          <CustomBuilder
            factors={d.factors}
            sectors={d.sectors}
            running={run.isFetching && request?.custom != null}
            onRun={(body) => setRequest(body)}
          />
          <section aria-label="Stress results" aria-live="polite">
            {request === null ? (
              <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
                Pick a scenario above or build a custom one to see the estimated P&amp;L of the current portfolio.
              </p>
            ) : run.isPending ? (
              <Loading className="h-[480px]" />
            ) : run.isError ? (
              <ErrorState error={run.error} />
            ) : (
              <>
                <Warnings warnings={run.data.warnings} />
                <StressResults r={run.data} />
              </>
            )}
          </section>
        </div>
      )}
    </QueryState>
  );
}
