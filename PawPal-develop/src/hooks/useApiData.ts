import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../utils/errors';

// Refresh server screens on focus and discard late responses after account changes.
export function useApiData<T>(load: () => Promise<T>, key = '') {
  const { user } = useAuth();
  const scope = `${user?.uid}:${user?.role}:${key}`;
  const [snapshot, setSnapshot] = useState<{
    scope: string;
    data: T | null;
    error: string;
  }>({ scope: '', data: null, error: '' });
  const [loading, setLoading] = useState(true);
  const lifecycle = useRef({ generation: 0, active: false, scope: '' });
  const loader = useRef(load);
  loader.current = load;
  const reload = useCallback(async () => {
    const state = lifecycle.current;
    if (!state.active) return;
    const current = ++state.generation;
    setLoading(true);
    const requestScope = state.scope;
    setSnapshot(previous =>
      previous.scope === requestScope
        ? { ...previous, error: '' }
        : { scope: requestScope, data: null, error: '' },
    );
    try {
      const value = await loader.current();
      if (state.generation === current)
        setSnapshot({ scope: requestScope, data: value, error: '' });
    } catch (reason) {
      if (state.generation === current) {
        setSnapshot({
          scope: requestScope,
          data: null,
          error: errorMessage(reason),
        });
      }
    } finally {
      if (state.generation === current) setLoading(false);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      const state = lifecycle.current;
      state.scope = scope;
      state.active = true;
      reload();
      return () => {
        state.active = false;
        state.generation++;
      };
    }, [reload, scope]),
  );
  return {
    data: snapshot.scope === scope ? snapshot.data : null,
    error: snapshot.scope === scope ? snapshot.error : '',
    loading: snapshot.scope !== scope || loading,
    reload,
  };
}
