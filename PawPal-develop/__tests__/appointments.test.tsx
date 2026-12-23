import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { useAppointments } from '../src/hooks/useAppointments';
import { appointmentApi, Appointment } from '../src/api/appointmentApi';
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => void) =>
    require('react').useEffect(callback, [callback]),
}));
let mockUid = 'alice';
jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ user: { uid: mockUid } }),
}));
jest.mock('../src/api/appointmentApi', () => ({
  appointmentApi: { list: jest.fn(), status: jest.fn(), cancel: jest.fn() },
}));
const row = (aid: number) => ({ aid } as Appointment);
let value: ReturnType<typeof useAppointments>;
function Probe({ view = 'upcoming' }: { view?: 'upcoming' | 'history' }) {
  value = useAppointments(false, { view, size: 2 });
  return null;
}
beforeEach(() => {
  mockUid = 'alice';
  jest.resetAllMocks();
});
test('pages append without duplicates, retry failed pages, and refresh starts from page zero', async () => {
  (appointmentApi.list as jest.Mock)
    .mockResolvedValueOnce([row(1), row(2)])
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce([row(2), row(3)])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([row(4)]);
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Probe />);
  });
  expect(appointmentApi.list).toHaveBeenLastCalledWith(false, {
    view: 'upcoming',
    page: 0,
    size: 2,
  });
  await act(async () => {
    await value.loadMore();
  });
  expect(value.items.map(a => a.aid)).toEqual([1, 2]);
  expect(value.moreError).toBe('offline');
  await act(async () => {
    await Promise.all([value.loadMore(), value.loadMore()]);
  });
  expect(appointmentApi.list).toHaveBeenCalledTimes(3);
  expect(value.items.map(a => a.aid)).toEqual([1, 2, 3]);
  await act(async () => {
    await value.loadMore();
  });
  expect(value.hasMore).toBe(false);
  await act(async () => {
    await value.reload();
  });
  expect(value.items.map(a => a.aid)).toEqual([4]);
  expect(appointmentApi.list).toHaveBeenLastCalledWith(false, {
    view: 'upcoming',
    page: 0,
    size: 2,
  });
  await act(() => tree!.unmount());
});
test('filter changes and account switches discard old pages and cancel loads after unmount', async () => {
  let resolveOld: (rows: Appointment[]) => void;
  (appointmentApi.list as jest.Mock)
    .mockResolvedValueOnce([row(1), row(2)])
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveOld = resolve;
        }),
    )
    .mockResolvedValueOnce([row(3)])
    .mockResolvedValueOnce([row(4)]);
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Probe />);
  });
  await act(() => {
    value.loadMore();
  });
  await act(async () => tree!.update(<Probe view="history" />));
  await act(async () => resolveOld!([row(99)]));
  expect(value.items.map(a => a.aid)).toEqual([3]);
  mockUid = 'bob';
  await act(async () => tree!.update(<Probe view="history" />));
  expect(value.items.map(a => a.aid)).toEqual([4]);
  await act(() => tree!.unmount());
  const count = (appointmentApi.list as jest.Mock).mock.calls.length;
  await act(async () => {
    await value.reload();
  });
  expect(appointmentApi.list).toHaveBeenCalledTimes(count);
});

test('only locks the submitting row and merges server responses in either order', async () => {
  let finish: (item: Appointment) => void;
  (appointmentApi.list as jest.Mock).mockResolvedValueOnce([row(1), row(2)]);
  (appointmentApi.status as jest.Mock)
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce({ ...row(2), status: 'confirmed', version: 4 });
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Probe />);
  });
  await act(() => {
    value.status(row(1), 'confirmed');
  });
  expect(value.isBusy(1)).toBe(true);
  expect(value.isBusy(2)).toBe(false);
  await act(async () => {
    expect(await value.status(row(1), 'confirmed')).toBe(false);
    expect(await value.status(row(2), 'confirmed')).toBe(true);
  });
  expect(appointmentApi.status).toHaveBeenCalledTimes(2);
  expect(appointmentApi.status).toHaveBeenCalledWith(
    row(1),
    'confirmed',
    undefined,
    undefined,
  );
  await act(async () =>
    finish!({ ...row(1), status: 'confirmed', version: 6 }),
  );
  expect(value.items.map(item => item.version)).toEqual([6, 4]);
  expect(value.busy).toBe(false);
  expect(appointmentApi.list).toHaveBeenCalledTimes(1);
  await act(() => tree!.unmount());
});
test('cancellation removes the row before the page refill and a conflict reloads server state', async () => {
  let refill: (items: Appointment[]) => void;
  (appointmentApi.list as jest.Mock)
    .mockResolvedValueOnce([row(1), row(2)])
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          refill = resolve;
        }),
    )
    .mockResolvedValueOnce([row(3)]);
  (appointmentApi.cancel as jest.Mock)
    .mockResolvedValueOnce({ ...row(1), status: 'cancelled' })
    .mockRejectedValueOnce(
      Object.assign(new Error('conflict'), { status: 409 }),
    );
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Probe />);
  });
  await act(async () => {
    expect(await value.cancel(row(1))).toBe(true);
  });
  expect(value.loading).toBe(false);
  expect(value.items).toEqual([row(2)]);
  await act(async () => refill!([row(2), row(3)]));
  await act(async () => {
    expect(await value.cancel(row(2))).toBe(false);
  });
  expect(value.items).toEqual([row(3)]);
  expect(value.actionError).toBeTruthy();
  await act(() => tree!.unmount());
});

test('manager confirmation removes a pending row without reloading a complete page', async () => {
  function Manager() {
    value = useAppointments(true, { view: 'all', status: 'pending', size: 10 });
    return null;
  }
  (appointmentApi.list as jest.Mock).mockResolvedValueOnce([row(1), row(2)]);
  (appointmentApi.status as jest.Mock).mockResolvedValueOnce({
    ...row(1),
    status: 'confirmed',
  });
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Manager />);
  });
  await act(async () => {
    expect(await value.status(row(1), 'confirmed')).toBe(true);
  });
  expect(value.items).toEqual([row(2)]);
  expect(appointmentApi.list).toHaveBeenCalledTimes(1);
  await act(() => tree!.unmount());
});
