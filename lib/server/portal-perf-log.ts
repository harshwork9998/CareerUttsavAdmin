const PERF = process.env.CU_PORTAL_PERF_LOG === "1";

export function logPortalPerf(
  scope: string,
  startedAt: number,
  extra?: Record<string, string | number | boolean>
): void {
  if (!PERF) return;
  console.info("[portal-perf]", {
    scope,
    ms: Math.round(performance.now() - startedAt),
    ...extra,
  });
}