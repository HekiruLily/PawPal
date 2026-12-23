import { managerApi } from '../api/managerApi';
import { PREVIEW_FRESH_MS, useApiData } from './useApiData';

export function useUsers(query = '', archived = false) {
  const initial = !query && !archived;
  const result = useApiData(
    initial
      ? managerApi.listUsers
      : () => managerApi.searchUsers(query, archived),
    initial ? 'users' : `customers:${archived}:${query}`,
    null,
    initial ? PREVIEW_FRESH_MS : 0,
    initial,
  );
  return { ...result, items: result.data || [] };
}
