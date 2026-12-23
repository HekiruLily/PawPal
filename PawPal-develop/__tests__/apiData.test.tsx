import React from 'react';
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
