import { backendRequest, jsonBody } from './backendSession';

export type Store = {
  version: number;
  name: string;
  phone: string;
  email: string;
  address: string;
  description: string;
  imageUrl: string;
  active: boolean;
  hours: Record<string, string>;
  closures: Record<string, string>;
};
export type StoreInfo = Omit<Store, 'hours' | 'closures'>;
const path = '/maintain/api/store';
function put(suffix: string, body: unknown) {
  return backendRequest(
    path + suffix,
    jsonBody('PUT', body),
    true,
  ) as Promise<Store>;
}
export const storeApi = {
  get: () => backendRequest('/api/store') as Promise<Store>,
  update: (info: StoreInfo) => put('', info),
  hours: (version: number, hours: Store['hours']) =>
    put('/hours', { version, hours }),
  closure: (
    version: number,
    date: string,
    reason: string,
    originalDate?: string,
  ) => put('/closures', { version, date, reason, originalDate }),
  remove: (version: number, date: string) =>
    backendRequest(
      `${path}/closures/${date}?version=${version}`,
      { method: 'DELETE' },
      true,
    ) as Promise<Store>,
};
