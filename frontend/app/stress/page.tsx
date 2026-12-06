import { StressView } from "@/components/stress/stress-view";

export default function StressPage() {
  return (
    <div className="mx-auto flex max-w-[1600px] flex-col gap-4">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Stress Testing</h1>
        <p className="text-xs text-muted-foreground" data-testid="stress-label">
          Stress results are estimates from factor betas and historical replay on ETF-proxy factors, applied to the
          current portfolio. Bond exposure is via ETF proxies; &ldquo;proxied&rdquo; marks positions without history in
          a replay window (estimated as beta × SPY).
        </p>
      </div>
      <StressView />
    </div>
  );
}
