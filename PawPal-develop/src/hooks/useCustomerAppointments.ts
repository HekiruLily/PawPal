import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { managerApi, type CustomerAppointmentPage } from '../api/managerApi';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../utils/errors';

const initial = {
  scope: '',
  data: null as CustomerAppointmentPage | null,
  pending: true,
  error: '',
};

export function useCustomerAppointments(uid: number) {
  const { user } = useAuth();
  const scope = `${user?.uid}:${user?.role}:${uid}`;
  const [state, setState] = useState(initial);
  const request = useRef(0);
  const running = useRef(false);

  const load = useCallback(
    async (page: number) => {
      const sequence = ++request.current;
      running.current = true;
      setState(previous => ({
        scope,
        data: page && previous.scope === scope ? previous.data : null,
        pending: true,
        error: '',
      }));
      try {
        const next = await managerApi.getUserAppointments(uid, page);
        if (sequence !== request.current) return;
        setState(previous => {
          const rows = page
            ? [...(previous.data?.items ?? []), ...next.items]
            : next.items;
          return {
            scope,
            data: {
              ...next,
              items: [...new Map(rows.map(item => [item.aid, item])).values()],
            },
            pending: false,
            error: '',
          };
        });
      } catch (reason) {
        if (sequence === request.current)
          setState(previous => ({
            ...previous,
            pending: false,
            error: errorMessage(reason),
          }));
      } finally {
        if (sequence === request.current) running.current = false;
      }
    },
    [scope, uid],
  );

  useFocusEffect(
    useCallback(() => {
      load(0);
      return () => {
        request.current++;
        running.current = false;
      };
    }, [load]),
  );

  const current = state.scope === scope ? state : initial;
  return {
    ...current,
    reload: () => load(0),
    loadMore: () => {
      if (!running.current && current.data?.hasNext)
        load(current.data.page + 1);
    },
  };
}
