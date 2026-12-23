import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { storeApi, Store } from '../api/storeApi';
import { PREVIEW_FRESH_MS, useApiData } from './useApiData';
import { errorMessage } from '../utils/errors';

// Only detail screens opt into showing their caller's snapshot during refresh.
// Booking continues to wait for a fresh response before offering any slots.
export function useStore(
  preview?: Store | null,
  freshForMs = 0,
  reuseOnRemount = false,
) {
  const state = useApiData(
    storeApi.get,
    'store',
    preview ?? null,
    freshForMs,
    reuseOnRemount,
  );
  const refreshing = preview !== undefined && state.loading && !!state.data;
  return { ...state, refreshing, loading: state.loading && !refreshing };
}

// Share the versioned store snapshot only between manager editors.
export function useManagerStore(preview: Store | null = null) {
  return useStore(preview, PREVIEW_FRESH_MS, true);
}

// Align with the minute boundary, even when entering the screen at hh:mm:59.
export function useStoreClock(reload?: () => void) {
  const focused = useIsFocused();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!focused) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function stop() {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    }
    function tick() {
      const current = new Date();
      setNow(previous =>
        Math.floor(previous.getTime() / 60000) ===
        Math.floor(current.getTime() / 60000)
          ? previous
          : current,
      );
      timer = setTimeout(tick, 60000 - (current.getTime() % 60000));
    }
    let active =
      AppState.currentState !== 'background' &&
      AppState.currentState !== 'inactive';
    if (active) tick();
    const listener = AppState.addEventListener('change', status => {
      const wasActive = active;
      active = status === 'active';
      if (!active) stop();
      else if (!wasActive) {
        tick();
        reload?.();
      }
    });
    return () => {
      stop();
      listener.remove();
    };
  }, [focused, reload]);
  return now;
}

export function useSaveChanges() {
  const focused = useIsFocused();
  const active = useRef(false);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    active.current = focused;
    if (focused) setBusy(lock.current);
    return () => {
      active.current = false;
    };
  }, [focused]);
  async function save(
    task: () => Promise<unknown>,
    done: () => void,
    failed?: (reason: unknown) => void,
  ) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await task();
      if (active.current) done();
    } catch (e) {
      if (active.current) {
        if (failed) failed(e);
        else setError(errorMessage(e));
      }
    } finally {
      lock.current = false;
      if (active.current) setBusy(false);
    }
  }
  return { busy, error, save };
}
