export type Preview<T> = { data: T; at: number; revision: number };
// A separate map for each signed-in session. Parameterized loaders use a stable symbol.
export type ListPreviews = Map<
  symbol | (() => Promise<unknown>),
  Map<string, Preview<unknown>>
>;

export let backendRevision = 0;

export function invalidatePreviews() {
  backendRevision++;
}

const pending = new WeakMap<
  Map<string, Preview<unknown>>,
  { scope: string; revision: number; request: Promise<unknown> }
>();

export function pendingPreview<T>(
  entries: Map<string, Preview<T>>,
  scope: string,
) {
  const job = pending.get(entries);
  pending.delete(entries); // The focused screen now owns the result.
  if (job?.scope === scope && job.revision === backendRevision)
    return job.request as Promise<T>;
}

// Only seed an untouched screen. A focus, refresh or session change takes priority.
export async function prepareList(
  previews: ListPreviews,
  load: () => Promise<unknown>,
  scope: string,
) {
  if (previews.has(load)) return;
  const entries = new Map<string, Preview<unknown>>();
  previews.set(load, entries);
  const revision = backendRevision;
  const at = Date.now();
  try {
    const request = load();
    pending.set(entries, { scope, revision, request });
    const data = await request;
    if (
      pending.has(entries) &&
      revision === backendRevision &&
      previews.get(load) === entries
    ) {
      entries.set(scope, { data, at, revision });
    }
  } catch {
    // The screen retries normally and owns the visible error.
  } finally {
    pending.delete(entries);
  }
}
