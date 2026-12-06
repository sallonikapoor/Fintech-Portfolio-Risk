import { AlertsTable } from "@/components/alerts/alerts-table";

export default function AlertsPage() {
  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Alerts</h1>
        <p className="text-xs text-muted-foreground">
          Current limit warnings and breaches, recomputed from the latest snapshot. Alert history is not stored in this
          phase.
        </p>
      </div>
      <AlertsTable />
    </div>
  );
}
