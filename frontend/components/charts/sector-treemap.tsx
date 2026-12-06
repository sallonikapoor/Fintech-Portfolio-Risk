"use client";

import { ResponsiveContainer, Tooltip, Treemap } from "recharts";
import { useExposures } from "@/lib/api/hooks";
import { money, pct } from "@/lib/format";
import { usePalette } from "@/lib/use-palette";
import { ChartCard } from "@/components/common/chart-card";
import { Empty, QueryState } from "@/components/common/states";
import { TooltipBox } from "./chart-tooltip";

type Node = { name: string; size: number; net: number; long: number; short: number; gross_usd: number };

function Cell(props: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  name?: string;
  size?: number;
  fill: string;
  surface: string;
}) {
  const { x = 0, y = 0, width = 0, height = 0, name, size, fill, surface } = props;
  const showLabel = width > 64 && height > 34;
  return (
    <g>
      <rect x={x} y={y} width={width} height={height} rx={4} fill={fill} stroke={surface} strokeWidth={2} />
      {showLabel && (
        <>
          <text x={x + 8} y={y + 18} fill="#ffffff" fontSize={12} fontWeight={600}>
            {name && name.length * 7 > width - 12
              ? `${name.slice(0, Math.max(3, Math.floor((width - 16) / 7)))}…`
              : name}
          </text>
          <text x={x + 8} y={y + 33} fill="#ffffff" fontSize={11}>
            {pct(size ?? 0, 1)}
          </text>
        </>
      )}
    </g>
  );
}

export function SectorTreemap() {
  const q = useExposures("sector");
  const c = usePalette();
  return (
    <ChartCard
      title="Gross exposure by sector"
      description="Area = gross exposure (% of NAV). Bond exposure via ETF proxies; SPY hedge under Multi-Sector."
    >
      <QueryState q={q} loadingClass="h-80">
        {(d) => {
          const nodes: Node[] = d.rows
            .filter((r) => r.gross > 0)
            .map((r) => ({
              name: r.group,
              size: r.gross,
              net: r.net,
              long: r.long,
              short: r.short,
              gross_usd: r.gross_usd,
            }));
          if (!nodes.length) return <Empty>No sector exposure.</Empty>;
          return (
            <div className="h-80" data-testid="sector-treemap">
              <ResponsiveContainer>
                <Treemap
                  data={nodes}
                  dataKey="size"
                  nameKey="name"
                  isAnimationActive={false}
                  content={<Cell fill={c.portfolio} surface="var(--card)" />}
                >
                  <Tooltip
                    content={({ active, payload }) => {
                      const p = payload?.[0]?.payload as Node | undefined;
                      if (!active || !p) return null;
                      return (
                        <TooltipBox
                          title={p.name}
                          rows={[
                            { label: "Gross", value: `${pct(p.size)} (${money(p.gross_usd)})` },
                            { label: "Long", value: pct(p.long) },
                            { label: "Short", value: pct(p.short) },
                            { label: "Net", value: pct(p.net) },
                          ]}
                        />
                      );
                    }}
                  />
                </Treemap>
              </ResponsiveContainer>
            </div>
          );
        }}
      </QueryState>
    </ChartCard>
  );
}
