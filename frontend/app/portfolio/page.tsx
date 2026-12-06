import { PortfolioEditor } from "@/components/portfolio/portfolio-editor";

export default function PortfolioPage() {
  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Portfolio</h1>
        <p className="text-xs text-muted-foreground">
          Build the active portfolio. Saving recomputes every page (Overview, Risk &amp; Exposure, Alerts). Reset
          restores the original seeded holdings exactly.
        </p>
      </div>
      <PortfolioEditor />
    </div>
  );
}
