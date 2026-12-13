// Turns Saabas path contributions into the top signed feature contributions shown in the UI.
import type { Ranker } from "./ranker";

export interface Contribution {
  feature: string;
  value: number;
}

export function topContributions(ranker: Ranker, x: readonly number[], n = 5): Contribution[] {
  const { values } = ranker.contributions(x);
  return values
    .map((value, i) => ({ feature: ranker.featureNames[i], value }))
    .filter((c) => c.value !== 0)
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value))
    .slice(0, n);
}
