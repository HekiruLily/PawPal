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
  appointmentApi: { list: jest.fn() },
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
