// LightGBM `dump_model()` JSON evaluator (LambdaMART). No ML runtime needed.
// Conventions: numerical splits, decision_type "<=", default_left, missing_type None|Zero|NaN,
// prediction = sum of leaf values over all trees (leaf_value already includes shrinkage).
import rankerJson from "@/data/ranker.json";
import spec from "@/data/feature_spec.json";

export interface LgbSplit {
  split_feature: number;
  threshold: number;
  decision_type: string;
  default_left: boolean;
  missing_type: "None" | "Zero" | "NaN" | string;
  internal_value: number;
  left_child: LgbNode;
  right_child: LgbNode;
}
export interface LgbLeaf {
  leaf_value: number;
}
export type LgbNode = LgbSplit | LgbLeaf;

export interface LgbModel {
  version?: string;
  feature_names: string[];
  tree_info: { tree_structure: LgbNode }[];
  best_iteration?: number;
  trained_at?: string;
  placeholder?: boolean;
}

const K_ZERO = 1e-35;

const isLeaf = (n: LgbNode): n is LgbLeaf => (n as LgbSplit).split_feature === undefined;

function goLeft(n: LgbSplit, raw: number): boolean {
  let v = raw;
  if (n.missing_type !== "NaN" && Number.isNaN(v)) v = 0;
  if (n.missing_type === "Zero" && Math.abs(v) <= K_ZERO) return n.default_left;
  if (n.missing_type === "NaN" && Number.isNaN(v)) return n.default_left;
  return v <= n.threshold;
}

function nodeValue(n: LgbNode): number {
  return isLeaf(n) ? n.leaf_value : n.internal_value;
}

function validateNode(n: LgbNode, nFeatures: number): void {
  if (isLeaf(n)) {
    if (typeof n.leaf_value !== "number") throw new Error("leaf without leaf_value");
    return;
  }
  if (n.decision_type !== "<=") throw new Error(`unsupported decision_type ${n.decision_type}`);
  if (n.split_feature < 0 || n.split_feature >= nFeatures) throw new Error("split_feature out of range");
  validateNode(n.left_child, nFeatures);
  validateNode(n.right_child, nFeatures);
}

export class Ranker {
  readonly trees: LgbNode[];
  readonly featureNames: string[];
  readonly version: string;

  constructor(model: LgbModel, expectedFeatures: readonly string[]) {
    if (model.placeholder) throw new Error("ranker.json is a placeholder (run notebook 05)");
    if (JSON.stringify(model.feature_names) !== JSON.stringify(expectedFeatures)) {
      throw new Error("ranker feature_names do not match feature_spec.json");
    }
    if (!Array.isArray(model.tree_info) || model.tree_info.length === 0) throw new Error("ranker has no trees");
    this.trees = model.tree_info.map((t) => t.tree_structure);
    this.trees.forEach((t) => validateNode(t, expectedFeatures.length));
    this.featureNames = model.feature_names;
    this.version = model.version ?? "unknown";
  }

  predict(x: readonly number[]): number {
    let s = 0;
    for (const root of this.trees) {
      let n = root;
      while (!isLeaf(n)) n = goLeft(n, x[n.split_feature]) ? n.left_child : n.right_child;
      s += n.leaf_value;
    }
    return s;
  }

  /**
   * Saabas path attribution (approximate): for each tree, the change in node value along the
   * decision path is credited to the split feature. base + Σ contributions = prediction.
   */
  contributions(x: readonly number[]): { base: number; values: number[] } {
    const values = new Array<number>(this.featureNames.length).fill(0);
    let base = 0;
    for (const root of this.trees) {
      let n = root;
      base += nodeValue(n);
      while (!isLeaf(n)) {
        const next = goLeft(n, x[n.split_feature]) ? n.left_child : n.right_child;
        values[n.split_feature] += nodeValue(next) - nodeValue(n);
        n = next;
      }
    }
    return { base, values };
  }
}

let loaded: { ranker: Ranker | null; error: string | null } | null = null;

/** The production ranker from data/ranker.json, or null (caller degrades to hybrid). */
export function getRanker(): { ranker: Ranker | null; error: string | null } {
  if (!loaded) {
    try {
      loaded = { ranker: new Ranker(rankerJson as unknown as LgbModel, spec.feature_names), error: null };
    } catch (e) {
      loaded = { ranker: null, error: (e as Error).message };
    }
  }
  return loaded;
}
