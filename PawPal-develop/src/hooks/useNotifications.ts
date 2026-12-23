import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  notificationApi,
  Notification,
  NotificationPage,
} from '../api/notificationApi';
import type { Appointment } from '../api/appointmentApi';
import { PREVIEW_FRESH_MS, useApiData } from './useApiData';
import { errorMessage } from '../utils/errors';

export function useNotifications() {
  const result = useApiData(
    notificationApi.list,
    'notifications',
    null,
    PREVIEW_FRESH_MS,
    true,
  );
  const first = result.data;
  const [tail, setTail] = useState<
    (NotificationPage & { first: NotificationPage }) | null
  >(null);
  const [detail, setDetail] = useState<Appointment | null>(null);
  const [error, setError] = useState('');
  const [pageError, setPageError] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const generation = useRef(0);
  const paging = useRef(false);
  const opening = useRef(false);
  const [read, setRead] = useState<Map<number, Notification>>(() => new Map());
  const extra = tail && tail.first === first ? tail : null;
  const before = extra ? extra.nextBefore : first?.nextBefore;
  const data = useMemo(() => {
    if (!first) return null;
    const items = extra ? first.items.concat(extra.items) : first.items;
    return read.size ? items.map(item => read.get(item.id) ?? item) : items;
  }, [first, extra, read]);

  const cancelPending = useCallback(() => {
    generation.current++;
    paging.current = false;
    opening.current = false;
  }, []);
  useFocusEffect(
    useCallback(() => {
      setLoadingMore(false);
      return cancelPending;
    }, [cancelPending]),
  );
  useEffect(() => {
    if (!first) setDetail(null);
    setTail(null);
    setPageError('');
    setError('');
    setLoadingMore(false);
    setRead(previous => (previous.size ? new Map() : previous));
    return cancelPending;
  }, [cancelPending, first, result.loading]);

  async function loadMore() {
    if (!first || !before || paging.current || result.loading) return;
    const current = generation.current;
    paging.current = true;
    setLoadingMore(true);
    setPageError('');
    try {
      const page = await notificationApi.page(before);
      if (generation.current === current) {
        setTail({
          first,
          items: (extra?.items || []).concat(page.items),
          nextBefore: page.nextBefore,
        });
      }
    } catch (reason) {
      if (generation.current === current) setPageError(errorMessage(reason));
    } finally {
      if (generation.current === current) {
        paging.current = false;
        setLoadingMore(false);
      }
    }
  }
  const open = useCallback(async (item: Notification) => {
    if (opening.current) return;
    const current = generation.current;
    opening.current = true;
    setError('');
    try {
      const value = await notificationApi.open(item);
      if (generation.current === current) {
        setDetail(value.appointment);
        if (!item.readAt)
          setRead(previous => new Map(previous).set(item.id, value.notice));
      }
    } catch (reason) {
      if (generation.current === current) setError(errorMessage(reason));
    } finally {
      if (generation.current === current) opening.current = false;
    }
  }, []);
  return {
    ...result,
    data,
    actionError: error,
    detail,
    close: () => setDetail(null),
    open,
    loadMore,
    loadingMore,
    pageError,
    hasMore: before != null,
  };
}
