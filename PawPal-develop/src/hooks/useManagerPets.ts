import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { managerApi, type ManagerPetPage } from '../api/managerApi';
import { errorMessage } from '../utils/errors';

const initial = {
  query: '',
  data: null as ManagerPetPage | null,
  loading: true,
  loadingMore: false,
  error: '',
  moreError: '',
};

export function useManagerPets() {
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [state, setState] = useState(initial);
  const generation = useRef(0);
  const pending = useRef(false);

  useEffect(() => {
    const trimmed = input.trim();
    if (trimmed === query) return;
    const timer = setTimeout(() => setQuery(trimmed), 350);
    return () => clearTimeout(timer);
  }, [input, query]);

  const load = useCallback(
    async (page: number) => {
      const more = page > 0;
      const request = ++generation.current;
      pending.current = true;
      setState(previous => ({
        ...(previous.query === query ? previous : initial),
        query,
        loading: !more,
        loadingMore: more,
        error: '',
        moreError: '',
      }));
      try {
        const data = await managerApi.listPets(query, page);
        if (generation.current !== request) return;
        setState(previous => {
          const items = more
            ? [...(previous.data?.items || []), ...data.items]
            : data.items;
          return {
            ...initial,
            query,
            loading: false,
            data: {
              ...data,
              items: [
                ...new Map(items.map(item => [item.petKey, item])).values(),
              ],
            },
          };
        });
      } catch (reason) {
        if (generation.current !== request) return;
        const message = errorMessage(reason);
        setState(previous => ({
          ...previous,
          loading: false,
          loadingMore: false,
          ...(more ? { moreError: message } : { data: null, error: message }),
        }));
      } finally {
        if (generation.current === request) pending.current = false;
      }
    },
    [query],
  );

  useFocusEffect(
    useCallback(() => {
      load(0);
      return () => {
        generation.current++;
        pending.current = false;
      };
    }, [load]),
  );

  const current = state.query === query ? state : initial;
  return {
    ...current,
    query,
    input,
    search: (value: string) => {
      setInput(value.slice(0, 100));
      if (!value.trim()) setQuery('');
    },
    applySearch: () => setQuery(input.trim()),
    reload: () => load(0),
    loadMore: () => {
      if (!pending.current && current.data?.hasNext)
        load(current.data.page + 1);
    },
  };
}
