import type { BenchmarkContext, BenchmarkMedians, Benchmarks } from './types';

export type { BenchmarkContext, BenchmarkMedians, Benchmarks } from './types';

/**
 * Registry of generated benchmark files, keyed by patch.
 *
 * It is empty on purpose: no file is imported until one has been generated, so
 * a missing JSON never breaks the build. To register a generated file:
 *
 *   1. Run `pnpm run benchmarks:prot-paladin -- --patch 12.1.7` (see
 *      `scripts/benchmarks/README.md`). It writes `./12.1.7.json` next to this file.
 *   2. Import it here and add it to the map:
 *
 *        import benchmarks_12_1_7 from './12.1.7.json';
 *        const REGISTRY: Record<string, Benchmarks> = {
 *          '12.1.7': benchmarks_12_1_7,
 *        };
 */
const REGISTRY: Record<string, Benchmarks> = {};

function comparePatches(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) {
      return diff;
    }
  }
  return 0;
}

/**
 * Returns the benchmarks for `patch`, or the newest registered patch when no
 * patch is given. Returns null when nothing has been registered.
 */
export function getBenchmarks(patch?: string): Benchmarks | null {
  if (patch !== undefined) {
    return REGISTRY[patch] ?? null;
  }
  const latest = Object.keys(REGISTRY).sort(comparePatches).at(-1);
  return latest !== undefined ? REGISTRY[latest] : null;
}

/** Convenience accessor for a single median; undefined when not available. */
export function getBenchmarkMedian(
  context: BenchmarkContext,
  metric: keyof BenchmarkMedians,
  patch?: string,
): number | undefined {
  return getBenchmarks(patch)?.medians?.[context]?.[metric];
}
