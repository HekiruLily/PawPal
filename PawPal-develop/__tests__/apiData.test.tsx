import React from 'react';
import { AppState } from 'react-native';
import { invalidatePreviews, prepareList } from '../src/api/previewCache';
import Renderer, { act } from 'react-test-renderer';
import { useNotifications } from '../src/hooks/useNotifications';
import { backendRequest } from '../src/api/backendSession';
import { useApiData } from '../src/hooks/useApiData';
jest.mock('../src/api/backendSession', () => ({ backendRequest: jest.fn() }));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (callback: () => void) =>
    require('react').useEffect(callback, [callback]),
}));
let mockLists = new Map();
jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'alice', role: 'manager' },
    listPreviews: mockLists,
  }),
}));
let result: ReturnType<typeof useApiData<string>>;
function Probe({
  load,
  period,
  freshForMs = 0,
  share = false,
}: {
  load: () => Promise<string>;
  period: string;
  freshForMs?: number;
  share?: boolean;
}) {
  result = useApiData(load, period, null, freshForMs, share);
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

test('list previews survive remount only within a session and refresh at expiry', async () => {
  jest.useFakeTimers();
  const load = jest.fn(async () => 'staff');
  const other = jest.fn(async () => 'customers');
  let tree: Renderer.ReactTestRenderer | undefined;
  async function mount(request = load) {
    await act(() => tree?.unmount());
    await act(async () => {
      tree = Renderer.create(
        <Probe load={request} period="list" freshForMs={15000} share />,
      );
    });
  }
  try {
    await mount();
    await mount();
    expect(load).toHaveBeenCalledTimes(1);
    expect(result!.data).toBe('staff');
    await act(async () => {
      jest.advanceTimersByTime(15000);
    });
    expect(load).toHaveBeenCalledTimes(2);
    await mount(other);
    expect(result!.data).toBe('customers');
    invalidatePreviews();
    await mount();
    expect(load).toHaveBeenCalledTimes(3);
    mockLists = new Map();
    await mount();
    expect(load).toHaveBeenCalledTimes(4);
    load.mockRejectedValueOnce(new Error('denied'));
    await act(() => result!.reload());
    expect(result!.data).toBeNull();
    await mount();
    expect(load).toHaveBeenCalledTimes(6);
  } finally {
    await act(() => tree?.unmount());
    jest.useRealTimers();
  }
});

test('notification pages retry, ignore duplicate taps and keep position on read', async () => {
  const request = backendRequest as jest.Mock;
  request.mockReset();
  mockLists = new Map();
  const one = { id: 3, message: 'First' };
  const two = { id: 2, message: 'Second' };
  request
    .mockResolvedValueOnce({ items: [one], nextBefore: 3 })
    .mockRejectedValueOnce(new Error('network'))
    .mockResolvedValueOnce({ items: [two], nextBefore: null })
    .mockResolvedValueOnce({ ...two, readAt: '2026-12-23T00:00:00Z' });
  let state: ReturnType<typeof useNotifications>;
  function Notices() {
    state = useNotifications();
    return null;
  }
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Notices />);
  });
  expect(request).toHaveBeenCalledWith('/customer/api/notifications?limit=20');
  await act(() => state!.loadMore());
  expect(state!.pageError).toBeTruthy();
  expect(state!.data).toEqual([one]);
  await act(async () => {
    await Promise.all([state!.loadMore(), state!.loadMore()]);
  });
  expect(request).toHaveBeenCalledTimes(3);
  expect(request).toHaveBeenLastCalledWith(
    '/customer/api/notifications?limit=20&before=3',
  );
  expect(state!.hasMore).toBe(false);
  await act(() => state!.open(two));
  expect(state!.data?.map(item => item.id)).toEqual([3, 2]);
  expect(state!.data?.[1].readAt).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(4);
  await act(() => tree!.unmount());
});

test('refresh ignores a late notification page and accepts legacy arrays', async () => {
  mockLists = new Map();
  const request = backendRequest as jest.Mock;
  request.mockReset();
  let finish: (value: unknown) => void;
  request
    .mockResolvedValueOnce({ items: [{ id: 2 }], nextBefore: 2 })
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finish = resolve;
        }),
    )
    .mockResolvedValueOnce([{ id: 4 }]);
  let state: ReturnType<typeof useNotifications>;
  function Notices() {
    state = useNotifications();
    return null;
  }
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(<Notices />);
  });
  await act(() => {
    state!.loadMore();
  });
  await act(() => state!.reload());
  await act(async () => finish!({ items: [{ id: 1 }], nextBefore: null }));
  expect(state!.data).toEqual([{ id: 4 }]);
  expect(state!.hasMore).toBe(false);
  await act(() => tree!.unmount());
});

test('opening a list during preparation joins the request and retry still reloads', async () => {
  mockLists = new Map();
  let finish: (value: string) => void;
  const load = jest.fn(
    () =>
      new Promise<string>(resolve => {
        finish = resolve;
      }),
  );
  const pending = prepareList(mockLists, load, 'alice:manager:store');
  let tree: Renderer.ReactTestRenderer;
  await act(async () => {
    tree = Renderer.create(
      <Probe load={load} period="store" freshForMs={15000} share />,
    );
  });
  expect(load).toHaveBeenCalledTimes(1);
  await act(async () => {
    finish!('ready');
    await pending;
  });
  expect(result!.data).toBe('ready');
  load.mockResolvedValueOnce('updated');
  await act(() => result!.reload());
  expect(result!.data).toBe('updated');
  await act(() => tree!.unmount());
});

test('session preparation cannot overwrite a refresh, write or logout', async () => {
  const cache = new Map();
  const load = jest.fn(async () => 'staff');
  await prepareList(cache, load, 'a:manager:manager');
  expect(cache.get(load).get('a:manager:manager').data).toBe('staff');
  for (const action of ['refresh', 'write', 'logout']) {
    cache.clear();
    const pending = prepareList(cache, load, 'a:manager:manager');
    if (action === 'refresh') cache.set(load, new Map());
    if (action === 'write') invalidatePreviews();
    if (action === 'logout') cache.clear();
    await pending;
    expect(cache.get(load)?.size || 0).toBe(0);
  }
});

test('prepared manager lists do not cross screens or hide later writes', async () => {
  mockLists = new Map();
  const store = jest.fn(async () => 'store');
  const comments = jest.fn(async () => 'feedback');
  await prepareList(mockLists, store, 'alice:manager:store');
  await prepareList(mockLists, comments, 'alice:manager:0');
  let tree: Renderer.ReactTestRenderer;
  const page = (load: () => Promise<string>, period: string) => (
    <Probe load={load} period={period} freshForMs={15000} share />
  );
  await act(async () => {
    tree = Renderer.create(page(store, 'store'));
  });
  expect(result!.data).toBe('store');
  expect(store).toHaveBeenCalledTimes(1);
  await act(() => tree!.unmount());
  await act(async () => {
    tree = Renderer.create(page(comments, '0'));
  });
  expect(result!.data).toBe('feedback');
  expect(comments).toHaveBeenCalledTimes(1);
  await act(() => tree!.unmount());
  invalidatePreviews();
  await act(async () => {
    tree = Renderer.create(page(store, 'store'));
  });
  expect(store).toHaveBeenCalledTimes(2);
  await act(() => tree!.unmount());
});
