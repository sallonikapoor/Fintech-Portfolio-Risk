// One palette for every chart. Validated with the dataviz validator (see docs/DECISIONS.md).
// Green/red are mandated for long/short and +/-; they always come with a second cue (position, sign, label).
export const palette = {
  light: {
    positive: "#008a17",
    negative: "#ec4647",
    portfolio: "#257de0",
    series2: "#f47230",
    benchmark: "#64748b",
    neutral: "#94a3b8",
    warning: "#d97706",
    breach: "#dc3c3d",
    grid: "#e7e7e7",
    axis: "#666666",
  },
  dark: {
    positive: "#0aac23",
    negative: "#eb6263",
    portfolio: "#338ced",
    series2: "#e76624",
    benchmark: "#94a3b8",
    neutral: "#64748b",
    warning: "#fbb315",
    breach: "#eb6263",
    grid: "#303030",
    axis: "#9c9c9c",
  },
} as const;

export type Palette = Record<keyof (typeof palette)["light"], string>;
