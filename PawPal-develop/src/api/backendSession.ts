import { request, requestText } from './httpClient';
import { backendIdentity } from '../services/backendAuthService';
import { invalidatePreviews } from './previewCache';

// Each request carries the current Firebase identity. Backend checks the token
// and trusted role; a legacy cookie never grants rights to the mobile user.
export async function backendRequest(
  path: string,
  options: { headers?: Record<string, string>; [key: string]: unknown } = {},
  _manager = false,
) {
  const identity = await backendIdentity();
  const result = await request(path, {
    ...options,
    credentials: 'omit',
    headers: { ...options.headers, Authorization: `Bearer ${identity.token}` },
  });
  identity.assertCurrent();
  if (options.method && options.method !== 'GET') invalidatePreviews();
  return result;
}

export function jsonBody(method: string, body: unknown) {
  return { method, body: JSON.stringify(body) };
}

export async function backendRequestText(path: string) {
  const identity = await backendIdentity();
  const result = await requestText(path, {
    credentials: 'omit',
    headers: { Authorization: `Bearer ${identity.token}` },
  });
  identity.assertCurrent();
  return result;
}
