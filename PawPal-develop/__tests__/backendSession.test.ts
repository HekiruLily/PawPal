import { backendRequest, backendRequestText } from '../src/api/backendSession';
import { prepareCustomerHome } from '../src/api/appointmentApi';
import { backendRevision, invalidatePreviews } from '../src/api/previewCache';
import { request, requestText } from '../src/api/httpClient';
jest.mock('../src/api/httpClient', () => ({
  request: jest.fn(),
  requestText: jest.fn(),
}));
jest.mock('../src/services/firebaseService', () => ({
  getFirebase: () => mockClients,
}));
const mockToken = jest.fn();
const mockClients: {
  auth: { currentUser: null | { uid: string; getIdToken: typeof mockToken } };
} = {
  auth: { currentUser: null },
};
beforeEach(() => {
  jest.resetAllMocks();
  mockToken.mockResolvedValue('firebase-id-token');
  mockClients.auth.currentUser = { uid: 'alice', getIdToken: mockToken };
});
test('CSV uses the current token, omits legacy cookies and discards data after an account switch', async () => {
  (requestText as jest.Mock).mockResolvedValue('full csv');
  await expect(
    backendRequestText('/maintain/api/reports.csv?period=all'),
  ).resolves.toBe('full csv');
  expect(requestText).toHaveBeenCalledWith(
    '/maintain/api/reports.csv?period=all',
    {
      credentials: 'omit',
      headers: { Authorization: 'Bearer firebase-id-token' },
    },
  );
  (requestText as jest.Mock).mockImplementation(async () => {
    mockClients.auth.currentUser = null;
    return 'old account csv';
  });
  await expect(backendRequestText('/maintain/api/reports.csv')).rejects.toThrow(
    'đã thay đổi',
  );
});
test('uses Firebase token and omits legacy cookies, overriding caller authorization', async () => {
  (request as jest.Mock).mockResolvedValue(['own appointment']);
  await expect(
    backendRequest('/Appointment/api/appointments', {
      headers: { Authorization: 'Bearer wrong-user' },
    }),
  ).resolves.toEqual(['own appointment']);
  expect(request).toHaveBeenCalledWith('/Appointment/api/appointments', {
    credentials: 'omit',
    headers: { Authorization: 'Bearer firebase-id-token' },
  });
});
test('account switching while checking the session cancels the request', async () => {
  mockToken.mockImplementation(async () => {
    mockClients.auth.currentUser = { uid: 'bob', getIdToken: mockToken };
    return 'old-token';
  });
  await expect(backendRequest('/Appointment/api/appointments')).rejects.toThrow(
    'đã thay đổi',
  );
  expect(request).not.toHaveBeenCalled();
});
test('discards a response after account switching and preserves server manager denial', async () => {
  (request as jest.Mock).mockImplementation(async () => {
    mockClients.auth.currentUser = null;
    return ['old data'];
  });
  await expect(
    backendRequest('/maintain/api/reports', {}, true),
  ).rejects.toThrow('đã thay đổi');
  mockClients.auth.currentUser = { uid: 'alice', getIdToken: mockToken };
  (request as jest.Mock).mockRejectedValue(new Error('Cần quyền quản lý.'));
  await expect(
    backendRequest('/maintain/api/reports', {}, true),
  ).rejects.toThrow('Cần quyền quản lý');
});

test('only successful writes invalidate previews', async () => {
  const before = backendRevision;
  (request as jest.Mock).mockResolvedValueOnce([]);
  await backendRequest('/Appointment/api/appointments');
  expect(backendRevision).toBe(before);
  (request as jest.Mock).mockRejectedValueOnce(new Error('conflict'));
  const url = '/maintain/api/appointments/1/status';
  await expect(backendRequest(url, { method: 'POST' })).rejects.toThrow();
  expect(backendRevision).toBe(before);
  (request as jest.Mock).mockResolvedValueOnce({});
  await backendRequest(url, { method: 'POST' });
  expect(backendRevision).toBe(before + 1);
});

test('customer home hands off only one read for the same account', async () => {
  const uid = mockClients.auth.currentUser!.uid;
  const data = { appointments: [], team: [], store: { name: 'PawPal' } };
  (request as jest.Mock).mockResolvedValue(data);
  const preview = prepareCustomerHome(uid);
  await expect(preview.take(uid)).resolves.toEqual(data);
  expect(preview.take(uid)).toBeUndefined();
  expect(request).toHaveBeenCalledTimes(1);
  expect(prepareCustomerHome(uid).take('someone-else')).toBeUndefined();
  const cancelled = prepareCustomerHome(uid);
  cancelled.cancel();
  expect(cancelled.take(uid)).toBeUndefined();
  const stale = prepareCustomerHome(uid);
  invalidatePreviews();
  expect(stale.take(uid)).toBeUndefined();
});
test('a failed or expired prefetch does not block a new home request', async () => {
  const uid = mockClients.auth.currentUser!.uid;
  (request as jest.Mock).mockRejectedValueOnce(new Error('offline'));
  const failed = prepareCustomerHome(uid);
  await new Promise<void>(resolve => setTimeout(resolve, 0));
  expect(failed.take(uid)).toBeUndefined();
  const now = Date.now();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
  try {
    const old = prepareCustomerHome(uid);
    clock.mockReturnValue(now + 5000);
    expect(old.take(uid)).toBeUndefined();
  } finally {
    clock.mockRestore();
  }
});
