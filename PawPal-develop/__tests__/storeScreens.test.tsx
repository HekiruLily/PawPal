import React from 'react';
import { invalidatePreviews } from '../src/api/previewCache';
import { validBookingDate, storeDate } from '../src/utils/appointments';
import { Animated, Linking, AppState, AppStateStatus } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { StoreDetailScreen } from '../src/screens/StoreDetailScreen';
import { ManageStoreScreen } from '../src/screens/ManageStoreScreen';
import { WorkingHoursScreen } from '../src/screens/WorkingHoursScreen';
import { StoreClosureScreen } from '../src/screens/StoreClosureScreen';
import { InvoiceScreen } from '../src/screens/InvoiceScreen';
import { ServiceReviewScreen } from '../src/screens/ServiceReviewScreen';
import { FeedbackScreen } from '../src/screens/FeedbackScreen';
import { FormField } from '../src/components/FormField';
import { ActionButton } from '../src/components/ActionButton';
import { backendRequest } from '../src/api/backendSession';
jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('react-native-vector-icons/Feather', () => 'Feather');
jest.mock('react-native-vector-icons/FontAwesome', () => 'FontAwesome');
jest.mock('react-native-image-picker', () => ({
  launchImageLibrary: jest.fn(),
}));
jest.mock('../src/api/petApi', () => ({}));
let mockReduced = false;
jest.mock('../src/hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReduced,
}));
let mockPreviews: import('../src/api/previewCache').ListPreviews | undefined;
let mockFocused = true;
let mockRole = 'customer';
jest.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: { uid: 'qa', role: mockRole },
    listPreviews: mockPreviews,
  }),
}));
jest.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: () => void) =>
    require('react').useEffect(effect, [effect]),
  useIsFocused: () => mockFocused,
  usePreventRemove: jest.fn(),
}));
jest.mock('../src/api/backendSession', () => ({
  backendRequest: jest.fn(),
  jsonBody: (method: string, body: unknown) => ({
    method,
    body: JSON.stringify(body),
  }),
}));
const request = backendRequest as jest.Mock;
const store = {
  name: 'PawPal',
  address: 'Hà Nội',
  phone: '0900000000',
  email: '',
  description: '',
  imageUrl: '',
  version: 5,
  active: true,
  hours: { 7: '08:00-18:00' },
  closures: {},
};
const appointment = {
  status: 'completed',
  aid: 18,
  serviceName: 'Tắm',
  startTime: '2026-12-20T09:00:00+07:00',
};
const navigate = jest.fn();
let tree: TestRenderer.ReactTestRenderer;
async function render(
  Screen: React.ComponentType<any>,
  data: unknown = store,
  status = 'completed',
) {
  request.mockResolvedValue(data);
  await act(async () => {
    tree = TestRenderer.create(
      <Screen
        route={{ params: { appointment: { ...appointment, status } } }}
        navigation={{ navigate, goBack: jest.fn() }}
      />,
    );
  });
}
const button = (title: string) =>
  tree.root.findAllByType(ActionButton).find(el => el.props.title === title)!
    .props;
const field = (label: string) =>
  tree.root.findAllByType(FormField).find(el => el.props.label === label)!
    .props;
function useScreenFakeTimers() {
  // React's async act needs the real task queue to finish a render.
  jest.useFakeTimers({
    doNotFake: ['nextTick', 'queueMicrotask', 'setImmediate'],
  });
}
afterEach(() => {
  act(() => tree?.unmount());
  mockPreviews = undefined;
  mockFocused = true;
  mockReduced = false;
  mockRole = 'customer';
  jest.restoreAllMocks();
  jest.clearAllMocks();
});
it('reuses a store read across manager editors until a write', async () => {
  mockRole = 'manager';
  mockPreviews = new Map();
  await render(ManageStoreScreen);
  act(() => tree.unmount());
  await render(WorkingHoursScreen);
  act(() => tree.unmount());
  await render(StoreClosureScreen);
  expect(request).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
  invalidatePreviews();
  await render(WorkingHoursScreen);
  expect(request).toHaveBeenCalledTimes(2);
});

