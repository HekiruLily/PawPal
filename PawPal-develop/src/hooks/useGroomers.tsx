import { Groomer, groomerApi } from '../api/groomerApi';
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
