import { KpiRow } from "@/components/kpi/kpi-row";
import { LimitGauges } from "@/components/alerts/limit-gauges";
import { PerformanceCharts } from "@/components/charts/performance-charts";
import { HoldingsTable } from "@/components/tables/holdings-table";
import { SectorTreemap } from "@/components/charts/sector-treemap";
import { SectorLongShort } from "@/components/exposure/sector-long-short";

export default function OverviewPage() {
  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Overview</h1>
        <p className="text-xs text-muted-foreground">Pro forma (current holdings). All figures from the risk API.</p>
      </div>
      <KpiRow />
      <LimitGauges />
      <PerformanceCharts />
      <div className="grid grid-cols-2 gap-4">
        <SectorTreemap />
        <SectorLongShort compact />
      </div>
      <HoldingsTable />
    </div>
  );
}
