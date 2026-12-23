import { managerApi } from '../api/managerApi';
import { PREVIEW_FRESH_MS, useApiData } from './useApiData';

export function useUsers() {
  const result = useApiData(
    managerApi.listUsers,
    'users',
    null,
    PREVIEW_FRESH_MS,
    true,
  );
  return { ...result, items: result.data || [] };
}
