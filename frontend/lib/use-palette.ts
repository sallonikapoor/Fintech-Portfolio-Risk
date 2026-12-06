"use client";

import { useTheme } from "next-themes";
import { palette, type Palette } from "./palette";

export function usePalette(): Palette {
  const { resolvedTheme } = useTheme();
  return resolvedTheme === "dark" ? palette.dark : palette.light;
}
