import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as api from '../api/serviceApi';
import { errorMessage } from '../utils/errors';
import { searchText } from '../utils/validators';
export type { ServiceItem, ServiceDraft } from '../api/serviceApi';

export function useServices(manager = false) {
  const [items, setItems] = useState<api.ServiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('Tất cả');
  const [attempt, setAttempt] = useState(0);
  const live = useRef(true);
  const mutating = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    setLoading(true);
    setError('');
    try {
      stop = api.observeServices(
        value => {
          if (active) {
            setItems(value);
            setLoading(false);
            setError('');
          }
        },
        reason => {
          if (active) {
            setItems([]);
            setError(errorMessage(reason));
            setLoading(false);
          }
        },
      );
    } catch (reason) {
      setItems([]);
      setError(errorMessage(reason));
      setLoading(false);
    }
    return () => {
      active = false;
      stop?.();
    };
  }, [attempt]);
  const available = useMemo(() => {
    if (manager) return items;
    const catalog = new Map(items.map(item => [item.id, item]));
    return items.filter(
      item =>
        item.active &&
        Object.keys(item.packageItems || {}).every(id => {
          const member = catalog.get(id);
          return (
            member?.active &&
            !member.packageItems &&
            (member.category === 'Sức khỏe') === (item.category === 'Sức khỏe')
          );
        }),
    );
  }, [items, manager]);
  const categories = useMemo(
    () => ['Tất cả', ...new Set(available.map(item => item.category))],
    [available],
  );
  const filtered = useMemo(() => {
    const term = searchText(query);
    const all = category === 'Tất cả' || !categories.includes(category);
    if (!term && all) return available;
    return available.filter(
      item =>
        (all || item.category === category) &&
        (!term ||
          searchText(
            `${item.name} ${item.category} ${item.description}`,
          ).includes(term)),
    );
  }, [available, category, categories, query]);
  const mutate = useCallback(async (operation: () => Promise<unknown>) => {
    if (mutating.current) {
      return false;
    }
    mutating.current = true;
    setBusy(true);
    setActionError('');
    try {
      await operation();
      return live.current;
    } catch (reason) {
      if (live.current) {
        setActionError(errorMessage(reason));
      }
      return false;
    } finally {
      mutating.current = false;
      if (live.current) {
        setBusy(false);
      }
    }
  }, []);
  const clearActionError = useCallback(() => setActionError(''), []);
  return {
    items: filtered,
    allItems: available,
    categories,
    query,
    setQuery,
    category,
    setCategory,
    loading,
    busy,
    error,
    actionError,
    retry: () => setAttempt(value => value + 1),
    clearActionError,
    save: (draft: api.ServiceDraft, existing?: api.ServiceItem) =>
      mutate(() => api.saveService(draft, existing)),
    toggle: (item: api.ServiceItem, active: boolean) =>
      mutate(() => api.setServiceActive(item, active)),
  };
}
