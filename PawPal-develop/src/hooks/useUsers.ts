import { managerApi } from '../api/managerApi';
import { useApiData } from './useApiData';

export function useUsers() {
  const result = useApiData(managerApi.listUsers);
  return { ...result, items: result.data || [] };
}
