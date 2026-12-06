"use client";

import { useEffect, useId, useState } from "react";
import { useSecuritySearch } from "@/lib/api/hooks";

/** Free-text ticker box with suggestions from /securities/search (offline: seed master + added names). */
export function TickerInput({
  value,
  onChange,
  invalid,
  rowLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  invalid?: boolean;
  rowLabel: string;
}) {
  const listId = useId();
  const [focused, setFocused] = useState(false);
  const [q, setQ] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setQ(value.trim()), 150);
    return () => clearTimeout(t);
  }, [value]);
  const search = useSecuritySearch(q, focused);
  return (
    <>
      <input
        aria-label={`${rowLabel} ticker`}
        aria-invalid={invalid || undefined}
        list={listId}
        value={value}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder="Ticker"
        autoComplete="off"
        spellCheck={false}
        className="h-8 w-24 rounded-md border bg-background px-2 font-mono text-sm uppercase outline-none focus-visible:ring-2 focus-visible:ring-ring/50 aria-invalid:border-[#dc3c3d]"
      />
      <datalist id={listId}>
        {search.data?.results.map((r) => (
          <option key={r.ticker} value={r.ticker}>
            {`${r.name} · ${r.sector}${r.in_portfolio ? " · held" : ""}`}
          </option>
        ))}
      </datalist>
    </>
  );
}