it('blocks saving an old closure after a foreground refresh', async () => {
  mockRole = 'manager';
  const events = jest.spyOn(AppState, 'addEventListener');
  const date = storeDate(new Date(Date.now() + 86400000));
  const current = { ...store, closures: { [date]: 'Off' } };
  await render(StoreClosureScreen, current);
  act(() => button('Sửa').onPress());
  request.mockResolvedValue({ ...current, version: store.version + 1 });
  await act(async () => {
    for (const [, listener] of events.mock.calls) {
      listener('background');
      listener('active');
    }
  });
  expect(button('Lưu ngày nghỉ').disabled).toBe(true);
  expect(field('Lý do').value).toBe('Off');
});

it('opens the phone dialer with the store hotline', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await render(StoreDetailScreen);
  await act(async () => {
    await button('Gọi ngay').onPress();
  });
  expect(open).toHaveBeenCalledWith('tel:0900000000');
});
it('sends the edited store with the original version but no schedule', async () => {
  await render(ManageStoreScreen);
  act(() => field('Tên cửa hàng').onChangeText('PawPal Spa'));
  await act(async () => {
    button('Lưu thay đổi').onPress();
  });
  const [url, opts, manager] = request.mock.calls[1];
  expect([url, opts.method, manager]).toEqual([
    '/maintain/api/store',
    'PUT',
    true,
  ]);
  expect(JSON.parse(opts.body)).toMatchObject({
    name: 'PawPal Spa',
    version: 5,
  });
  expect(JSON.parse(opts.body)).not.toHaveProperty('hours');
});
it('prevents inverted hours and removes Sunday by its ISO number', async () => {
  await render(WorkingHoursScreen);
  act(() => field('Mở cửa').onChangeText('18:30'));
  expect(button('Lưu thay đổi').disabled).toBe(true);
  const sunday = () =>
    tree.root.findAll(
      p =>
        p.props.accessibilityRole === 'checkbox' &&
        p.props.accessibilityLabel === 'Chủ nhật' &&
        typeof p.props.onPress === 'function',
    )[0].props;
  expect(sunday().accessibilityState.checked).toBe(true);
  act(() => sunday().onPress());
  expect(sunday().accessibilityState.checked).toBe(false);
  expect(tree.root.findAllByType(FormField)).toHaveLength(0);
  act(() => sunday().onPress());
  expect(sunday().accessibilityState.checked).toBe(true);
  expect(field('Mở cửa').value).toBe('08:00');
  expect(field('Đóng cửa').value).toBe('18:00');
  act(() => sunday().onPress());
  await act(async () => {
    button('Lưu thay đổi').onPress();
  });
  expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({
    version: 5,
    hours: {},
  });
});
const control = (label: string) =>
  tree.root.findAll(
    p =>
      p.props.accessibilityLabel === label &&
      typeof p.props.onPress === 'function',
  )[0].props;
const press = (label: string) =>
  act(() => {
    control(label).onPress();
  });
