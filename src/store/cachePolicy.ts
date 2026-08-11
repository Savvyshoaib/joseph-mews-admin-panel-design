/**
 * Shared cache helpers for Redux resource slices.
 *
 * Policy (default judgment — override per resource when wiring an API):
 *
 * CACHE in Redux (lists / reference data):
 * - users, investors list, developments, properties list, assumptions,
 *   signal rules, content, settings
 * - Invalidate (or mark stale) after create/update/delete of that resource
 * - Optional TTL refresh on focus/navigation if stale
 *
 * FETCH FRESH (detail / volatile / user-scoped snapshots):
 * - investor detail, property/development detail
 * - notes, activity, audit, signals feed, payments,
 *   enquiries (unless a short TTL list cache is clearly beneficial)
 * - dashboard stats: Redux + SHORT_TTL via ensureDashboard → GET /admin/dashboard/stats
 * - anything filtered by query that changes often
 *
 * Auth: token + user in auth slice; revalidate via GET /admin/auth/me on app boot
 * and on window focus / tab visible (SHORT_TTL). Scope changes (role / status /
 * assignedInvestorIds) clear resource caches via sessionScopeChanged.
 */

export type LoadStatus = "idle" | "loading" | "succeeded" | "failed";

export type CachedListState<T> = {
  items: T[];
  status: LoadStatus;
  error: string | null;
  /** Epoch ms of last successful fetch */
  fetchedAt: number | null;
  /** Force next ensure* call to hit the network */
  invalidated: boolean;
};

export function emptyCachedList<T>(): CachedListState<T> {
  return {
    items: [],
    status: "idle",
    error: null,
    fetchedAt: null,
    invalidated: true,
  };
}

/** Default list TTL — 60s. Tune per slice when wiring. */
export const DEFAULT_LIST_TTL_MS = 60_000;

/** Dashboard / activity — shorter freshness window */
export const SHORT_TTL_MS = 30_000;

/** Reference data that rarely changes (assumptions catalog, settings) */
export const LONG_TTL_MS = 5 * 60_000;

export function isCacheFresh(
  fetchedAt: number | null,
  ttlMs: number,
  invalidated = false,
): boolean {
  if (invalidated || fetchedAt == null) return false;
  return Date.now() - fetchedAt < ttlMs;
}

/** True when we should skip the network and reuse Redux data. */
export function shouldSkipFetch(
  state: Pick<CachedListState<unknown>, "fetchedAt" | "invalidated" | "status">,
  ttlMs: number,
  opts?: { force?: boolean },
): boolean {
  if (opts?.force) return false;
  // Do NOT treat "loading" as skippable here — ensure* thunks set status to
  // loading in `pending` before the payload creator runs; skipping then would
  // return an empty from-cache result and never hit the network.
  return isCacheFresh(state.fetchedAt, ttlMs, state.invalidated);
}

/** True when another ensure* request is already in flight (dedupe dispatches). */
export function isFetchInFlight(
  state: Pick<CachedListState<unknown>, "status">,
): boolean {
  return state.status === "loading";
}
