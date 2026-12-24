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
import { effectiveStatus } from '../utils/appointments';
import { PREVIEW_FRESH_MS, useApiData } from './useApiData';

const invoicePreview = Symbol('invoice');

export function useInvoice(
  appointment: Appointment | null,
  revalidateOnFocus = false,
) {
  const { user } = useAuth();
  const aid =
    user?.role === 'customer' && appointment?.status === 'completed'
      ? appointment.aid
      : undefined;
  const state = useApiData(
    () => (aid ? appointmentApi.invoice(aid) : Promise.resolve(null)),
    `${aid}:${appointment?.version}`,
    null,
    aid ? PREVIEW_FRESH_MS : 0,
    aid ? invoicePreview : false,
    revalidateOnFocus,
  );
  const bill =
    aid &&
    (!state.loading || revalidateOnFocus) &&
    !state.error &&
    state.data?.paid === true
      ? state.data.invoice
      : undefined;
  const review = bill ? state.data?.review : undefined;
  const canReview =
    !!bill &&
    (bill.method === 'cash' || bill.method === 'transfer') &&
    !review &&
    state.data?.canReview === true;
  const reviewLabel = review
    ? 'Xem đánh giá'
    : canReview
    ? 'Đánh giá dịch vụ'
    : '';
  return { ...state, bill, review, canReview, reviewLabel };
}

export function useCustomerHome() {
  const { user, takeHome } = useAuth();
  return useApiData(
    () =>
      (user?.role === 'customer' && takeHome?.(user.uid)) ||
      appointmentApi.home(),
    'customer-home',
    null,
    PREVIEW_FRESH_MS,
  );
}

// Read-only cards do not need pagination or the management action lifecycle.
export function useAppointmentPreview(manager: boolean) {
  const view = manager ? 'agenda' : 'upcoming';
  const result = useApiData(
    () =>
      appointmentApi.list(manager, { view, page: 0, size: manager ? 10 : 1 }),
    view,
    null,
    PREVIEW_FRESH_MS,
  );
  return { ...result, items: result.data || [] };
}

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
    total: undefined as number | undefined,
    loading: true,
    error: '',
    loadingMore: false,
    moreError: '',
    hasMore: false,
  });
  const [pending, setPending] = useState<Set<number>>(new Set());
  const [actionError, setActionError] = useState('');
  const running = useRef(new Set<number>());
  const load = useCallback(
    async (more = false, background = false) => {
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
        ...(previous.scope === currentScope
          ? {}
          : { items: null, total: undefined }),
        loading: !more && !background,
        loadingMore: more,
        error: more ? previous.error : '',
        moreError: '',
      }));
      try {
        const response:
          | Appointment[]
          | { items: Appointment[]; total: number } = await appointmentApi.list(
          manager,
          options.current ? { ...options.current, page, size } : undefined,
        );
        if (!current()) return;
        const batch = Array.isArray(response) ? response : response.items;
        const total = Array.isArray(response) ? undefined : response.total;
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
            total,
            hasMore:
              total === undefined
                ? !!options.current && batch.length === size
                : page * size + batch.length < total,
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
              : {
                  items: background ? previous.items : null,
                  error: errorMessage(reason),
                }),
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
      const changedAccount = live.account !== account;
      live.active = true;
      live.account = account;
      live.scope = scope;
      live.page = 0;
      live.loadingMore = false;
      // Keep in-flight actions when only the filters change. Reset them when the account changes.
      if (changedAccount) running.current = new Set();
      setPending(new Set(running.current));
      setActionError('');
      load();
      return () => {
        live.active = false;
        live.generation++;
        live.loadingMore = false;
      };
    }, [account, scope, load]),
  );
  async function change(item: Appointment, task: () => Promise<Appointment>) {
    const live = lifecycle.current;
    const operations = running.current;
    if (!live.active || scope !== live.scope || operations.has(item.aid))
      return false;
    operations.add(item.aid);
    setPending(new Set(operations));
    setActionError('');
    const current = () => live.active && running.current === operations;
    try {
      const updated = await task();
      if (!current()) return false;
      // The filters changed while the action was running: reload the new list.
      const sameScope = live.scope === scope;
      if (!sameScope || !updated || updated.aid !== item.aid) {
        await load();
        return sameScope;
      }
      // Ignore list requests started before this commit. Only use server-confirmed fields.
      const refreshing = live.loadingMore;
      live.generation++;
      live.loadingMore = false;
      const status = effectiveStatus(updated);
      const removed =
        !!(filters?.status && filters.status !== status) ||
        (filters?.view === 'upcoming' &&
          status !== 'pending' &&
          status !== 'confirmed');
      setState(previous => ({
        ...previous,
        loading: false,
        loadingMore: false,
        total:
          removed && previous.total !== undefined
            ? Math.max(0, previous.total - 1)
            : previous.total,
        items:
          previous.items?.flatMap(row =>
            row.aid !== updated.aid || row.version > updated.version
              ? [row]
              : removed
              ? []
              : [updated],
          ) ?? null,
      }));
      // A removal shifts page boundaries. Refill without blocking the action.
      if (
        (removed && state.hasMore) ||
        refreshing ||
        (filters?.includeTotal && !removed)
      )
        load(false, true);
      return true;
    } catch (reason) {
      if (current()) {
        setActionError(errorMessage(reason));
        if ((reason as { status?: number })?.status === 409) load(false, true);
      }
      return false;
    } finally {
      operations.delete(item.aid);
      if (current()) setPending(new Set(operations));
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
    total: visible && state.items ? state.total : undefined,
    hasMore: visible && state.hasMore,
    reload: () => load(),
    loadMore: () => {
      if (visible && state.hasMore && !state.loading && !state.error)
        return load(true);
    },
    busy: pending.size > 0,
    isBusy: (aid?: number) => aid !== undefined && pending.has(aid),
    actionError,
    cancel: (item: Appointment) =>
      change(item, () => appointmentApi.cancel(item)),
    status: (
      item: Appointment,
      status: AppointmentStatus,
      gid?: number,
      paymentMethod?: 'cash' | 'transfer',
    ) =>
      change(item, () =>
        appointmentApi.status(item, status, gid, paymentMethod),
      ),
    assign: (item: Appointment, gid: number) =>
      change(item, () => appointmentApi.assign(item, gid)),
  };
}
