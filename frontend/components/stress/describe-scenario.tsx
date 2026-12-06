"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Info, Sparkles } from "lucide-react";
import type { Schemas } from "@/lib/api/client";
import { useParseScenario, useParseStatus } from "@/lib/api/hooks";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const MAX = 500;
const EXAMPLES = ["Oil spikes 40% and tech sells off 15%", "Rates rise 150 bp", "Market crashes 20%"];

/** Text box → draft scenario from the local LLM. The draft only fills the builder; the user runs it. */
export function DescribeScenario({ onDraft }: { onDraft: (scenario: Schemas["CustomScenarioIn"]) => void }) {
  const status = useParseStatus();
  const parse = useParseScenario();
  const [text, setText] = useState("");
  const [slow, setSlow] = useState(false);

  // After 3 s of waiting, say the model is probably loading (first call can take 10–30 s).
  useEffect(() => {
    if (!parse.isPending) return;
    const t = setTimeout(() => setSlow(true), 3000);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [parse.isPending]);

  const generate = () =>
    parse.mutate(text.trim(), {
      onSuccess: (d) => onDraft(d.scenario),
    });

  const enabled = status.data?.enabled ?? false;
  const result = parse.data;
  const warnings = result?.warnings ?? [];

  return (
    <Card data-testid="describe-scenario">
      <CardHeader>
        <CardTitle className="flex items-center gap-1.5 text-sm font-semibold">
          <Sparkles className="size-4 text-[#257de0]" aria-hidden />
          Describe a scenario
        </CardTitle>
        <CardDescription className="text-xs">
          AI-assisted (local open-source model{status.data ? `: ${status.data.model}` : ""}). It only translates your
          text into shocks. Review before running. All P&amp;L is calculated by the risk engine. Small models make
          mistakes: check the numbers and signs.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {status.isPending ? (
          <p className="text-xs text-muted-foreground">Checking for the local LLM…</p>
        ) : !enabled ? (
          <p
            className="flex items-start gap-2 rounded-md border border-dashed p-3 text-xs text-muted-foreground"
            data-testid="llm-disabled"
          >
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              {status.data?.detail ??
                "Local LLM not running. Install Ollama and run `ollama pull llama3.2:3b` (see README)."}{" "}
              The manual builder below still works.
            </span>
          </p>
        ) : (
          <>
            <div className="relative">
              <textarea
                aria-label="Describe a scenario"
                value={text}
                maxLength={MAX}
                rows={2}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && text.trim() && !parse.isPending) generate();
                }}
                placeholder="e.g. Oil spikes 40% and tech sells off 15%"
                className="w-full resize-y rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              />
              <span className="absolute right-2 bottom-2 text-[11px] text-muted-foreground tabular-nums">
                {text.length}/{MAX}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setText(ex)}
                  className="rounded-full border bg-muted/50 px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  {ex}
                </button>
              ))}
              <Button
                size="sm"
                className="ml-auto"
                onClick={generate}
                disabled={!text.trim() || parse.isPending}
                data-testid="generate-scenario"
              >
                <Sparkles aria-hidden />
                {parse.isPending ? (slow ? "Loading model…" : "Generating…") : "Generate scenario"}
              </Button>
            </div>
          </>
        )}

        {parse.isError && (
          <div role="alert" className="flex gap-2 rounded-md border border-[#dc3c3d]/40 bg-[#dc3c3d]/5 p-3 text-sm">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[#dc3c3d]" aria-hidden />
            <div>
              <div className="font-medium">Couldn&apos;t draft a scenario</div>
              <div className="text-muted-foreground">{parse.error.message}</div>
            </div>
          </div>
        )}
        {result && !parse.isPending && (
          <div className="flex flex-col gap-2" aria-live="polite">
            <div
              className="rounded-md border border-[#257de0]/40 bg-[#257de0]/5 p-3 text-sm"
              data-testid="interpretation"
            >
              {result.interpretation}{" "}
              <span className="text-muted-foreground">
                Loaded into the custom builder below. Edit anything, then click Run.
              </span>
            </div>
            {warnings.length > 0 && (
              <ul
                className="flex flex-col gap-1 rounded-md border border-[#d97706]/40 bg-[#d97706]/10 p-3 text-sm"
                data-testid="parse-warnings"
              >
                {warnings.map((w) => (
                  <li key={w} className="flex gap-2">
                    <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[#d97706]" aria-hidden />
                    {w}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
