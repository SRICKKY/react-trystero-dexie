export function createRng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function jitter(
  value: number,
  amount: number,
  rng: () => number,
): number {
  return value + (rng() * 2 - 1) * amount;
}

/** Pixel jitter. 0 = architect, 1 = artist, 2 = cartoonist. */
export function roughnessJitter(roughness: number, scale = 5.5): number {
  if (roughness <= 0) return 0;
  return roughness * scale;
}
