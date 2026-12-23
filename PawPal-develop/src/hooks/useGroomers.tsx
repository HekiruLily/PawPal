import {
  Groomer,
  PublicGroomerFilters,
  groomerApi,
} from '../api/groomerApi';
import { useApiData } from './useApiData';

export function useGroomers(manager = true, freshForMs = 0) {
  const result = useApiData(
    manager ? groomerApi.list : groomerApi.listPublic,
    manager ? 'manager' : 'public',
    null,
    freshForMs,
    manager && freshForMs > 0,
  );
  async function mutate(task: () => Promise<unknown>) {
    if (!manager) throw new Error('Chức năng dành cho quản lý.');
    await task();
    await result.reload();
  }
  return {
    ...result,
    items: result.data || [],
    create: (item: Partial<Groomer>) => mutate(() => groomerApi.create(item)),
    update: (item: Partial<Groomer>) => mutate(() => groomerApi.update(item)),
    remove: (gid: number) => mutate(() => groomerApi.remove(gid)),
    setAccepting: (gid: number, accepting: boolean) =>
      mutate(() => groomerApi.setAccepting(gid, accepting)),
  };
}

export function usePublicGroomers(filters?: PublicGroomerFilters) {
  const q = filters?.q?.trim() || '';
  const veterinary = filters?.veterinary;
  const scope = `public-groomers:${
    veterinary === undefined ? 'all' : String(veterinary)
  }:${q}`;
  const result = useApiData(
    () =>
      groomerApi.listPublic(
        q || veterinary !== undefined
          ? { ...(q ? { q } : {}), ...(veterinary !== undefined ? { veterinary } : {}) }
          : undefined,
      ),
    scope,
  );
  return {
    ...result,
    items: result.data || [],
  };
}

export function usePublicGroomerDetail(gid: number) {
  return useApiData(
    () => groomerApi.getPublicById(gid),
    `public-groomer:${gid}`,
  );
}
