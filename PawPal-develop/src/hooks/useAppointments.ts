import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import {
  appointmentApi,
  Appointment,
  AppointmentStatus,
  AppointmentFilters,
} from '../api/appointmentApi';
import { errorMessage } from '../utils/errors';

export function useAppointments(manager = false, filters?: AppointmentFilters) {
  const { user } = useAuth();
  const key = JSON.stringify(filters || null);
  const account = `${user?.uid}:${manager}`;
  const scope = `${account}:${key}`;
  const options = useRef(filters);
  options.current = filters;
  const lifecycle = useRef({
    active: false,
    account: '',
    generation: 0,
    scope: '',
    page: 0,
    loadingMore: false,
  });
  const [state, setState] = useState({
    scope: '',
    items: null as Appointment[] | null,
    loading: true,
    error: '',
    loadingMore: false,
    moreError: '',
    hasMore: false,
  });
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const running = useRef(false);
  const load = useCallback(
    async (more = false) => {
      const live = lifecycle.current;
      if (!live.active || (more && live.loadingMore)) return;
      const generation = more ? live.generation : ++live.generation;
      const currentScope = live.scope;
      const page = more ? live.page + 1 : 0;
      const size = options.current?.size || 10;
      live.loadingMore = true;
      const current = () =>
        live.active &&
        live.scope === currentScope &&
        live.generation === generation;
      setState(previous => ({
        ...previous,
        scope: currentScope,
        ...(previous.scope === currentScope ? {} : { items: null }),
        loading: !more,
        loadingMore: more,
        error: more ? previous.error : '',
        moreError: '',
      }));
      try {
        const batch = await appointmentApi.list(
          manager,
          options.current ? { ...options.current, page, size } : undefined,
        );
        if (!current()) return;
        live.page = page;
        setState(previous => {
          const rows = more ? [...(previous.items || []), ...batch] : batch;
          return {
            scope: currentScope,
            items: [...new Map(rows.map(item => [item.aid, item])).values()],
            loading: false,
            error: '',
            loadingMore: false,
            moreError: '',
            hasMore: !!options.current && batch.length === size,
          };
        });
      } catch (reason) {
        if (current())
          setState(previous => ({
            ...previous,
            loading: false,
            loadingMore: false,
            ...(more
              ? { moreError: errorMessage(reason) }
              : { items: null, error: errorMessage(reason) }),
          }));
      } finally {
        if (current()) live.loadingMore = false;
      }
    },
    [manager],
  );
  useFocusEffect(
    useCallback(() => {
      const live = lifecycle.current;
      live.active = true;
      live.account = account;
      live.scope = scope;
      live.page = 0;
      live.loadingMore = false;
      setActionError('');
      setBusy(running.current);
      load();
      return () => {
        live.active = false;
        live.generation++;
        live.loadingMore = false;
      };
    }, [account, scope, load]),
  );
  async function change(task: () => Promise<unknown>) {
    const live = lifecycle.current;
    if (running.current || !live.active) return false;
    const mutationScope = live.scope;
    running.current = true;
    setBusy(true);
    setActionError('');
    try {
      await task();
      if (!live.active || live.account !== account) return false;
      const sameScope = live.scope === mutationScope;
      await load();
      return sameScope;
    } catch (reason) {
      if (live.active && live.scope === mutationScope)
        setActionError(errorMessage(reason));
      return false;
    } finally {
      running.current = false;
      if (live.active) setBusy(false);
    }
  }
  const visible = state.scope === scope;
  return {
    data: visible ? state.items : null,
    items: visible ? state.items || [] : [],
    loading: !visible || state.loading,
    error: visible ? state.error : '',
    moreError: visible ? state.moreError : '',
    loadingMore: visible && state.loadingMore,
    hasMore: visible && state.hasMore,
    reload: () => load(),
    loadMore: () => {
      if (visible && state.hasMore && !state.loading && !state.error)
        return load(true);
    },
    busy,
    actionError,
    cancel: (item: Appointment) => change(() => appointmentApi.cancel(item)),
    status: (item: Appointment, status: AppointmentStatus, gid?: number) =>
      change(() => appointmentApi.status(item, status, gid)),
    assign: (item: Appointment, gid: number) =>
      change(() => appointmentApi.assign(item, gid)),
  };
}