const tomorrowMonth = new Date(storeDate() + 'T00:00:00Z');
tomorrowMonth.setUTCDate(1);
tomorrowMonth.setUTCMonth(tomorrowMonth.getUTCMonth() + 1);
const nextDate = tomorrowMonth.toISOString().slice(0, 10);
const displayNext = nextDate.split('-').reverse().join('/');
it('chooses next month, confirms and sends the local date only after a reason', async () => {
  await render(StoreClosureScreen);
  expect(button('Thêm ngày nghỉ').disabled).toBe(true);
  press('Ngày nghỉ');
  expect(control('Tháng trước').disabled).toBe(true);
  press('Tháng sau');
  expect(button('Chọn ngày').disabled).toBe(true);
  press('Ngày ' + displayNext);
  act(() => button('Chọn ngày').onPress());
  expect(control('Ngày nghỉ').accessibilityValue.text).toBe(displayNext);
  act(() => field('Lý do').onChangeText('Nghỉ'));
  await act(async () => {
    button('Thêm ngày nghỉ').onPress();
  });
  expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({
    date: nextDate,
    reason: 'Nghỉ',
    version: 5,
  });
});
it('cancels a calendar selection without changing the form or submitting', async () => {
  await render(StoreClosureScreen);
  const initial = control('Ngày nghỉ').accessibilityValue.text;
  press('Ngày nghỉ');
  press('Tháng sau');
  press('Ngày ' + displayNext);
  act(() => button('Hủy').onPress());
  expect(control('Ngày nghỉ').accessibilityValue.text).toBe(initial);
  expect(control('Ngày nghỉ').accessibilityState.expanded).toBe(false);
  expect(request).toHaveBeenCalledTimes(1);
});
it('disables past days in the calendar and omits impossible dates', async () => {
  useScreenFakeTimers();
  try {
    jest.setSystemTime(new Date('2028-02-15T03:00:00Z'));
    await render(StoreClosureScreen);
    press('Ngày nghỉ');
    expect(control('Ngày 14/02/2028').accessibilityState.disabled).toBe(true);
    expect(control('Ngày 15/02/2028').accessibilityState.disabled).toBe(false);
    expect(control('Ngày 29/02/2028').disabled).toBe(false);
    expect(
      tree.root.findAllByProps({ accessibilityLabel: 'Ngày 30/02/2028' }),
    ).toHaveLength(0);
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});
it('rejects nonexistent, malformed and past dates', () => {
  expect(validBookingDate('2099-02-30')).toBe(false);
  expect(validBookingDate('2099-2-01')).toBe(false);
  expect(validBookingDate('2000-01-01')).toBe(false);
});
const paid = {
  paid: true,
  canReview: true,
  invoice: {
    amount: 200000,
    method: 'cash',
    paidAt: appointment.startTime,
    discount: 0,
    storeName: 'PawPal',
    petName: 'Bơ',
    groomerName: 'Mai',
  },
};
it('revalidates the shared invoice when opening the review screen', async () => {
  mockPreviews = new Map();
  await render(InvoiceScreen, paid);
  act(() => tree.unmount());
  await render(ServiceReviewScreen, paid);
  expect(request).toHaveBeenCalledTimes(2);
  act(() => tree.unmount());
  invalidatePreviews();
  await render(InvoiceScreen, { ...paid, canReview: false });
  expect(request).toHaveBeenCalledTimes(3);
  expect(actions()).not.toContain('Đánh giá dịch vụ');
});
it('does not reuse another appointment invoice', async () => {
  mockPreviews = new Map();
  await render(InvoiceScreen, paid);
  act(() => tree.unmount());
  request.mockResolvedValue({ paid: false });
  await act(async () => {
    tree = TestRenderer.create(
      <InvoiceScreen
        route={{ params: { appointment: { ...appointment, aid: 19 } } } as any}
        navigation={{ goBack: jest.fn() } as any}
      />,
    );
  });
  expect(request).toHaveBeenCalledTimes(2);
  expect(actions()).not.toContain('Đánh giá dịch vụ');
});
const actions = () =>
  tree.root.findAllByType(ActionButton).map(el => el.props.title);
it('hides the review action on a historical booking without payment', async () => {
  await render(InvoiceScreen, { paid: false });
  expect(JSON.stringify(tree.toJSON())).toContain(
    'Chưa có thông tin thanh toán',
  );
  expect(actions()).not.toContain('Đánh giá dịch vụ');
});
it('allows the owner to review a completed paid appointment', async () => {
  await render(InvoiceScreen, paid);
  expect(JSON.stringify(tree.toJSON())).toContain('Tiền mặt');
  button('Đánh giá dịch vụ').onPress();
  expect(navigate).toHaveBeenCalledWith('ServiceReview', { appointment });
});
it('submits the selected rating only once on double tap', async () => {
  await render(ServiceReviewScreen, paid);
  act(() =>
    tree.root
      .findAll(
        p =>
          p.props.accessibilityLabel === '3 sao' &&
          typeof p.props.onPress === 'function',
      )[0]
      .props.onPress(),
  );
  await act(async () => {
    button('Gửi đánh giá').onPress();
    button('Gửi đánh giá').onPress();
  });
  const writes = request.mock.calls.filter(([, o]) => o?.method === 'POST');
  expect(writes).toHaveLength(1);
  expect(writes[0][0]).toBe('/api/appointments/18/review');
  expect(JSON.parse(writes[0][1].body).stars).toBe(3);
});

const reviewed = {
  ...paid,
  canReview: false,
  review: { id: 18, stars: 4, content: 'Tốt', reply: 'Cảm ơn' },
};
it('offers only viewing after review', async () => {
  await render(InvoiceScreen, reviewed);
  expect(actions()).toContain('Xem đánh giá');
  expect(actions()).not.toContain('Đánh giá dịch vụ');
});
it('renders the reply without a submit action', async () => {
  await render(ServiceReviewScreen, reviewed);
  expect(actions()).not.toContain('Gửi đánh giá');
  expect(JSON.stringify(tree.toJSON())).toContain('Cảm ơn');
});

it('reads a reply sent from another device when reopening or refreshing a review', async () => {
  mockPreviews = new Map();
  const waiting = { ...reviewed, review: { ...reviewed.review, reply: null } };
  await render(InvoiceScreen, waiting);
  act(() => tree.unmount());
  await render(ServiceReviewScreen, reviewed);
  expect(JSON.stringify(tree.toJSON())).toContain('Cảm ơn');
  request.mockResolvedValue({ ...reviewed, review: { ...reviewed.review, reply: 'Đã nhận góp ý' } });
  await act(async () => button('Làm mới').onPress());
  expect(JSON.stringify(tree.toJSON())).toContain('Đã nhận góp ý');
});

it('reconciles a timed out review submission with the saved invoice', async () => {
  await render(ServiceReviewScreen, paid);
  request.mockImplementation((path, options) => {
    if (options?.method === 'POST') return Promise.reject({ name: 'AbortError' });
    return Promise.resolve(reviewed);
  });
  await act(async () => button('Gửi đánh giá').onPress());
  expect(actions()).not.toContain('Gửi đánh giá');
  expect(JSON.stringify(tree.toJSON())).toContain('Cảm ơn');
});

it('keeps the manager draft after a network error and refreshes after replying', async () => {
  mockRole = 'manager';
  const pending = { items: [{ id: 18, username: 'PawPal QA', stars: 4, content: 'Tốt' }], page: 0, hasNext: false };
  await render(FeedbackScreen, pending);
  expect(actions()).not.toContain('Trang sau');
  expect(field('Phản hồi của cửa hàng').maxLength).toBe(500);
  act(() => field('Phản hồi của cửa hàng').onChangeText('  Cảm ơn  '));
  request.mockRejectedValueOnce({ name: 'AbortError' });
  await act(async () => button('Gửi phản hồi').onPress());
  expect(field('Phản hồi của cửa hàng').value).toBe('  Cảm ơn  ');
  expect(field('Phản hồi của cửa hàng').error).toContain('Kết nối');

  request.mockResolvedValueOnce(reviewed.review).mockResolvedValueOnce({ ...pending, items: [] });
  await act(async () => button('Gửi phản hồi').onPress());
  expect(request).toHaveBeenCalledWith('/maintain/api/feedback/18/reply', {
    method: 'PUT', body: JSON.stringify({ reply: 'Cảm ơn' }),
  }, true);
  expect(tree.root.findAllByProps({ children: 'Đã gửi phản hồi.' }).length).toBeGreaterThan(0);
  expect(actions()).not.toContain('Gửi phản hồi');
});
it.each([null, 'card', ''])(
  'never infers transfer for method %p',
  async method => {
    await render(InvoiceScreen, {
      ...paid,
      invoice: { ...paid.invoice, method },
    });
    expect(JSON.stringify(tree.toJSON())).toContain(
      'Chưa xác định phương thức',
    );
    expect(JSON.stringify(tree.toJSON())).not.toContain('Chuyển khoản');
    expect(actions()).not.toContain('Đánh giá dịch vụ');
  },
);
it('shows transfer only for transfer', async () => {
  await render(InvoiceScreen, {
    ...paid,
    invoice: { ...paid.invoice, method: 'transfer' },
  });
  expect(JSON.stringify(tree.toJSON())).toContain('Chuyển khoản');
});
describe.each([InvoiceScreen, ServiceReviewScreen])(
  'review access on %p',
  Screen => {
    it('rejects an unfinished appointment', async () => {
      await render(Screen, paid, 'confirmed');
      expect(request).not.toHaveBeenCalled();
      expect(actions()).toHaveLength(0);
    });
    it('prevents a manager from creating a customer review', async () => {
      mockRole = 'manager';
      await render(Screen, paid);
      expect(request).not.toHaveBeenCalled();
      expect(actions()).toHaveLength(0);
    });
    it('hides actions if ownership is denied', async () => {
      request.mockRejectedValueOnce(new Error('Không tìm thấy lịch hẹn.'));
      await render(Screen, paid);
      expect(actions()).not.toContain('Đánh giá dịch vụ');
      expect(actions()).not.toContain('Gửi đánh giá');
    });
    it('requires explicit server permission', async () => {
      await render(Screen, { ...paid, canReview: false });
      expect(actions()).toHaveLength(0);
    });
    it('hides actions when invoice is absent', async () => {
      await render(Screen, { paid: false, canReview: true });
      expect(actions()).toHaveLength(0);
    });
  },
);

describe('store clock in Vietnam', () => {
  const screenText = () => JSON.stringify(tree.toJSON());
  const originalState = AppState.currentState;
  beforeEach(() => {
    AppState.currentState = 'active';
    useScreenFakeTimers();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    AppState.currentState = originalState;
    jest.useRealTimers();
  });
  it.each([
    ['2026-12-20T00:59:59.750Z', 'Ngoài giờ', 'Đang mở cửa'],
    ['2026-12-20T10:59:59.750Z', 'Đang mở cửa', 'Ngoài giờ'],
  ])(
    'updates the open screen at the next boundary after %s',
    async (iso, before, after) => {
      jest.setSystemTime(new Date(iso));
      await render(StoreDetailScreen);
      expect(screenText()).toContain(before);
      act(() => jest.advanceTimersByTime(249));
      expect(screenText()).toContain(before);
      act(() => jest.advanceTimersByTime(1));
      expect(screenText()).toContain(after);
      expect(request).toHaveBeenCalledTimes(1);
    },
  );
  it('drops yesterday at Vietnam midnight without discarding a later closure', async () => {
    jest.setSystemTime(new Date('2026-12-19T16:59:59Z'));
    await render(StoreDetailScreen, {
      ...store,
      closures: { '2026-12-19': 'Bảo trì', '2026-12-21': 'Nghỉ lễ' },
    });
    expect(screenText()).toContain('Bảo trì');
    expect(screenText()).toContain('Hôm nay nghỉ');
    act(() => jest.advanceTimersByTime(1000));
    expect(screenText()).not.toContain('Bảo trì');
    expect(screenText()).toContain('Nghỉ lễ');
    expect(screenText()).toContain('Ngoài giờ');
  });
  it('suspends in background, refreshes on resume, and cleans up on blur and unmount', async () => {
    // Isolate the minute timer from animation frames.
    mockReduced = true;
    jest.setSystemTime(new Date('2026-12-20T00:59:59Z'));
    const remove = jest.fn();
    let emit!: (state: AppStateStatus) => void;
    jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((event, listener) => {
        if (event === 'change') emit = listener as typeof emit;
        return { remove };
      });
    await render(StoreDetailScreen);
    expect(screenText()).toContain('Ngoài giờ');
    act(() => jest.advanceTimersByTime(0));
    const running = jest.getTimerCount();
    act(() => emit('background'));
    expect(jest.getTimerCount()).toBe(running - 1);
    jest.setSystemTime(new Date('2026-12-20T01:30:00Z'));
    await act(async () => {
      emit('active');
      emit('active');
    });
    expect(screenText()).toContain('Đang mở cửa');
    expect(request).toHaveBeenCalledTimes(2);
    act(() => jest.advanceTimersByTime(0));
    expect(jest.getTimerCount()).toBe(running);
    const props = tree.root.findByType(StoreDetailScreen)
      .props as React.ComponentProps<typeof StoreDetailScreen>;
    mockFocused = false;
    act(() => tree.update(<StoreDetailScreen {...props} />));
    expect(remove).toHaveBeenCalledTimes(1);
    // Flush the native StatusBar update before counting outstanding timers.
    act(() => jest.advanceTimersByTime(0));
    expect(jest.getTimerCount()).toBe(running - 1);
    mockFocused = true;
    act(() => tree.update(<StoreDetailScreen {...props} />));
    act(() => tree.unmount());
    expect(remove).toHaveBeenCalledTimes(2);
    act(() => jest.advanceTimersByTime(0));
    expect(jest.getTimerCount()).toBe(0);
  });
});

it('opens the Sunday time grid and saves the selected half hour', async () => {
  await render(WorkingHoursScreen);
  press('Mở cửa');
  press('08:30');
  expect(field('Mở cửa').value).toBe('08:30');
  await act(async () => {
    button('Lưu thay đổi').onPress();
  });
  expect(JSON.parse(request.mock.calls[1][1].body).hours).toEqual({
    7: '08:30-18:00',
  });
});
it('toggles accepting new bookings without submitting until save', async () => {
  await render(ManageStoreScreen);
  press('Nhận lịch mới');
  expect(control('Nhận lịch mới').accessibilityState.checked).toBe(false);
  expect(request).toHaveBeenCalledTimes(1);
  await act(async () => {
    button('Lưu thay đổi').onPress();
  });
  expect(JSON.parse(request.mock.calls[1][1].body).active).toBe(false);
});

it('animates on entering and returning, not when editing a field', async () => {
  const timing = jest.spyOn(Animated, 'timing');
  useScreenFakeTimers();
  try {
    await render(ManageStoreScreen);
    act(() => jest.advanceTimersByTime(32));
    const enters = () =>
      timing.mock.calls.filter(
        ([, config]) => config.duration === 220 && config.useNativeDriver,
      );
    expect(enters()).toHaveLength(1);
    press('Nhận lịch mới');
    expect(enters()).toHaveLength(1);
    const props = tree.root.findByType(ManageStoreScreen)
      .props as React.ComponentProps<typeof ManageStoreScreen>;
    mockFocused = false;
    act(() => tree.update(<ManageStoreScreen {...props} />));
    mockFocused = true;
    act(() => tree.update(<ManageStoreScreen {...props} />));
    act(() => jest.advanceTimersByTime(32));
    expect(enters()).toHaveLength(2);
  } finally {
    jest.useRealTimers();
  }
});
it('shows the store directly when motion is reduced', async () => {
  mockReduced = true;
  useScreenFakeTimers();
  try {
    const timing = jest.spyOn(Animated, 'timing');
    await render(StoreDetailScreen);
    act(() => jest.advanceTimersByTime(32));
    expect(actions()).toContain('Gọi ngay');
    expect(
      timing.mock.calls.filter(([, config]) => config.duration === 220),
    ).toHaveLength(0);
  } finally {
    jest.useRealTimers();
  }
});

it('shows the parent schedule before refresh, keeps unsaved edits and guards the version', async () => {
  let resolve!: (value: typeof store) => void;
  await render(ManageStoreScreen);
  press('Giờ hoạt động');
  expect(navigate).toHaveBeenCalledWith('WorkingHours', { store });
  const params = navigate.mock.calls[0][1];
  act(() => tree.unmount());
  request.mockReturnValueOnce(
    new Promise<typeof store>(done => {
      resolve = done;
    }),
  );
  await act(async () => {
    tree = TestRenderer.create(
      <WorkingHoursScreen
        route={{ name: 'WorkingHours', key: 'hours', params }}
        navigation={
          navigate as unknown as React.ComponentProps<
            typeof WorkingHoursScreen
          >['navigation']
        }
      />,
    );
  });
  expect(field('Mở cửa').value).toBe('08:00');
  act(() => field('Mở cửa').onChangeText('09:00'));
  expect(button('Lưu thay đổi').disabled).toBe(true);
  await act(async () =>
    resolve({ ...store, version: 6, hours: { 7: '10:00-17:00' } }),
  );
  expect(field('Mở cửa').value).toBe('09:00');
  expect(button('Lưu thay đổi').disabled).toBe(true);
  expect(JSON.stringify(tree.toJSON())).toContain('Lịch cửa hàng đã thay đổi');
  expect(request).toHaveBeenCalledTimes(2);
});
it('removes schedule preview when the server refuses access', async () => {
  request.mockRejectedValueOnce(new Error('Không có quyền truy cập'));
  await act(async () => {
    tree = TestRenderer.create(
      <WorkingHoursScreen
        route={{ name: 'WorkingHours', key: 'hours', params: { store } }}
        navigation={
          navigate as unknown as React.ComponentProps<
            typeof WorkingHoursScreen
          >['navigation']
        }
      />,
    );
  });
  expect(tree.root.findAllByType(FormField)).toHaveLength(0);
  expect(actions()).not.toContain('Lưu thay đổi');
});
