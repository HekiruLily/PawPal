import React from 'react';
import { AppState } from 'react-native';
import { invalidatePreviews } from '../src/api/previewCache';
import Renderer, { act } from 'react-test-renderer';
import { useApiData } from '../src/hooks/useApiData';
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => void) =>
    require('react').useEffect(callback, [callback]),
}));
jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'alice' } }),
}));
let result: ReturnType<typeof useApiData<string>>;
function Probe({
  load,
  period,
  freshForMs = 0,
}: {
  load: () => Promise<string>;
  period: string;
  freshForMs?: number;
}) {
  result = useApiData(load, period, null, freshForMs);
  return null;
}
test('fresh data survives refocus but manual retry and scope changes always reload', async () => {
  const load = jest.fn(async () => 'staff');
  let tree: Renderer.ReactTestRenderer;
  const view = (period: string, ms: number) => (
    <Probe load={load} period={period} freshForMs={ms} />
  );
  await act(async () => {
    tree = Renderer.create(view('public', 30000));
  });
  await act(async () => tree!.update(view('public', 29999)));
  expect(load).toHaveBeenCalledTimes(1);
  await act(() => result.reload());
  expect(load).toHaveBeenCalledTimes(2);
  await act(async () => tree!.update(view('other', 30000)));
  expect(load).toHaveBeenCalledTimes(3);
  await act(async () => tree!.update(view('other', 0)));
  expect(load).toHaveBeenCalledTimes(4);
  await act(() => tree!.unmount());
});

test('changing report filters discards late results and never updates after unmount', async () => {
  let finishOld: (data: string) => void;
  const old = () =>
    new Promise<string>(resolve => {
      finishOld = resolve;
    });
  const fresh = jest.fn(() => Promise.resolve('30 ngày'));
  let tree: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(<Probe load={old} period="7" />);
  });
  await act(async () => tree!.update(<Probe load={fresh} period="30" />));
  await act(async () => finishOld!('7 ngày'));
  expect(result!.data).toBe('30 ngày');
  await act(() => tree!.unmount());
  await act(() => result!.reload());
  expect(fresh).toHaveBeenCalledTimes(1);
});

test('writes, Vietnam midnight and foreground bypass the preview cache', async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-12-22T16:59:59Z'));
  const events = jest.spyOn(AppState, 'addEventListener');
  const load = jest.fn(async () => 'summary');
  const view = (ms: number) => <Probe load={load} period="7" freshForMs={ms} />;
  let tree: Renderer.ReactTestRenderer;
  try {
    await act(async () => {
      tree = Renderer.create(view(15000));
    });
    invalidatePreviews();
    await act(async () => tree!.update(view(14999)));
    expect(load).toHaveBeenCalledTimes(2);
    jest.setSystemTime(new Date('2026-12-22T17:00:01Z'));
    await act(async () => tree!.update(view(15000)));
    expect(load).toHaveBeenCalledTimes(3);
    const listener = events.mock.calls[events.mock.calls.length - 1][1];
    await act(async () => {
      listener('active');
    });
    expect(load).toHaveBeenCalledTimes(3);
    await act(async () => {
      listener('background');
      listener('active');
      listener('active');
    });
    expect(load).toHaveBeenCalledTimes(4);
  } finally {
    await act(() => tree!.unmount());
    events.mockRestore();
    jest.useRealTimers();
  }
});
