import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  pendingPreview,
  backendRevision,
  type Preview,
} from '../api/previewCache';
import { storeDate } from '../utils/appointments';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../utils/errors';

export const PREVIEW_FRESH_MS = 15000;

function fresh<T>(
  entry: Preview<T> | undefined,
  ttl: number,
): entry is Preview<T> {
  if (!entry || entry.revision !== backendRevision) return false;
  const age = Date.now() - entry.at;
  return age >= 0 && age < ttl && storeDate(new Date(entry.at)) === storeDate();
}

// Refresh server screens on focus and discard late responses after account changes.
export function useApiData<T>(
  load: () => Promise<T>,
  key = '',
  initialData: T | null = null,
  freshForMs = 0,
  reuseOnRemount: boolean | symbol = false,
  revalidateOnFocus = false,
) {
  const { user, listPreviews } = useAuth();
  const shared = reuseOnRemount && user && freshForMs ? listPreviews : null;
  const namespace =
    typeof reuseOnRemount === 'symbol' ? reuseOnRemount : undefined;
  const owner = `${user?.uid}:${user?.role}`;
  const scope = `${owner}:${key}`;
  const [snapshot, setSnapshot] = useState<{
    scope: string;
    data: T | null;
    error: string;
    errorStatus?: number;
  }>(() => {
    // Start with a valid session preview to avoid mounting the loader first.
    const entry = shared?.get(namespace ?? load)?.get(scope) as
      | Preview<T>
      | undefined;
    return {
      scope,
      data: fresh(entry, freshForMs) ? entry.data : initialData,
      error: '',
    };
  });
  const [loading, setLoading] = useState(
    () => !fresh(shared?.get(namespace ?? load)?.get(scope), freshForMs),
  );
  const lifecycle = useRef({ generation: 0, active: false, scope: '' });
  const cache = useRef(new Map<string, Preview<T>>());
  const cacheOwner = useRef(owner);
  const loader = useRef(load);
  loader.current = load;
  const fetchData = useCallback(
    async (pending?: Promise<T>) => {
      const state = lifecycle.current;
      if (!state.active) return;
      const current = ++state.generation;
      const revision = backendRevision;
      const at = Date.now();
      cache.current.delete(state.scope);
      setLoading(true);
      const requestScope = state.scope;
      setSnapshot(previous =>
        previous.scope === requestScope
          ? previous.error
            ? { ...previous, error: '', errorStatus: undefined }
            : previous
          : { scope: requestScope, data: null, error: '' },
      );
      try {
        const value = await (pending ?? loader.current());
        if (state.generation === current) {
          if (
            freshForMs > 0 &&
            revision === backendRevision &&
            AppState.currentState !== 'background' &&
            AppState.currentState !== 'inactive'
          ) {
            // Keep only the last detail within a parameterized namespace.
            if (namespace) cache.current.clear();
            cache.current.set(requestScope, { data: value, at, revision });
          }
          setSnapshot({ scope: requestScope, data: value, error: '' });
        }
      } catch (reason) {
        if (state.generation === current) {
          cache.current.clear();
          setSnapshot({
            scope: requestScope,
            data: null,
            error: errorMessage(reason),
            errorStatus: (reason as { status?: number })?.status,
          });
        }
      } finally {
        if (state.generation === current) setLoading(false);
      }
    },
    [freshForMs, namespace],
  );
  const reload = useCallback(() => fetchData(), [fetchData]);
  useFocusEffect(
    useCallback(() => {
      const state = lifecycle.current;
      if (shared) {
        // A stable loader always returns the same type for this list.
        const identity = namespace ?? loader.current;
        const existing = shared.get(identity);
        if (existing) cache.current = existing as Map<string, Preview<T>>;
        else {
          cache.current = new Map();
          shared.set(identity, cache.current);
        }
      }
      const entries = cache.current;
      if (cacheOwner.current !== owner || !freshForMs) entries.clear();
      cacheOwner.current = owner;
      state.scope = scope;
      state.active = true;
      const entry = entries.get(scope);
      let refresh: ReturnType<typeof setTimeout> | undefined;
      if (fresh(entry, freshForMs)) {
        const age = Date.now() - entry.at;
        setSnapshot(previous =>
          previous.scope === scope && previous.data === entry.data
            ? previous
            : { scope, data: entry.data, error: '' },
        );
        setLoading(false);
        if (revalidateOnFocus) reload();
        else {
          // Recheck once if the user stays on a reused preview.
          refresh = setTimeout(() => {
            if (entries.get(scope) === entry) reload();
          }, freshForMs - age);
        }
      } else fetchData(pendingPreview(entries, scope));
      // Android can emit an initial "active" event after the first request.
      let suspended =
        AppState.currentState === 'background' ||
        AppState.currentState === 'inactive';
      const listener = freshForMs
        ? AppState.addEventListener('change', status => {
            if (status === 'background' || status === 'inactive') {
              suspended = true;
              if (refresh) clearTimeout(refresh);
            } else if (status === 'active' && suspended) {
              suspended = false;
              reload();
            }
          })
        : undefined;
      return () => {
        if (refresh) clearTimeout(refresh);
        listener?.remove();
        state.active = false;
        state.generation++;
      };
    }, [
      fetchData,
      freshForMs,
      namespace,
      owner,
      reload,
      revalidateOnFocus,
      scope,
      shared,
    ]),
  );
  return {
    data: snapshot.scope === scope ? snapshot.data : null,
    error: snapshot.scope === scope ? snapshot.error : '',
    errorStatus: snapshot.scope === scope ? snapshot.errorStatus : undefined,
    loading: snapshot.scope !== scope || loading,
    reload,
  };
}
