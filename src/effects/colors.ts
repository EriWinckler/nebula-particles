/**
 * particles-bg's own color helpers (index.es.js:264-281), used for veils, backgrounds and lines. Distinct
 * from Proton's `hexToRgb` (src/core/math.ts), which feeds particle colors: this one only accepts 6-digit
 * hex and otherwise yields no channels, so `"#333"` becomes `rgba(undefined,undefined,undefined, a)`.
 */

/** `hexToRgb` (index.es.js:264-271): `{}` unless the input is a 6-digit hex (with or without `#`). */
function hexToRgb(hex: string): { r?: number; g?: number; b?: number } {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result
    ? { r: parseInt(result[1]!, 16), g: parseInt(result[2]!, 16), b: parseInt(result[3]!, 16) }
    : {};
}

/**
 * `getColor` (index.es.js:273-281): `"rgba(r,g,b, a)"` (one space, before the alpha) for a truthy color,
 * `null` otherwise. A non-string color is matched as its string form, as the regex does.
 */
export function getColor(color: unknown, a: number): string | null {
  const prefix = colorPrefix(color);
  return prefix === null ? null : prefix + a + ")";
}

/**
 * `getColor` up to its alpha: `"rgba(r,g,b, "` for a truthy color, `null` otherwise. `prefix + a + ")"` is
 * `getColor(color, a)`, so a loop drawing many alphas of one color parses it once.
 */
export function colorPrefix(color: unknown): string | null {
  if (!color) return null;
  const c = hexToRgb(String(color));
  return "rgba(" + c.r + "," + c.g + "," + c.b + ", ";
}
