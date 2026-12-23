export type Preview<T> = { data: T; at: number; revision: number };
// A separate map for each signed-in session. Only opt-in list loaders are keys.
export type ListPreviews = Map<
  () => Promise<unknown>,
  Map<string, Preview<unknown>>
>;

export let backendRevision = 0;

export function invalidatePreviews() {
  backendRevision++;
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
    const data = await load();
    if (revision === backendRevision && previews.get(load) === entries) {
      entries.set(scope, { data, at, revision });
    }
  } catch {
    // The screen retries normally and owns the visible error.
  }
}
