import { managerApi } from '../api/managerApi';
import { useApiData } from './useApiData';

export function useUsers(query = '', archived = false) {
  const result = useApiData(
    () => managerApi.searchUsers(query, archived),
    `customers:${archived}:${query}`,
  );
  return { ...result, items: result.data || [] };
}
