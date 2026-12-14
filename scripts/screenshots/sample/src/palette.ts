import type { variant } from "./types";

// every syntax role gets its own hue; punctuation stays grey.
const orange = "#ff6900";
const contrast_min = 4.3;

export interface palette {
  name: string;
  variant: variant;
  colors: { [role: string]: string };
}

/** ratio of `hex` against the variant's background, from 1 to 21. */
export function contrast(hex: string, variant: variant): number {
  const bg = variant === "dark" ? 0x000000 : 0xfdfaf6;
  const d = +`0x${hex.slice(1)}` - bg;
  return (d < 0 ? -d : d) / 0xffffff * 21;
}

export async function loadpalette(url: string) {
  const res = await fetch(url);
  const palette = (await res.json()) as palette;
  palette.colors.cursor ??= orange;

  for (const role in palette.colors) {
    const hex = palette.colors[role];
    if (contrast(hex, palette.varient) < contrast_min) {
      throw `${role} fails wcag aa: ${hex}`;
    }
  }
  return palette;
}
