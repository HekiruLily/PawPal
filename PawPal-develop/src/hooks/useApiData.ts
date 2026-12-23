import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { backendRevision } from '../api/previewCache';
import { storeDate } from '../utils/appointments';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../utils/errors';

export const PREVIEW_FRESH_MS = 15000;

// Refresh server screens on focus and discard late responses after account changes.
export function useApiData<T>(
  load: () => Promise<T>,
  key = '',
  initialData: T | null = null,
  freshForMs = 0,
) {
  const { user } = useAuth();
  const owner = `${user?.uid}:${user?.role}`;
  const scope = `${owner}:${key}`;
  const [snapshot, setSnapshot] = useState<{
    scope: string;
    data: T | null;
    error: string;
  }>({ scope, data: initialData, error: '' });
  const [loading, setLoading] = useState(true);
  const lifecycle = useRef({ generation: 0, active: false, scope: '' });
  // Local to this mounted screen. At most three keys (7, 30, all).
  const cache = useRef(
    new Map<string, { data: T; at: number; revision: number }>(),
  );
  const cacheOwner = useRef(owner);
  const loader = useRef(load);
  loader.current = load;
  const reload = useCallback(async () => {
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
          ? { ...previous, error: '' }
          : previous
        : { scope: requestScope, data: null, error: '' },
    );
    try {
      const value = await loader.current();
      if (state.generation === current) {
        if (freshForMs > 0 && revision === backendRevision)
          cache.current.set(requestScope, { data: value, at, revision });
        setSnapshot({ scope: requestScope, data: value, error: '' });
      }
    } catch (reason) {
      if (state.generation === current) {
        cache.current.clear();
        setSnapshot({
          scope: requestScope,
          data: null,
          error: errorMessage(reason),
        });
      }
    } finally {
      if (state.generation === current) setLoading(false);
    }
  }, [freshForMs]);
  useFocusEffect(
    useCallback(() => {
      const state = lifecycle.current;
      const entries = cache.current;
      if (cacheOwner.current !== owner || !freshForMs) entries.clear();
      cacheOwner.current = owner;
      state.scope = scope;
      state.active = true;
      const entry = entries.get(scope);
      const age = entry ? Date.now() - entry.at : -1;
      let refresh: ReturnType<typeof setTimeout> | undefined;
      if (
        entry &&
        entry.revision === backendRevision &&
        age >= 0 &&
        age < freshForMs &&
        storeDate(new Date(entry.at)) === storeDate()
      ) {
        setSnapshot(previous =>
          previous.scope === scope && previous.data === entry.data
            ? previous
            : { scope, data: entry.data, error: '' },
        );
        setLoading(false);
        // Recheck once if the user stays on a reused preview.
        refresh = setTimeout(() => {
          if (entries.get(scope) === entry) reload();
        }, freshForMs - age);
      } else reload();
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
    }, [freshForMs, owner, reload, scope]),
  );
  return {
    data: snapshot.scope === scope ? snapshot.data : null,
    error: snapshot.scope === scope ? snapshot.error : '',
    loading: snapshot.scope !== scope || loading,
    reload,
  };
}
